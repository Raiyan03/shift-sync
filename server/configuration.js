import 'server-only'
const { Temporal } = require('temporal-polyfill')
import { pool, transaction } from '@/prisma/db'
import { templates, preferences, staff, weekdays } from './employees'

export async function configure(org, shifts) {
  if (!Array.isArray(shifts) || !shifts.length)
    throw new Error('Invalid configuration')
  const periods = shifts.map(({shiftStart:start,shiftClose:end}) => {
    const time = /^([01]\d|2[0-3]):[0-5]\d$/
    if (!time.test(start) || !time.test(end) || start===end) throw new Error('Invalid shift')
    return start+'-'+end
  })
  if (new Set(periods).size !== periods.length) throw new Error('Duplicate shifts')
  await transaction(async client => {
    await client.query(`INSERT INTO scheduling_configs(organization_id,weekly_budget_minutes)
      VALUES ($1,0) ON CONFLICT(organization_id) DO UPDATE SET updated_at=now()`,[org])
    const previous = await templates(org,client)
    const keep = previous.filter(t=>periods.includes(t.shiftStart+'-'+t.shiftClose))
    await client.query(`UPDATE shift_templates SET is_active=false,updated_at=now()
      WHERE organization_id=$1 AND is_active AND NOT (id=ANY($2::uuid[]))`,[org,keep.map(t=>t.id)])
    for (const period of periods) {
      const [start,end] = period.split('-')
      if (keep.some(t=>t.shiftStart===start && t.shiftClose===end)) continue
      await client.query(`INSERT INTO shift_templates(organization_id,name,start_time,end_time)
        VALUES ($1,$2,$3,$4)`,[org,period+' '+crypto.randomUUID().slice(0,8),start,end])
    }
  })
  return true
}

// Only the legacy widgets and Python API use timestamp pairs for recurring wall times.
export function clockPair(start,end) {
  const millis = value => Date.parse('2000-01-03T'+value+':00Z')
  return [millis(start),millis(end)+(end<start?86400000:0)]
}

export async function settings(org) {
  const [list,config] = await Promise.all([templates(org),pool.query('SELECT * FROM scheduling_configs WHERE organization_id=$1',[org])])
  const row = config.rows[0]
  return {templates:list,templateIds:list.map(t=>t.id), shifts:list.map(t=>clockPair(t.shiftStart,t.shiftClose).join(',')),
    weekStart:row?.week_start_day??1}
}

export function currentWeek(zone,first) {
  const today = Temporal.Now.plainDateISO(zone)
  return today.subtract({days:(today.dayOfWeek-first+7)%7}).toString()
}

export async function inputs(user) {
  const org = user.organization_id
  const config = await settings(org)
  const week = currentWeek(user.timezone,config.weekStart)
  const [people,rows] = await Promise.all([staff(org),preferences(org,null,week)])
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
      status:person.status?'fulltime':'parttime',shiftPref}
  })
  const payload = {employees,required:config.templates.map(t=>t.staff),shifts:config.templates.map(t=>clockPair(t.shiftStart,t.shiftClose))}
  return {config,week,people,rows,payload}
}
