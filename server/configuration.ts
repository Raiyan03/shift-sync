import 'server-only'
const { Temporal } = require('temporal-polyfill')
import { db, lockOrganization, type Reader } from '@/prisma/db'
import { templates, preferences, staff, weekdays } from './employees'

export type ShiftInput = {id?:string; name:string; shiftStart:string; shiftClose:string; staff:number}

/**
 * Replace an organization's daily shifts in one transaction.
 * Retain template IDs and preferences for name or staffing edits. A time change
 * creates a new template so employees must confirm the new hours.
 * @param shifts Complete list of active templates. Omitted templates are retired.
 * @returns Active templates in the order used by the scheduler.
 * @throws If a shift is invalid, duplicated or references an inactive template.
 */
export async function configure(org:string, shifts:ShiftInput[]) {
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
  return db.transaction(async tx=>{
    await lockOrganization(tx,org)
    const models = tx.orm.public
    const previous = await templates(org,tx)
    const ids = shifts.flatMap(s=>s.id ? [s.id] : [])
    if (new Set(ids).size!==ids.length || ids.some(id=>!previous.some(t=>t.id===id)))
      throw new Error('Stale configuration')
    const scope = {organization_id:org}
    const config = await models.scheduling_configs.where(scope).select('id').first()
    if (!config) await models.scheduling_configs.select('id').create({...scope,weekly_budget_minutes:0})
    else await models.scheduling_configs.where(scope).updateAndCount({updated_at:new Date()})

    const table = models.shift_templates
    const keep = new Set(previous.filter(t=>shifts.some(s=>s.id===t.id &&
      t.shiftStart===s.shiftStart && t.shiftClose===s.shiftClose)).map(t=>t.id))
    // Free names before swaps. Published shifts retain their original snapshots.
    const collisions = await table.where(scope).where(t=>t.name.in(shifts.map(s=>s.name.trim())))
      .select('id','name').all()
    for (const t of collisions) {
      if (keep.has(t.id) && shifts.some(s=>s.id===t.id && s.name.trim()===t.name)) continue
      await table.where({...scope,id:t.id}).updateAndCount({name:'Archived '+t.id})
    }
    const removed = previous.filter(t=>!keep.has(t.id)).map(t=>t.id)
    if (removed.length) await table.where(scope).where(t=>t.id.in(removed)).updateAndCount({is_active:false})
    for (const s of shifts) {
      const values = {name:s.name.trim(),default_staff_required:s.staff}
      if (s.id && keep.has(s.id)) {
        await table.where({...scope,id:s.id}).updateAndCount(values)
      } else {
        await table.select('id').create({...scope,...values,start_time:s.shiftStart+':00',end_time:s.shiftClose+':00'})
      }
    }
    return templates(org,tx)
  })
}

/**
 * Encode recurring HH:mm times as UTC milliseconds on a fixed reference date.
 * An earlier end time belongs to the next day. Use these pairs for matching
 * templates, and use actual dated intervals for calculating hours.
 */
export function clockPair(start:string,end:string) {
  /** Anchor a single wall-clock time to January 3, 2000 UTC. */
  const millis = (value:string) => Date.parse('2000-01-03T'+value+':00Z')
  return [millis(start),millis(end)+(end<start?86400000:0)]
}

/** Load aligned templates, IDs and encoded time pairs. Default to a Monday week start. */
export async function settings(org:string,client:Reader=db) {
  const list = await templates(org,client)
  const row = await client.orm.public.scheduling_configs.where({organization_id:org}).select('week_start_day').first()
  return {templates:list,templateIds:list.map(t=>t.id), shifts:list.map(t=>clockPair(t.shiftStart,t.shiftClose).join(',')),
    weekStart:row?.week_start_day??1}
}

/**
 * Return the ISO date of the current week's first day in the organization timezone.
 * @param first ISO weekday number from 1 (Monday) through 7 (Sunday).
 */
export function currentWeek(zone:string,first:number) {
  const today = Temporal.Now.plainDateISO(zone)
  return today.subtract({days:(today.dayOfWeek-first+7)%7}).toString()
}

/**
 * Resolve an omitted week to the current one in the organization timezone.
 * @throws If the requested date is invalid, in a past week or off the configured week boundary.
 */
export function selectedWeek(zone:string, first:number, requested:string|null) {
  const current = currentWeek(zone,first)
  if (requested==null) return current
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requested) || requested<current ||
      Temporal.PlainDate.from(requested).dayOfWeek!==first) throw new Error('Invalid week')
  return requested
}

/**
 * Combine staff, templates and date-specific availability for one scheduling week.
 * Treat unconfirmed slots as unavailable. Keep the full matrix for the solver
 * and the daily summary for older consumers.
 * @param client Pass the current transaction when rechecking a draft for publication.
 */
export async function inputs(user:{organization_id:string;timezone:string}, requested:string|null=null,client:Reader=db) {
  const org = user.organization_id
  const config = await settings(org,client)
  const week = selectedWeek(user.timezone,config.weekStart,requested)
  const people = await staff(org,null,client)
  const rows = await preferences(org,null,week,client,config.templates)
  const prefs = new Map(rows.map(r=>[[r.id,r.day,r.template].join(),r.pref]))
  const employees = people.map(person=>{
    const shiftPref:Record<string,string> = {}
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
