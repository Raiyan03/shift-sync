'use server'

import { currentUser } from '@/server/access'
import { settings, configure, inputs } from '@/server/configuration'
import { readSchedule, publish, discard } from '@/server/schedules'

export async function getShiftData() {
  return settings((await currentUser()).organization_id)
}

export async function updateShifts(shifts: unknown[]) {
  return configure((await currentUser(true)).organization_id, shifts)
}

export async function getScheduleData() {
  return (await inputs(await currentUser(true))).payload
}

export async function getShiftDataFromDB() {
  return readSchedule(await currentUser(true), false)
}

export async function getShiftDataForTheUser() {
  const user = await currentUser()
  const result = await readSchedule(user,true)
  return result?.schedule.flatMap(day=>day.shifts.map(shift=>({day:day.day,shift}))) ?? []
}

export async function storeShiftToDB(data: unknown) {
  return publish(await currentUser(true), data)
}

export async function deleteScheduleData(id: string) {
  return discard(await currentUser(true), id)
}
