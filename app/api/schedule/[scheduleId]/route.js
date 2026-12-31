import { deleteScheduleData } from '@/data/shift'
import { respond } from '@/server/respond'

export function DELETE(_request, { params }) {
  return respond(() => deleteScheduleData(params.scheduleId))
}
