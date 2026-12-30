import { getScheduleData } from '@/data/shift'
import { respond } from '@/server/respond'

export function GET() {
  return respond(getScheduleData)
}
