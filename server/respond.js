import 'server-only'

export async function respond(operation) {
  try {
    return Response.json(await operation(),{ headers:{'Cache-Control':'private, no-store'} })
  } catch (error) {
    if (process.env.SHIFTSYNC_TEST === '1') console.error('Database operation failed',error.code || error.name, error.position)
    const status = error.message==='Sign in required'?401:error.message==='Access denied'?403:error.code==='23505'?409:400
    return Response.json({message:'Request could not be completed'},{status})
  }
}
