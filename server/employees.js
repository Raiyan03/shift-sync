import 'server-only'
import { hash } from 'bcryptjs'
import { pool, transaction } from '@/prisma/db'
import { currentUser } from './access'

export const weekdays = ['mon','tue','wed','thu','fri','sat','sun']

export async function templates(org, client = pool) {
  const result = await client.query(`SELECT id, name, to_char(start_time,'HH24:MI') AS "shiftStart",
    to_char(end_time,'HH24:MI') AS "shiftClose", default_staff_required AS staff
    FROM shift_templates WHERE organization_id=$1 AND is_active ORDER BY start_time, end_time, id`, [org])
  return result.rows
}

export async function staff(org, userId = null, client=pool) {
  const { rows } = await client.query(`
    SELECT u.id, u.first_name || ' ' || u.last_name AS name, u.email,
           lower(u.job_role::text) AS role, p.name AS policy, p.id AS "policyId",
           p.min_weekly_minutes, p.max_weekly_minutes
    FROM users u JOIN employment_policies p ON u.employment_policy_id=p.id AND p.organization_id=u.organization_id
    WHERE u.organization_id=$1 AND u.is_active AND p.is_active AND ($2::uuid IS NULL OR u.id=$2)
    ORDER BY u.first_name,u.id`,[org,userId])
  return rows
}

// Each key is an active template ID. A missing day stays unconfirmed.
export async function savePreferences(client,org,id,choices) {
  const list = await templates(org,client)
  if (!choices || typeof choices!=='object' || Array.isArray(choices) ||
      Object.keys(choices).some(key=>!list.some(t=>t.id===key))) throw new Error('Unknown shift')
  const records=[]
  for (const t of list) {
    const days=choices[t.id]
    if (days===undefined) continue
    if (!Array.isArray(days) || days.length!==7) throw new Error('Invalid week')
    days.forEach((pref,i)=>{
      if (!['','AVAILABLE','UNAVAILABLE','PREFERRED'].includes(pref)) throw new Error('Invalid preference')
      if (pref) records.push({day:i+1, template:t.id, pref})
    })
  }
  await client.query(`DELETE FROM shift_preferences WHERE organization_id=$1 AND user_id=$2
    AND shift_template_id=ANY($3::uuid[])`,[org,id,Object.keys(choices)])
  if (records.length) await client.query(`
    INSERT INTO shift_preferences(organization_id,user_id,shift_template_id,day_of_week,preference_type)
    SELECT $1,$2,template,day,pref FROM jsonb_to_recordset($3) AS x(day smallint, template uuid, pref text)`,
    [org,id,JSON.stringify(records)])
}

export async function preferences(org, id = null, week = null, client=pool) {
  const {rows} = await client.query(`
    SELECT u.id, t.id AS template, d.day, coalesce(a.preference_type,e.preference_type,p.preference_type) AS pref
    FROM users u JOIN shift_templates t ON t.organization_id=u.organization_id AND t.is_active
    CROSS JOIN generate_series(1,7) AS d(day)
    LEFT JOIN shift_preferences p ON p.user_id=u.id AND p.day_of_week=d.day AND p.shift_template_id=t.id
    LEFT JOIN availability_exceptions e ON e.user_id=u.id AND e.exception_date=$3::date+(d.day-1) AND e.shift_template_id=t.id
    LEFT JOIN availability_exceptions a ON a.user_id=u.id AND a.exception_date=$3::date+(d.day-1) AND a.shift_template_id IS NULL
    WHERE u.organization_id=$1 AND u.is_active AND ($2::uuid IS NULL OR u.id=$2)`,[org,id,week])
  return rows
}

export function prefSummary(rows,id,list) {
  return Object.fromEntries(list.map(t=>[t.id,weekdays.map((_,i)=>
    rows.find(r=>r.id===id && r.template===t.id && r.day===i+1)?.pref || '')]))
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
  if (!data.email?.trim() || !data.policyId) throw new Error('Missing employee details')
  await transaction(async client => {
    const {rows:[user]} = await client.query(`
      INSERT INTO users(organization_id,employment_policy_id,first_name,last_name,email,password_hash,job_role)
      SELECT $1,id,$2,$3,$4,$5,$6::text FROM employment_policies
      WHERE organization_id=$1 AND id=$7 AND is_active RETURNING id`,
      [org,...names(data.name),data.email.trim().toLowerCase(),password,data.role.toUpperCase(),data.policyId])
    if (!user) throw new Error('Missing policy')
    await savePreferences(client,org,user.id,data.preferences || {})
  })
  return {status:true}
}

export async function editEmployee(data) {
  const {organization_id:org} = await currentUser(true)
  const password = data.password ? await passwordHash(data.password) : null
  if (!data.email?.trim() || !data.policyId) throw new Error('Missing details')
  return transaction(async client=>{
    const result = await client.query(`UPDATE users u SET
      first_name=$3,last_name=$4,email=$5,password_hash=coalesce($6,u.password_hash),
      job_role=$7::text,updated_at=now(),employment_policy_id=p.id
      FROM employment_policies p WHERE p.id=$8 AND p.organization_id=u.organization_id AND p.is_active
      AND u.organization_id=$1 AND u.id=$2 AND u.access_role='EMPLOYEE' AND u.is_active`,
      [org,data.id,...names(data.name),data.email.trim().toLowerCase(),password,data.role.toUpperCase(),data.policyId])
    if (!result.rowCount) throw new Error('Employee or policy not found')
    if (data.preferences) await savePreferences(client,org,data.id,data.preferences)
    return {status:true}
  })
}
