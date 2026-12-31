'use server'

import { currentUser } from '@/server/access'
import { db } from '@/prisma/db'
import { deactivateEmployee } from '@/prisma/accounts'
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
  return {...employees[0],
    shiftPref:prefSummary(rows,id,list)}
}

export async function getMyPreferences() {
  const { id, organization_id: org } = await currentUser()
  const [rows, list] = await Promise.all([preferences(org,id),templates(org)])
  return { templates: list, choices: prefSummary(rows,id,list) }
}

export async function updateShiftForUser(choices: Record<string,string[]>) {
  const user = await currentUser()
  await db.transaction(client=>savePreferences(client,user.organization_id,user.id,choices))
  return true
}

export async function deleteEmployee(id: string) {
  const user = await currentUser(true)
  await deactivateEmployee(user.organization_id,id)
  return {message:'Employee deactivated',status:true}
}
