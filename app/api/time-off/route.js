import { currentUser } from '@/server/access'
import { respond } from '@/server/respond'
import { pool, transaction } from '@/prisma/db'
const { Temporal } = require('temporal-polyfill')

export function GET() {
  return respond(async()=>{
    const user=await currentUser()
    const today=Temporal.Now.plainDateISO(user.timezone).toString()
    const {rows}=await pool.query(`SELECT a.id,a.exception_date::text AS date,
      u.first_name||' '||u.last_name AS employee,t.name AS shift
      FROM availability_exceptions a JOIN users u ON a.user_id=u.id
      LEFT JOIN shift_templates t ON t.id=a.shift_template_id
      WHERE a.organization_id=$1 AND ($2::uuid IS NULL OR a.user_id=$2) AND u.is_active
      AND a.preference_type='UNAVAILABLE' AND a.exception_date >= $3::date
      AND (a.shift_template_id IS NULL OR t.is_active)
      ORDER BY a.exception_date,employee`,[user.organization_id,user.role==='manager'?null:user.id,today])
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
    return transaction(async client=>{
      const args=[user.organization_id,user.id,date,template || null]
      await client.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[user.organization_id])
      const {rows}=await client.query(`INSERT INTO availability_exceptions
        (organization_id,user_id,exception_date,shift_template_id,preference_type)
        SELECT $1,$2,$3,$4,'UNAVAILABLE'
        WHERE ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM shift_templates WHERE id=$4 AND organization_id=$1 AND is_active))
        AND NOT EXISTS (SELECT 1 FROM availability_exceptions WHERE user_id=$2 AND exception_date=$3
          AND ($4 IS NULL OR shift_template_id IS NULL OR shift_template_id=$4)) RETURNING id`,args)
      if (!rows.length) throw new Error('Invalid or duplicate time off')
      return rows[0]
    })
  })
}

export function DELETE(request) {
  return respond(async()=>{
    const user=await currentUser()
    if (user.role!=='employee') throw new Error('Access denied')
    const result=await pool.query(`DELETE FROM availability_exceptions WHERE organization_id=$1 AND user_id=$2
      AND id=$3 AND preference_type='UNAVAILABLE' AND exception_date>=$4::date`,
      [user.organization_id,user.id,request.nextUrl.searchParams.get('id'),Temporal.Now.plainDateISO(user.timezone).toString()])
    if (!result.rowCount) throw new Error('Time off not found')
    return {status:true}
  })
}
