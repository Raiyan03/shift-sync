import { storeShiftToDB } from '@/data/shift'
import { respond } from '@/server/respond'

export function POST(request, { params }) {
  return respond(async () => {
    const { schedule } = await request.json()
    return storeShiftToDB({ id: params.scheduleId, schedule })
  })
}
