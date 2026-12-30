import { getShiftData } from '@/data/shift'
import { respond } from '@/server/respond'

export async function GET(request, { params }) {
  return respond(async () => {
    return getShiftData(params.id)
  })
}
