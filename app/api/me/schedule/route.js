import { getShiftDataForTheUser } from '@/data/shift'
import { respond } from '@/server/respond'

export function GET() {
  return respond(getShiftDataForTheUser)
}
