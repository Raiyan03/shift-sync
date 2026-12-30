import 'server-only'
import { hash } from 'bcryptjs'
import { db, type Reader, type Transaction } from '@/prisma/db'
import { currentUser } from './access'

export const weekdays = ['mon','tue','wed','thu','fri','sat','sun']
type Choices = Record<string,string[]>
type Preference = 'AVAILABLE'|'PREFERRED'|'UNAVAILABLE'
type PreferenceRow = { id:string; day:number; template:string; pref:Preference }
type EmployeeInput = {
  id?:string; name:string; email:string; password?:string; role:string; policyId:string; preferences?:Choices
}

/** List active templates in stable time and ID order, with local times formatted as HH:mm. */
export async function templates(organization_id:string, client:Reader=db) {
  const rows = await client.orm.public.shift_templates.where({organization_id,is_active:true})
    .select('id','name','start_time','end_time','default_staff_required')
    .orderBy(t=>t.start_time.asc()).orderBy(t=>t.end_time.asc()).orderBy(t=>t.id.asc()).all()
  return rows.map(t=>({id:t.id,name:t.name,shiftStart:t.start_time.slice(0,5),
    shiftClose:t.end_time.slice(0,5),staff:t.default_staff_required}))
}

/**
 * Return schedulable staff with active policies and weekly limits in minutes.
 * @param userId Restrict the organization query to one employee when supplied.
 */
export async function staff(organization_id:string, userId:string|null=null, client:Reader=db) {
  const query = client.orm.public.users.where({organization_id,is_active:true})
  const rows = await (userId===null ? query : query.where({id:userId}))
    .select('id','first_name','last_name','email','job_role')
    .include('policy',p=>p.select('id','name','is_active','min_weekly_minutes','max_weekly_minutes'))
    .orderBy(u=>u.first_name.asc()).orderBy(u=>u.id.asc()).all()
  return rows.flatMap(u=>u.policy?.is_active && u.job_role ? [{
    id:u.id, name:[u.first_name,u.last_name].join(' ').trim(), email:u.email, role:u.job_role.toLowerCase(),
    policy:u.policy.name, policyId:u.policy.id, min_weekly_minutes:u.policy.min_weekly_minutes,
    max_weekly_minutes:u.policy.max_weekly_minutes
  }] : [])
}

/**
 * Replace recurring preferences for the supplied templates within the caller's transaction.
 * @param choices Template IDs mapped to seven Monday-first choices. Empty strings
 * clear individual cells. Omitted templates keep their existing choices.
 * @throws If a template is inactive, outside the organization, or has invalid choices.
 */
export async function savePreferences(tx:Transaction, organization_id:string, user_id:string, choices:Choices) {
  if (!choices || typeof choices!=='object' || Array.isArray(choices)) throw new Error('Invalid preferences')
  const ids = Object.keys(choices)
  if (!ids.length) return
  const list = await templates(organization_id,tx)
  const records = ids.flatMap(shift_template_id=>{
    const days = choices[shift_template_id]
    if (!list.some(t=>t.id===shift_template_id) || !Array.isArray(days) || days.length!==7)
      throw new Error('Unknown shift or invalid week')
    return days.flatMap((pref,i)=>{
      if (pref==='') return []
      if (pref!=='AVAILABLE' && pref!=='UNAVAILABLE' && pref!=='PREFERRED') throw new Error('Invalid preference')
      const preference_type:Preference = pref
      return [{organization_id,user_id,shift_template_id,day_of_week:i+1,preference_type}]
    })
  })
  const prefs = tx.orm.public.shift_preferences
  await prefs.where({organization_id,user_id}).where(p=>p.shift_template_id.in(ids)).deleteAndCount()
  if (records.length) await prefs.createAndCount(records)
}

/**
 * Read recurring preferences for active shifts, optionally applying a week's exceptions.
 * Whole-day exceptions take precedence over shift-specific exceptions, which
 * override the recurring pattern. Missing cells remain unconfirmed.
 * @param week ISO Monday date, or null to return only recurring preferences.
 * @param active Reuse templates already loaded for this organization when available.
 */
export async function preferences(organization_id:string,id:string|null=null,week:string|null=null,
  client:Reader=db, active?:Awaited<ReturnType<typeof templates>>):Promise<PreferenceRow[]> {
  const list = active ?? await templates(organization_id,client)
  if (!list.length) return []
  const filter = id===null ? {organization_id} : {organization_id,user_id:id}
  const regular = await client.orm.public.shift_preferences.where(filter)
    .where(p=>p.shift_template_id.in(list.map(t=>t.id)))
    .select('user_id','day_of_week','shift_template_id','preference_type').all()
  const cells = new Map<string,PreferenceRow>()
  /** Replace one employee, weekday and template combination with the latest applicable choice. */
  function put(person:string,day:number,template:string,pref:Preference) {
    cells.set([person,day,template].join(),{id:person,day,template,pref})
  }
  for (const r of regular) put(r.user_id,r.day_of_week,r.shift_template_id,r.preference_type)
  if (week) {
    const dates = weekdays.map((_,i)=>new Date(Date.parse(week)+86400000*i).toISOString().slice(0,10))
    const exceptions = await client.orm.public.availability_exceptions.where(filter)
      .where(e=>e.exception_date.in(dates)).select('user_id','exception_date','shift_template_id','preference_type').all()
    exceptions.sort((a,b)=>Number(!a.shift_template_id)-Number(!b.shift_template_id))
    for (const r of exceptions) {
      for (const t of list) if (!r.shift_template_id || r.shift_template_id===t.id)
        put(r.user_id,dates.indexOf(r.exception_date)+1,t.id,r.preference_type)
    }
  }
  return Array.from(cells.values())
}

/** Build the form's Monday-first choice arrays for one employee, using empty strings for unconfirmed cells. */
export function prefSummary(rows:PreferenceRow[],id:string,list:{id:string}[]) {
  return Object.fromEntries(list.map(t=>[t.id,weekdays.map((_,i)=>
    rows.find(r=>r.id===id && r.template===t.id && r.day===i+1)?.pref || '')]))
}

/** Validate password length and hash with bcrypt. Reject inputs beyond bcrypt's 72-byte limit. */
async function passwordHash(password?:string) {
  if (typeof password !== 'string' || password.length<6 || Buffer.byteLength(password)>72)
    throw new Error('Invalid password length')
  return hash(password,12)
}

/** Normalize the name, email and job role and select the profile fields allowed for writes. */
function employeeFields(data:EmployeeInput) {
  const [first_name,...last] = data.name.trim().split(/\s+/)
  const email = data.email.trim().toLowerCase()
  const role = data.role.toUpperCase()
  if (!first_name || !email || !data.policyId || (role!=='EMPLOYEE' && role!=='SUPERVISOR'))
    throw new Error('Invalid employee details')
  const job_role:'EMPLOYEE'|'SUPERVISOR' = role
  return {first_name,last_name:last.join(' '),email,job_role,employment_policy_id:data.policyId}
}

/** Verify that the selected policy is active and belongs to the manager's organization. */
async function requirePolicy(tx:Transaction,organization_id:string,id:string) {
  await tx.orm.public.employment_policies.where({organization_id,id,is_active:true}).select('id').firstOrThrow()
}

/**
 * Verify manager access, then create the employee and initial preferences atomically.
 * An invalid policy or preference rolls back the entire registration.
 */
export async function createEmployee(data:EmployeeInput) {
  const {organization_id} = await currentUser(true)
  const fields = employeeFields(data)
  const password_hash = await passwordHash(data.password)
  return db.transaction(async tx=>{
    await requirePolicy(tx,organization_id,data.policyId)
    const user = await tx.orm.public.users.select('id').create({organization_id,...fields,password_hash})
    await savePreferences(tx,organization_id,user.id,data.preferences || {})
    return {status:true}
  })
}

/**
 * Update an active employee within the manager's organization.
 * Keep the existing password when none is provided and save any preference changes
 * in the same transaction as the profile.
 */
export async function editEmployee(data:EmployeeInput) {
  const {organization_id} = await currentUser(true)
  const fields = employeeFields(data)
  const password = data.password ? {password_hash:await passwordHash(data.password)} : {}
  const id=data.id
  if (!id) throw new Error('Missing employee')
  return db.transaction(async tx=>{
    await requirePolicy(tx,organization_id,data.policyId)
    const user = await tx.orm.public.users.where({organization_id,id,access_role:'EMPLOYEE',is_active:true})
      .select('id').updateFirst({...fields,...password})
    if (!user) throw new Error('Employee not found')
    if (data.preferences) await savePreferences(tx,organization_id,user.id,data.preferences)
    return {status:true}
  })
}
