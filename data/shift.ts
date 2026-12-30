'use server'

import { currentUser } from '@/server/access'
import { settings, configure, inputs } from '@/server/configuration'
import { readSchedule, publish, discard } from '@/server/schedules'

export async function getShiftData(_id?: string) {
  return settings((await currentUser()).organization_id)
}

export async function updateShifts(_id: string, shifts: unknown[]) {
  return configure((await currentUser(true)).organization_id, shifts)
}

export async function getScheduleData(_id?: string) {
  return (await inputs(await currentUser(true))).payload
}

export async function getShiftDataFromDB(_id?: string) {
  return readSchedule(await currentUser(true), false)
}

export async function getShiftDataForTheUser(id: string) {
  const user = await currentUser()
  if (user.id !== id) throw new Error('Access denied')
  const result = await readSchedule(user,true)
  return result?.schedule.flatMap(day=>day.shifts.map(shift=>({day:day.day,shift}))) ?? []
}

export async function storeShiftToDB(_id: string, data: unknown) {
  return publish(await currentUser(true), data)
}

export async function deleteScheduleData(id: string) {
  return discard(await currentUser(true), id)
}
