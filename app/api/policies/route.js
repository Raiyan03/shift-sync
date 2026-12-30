import { currentUser } from '@/server/access'
import { respond } from '@/server/respond'
import { pool } from '@/prisma/db'

export function GET() {
  return respond(async()=>{
    const user = await currentUser(true)
    const {rows} = await pool.query(`SELECT id,name,min_weekly_minutes AS minimum,max_weekly_minutes AS maximum
      FROM employment_policies WHERE organization_id=$1 AND is_active ORDER BY name`,[user.organization_id])
    return rows
  })
}

export function POST(request) {
  return respond(async()=>{
    const user = await currentUser(true)
    const {id,name,minimum,maximum} = await request.json()
    if (!name?.trim() || name.trim().length>100 || ![minimum,maximum].every(Number.isInteger)
      || minimum<0 || maximum<minimum || maximum>10080) throw new Error('Invalid weekly limits')
    const args=[user.organization_id,name.trim(),minimum,maximum]
    const result=id
      ? await pool.query(`UPDATE employment_policies SET name=$2,min_weekly_minutes=$3,
          max_weekly_minutes=$4,updated_at=now() WHERE organization_id=$1 AND id=$5 AND is_active RETURNING id`,[...args,id])
      : await pool.query(`INSERT INTO employment_policies(organization_id,name,min_weekly_minutes,max_weekly_minutes)
          VALUES($1,$2,$3,$4) RETURNING id`,args)
    if (!result.rowCount) throw new Error('Policy not found')
    return result.rows[0]
  })
}
