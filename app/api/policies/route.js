import { currentUser } from '@/server/access'
import { respond } from '@/server/respond'
import { policies, savePolicy } from '@/prisma/accounts'

export function GET() {
  return respond(async()=>{
    const user = await currentUser(true)
    return policies(user.organization_id)
  })
}

export function POST(request) {
  return respond(async()=>{
    const user = await currentUser(true)
    const {id,name,minimum,maximum} = await request.json()
    if (!name?.trim() || name.trim().length>100 || ![minimum,maximum].every(Number.isInteger)
      || minimum<0 || maximum<minimum || maximum>10080) throw new Error('Invalid weekly limits')
    return savePolicy(user.organization_id,{id,name:name.trim(),minimum,maximum})
  })
}
