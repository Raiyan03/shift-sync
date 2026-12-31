import { getMyPreferences, updateShiftForUser } from '@/data/user'
import { respond } from '@/server/respond'

export function GET() {
  return respond(getMyPreferences)
}

export function PUT(request) {
  return respond(async()=>updateShiftForUser(await request.json()))
}
