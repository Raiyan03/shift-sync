import { storeShiftToDB } from '@/data/shift'
import { respond } from '@/server/respond'

export async function POST(request) {
  return respond(async () => {
    const body = await request.json()
    return storeShiftToDB(null, body.data ?? body)
  })
}
