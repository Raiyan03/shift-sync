import 'server-only'
const { Temporal } = require('temporal-polyfill')
import { pool, transaction } from '@/prisma/db'
import { templates, preferences, staff, weekdays } from './employees'

export async function configure(org, shifts) {
  if (!Array.isArray(shifts) || !shifts.length) throw new Error('Missing shifts')
  const time = /^([01]\d|2[0-3]):[0-5]\d$/
  const names = new Set(), times = new Set()
  for (const s of shifts) {
    const name = s.name.trim().toLowerCase(), period = s.shiftStart+'-'+s.shiftClose
    if (!name || name.length>100 || names.has(name) || times.has(period) ||
        !time.test(s.shiftStart) || !time.test(s.shiftClose) || s.shiftStart===s.shiftClose ||
        !Number.isInteger(s.staff) || s.staff<1) throw new Error('Invalid shift')
    names.add(name)
    times.add(period)
  }
  await transaction(async client => {
    await client.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[org])
    const previous = await templates(org,client)
    const keep = previous.filter(t=>shifts.some(s=>s.id===t.id &&
      t.shiftStart===s.shiftStart && t.shiftClose===s.shiftClose))
    const ids = shifts.filter(s=>s.id).map(s=>s.id)
    if (new Set(ids).size!==ids.length || ids.some(id=>!previous.some(t=>t.id===id)))
      throw new Error('Stale configuration')
    await client.query(`INSERT INTO scheduling_configs(organization_id,weekly_budget_minutes)
      VALUES ($1,0) ON CONFLICT(organization_id) DO UPDATE SET updated_at=now()`,[org])
    // Names are unique across active and inactive rows. Free them before swaps.
    // Published schedules have their own immutable name and time snapshots.
    await client.query(`UPDATE shift_templates SET name=CASE WHEN name=ANY($3::text[]) OR id=ANY($2::uuid[]) THEN 'Archived '||id::text ELSE name END,
      is_active=(id=ANY($2::uuid[])),updated_at=now()
      WHERE organization_id=$1 AND (is_active OR name=ANY($3::text[]))`,
      [org,keep.map(t=>t.id),shifts.map(s=>s.name.trim())])
    for (const s of shifts) {
      if (keep.some(t=>t.id===s.id)) {
        await client.query(`UPDATE shift_templates SET name=$3,default_staff_required=$4
          WHERE organization_id=$1 AND id=$2`,[org,s.id,s.name.trim(),s.staff])
      } else {
        await client.query(`INSERT INTO shift_templates(organization_id,name,start_time,end_time,default_staff_required)
          VALUES ($1,$2,$3,$4,$5)`,[org,s.name.trim(),s.shiftStart,s.shiftClose,s.staff])
      }
    }
  })
  return templates(org)
}

// Only the legacy widgets and Python API use timestamp pairs for recurring wall times.
export function clockPair(start,end) {
  const millis = value => Date.parse('2000-01-03T'+value+':00Z')
  return [millis(start),millis(end)+(end<start?86400000:0)]
}

export async function settings(org,client=pool) {
  const list = await templates(org,client)
  const config = await client.query('SELECT * FROM scheduling_configs WHERE organization_id=$1',[org])
  const row = config.rows[0]
  return {templates:list,templateIds:list.map(t=>t.id), shifts:list.map(t=>clockPair(t.shiftStart,t.shiftClose).join(',')),
    weekStart:row?.week_start_day??1}
}

export function currentWeek(zone,first) {
  const today = Temporal.Now.plainDateISO(zone)
  return today.subtract({days:(today.dayOfWeek-first+7)%7}).toString()
}

export function selectedWeek(zone, first, requested) {
  const current = currentWeek(zone,first)
  if (requested==null) return current
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requested) || requested<current ||
      Temporal.PlainDate.from(requested).dayOfWeek!==first) throw new Error('Invalid week')
  return requested
}

export async function inputs(user, requested=null,client=pool) {
  const org = user.organization_id
  const config = await settings(org,client)
  const week = selectedWeek(user.timezone,config.weekStart,requested)
  const people = await staff(org,null,client)
  const rows = await preferences(org,null,week,client)
  const prefs = new Map(rows.map(r=>[[r.id,r.day,r.template].join(),r.pref]))
  const employees = people.map(person=>{
    const shiftPref = {}
    weekdays.forEach((day,i)=>{
      const items = rows.filter(row=>row.id===person.id && row.day===i+1)
      const pref = items.find(item=>item.pref==='PREFERRED')
      shiftPref[day[0].toUpperCase()+day.slice(1)] = pref ? String(config.templateIds.indexOf(pref.template))
        : items.some(item=>item.pref==='AVAILABLE') ? 'any' : 'NA'
    })
    return {id:person.id,name:person.name,role:person.role,maximum:person.max_weekly_minutes,
      availability:weekdays.map((_,i)=>config.templateIds.map(id=>prefs.get([person.id,i+1,id].join()) || 'UNAVAILABLE')),
      policy:person.policy,minimum:person.min_weekly_minutes,shiftPref}
  })
  const payload = {week,names:config.templates.map(t=>t.name),employees,required:config.templates.map(t=>t.staff),shifts:config.templates.map(t=>clockPair(t.shiftStart,t.shiftClose))}
  return {config,week,people,rows,payload}
}
