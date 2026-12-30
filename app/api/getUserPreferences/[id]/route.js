import { getScheduleData } from '@/data/shift'
import { respond } from '@/server/respond'

export async function GET(request, { params }) {
  return respond(async () => {
    return getScheduleData(params.id)
  })
}
