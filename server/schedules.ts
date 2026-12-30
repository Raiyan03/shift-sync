import 'server-only'
const { Temporal } = require('temporal-polyfill')
import { db, lockOrganization } from '@/prisma/db'
import type { currentUser } from './access'
import { startDraft, completeDraft, failDraft, insertAssignments, checkPublishedOverlap, type Assignment } from '@/prisma/scheduling'

import { readSchedule } from './read-schedule'
import { inputs, clockPair } from './configuration'
export { readSchedule }

type User = Awaited<ReturnType<typeof currentUser>>
type Context = Awaited<ReturnType<typeof inputs>>
type Grid = {schedule:{day:number;shifts:{id:string;shift:number[]}[]}[]}
export type Draft = Grid & {id:string}

/**
 * Resolve a local shift into epoch milliseconds in the organization's timezone.
 * Roll overnight shifts into the next date and reject ambiguous or missing local times.
 */
function interval(user:User,date:import("temporal-polyfill").Temporal.PlainDate,{shiftStart,shiftClose}:Context["config"]["templates"][number]) {
  /** Convert one local date and time to a unique instant, rejecting daylight saving ambiguities. */
  const instant = (d,time)=>d.toPlainDateTime(time)
    .toZonedDateTime(user.timezone,{disambiguation:'reject'}).epochMilliseconds
  return {start:instant(date,shiftStart),
    end:instant(shiftClose<shiftStart?date.add({days:1}):date,shiftClose)}
}

/**
 * Build the Monday-first FastAPI request. Each availability column corresponds
 * to the same template in shifts, required headcounts and dated periods.
 * Periods and weekly limits use minutes. Recurring shift pairs use milliseconds.
 */
function solverPayload(user:User,{payload,config,people,week}:Context) {
  const days = Array.from({length:7},(_,day)=>Temporal.PlainDate.from(week).add({days:day}))
  const periods = days.map(date=>config.templates.map(t=>{
    const {start,end} = interval(user,date,t)
    return [start/60000,end/60000]
  }))
  return {
    shifts:payload.shifts, periods, required:config.templates.map(t=>t.staff),
    employees:people.map((e,index)=>({
      id:e.id, minimum:e.min_weekly_minutes, maximum:e.max_weekly_minutes,
      supervisor:e.role==='supervisor',
      availability:payload.employees[index].availability
    }))
  }
}

/**
 * Validate the weekly grid and build assignment records for persistence.
 * Check availability, daily uniqueness, overlaps, weekly maximums and staffing.
 * @param original Solver output used to distinguish manual edits from automatic assignments.
 * @param draft Allow uncovered positions during generation. Publication requires full coverage.
 * @throws If the schedule is empty or violates a required constraint.
 */
function assignments(user:User, context:Context, result:Grid, original:Grid, draft=false) {
  const {week,config,people,rows} = context
  const totals = new Map(people.map(e=>[e.id,0]))
  const endTimes = new Map<string,number>()
  const records:Assignment[] = []
  if (result.schedule?.length !== 7) throw new Error('Missing days')
  for (let day=0;day<7;day++) {
    const date = Temporal.PlainDate.from(week).add({days:day})
    const shifts = result.schedule[day]
    if (shifts.day!==day || !Array.isArray(shifts.shifts)) throw new Error('Invalid day')
    const counts = new Map(config.templates.map(t=>[t.id,0]))
    const seen = new Set()
    for (const item of shifts.shifts) {
      const template = config.templates.find(t=>clockPair(t.shiftStart,t.shiftClose).join()===item.shift?.join())
      const available = rows.find(r=>r.id===item.id && r.day===day+1 && r.template===template?.id)
      if (!template || !totals.has(item.id) || seen.has(item.id) || !available || available.pref==='UNAVAILABLE')
        throw new Error('Invalid employee or availability')
      seen.add(item.id)
      counts.set(template.id,(counts.get(template.id) ?? 0)+1)
      const {start,end} = interval(user,date,template)
      if ((endTimes.get(item.id) ?? -Infinity)>start) throw new Error('Overlapping assignment')
      endTimes.set(item.id,end)
      totals.set(item.id,(totals.get(item.id) ?? 0)+(end-start)/60000)
      const automatic = original.schedule[day].shifts.some(s=>s.id===item.id && s.shift.join()===item.shift.join())
      records.push({employee:item.id,template:template.id,workday:date.toString(),start,end,
        staff:template.staff,requested:available.pref==='PREFERRED',manual:!automatic})
    }
    for (const t of config.templates) {
      const count = counts.get(t.id) ?? 0
      if (count>t.staff || (!draft && count<t.staff)) throw new Error('Invalid coverage')
      if (!count) {
        // Save the empty shift so the manager can fill it after reloading.
        records.push({template:t.id,workday:date.toString(),staff:t.staff,...interval(user,date,t)})
      }
    }
  }
  if (!records.some(r=>r.employee)) throw new Error('No assignments')
  if (people.some(e=>(totals.get(e.id) ?? 0)>e.max_weekly_minutes)) throw new Error('Invalid weekly hours')
  return records
}

/**
 * Create a versioned draft and call FastAPI outside the database transaction.
 * Save validated assignments and solver statistics on success. Mark the run
 * failed and discard the draft if the scheduler or validation fails.
 * @param requested ISO Monday date for the current or a future week.
 */
export async function generate(user:User,requested:string|null=null) {
  const org = user.organization_id
  const context = await inputs(user,requested)
  const {week,config,people} = context
  if (!config.templates.length) throw new Error('No templates')
  if (!people.length) throw new Error('No employees')
  if (config.weekStart!==1) throw new Error('Invalid week')
  const payload = solverPayload(user,context)
  if (!payload.employees.some(e=>e.availability.flat().some(p=>p!=='UNAVAILABLE')))
    throw new Error('No availability')
  const draft = await startDraft(user,week,payload)
  const scope = {organization_id:org,schedule_id:draft}
  try {
    const url = new URL('/undistributed-schedule',process.env.SCHEDULER_URL || 'http://127.0.0.1:8000')
    const response = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(70000)})
    if (response.status===422) throw new Error('Scheduler version')
    if (!response.ok) throw new Error('Scheduler unavailable')
    const result = await response.json()
    const records = assignments(user,context,result,result,true)
    await completeDraft(user,scope,records,result)
  } catch (error) {
    await failDraft(scope,scheduleError(error))
    throw error
  }
  return readSchedule(user,false,draft,week)
}

/**
 * Lock the organization and draft, then recheck current staffing and availability.
 * Replace assignments and supersede the previous publication in one transaction.
 * A stale draft or a conflict with another published week rolls back all changes.
 */
export async function publish(user:User,data:Draft) {
  const organization_id = user.organization_id
  const scope = {organization_id,schedule_id:data.id}
  await db.transaction(async tx=>{
    await lockOrganization(tx,organization_id)
    const models = tx.orm.public
    const draft = await models.schedules.where({organization_id,id:data.id,status:'DRAFT'})
      .select('week_start_date').forUpdate().first()
    if (!draft) throw new Error('Stale draft')
    const context = await inputs(user,draft.week_start_date,tx)
    const run = await models.schedule_runs.where(scope).where(r=>r.status.in(['OPTIMAL','FEASIBLE']))
      .select('output_snapshot').first()
    const shifts = await models.schedule_shifts.where(scope)
      .select('id','shift_template_id','work_date','required_staff','name').all()
    const active = new Map(context.config.templates.map(t=>[t.id,t]))
    if (!run?.output_snapshot || shifts.length!==active.size*7 || shifts.some(s=>{
      const t = active.get(s.shift_template_id)
      return !t || t.name!==s.name || t.staff!==s.required_staff
    })) throw new Error('Stale draft')
    const records = assignments(user,context,data,run.output_snapshot as unknown as Grid)
    await models.shift_assignments.where(scope).deleteAndCount()
    await insertAssignments(tx,user,scope,shifts,records)
    await models.schedules.where({organization_id,week_start_date:context.week,status:'PUBLISHED'})
      .updateAndCount({status:'SUPERSEDED'})
    await checkPublishedOverlap(tx,organization_id,records)
    await models.schedules.where({organization_id,id:data.id}).updateAndCount({
      status:'PUBLISHED',published_by:user.id,published_at:new Date()
    })
  })
  return {status:true}
}

/**
 * Mark a draft in the manager's organization as discarded while keeping its history.
 * @throws If the schedule is missing, outside the organization or no longer a draft.
 */
export async function discard(user:User,id:string) {
  const discarded = await db.orm.public.schedules.where({organization_id:user.organization_id,id,status:'DRAFT'})
    .select('id').updateFirst({status:'DISCARDED'})
  if (!discarded) throw new Error('Only drafts can be discarded')
  return {status:true}
}

/** Translate known scheduling failures into user-facing messages and hide unexpected error details. */
export function scheduleError(error) {
  const messages = new Map([
    ['No templates','Save at least one daily shift before generating.'],
    ['No employees','Add employees before generating a schedule.'],
    ['Invalid week','Choose a Monday in the current week or later.'],
    ['No availability','No availability is confirmed for these shifts. Update employee availability after changing shift times.'],
    ['No assignments','No available employee can take a shift within their weekly maximum. Check availability or shorten a shift.'],
    ['Missing days','The solver returned no draft. Retry or check the scheduler logs.'],
    ['Scheduler version','FastAPI rejected the shift details. Check that the updated scheduler is running.'],
    ['Scheduler unavailable','FastAPI could not run the scheduler. Check the scheduler logs.'],
    ['fetch failed','Cannot reach FastAPI. Check that the scheduler is running.'],
    ['TimeoutError','The scheduling request timed out. Try again.'],
    ['Invalid weekly hours','An assignment exceeds a weekly maximum.'],
    ['Invalid employee or availability','An employee is unavailable for an assigned shift.'],
    ['Overlapping assignment','Two assignments overlap. Check overnight shifts.']
  ])
  return messages.get(error.message) || messages.get(error.name) || 'Could not create a draft. Check the shift times and try again.'
}
