import { currentUser } from '@/server/access'
import { generate, scheduleError } from '@/server/schedules'

export async function POST() {
  try {
    return Response.json(await generate(await currentUser(true)))
  } catch (error) {
    if (['Sign in required','Access denied'].includes(error.message))
      return Response.json({message:'Manager access required'},{status:403})
    return Response.json({message:scheduleError(error)},{status:422})
  }
}
