import { deleteEmployee } from '@/data/user'
import { respond } from '@/server/respond'

export function DELETE(_request, { params }) {
  return respond(() => deleteEmployee(params.employeeId))
}
