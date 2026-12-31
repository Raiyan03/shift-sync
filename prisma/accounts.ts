import 'server-only'
import { db } from './db'

export async function activeAccount(id: string) {
  const user = await db.orm.public.users.where({id,is_active:true})
    .select('id','organization_id','email','first_name','last_name','access_role')
    .include('organization',org=>org.select('timezone','is_active')).first()
  if (!user?.organization?.is_active) return null
  return {id:user.id, organization_id:user.organization_id, email:user.email,
    name:[user.first_name,user.last_name].join(' ').trim(), role:user.access_role.toLowerCase(),
    timezone:user.organization.timezone}
}

type Registration = { team:string; zone:string; email:string; first:string; last:string; passwordHash:string }

export async function registerOrganization({team,zone,email,first,last,passwordHash}:Registration) {
  await db.transaction(async tx=>{
    const models = tx.orm.public
    const org = await models.organizations.select('id').create({name:team,timezone:zone})
    await models.employment_policies.createAndCount([
      {organization_id:org.id,name:'Full-time',min_weekly_minutes:1800,max_weekly_minutes:2400},
      {organization_id:org.id,name:'Part-time',min_weekly_minutes:720,max_weekly_minutes:1200}
    ])
    await models.users.select('id').create({organization_id:org.id,first_name:first,last_name:last,
      email,password_hash:passwordHash,access_role:'MANAGER'})
  })
}

export async function deactivateEmployee(organization_id:string,id:string) {
  const employee = await db.orm.public.users.where({organization_id,id,access_role:'EMPLOYEE',is_active:true})
    .select('id').updateFirst({is_active:false})
  if (!employee) throw new Error('Employee not found')
}

export async function policies(organization_id:string) {
  const rows = await db.orm.public.employment_policies.where({organization_id,is_active:true})
    .select('id','name','min_weekly_minutes','max_weekly_minutes').orderBy(p=>p.name.asc()).all()
  return rows.map(p=>({id:p.id,name:p.name,minimum:p.min_weekly_minutes,maximum:p.max_weekly_minutes}))
}

type Policy = {id?:string; name:string; minimum:number; maximum:number}

export async function savePolicy(organization_id:string,{id,name,minimum,maximum}:Policy) {
  const model = db.orm.public.employment_policies
  const values = {name,min_weekly_minutes:minimum,max_weekly_minutes:maximum}
  const policy = id
    ? await model.where({organization_id,id,is_active:true}).select('id').updateFirst(values)
    : await model.select('id').create({organization_id,...values})
  if (!policy) throw new Error('Policy not found')
  return policy
}
