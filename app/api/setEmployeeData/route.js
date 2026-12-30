import { createEmployee } from '@/server/employees'
import { respond } from '@/server/respond'

export async function POST(request) {
  return respond(async () => {
    const body = await request.json()
    return createEmployee(body.data)
  })
}
