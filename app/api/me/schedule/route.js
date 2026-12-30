import { getShiftDataForTheUser } from '@/data/shift'
import { respond } from '@/server/respond'

export function GET(request) {
  return respond(()=>getShiftDataForTheUser(request.nextUrl.searchParams.get('week')))
}
