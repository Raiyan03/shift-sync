import { getEmployeeData } from '@/data/user'
import { createEmployee } from '@/server/employees'
import { respond } from '@/server/respond'

export function GET() {
  return respond(getEmployeeData)
}

export function POST(request) {
  return respond(async () => createEmployee(await request.json()))
}
