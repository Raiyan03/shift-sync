import { currentUser } from '@/server/access'
import { generate, scheduleError } from '@/server/schedules'
import { getShiftDataFromDB } from '@/data/shift'
import { respond } from '@/server/respond'

export function GET() {
  return respond(getShiftDataFromDB)
}

export async function POST() {
  try {
    return Response.json(await generate(await currentUser(true)))
  } catch (error) {
    if (error.message==='Sign in required') return Response.json({message:'Sign in required'},{status:401})
    if (error.message==='Access denied')
      return Response.json({message:'Manager access required'},{status:403})
    return Response.json({message:scheduleError(error)},{status:422})
  }
}
