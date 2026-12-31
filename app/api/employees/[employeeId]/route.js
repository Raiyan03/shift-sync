import { editEmployee } from '@/server/employees'
import { deleteEmployee } from '@/data/user'
import { respond } from '@/server/respond'

export function DELETE(_request, { params }) {
  return respond(() => deleteEmployee(params.employeeId))
}

export function PUT(request,{params}) {
  return respond(async()=>editEmployee({...await request.json(),id:params.employeeId}))
}
