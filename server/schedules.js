import 'server-only'
const { Temporal } = require('temporal-polyfill')
import { pool, transaction } from '@/prisma/db'
import { readSchedule } from './read-schedule'
export { readSchedule }
import { inputs, clockPair } from './configuration'

function interval(user,date,{shiftStart,shiftClose}) {
  const instant = (d,time)=>d.toPlainDateTime(time)
    .toZonedDateTime(user.timezone,{disambiguation:'reject'}).epochMilliseconds
  return {start:instant(date,shiftStart),
    end:instant(shiftClose<shiftStart?date.add({days:1}):date,shiftClose)}
}

function solverPayload(user,{payload,config,people,rows,week}) {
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

// Drafts may contain openings. Publication requires every position to be filled.
function assignments(user, context, result, original, draft=false) {
  const {week,config,people,rows} = context
  const totals = new Map(people.map(e=>[e.id,0]))
  const endTimes = new Map()
  const records = []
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
      if (!template || !totals.has(item.id) || seen.has(item.id) || !['AVAILABLE','PREFERRED'].includes(available?.pref))
        throw new Error('Invalid employee or availability')
      seen.add(item.id)
      counts.set(template.id,counts.get(template.id)+1)
      const {start,end} = interval(user,date,template)
      if (endTimes.get(item.id)>start) throw new Error('Overlapping assignment')
      endTimes.set(item.id,end)
      totals.set(item.id,totals.get(item.id)+(end-start)/60000)
      const automatic = original.schedule[day].shifts.some(s=>s.id===item.id && s.shift.join()===item.shift.join())
      records.push({employee:item.id,template:template.id,workday:date.toString(),start,end,
        staff:template.staff,requested:available.pref==='PREFERRED',manual:!automatic})
    }
    for (const t of config.templates) {
      const count = counts.get(t.id)
      if (count>t.staff || (!draft && count<t.staff)) throw new Error('Invalid coverage')
      if (!count) {
        // Save the empty shift so the manager can fill it after reloading.
        records.push({template:t.id,workday:date.toString(),staff:t.staff,...interval(user,date,t)})
      }
    }
  }
  if (!records.some(r=>r.employee)) throw new Error('No assignments')
  if (people.some(e=>totals.get(e.id)>e.max_weekly_minutes)) throw new Error('Invalid weekly hours')
  return records
}

async function saveAssignments(client,user,id,records,createShifts) {
  const args = [user.organization_id,id,JSON.stringify(records)]
  if (createShifts) await client.query(`INSERT INTO schedule_shifts
    (organization_id,schedule_id,shift_template_id,name,work_date,starts_at,ends_at,required_staff)
    SELECT DISTINCT $1::uuid,$2::uuid,t.id,t.name,x.workday,to_timestamp(x."start"/1000.0),to_timestamp(x."end"/1000.0),x.staff
    FROM jsonb_to_recordset($3) AS x(template uuid, workday date, "start" bigint, "end" bigint, staff int)
    JOIN shift_templates t ON t.id=x.template AND t.organization_id=$1::uuid AND t.is_active`,args)
  const inserted = await client.query(`INSERT INTO shift_assignments
    (organization_id,schedule_id,schedule_shift_id,user_id,work_date,assignment_source,preference_matched,assigned_by)
    SELECT s.organization_id,s.schedule_id,s.id,x.employee,x.workday,
      (CASE WHEN x.manual THEN 'MANUAL' ELSE 'AUTOMATIC' END)::text,
      x.requested, CASE WHEN x.manual THEN $4::uuid END
    FROM jsonb_to_recordset($3) AS x(template uuid,employee uuid,workday date,manual boolean,requested boolean)
    JOIN schedule_shifts s ON s.shift_template_id=x.template AND s.work_date=x.workday
    WHERE s.organization_id=$1 AND s.schedule_id=$2 AND x.employee IS NOT NULL`,[...args,user.id])
  if (inserted.rowCount!==records.filter(r=>r.employee).length) throw new Error('Schedule changed')
}

export async function generate(user,requested=null) {
  const org = user.organization_id
  const context = await inputs(user,requested)
  const {week,config,people} = context
  if (!config.templates.length) throw new Error('No templates')
  if (!people.length) throw new Error('No employees')
  if (config.weekStart!==1) throw new Error('Invalid week')
  const payload = solverPayload(user,context)
  if (!payload.employees.some(e=>e.availability.flat().some(p=>p!=='UNAVAILABLE')))
    throw new Error('No availability')
  const draft = await transaction(async client=>{
    await client.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[org])
    const {rows:[schedule]} = await client.query(`INSERT INTO schedules
      (organization_id, week_start_date, version, timezone,weekly_budget_minutes,created_by)
      SELECT $1,$2,coalesce(max(version),0)+1,$3,0,$4 FROM schedules
      WHERE organization_id=$1 AND week_start_date=$2 RETURNING id`,
      [org,week,user.timezone,user.id])
    await client.query(`INSERT INTO schedule_runs(organization_id,schedule_id,requested_by,status,input_snapshot,started_at)
      VALUES ($1,$2,$3,'PROCESSING',$4,now())`,[org,schedule.id,user.id,payload])
    return schedule.id
  })
  try {
    const url = new URL('/undistributed-schedule',process.env.SCHEDULER_URL || 'http://127.0.0.1:8000')
    const response = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(70000)})
    if (response.status===422) throw new Error('Scheduler version')
    if (!response.ok) throw new Error('Scheduler unavailable')
    const result = await response.json()
    const records = assignments(user,context,result,result,true)
    await transaction(async client=>{
      await saveAssignments(client,user,draft,records,true)
      await client.query(`UPDATE schedule_runs SET status='FEASIBLE',output_snapshot=$1,objective_value=$2,
        solver_statistics=$3,completed_at=now() WHERE schedule_id=$4`,
        [result,result.objective_value,result.statistics,draft])
    })
  } catch (error) {
    await transaction(async client=>{
      await client.query(`UPDATE schedule_runs SET status='FAILED',completed_at=now(),
        error_message=$2 WHERE schedule_id=$1`,[draft,scheduleError(error)])
      await client.query(`UPDATE schedules SET status='DISCARDED',updated_at=now() WHERE id=$1`,[draft])
    })
    throw error
  }
  return readSchedule(user,false,draft,week)
}

export async function publish(user,data) {
  const org = user.organization_id
  const {rows:[draft]} = await pool.query(`SELECT week_start_date::text AS week FROM schedules
    WHERE id=$1 AND organization_id=$2 AND status='DRAFT'`,[data.id,org])
  if (!draft) throw new Error('Stale draft')
  await transaction(async client=>{
    await client.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[org])
    const context = await inputs(user,draft.week,client)
    const {rows:[run]} = await client.query(`SELECT r.output_snapshot FROM schedules s
      JOIN schedule_runs r ON s.id=r.schedule_id WHERE s.id=$1 AND s.organization_id=$2
      AND s.week_start_date=$3 AND s.status='DRAFT' AND r.status IN ('OPTIMAL','FEASIBLE')
      AND (SELECT count(*) FROM schedule_shifts WHERE schedule_id=s.id)=$4
      AND NOT EXISTS (SELECT 1 FROM schedule_shifts x JOIN shift_templates t ON t.id=x.shift_template_id
        WHERE x.schedule_id=s.id AND (NOT t.is_active OR x.required_staff<>t.default_staff_required OR x.name<>t.name))
      FOR UPDATE OF s
      `,
      [data.id,org,context.week,context.config.templates.length*7])
    if (!run) throw new Error('Stale draft')
    const records = assignments(user,context,data,run.output_snapshot)
    await client.query('DELETE FROM shift_assignments WHERE organization_id=$1 AND schedule_id=$2',[org,data.id])
    await saveAssignments(client,user,data.id,records,false)
    await client.query(`UPDATE schedules SET status='SUPERSEDED',updated_at=now()
      WHERE organization_id=$1 AND week_start_date=$2 AND status='PUBLISHED'`,[org,context.week])
    const overlap = await client.query(`SELECT 1 FROM shift_assignments a
      JOIN schedule_shifts x ON x.id=a.schedule_shift_id JOIN shift_assignments b ON b.user_id=a.user_id
      JOIN schedule_shifts y ON y.id=b.schedule_shift_id JOIN schedules s ON s.id=b.schedule_id
      WHERE a.schedule_id=$1 AND s.status='PUBLISHED' AND x.starts_at<y.ends_at AND y.starts_at<x.ends_at LIMIT 1`,[data.id])
    if (overlap.rowCount) throw new Error('Overlapping shifts')
    await client.query(`UPDATE schedules SET status='PUBLISHED',published_by=$1,published_at=now(),updated_at=now()
      WHERE id=$2`,[user.id,data.id])
  })
  return {status:true}
}

export async function discard(user,id) {
  const result = await pool.query(`UPDATE schedules SET status='DISCARDED',updated_at=now()
    WHERE organization_id=$1 AND id=$2 AND status='DRAFT'`,[user.organization_id,id])
  if (!result.rowCount) throw new Error('Only drafts can be discarded')
  return {status:true}
}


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
