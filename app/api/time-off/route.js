import { currentUser } from '@/server/access'
import { respond } from '@/server/respond'
import { upcomingTimeOff, takeTimeOff, cancelTimeOff } from '@/prisma/time-off'
const { Temporal } = require('temporal-polyfill')

export function GET() {
  return respond(async()=>{
    const user=await currentUser()
    const today=Temporal.Now.plainDateISO(user.timezone).toString()
    const rows=await upcomingTimeOff(user.organization_id,user.role==='manager'?null:user.id,today)
    return {today,rows}
  })
}

export function POST(request) {
  return respond(async()=>{
    const user=await currentUser()
    if (user.role!=='employee') throw new Error('Access denied')
    const {date,template}=await request.json()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      Temporal.PlainDate.compare(date,Temporal.Now.plainDateISO(user.timezone))<0) throw new Error('Invalid date')
    return takeTimeOff(user.organization_id,user.id,date,template || null)
  })
}

export function DELETE(request) {
  return respond(async()=>{
    const user=await currentUser()
    if (user.role!=='employee') throw new Error('Access denied')
    return cancelTimeOff(user.organization_id,user.id,request.nextUrl.searchParams.get('id'),Temporal.Now.plainDateISO(user.timezone).toString())
  })
}
