import 'server-only'
import { db, lockOrganization } from './db'

export async function upcomingTimeOff(organization_id:string, employee:string|null, today:string) {
  const query = db.orm.public.availability_exceptions.where({organization_id,preference_type:'UNAVAILABLE'})
    .where(a=>a.exception_date.gte(today))
  const rows = await (employee===null ? query : query.where({user_id:employee}))
    .select('id','exception_date','shift_template_id')
    .include('employee',u=>u.select('first_name','last_name','is_active'))
    .include('template',t=>t.select('name','is_active')).all()
  return rows.flatMap(r=>r.employee?.is_active && (!r.shift_template_id || r.template?.is_active) ? [{id:r.id,date:r.exception_date,employee:[r.employee.first_name,r.employee.last_name].join(' ').trim(),
      shift:r.template?.name ?? null}] : [])
    .sort((a,b)=>a.date.localeCompare(b.date) || a.employee.localeCompare(b.employee))
}

export async function takeTimeOff(organization_id:string,user_id:string,exception_date:string,template:string|null) {
  return db.transaction(async tx=>{
    await lockOrganization(tx,organization_id)
    const {shift_templates,availability_exceptions} = tx.orm.public
    if (template) await shift_templates.where({organization_id,id:template,is_active:true}).select('id').firstOrThrow()
    const day = {organization_id,user_id,exception_date}
    const existing = await availability_exceptions.where(day).select('shift_template_id').all()
    if (existing.some(r=>!template || !r.shift_template_id || r.shift_template_id===template))
      throw new Error('Invalid or duplicate time off')
    return availability_exceptions.select('id').create({...day,shift_template_id:template,preference_type:'UNAVAILABLE'})
  })
}

export async function cancelTimeOff(organization_id:string,user_id:string,id:string,today:string) {
  const removed = await db.orm.public.availability_exceptions
    .where({organization_id,user_id,id,preference_type:'UNAVAILABLE'})
    .where(a=>a.exception_date.gte(today)).select('id').deleteFirst()
  if (!removed) throw new Error('Time off not found')
  return {status:true}
}
