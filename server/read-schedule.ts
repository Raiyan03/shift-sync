import 'server-only'
import { db } from '@/prisma/db'
import { clockPair, selectedWeek } from './configuration'
import type { currentUser } from './access'

type User = Awaited<ReturnType<typeof currentUser>>
type Entry = {id:string; employee:string; label:string; requested:boolean|null; hours:number; shift:number[]}

/**
 * Select a schedule for one organization and week, optionally restricted to an ID.
 * Personal views show only published schedules. Manager views prefer the newest
 * draft with a successful solver run, then fall back to the published version.
 */
async function visibleSchedule(organization_id:string, week_start_date:string, personal:boolean, id:string|null) {
  const scope = {organization_id,week_start_date,...(id ? {id} : {})}
  const query = db.orm.public.schedules.where(scope).select('id','status','timezone')
  if (personal) return query.where({status:'PUBLISHED'}).first()

  // A processing draft must never hide a completed draft or the published week.
  const rows = await query.where(s=>s.status.in(['DRAFT','PUBLISHED'])).orderBy(s=>s.version.desc()).all()
  const drafts = rows.filter(s=>s.status==='DRAFT')
  if (drafts.length) {
    const runs = await db.orm.public.schedule_runs.where({organization_id})
      .where(r=>r.schedule_id.in(drafts.map(d=>d.id))).where(r=>r.status.in(['FEASIBLE','OPTIMAL']))
      .select('schedule_id').all()
    const ready = new Set(runs.map(r=>r.schedule_id))
    const draft = drafts.find(d=>ready.has(d.id))
    if (draft) return draft
  }
  return rows.find(s=>s.status==='PUBLISHED')
}

/**
 * Build seven days of assignments and per-employee hour totals, or return null
 * when no schedule is visible. Display times use the saved schedule timezone.
 * Durations use elapsed time so daylight saving changes are counted correctly.
 * @param personal Restrict the result to the signed-in user's published shifts.
 * @param id Select a particular schedule version by its ID.
 * @param requested ISO week start, defaulting to the current week.
 */
export async function readSchedule(user:User,personal:boolean,id:string|null=null,requested:string|null=null) {
  const organization_id = user.organization_id
  const config = await db.orm.public.scheduling_configs.where({organization_id}).select('week_start_day').first()
  const week = selectedWeek(user.timezone,config?.week_start_day ?? 1,requested)
  const selected = await visibleSchedule(organization_id,week,personal,id)
  if (!selected) return null
  const rows = await db.orm.public.shift_assignments
    .where({organization_id,schedule_id:selected.id,...(personal ? {user_id:user.id} : {})})
    .select('user_id','work_date','preference_matched')
    .include('employee',u=>u.select('first_name','last_name'))
    .include('scheduled_shift',s=>s.select('name','starts_at','ends_at'))
    .orderBy(a=>a.scheduled_shift.starts_at.asc()).all()

  const schedule = Array.from({length:7},(_,day):{day:number;shifts:Entry[]}=>({day,shifts:[]}))
  const totals:Record<string,number> = Object.create(null)
  const time = new Intl.DateTimeFormat('en-GB',{timeZone:selected.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  for (const row of rows) {
    if (!row.employee || !row.scheduled_shift) throw new Error('Missing assignment details')
    const {starts_at,ends_at,name} = row.scheduled_shift
    const employee = [row.employee.first_name,row.employee.last_name].join(' ').trim()
    const day = (Date.parse(row.work_date)-Date.parse(week))/86400000
    const hours = (ends_at.getTime()-starts_at.getTime())/3600000
    schedule[day].shifts.push({id:row.user_id,employee,label:name,requested:row.preference_matched,
      shift:clockPair(time.format(starts_at),time.format(ends_at)),hours})
    totals[employee]=(totals[employee]||0)+hours
  }
  return {week,id:selected.id,status:selected.status,schedule,total_hours_per_employee:totals}
}
