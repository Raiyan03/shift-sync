import { deleteScheduleData } from '@/data/shift'
import { respond } from '@/server/respond'

export async function POST(request, { params }) {
  return respond(async () => {
    return deleteScheduleData(params.collectionId)
  })
}
