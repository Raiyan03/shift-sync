import { deleteEmployee } from '@/data/user'
import { respond } from '@/server/respond'

export async function POST(request) {
  return respond(async () => {
    const body = await request.json()
    return deleteEmployee(null, body.userId)
  })
}
