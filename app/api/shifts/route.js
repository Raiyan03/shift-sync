import { getShiftData, updateShifts } from '@/data/shift'
import { respond } from '@/server/respond'

export function GET() {
  return respond(getShiftData)
}

export function PUT(request) {
  return respond(async()=>updateShifts(await request.json()))
}
