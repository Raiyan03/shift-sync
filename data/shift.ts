'use server'

import { currentUser } from '@/server/access'
import { settings, configure, inputs, currentWeek, type ShiftInput } from '@/server/configuration'
import { readSchedule, publish, discard, type Draft } from '@/server/schedules'

export async function getShiftData() {
  const user = await currentUser()
  const config = await settings(user.organization_id)
  return {...config,week:currentWeek(user.timezone,config.weekStart),timezone:user.timezone}
}

export async function updateShifts(shifts: ShiftInput[]) {
  return configure((await currentUser(true)).organization_id, shifts)
}

export async function getScheduleData(week?: string) {
  return (await inputs(await currentUser(true),week)).payload
}

export async function getShiftDataFromDB(week?: string) {
  return readSchedule(await currentUser(true), false,null,week)
}

export async function getShiftDataForTheUser(week?: string) {
  const user = await currentUser()
  const result = await readSchedule(user,true,null,week)
  return result?.schedule.flatMap(day=>day.shifts.map(shift=>({day:day.day,shift}))) ?? []
}

export async function storeShiftToDB(data: Draft) {
  return publish(await currentUser(true), data)
}

export async function deleteScheduleData(id: string) {
  return discard(await currentUser(true), id)
}
