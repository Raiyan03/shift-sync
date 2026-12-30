'use server'

import { currentUser } from '@/server/access'
import { pool, transaction } from '@/prisma/db'
import { staff, templates, preferences, prefSummary, savePreferences } from '@/server/employees'

export async function getEmployeeData() {
  const user = await currentUser(true)
  return staff(user.organization_id)
}

export async function getUserData(id: string) {
  const user = await currentUser()
  if (!id || user.id !== id && user.role !== 'manager') throw new Error('Access denied')
  const org = user.organization_id
  const [employees, rows, list] = await Promise.all([staff(org,id),preferences(org,id),templates(org)])
  if (!employees.length) throw new Error('Employee not found')
  return {...employees[0],status:employees[0].status?'Full Time':'Part Time',
    shiftPref:prefSummary(rows,id,list)}
}

export async function getMyPreferences() {
  const { id, organization_id: org } = await currentUser()
  const [rows, list] = await Promise.all([preferences(org,id),templates(org)])
  return { templates: list, choices: prefSummary(rows,id,list) }
}

export async function updateShiftForUser(choices: Record<string,string>) {
  const user = await currentUser()
  await transaction(client=>savePreferences(client,user.organization_id,user.id,choices))
  return true
}

export async function deleteEmployee(id: string) {
  const user = await currentUser(true)
  const result = await pool.query(`UPDATE users SET is_active=false, updated_at=now()
    WHERE organization_id=$1 AND id=$2 AND access_role='EMPLOYEE' AND is_active`,[user.organization_id,id])
  if (!result.rowCount) throw new Error('Employee not found')
  return {message:'Employee deactivated',status:true}
}
