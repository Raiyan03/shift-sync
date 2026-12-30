import 'server-only'
import { hash } from 'bcryptjs'
import { pool, transaction } from '@/prisma/db'
import { currentUser } from './access'

export const weekdays = ['mon','tue','wed','thu','fri','sat','sun']

export async function templates(org, client = pool) {
  const result = await client.query(`SELECT id, to_char(start_time,'HH24:MI') AS "shiftStart",
    to_char(end_time,'HH24:MI') AS "shiftClose", default_staff_required AS staff
    FROM shift_templates WHERE organization_id=$1 AND is_active ORDER BY start_time, end_time, id`, [org])
  return result.rows
}

export async function staff(org, userId = null) {
  const { rows } = await pool.query(`
    SELECT u.id, u.first_name || ' ' || u.last_name AS name, u.email,
           lower(u.job_role::text) AS role, p.name AS policy, p.name='Full-time' AS status,
           p.min_weekly_minutes, p.max_weekly_minutes
    FROM users u JOIN employment_policies p ON u.employment_policy_id=p.id AND p.organization_id=u.organization_id
    WHERE u.organization_id=$1 AND u.is_active AND p.is_active AND ($2::uuid IS NULL OR u.id=$2)
    ORDER BY u.first_name,u.id`,[org,userId])
  return rows
}

// The existing form chooses one preference per day. Expand it into one row per template.
export async function savePreferences(client, org, id, choices) {
  const list = await templates(org,client)
  const records = []
  for (const [i, day] of weekdays.entries()) {
    const choice = choices[day]
    if (!choice) continue
    if (!['any','NA'].includes(choice) && !list.some(t=>t.id === choice)) throw new Error('Unknown shift')
    for (const t of list) {
      const type = choice === 'NA' ? 'UNAVAILABLE' : choice === t.id ? 'PREFERRED' : 'AVAILABLE'
      records.push({day:i+1, template:t.id, pref:type})
    }
  }
  if (records.length) await client.query(`
    INSERT INTO shift_preferences(organization_id,user_id,shift_template_id,day_of_week,preference_type)
    SELECT $1,$2,template,day,pref FROM jsonb_to_recordset($3) AS x(day smallint, template uuid, pref text)
    ON CONFLICT (user_id,day_of_week,shift_template_id)
    DO UPDATE SET preference_type=excluded.preference_type, updated_at=now()`,[org,id,JSON.stringify(records)])
}

export async function preferences(org, id = null, week = null) {
  const {rows} = await pool.query(`
    SELECT u.id, t.id AS template, d.day, coalesce(e.preference_type,a.preference_type,p.preference_type) AS pref
    FROM users u JOIN shift_templates t ON t.organization_id=u.organization_id AND t.is_active
    CROSS JOIN generate_series(1,7) AS d(day)
    LEFT JOIN shift_preferences p ON p.user_id=u.id AND p.day_of_week=d.day AND p.shift_template_id=t.id
    LEFT JOIN availability_exceptions e ON e.user_id=u.id AND e.exception_date=$3::date+(d.day-1) AND e.shift_template_id=t.id
    LEFT JOIN availability_exceptions a ON a.user_id=u.id AND a.exception_date=$3::date+(d.day-1) AND a.shift_template_id IS NULL
    WHERE u.organization_id=$1 AND u.is_active AND ($2::uuid IS NULL OR u.id=$2)`,[org,id,week])
  return rows
}

export function prefSummary(rows, id, list) {
  return Object.fromEntries(weekdays.map((day,i)=>{
    const options = rows.filter(row=>row.id===id && row.day===i+1)
    const preferred = options.find(row=>row.pref==='PREFERRED')
    const value = preferred?.template || (options.some(row=>row.pref==='AVAILABLE') ? 'any'
      : options.length && options.every(row=>row.pref==='UNAVAILABLE') ? 'NA' : '')
    return [day,value]
  }))
}

async function passwordHash(password) {
  if (typeof password !== 'string' || password.length < 6 || Buffer.byteLength(password)>72)
    throw new Error('Invalid password length')
  return hash(password,12)
}

function names(name) {
  const [first,...last] = name.trim().split(/\s+/)
  if (!first) throw new Error('Name required')
  return [first, last.join(' ')]
}

export async function createEmployee(data) {
  const {organization_id:org} = await currentUser(true)
  const password = await passwordHash(data.password)
  if (!data.email?.trim() || typeof data.status !== 'boolean') throw new Error('Missing employee details')
  await transaction(async client => {
    const {rows:[user]} = await client.query(`
      INSERT INTO users(organization_id,employment_policy_id,first_name,last_name,email,password_hash,job_role)
      SELECT $1,id,$2,$3,$4,$5,$6::text FROM employment_policies
      WHERE organization_id=$1 AND name=$7 AND is_active RETURNING id`,
      [org,...names(data.name),data.email.trim().toLowerCase(),password,data.role.toUpperCase(),data.status?'Full-time':'Part-time'])
    if (!user) throw new Error('Missing policy')
    await savePreferences(client,org,user.id,data.preferences || {})
  })
  return {status:true}
}

export async function editEmployee(data) {
  const {organization_id:org} = await currentUser(true)
  const [first,last] = data.name?.trim() ? names(data.name) : [null,null]
  const password = data.password ? await passwordHash(data.password) : null
  const policy = {'Full Time':'Full-time','Part Time':'Part-time'}[data.status]
  const result = await pool.query(`UPDATE users SET
    first_name=coalesce($3,first_name), last_name=coalesce($4,last_name),
    email=coalesce($5,email), password_hash=coalesce($6,password_hash),
    job_role=coalesce($7::text,job_role), updated_at=now(),
    employment_policy_id=coalesce((SELECT id FROM employment_policies WHERE organization_id=$1 AND name=$8 AND is_active),employment_policy_id)
    WHERE organization_id=$1 AND id=$2 AND access_role='EMPLOYEE' AND is_active`,
    [org,data.id,first,last,data.email?.trim().toLowerCase()||null,password,data.role?.toUpperCase(),policy])
  if (!result.rowCount) throw new Error('Employee not found')
}
