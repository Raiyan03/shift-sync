import { getScheduleData } from '@/data/shift'
import { respond } from '@/server/respond'

export function GET(request) {
  return respond(()=>getScheduleData(request.nextUrl.searchParams.get('week')))
}
