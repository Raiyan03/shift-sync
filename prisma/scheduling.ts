import 'server-only'
import { db, lockOrganization, type Transaction } from './db'
import type { currentUser } from '@/server/access'

import type { FieldOutputTypes } from './contract.d.js'

type Json = FieldOutputTypes['public']['schedule_runs']['input_snapshot']
type User = Awaited<ReturnType<typeof currentUser>>
export type Assignment = {
  template:string; workday:string; start:number; end:number; staff:number
  employee?:string; requested?:boolean; manual?:boolean
}
type Scope = {organization_id:string; schedule_id:string}
type ShiftKey = {id:string; shift_template_id:string; work_date:string}

export async function startDraft(user:User,week_start_date:string,input_snapshot:Json) {
  const {organization_id,timezone} = user
  return db.transaction(async tx=>{
    await lockOrganization(tx,organization_id)
    const {schedules,schedule_runs} = tx.orm.public
    const scope = {organization_id,week_start_date}
    const last = await schedules.where(scope).select('version').orderBy(s=>s.version.desc()).first()
    const draft = await schedules.select('id').create({...scope,version:(last?.version ?? 0)+1,
      timezone,weekly_budget_minutes:0,created_by:user.id})
    await schedule_runs.select('id').create({organization_id,schedule_id:draft.id,
      requested_by:user.id,status:'PROCESSING',input_snapshot,started_at:new Date()})
    return draft.id
  })
}

export async function failDraft(scope:Scope,error_message:string) {
  await db.transaction(async tx=>{
    await tx.orm.public.schedule_runs.where(scope).updateAndCount({status:'FAILED',completed_at:new Date(),error_message})
    await tx.orm.public.schedules.where({organization_id:scope.organization_id,id:scope.schedule_id,status:'DRAFT'})
      .updateAndCount({status:'DISCARDED'})
  })
}

export async function insertAssignments(tx:Transaction,user:User,scope:Scope,shifts:ShiftKey[],records:Assignment[]) {
  const ids = new Map(shifts.map(s=>[s.work_date+'/'+s.shift_template_id,s.id]))
  const rows = records.flatMap(r=>{
    if (!r.employee) return []
    const schedule_shift_id = ids.get(r.workday+'/'+r.template)
    if (!schedule_shift_id) throw new Error('Schedule changed')
    const assignment_source:'MANUAL'|'AUTOMATIC' = r.manual ? 'MANUAL' : 'AUTOMATIC'
    return [{...scope,schedule_shift_id,user_id:r.employee,work_date:r.workday,assignment_source,
      preference_matched:r.requested ?? false,assigned_by:r.manual ? user.id : null}]
  })
  const inserted = await tx.orm.public.shift_assignments.createAndCount(rows)
  if (inserted!==rows.length) throw new Error('Schedule changed')
}

export async function completeDraft(user:User,scope:Scope,records:Assignment[],
  result:{objective_value:number;statistics:Json}) {
  await db.transaction(async tx=>{
    await lockOrganization(tx,scope.organization_id)
    const models = tx.orm.public
    const active = await models.shift_templates.where({organization_id:scope.organization_id,is_active:true})
      .select('id','name','default_staff_required').all()
    const templates = new Map(active.map(t=>[t.id,t]))
    // One shift per date and template, including uncovered positions.
    const unique = new Map(records.map(r=>[r.workday+'/'+r.template,r]))
    if (unique.size!==active.length*7) throw new Error('Schedule changed')
    const rows = Array.from(unique.values(),r=>{
      const template = templates.get(r.template)
      if (!template || template.default_staff_required!==r.staff) throw new Error('Schedule changed')
      return {...scope,shift_template_id:r.template,name:template.name,work_date:r.workday,
        starts_at:new Date(r.start),ends_at:new Date(r.end),required_staff:r.staff}
    })
    const shifts = await models.schedule_shifts.select('id','shift_template_id','work_date').createAll(rows)
    await insertAssignments(tx,user,scope,shifts,records)
    await models.schedule_runs.where(scope).updateAndCount({status:'FEASIBLE',output_snapshot:result,
      objective_value:result.objective_value,solver_statistics:result.statistics,completed_at:new Date()})
  })
}

// Query only published periods intersecting the candidate week, including overnight boundaries.
export async function checkPublishedOverlap(tx:Transaction,organization_id:string,records:Assignment[]) {
  const start = new Date(Math.min(...records.map(r=>r.start)))
  const end = new Date(Math.max(...records.map(r=>r.end)))
  const periods = await tx.orm.public.schedule_shifts.where({organization_id})
    .where(s=>s.schedule.some({status:'PUBLISHED'}))
    .where(s=>s.starts_at.lt(end)).where(s=>s.ends_at.gt(start))
    .select('id','starts_at','ends_at').all()
  if (!periods.length) return
  const existing = await tx.orm.public.shift_assignments.where({organization_id})
    .where(a=>a.schedule_shift_id.in(periods.map(p=>p.id))).select('user_id','schedule_shift_id').all()
  const times = new Map(periods.map(p=>[p.id,p]))
  for (const a of existing) {
    const other = times.get(a.schedule_shift_id)
    if (other && records.some(r=>r.employee===a.user_id && r.start<other.ends_at.getTime() && other.starts_at.getTime()<r.end))
      throw new Error('Overlapping shifts')
  }
}
