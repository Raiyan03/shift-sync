import 'server-only'
import { isUniqueViolation } from '@/prisma/db'

/**
 * Run an API operation and return its result as private, uncached JSON.
 * Map missing sessions to 401, denied access to 403, and unique conflicts to 409.
 * Other failures return 400 without exposing database details.
 * @param {() => Promise<unknown>} operation Work to perform inside the error boundary.
 */
export async function respond(operation) {
  try {
    return Response.json(await operation(),{ headers:{'Cache-Control':'private, no-store'} })
  } catch (error) {
    if (process.env.SHIFTSYNC_TEST === '1') console.error('Database operation failed',error.code || error.name, error.position)
    const status = error.message==='Sign in required'?401:error.message==='Access denied'?403:isUniqueViolation(error)?409:400
    return Response.json({message:'Request could not be completed'},{status})
  }
}
