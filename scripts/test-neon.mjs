// Production-build smoke test. Only a synthetic tenant is created and removed.
// Pass the development branch ID explicitly. Add --live to use local FastAPI.
import pg from 'pg'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'

const expected = process.argv[2]
const live = process.argv.includes('--live')
if (!expected?.startsWith('br-')) throw new Error('Specify the Neon development branch ID')
const url = new URL(process.env.DATABASE_URL)
url.searchParams.set('sslmode','verify-full')
const client = new pg.Client({connectionString:url.href})
const tag = 'smoke-'+randomUUID()
const email = tag+'@example.invalid'
const password = randomUUID()
let server, solver, verified=false
let step='branch check'
const check = message=>{step=message;console.log(message)}
const cookies = new Map()
let origin
async function request(path, options={}) {
  const cookie = Array.from(cookies,([k,v])=>k+'='+v).join('; ')
  const r = await fetch(origin+path,{redirect:'manual',...options,headers:{origin,cookie,...options.headers}})
  for (const line of r.headers.getSetCookie()) {
    const [key,...parts]=line.split(';')[0].split('=')
    cookies.set(key,parts.join('='))
  }
  return r
}
async function form(path,fields) {
  const html = await (await request(path)).text()
  const name = html.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1]
  assert.ok(name)
  const body = new FormData()
  body.set(name,'')
  for (const [k,v] of Object.entries(fields)) body.set(k,v)
  const result=await request(path,{method:'POST',body})
  assert.ok([303,307].includes(result.status))
  assert.ok(!result.headers.get('location')?.includes('error='))
}
async function api(path,body) {
  const r=await request('/api/'+path,body?{method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json'}}:{})
  if (!r.ok) console.log('Failed route',path.split('/')[0])
  assert.equal(r.status,200)
  return r.json()
}
try {
  await client.connect()
  const {rows:[meta]}=await client.query("SELECT current_setting('neon.branch_id',true) AS branch")
  assert.equal(meta.branch,expected)
  verified=true
  let schedulerUrl = process.env.SCHEDULER_URL || 'http://127.0.0.1:8000'
  if (live) {
    check('Local FastAPI endpoint')
    assert.ok(['127.0.0.1','localhost'].includes(new URL(schedulerUrl).hostname))
    const response = await fetch(new URL('/openapi.json',schedulerUrl),{redirect:'error'})
    assert.ok((await response.json()).paths?.['/undistributed-schedule']?.post)
  } else {
    solver=createServer(async(req,res)=>{
      let input=''
      for await (const part of req) input+=part
      const data=JSON.parse(input)
      const schedule=Array.from({length:7},(_,i)=>({day:i,shifts:[{id:data.employees[i%2].id,shift:data.shifts[0]}]}))
      res.end(JSON.stringify({schedule,objective_value:1,statistics:{}}))
    })
    solver.listen(0,'127.0.0.1')
    await once(solver,'listening')
    schedulerUrl='http://127.0.0.1:'+solver.address().port
  }
  const portServer=createServer().listen(0,'127.0.0.1')
  await once(portServer,'listening')
  const port=portServer.address().port
  portServer.close()
  origin='http://127.0.0.1:'+port
  server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{
    windowsHide:true,stdio:['ignore','ignore','pipe'],
    env:{...process.env,SHIFTSYNC_TEST:'1',AUTH_URL:origin,AUTH_TRUST_HOST:'true',SCHEDULER_URL:schedulerUrl}
  })
  server.stderr.on('data',chunk=>{
    const dbError=String(chunk).match(/Database operation failed (\w+) (\w+)/)
    if (dbError && dbError[1]!=='Error') console.log('database error',dbError[1],dbError[2])
    const codes=String(chunk).match(/\b(?:ERR_[A-Z_]+|[A-Z_]+\.[A-Z_]+|[0-9]{2}[A-Z0-9]{3}|TypeError|ReferenceError|CredentialsSignin|CallbackRouteError)\b/g)
    if (codes) console.log('server diagnostics',codes.slice(0,3))
  })
  check('Anonymous access denied')
  for(let i=0;i<60;i++){
    try{await request('/auth/login');break}catch{await new Promise(resolve=>setTimeout(resolve,250))}
  }
  assert.equal((await request('/api/employees')).status,401)
  check('Manager registration')
  await form('/auth/register',{email,password,team:tag,fname:'Smoke',lname:'Manager',timezone:'UTC'})
  const {rows:[user]}=await client.query('SELECT id,organization_id FROM users WHERE email=$1',[email])
  assert.ok(user)
  const org=user.organization_id
  check('Login through Prisma and NextAuth')
  await form('/auth/login',{email,password})
  const session=await api('auth/session')
  assert.equal(session.user?.id,user.id)
  assert.equal(session.user.role,'manager')
  check('Shift settings and employee writes')
  await client.query('INSERT INTO scheduling_configs(organization_id,weekly_budget_minutes) VALUES($1,0)',[org])
  await client.query("INSERT INTO shift_templates(organization_id,name,start_time,end_time) VALUES($1,'Morning','08:00','12:00')",[org])
  const shift=await api('shifts')
  assert.ok(!('hour_bank' in shift || 'flex_hours' in shift))
  for (const name of ['Anna','Ben']) {
    const preferences=Object.fromEntries(['mon','tue','wed','thu','fri','sat','sun'].map(day=>[day,'any']))
    await api('employees',{email:name+email,name,password,status:false,role:'employee',preferences})
  }
  const employees=await api('employees')
  assert.equal(employees.length,2)
  assert.equal((await api('preferences')).employees.length,2)
  if (live) {
    check('Partial draft with two employees, two daily shifts and a 40-hour maximum')
    await client.query("UPDATE employment_policies SET min_weekly_minutes=1800,max_weekly_minutes=2400 WHERE organization_id=$1",[org])
    await client.query("UPDATE shift_templates SET start_time='08:08',end_time='20:00' WHERE organization_id=$1",[org])
    await client.query("INSERT INTO shift_templates(organization_id,name,start_time,end_time) VALUES($1,'Short','08:09','14:09')",[org])
    await client.query(`INSERT INTO shift_preferences(organization_id,user_id,day_of_week,shift_template_id,preference_type)
      SELECT p.organization_id,p.user_id,p.day_of_week,t.id,p.preference_type FROM shift_preferences p
      JOIN shift_templates t ON t.organization_id=p.organization_id AND t.name='Short' WHERE p.organization_id=$1`,[org])
    const partial=await api('schedule',{})
    const assigned=partial.schedule.flatMap(day=>day.shifts)
    console.log('Filled',assigned.length,'of 14')
    // Ten would require one worker to take five short shifts plus a long one.
    assert.equal(assigned.length,9)
    assert.ok(Object.values(partial.total_hours_per_employee).every(h=>h<=40))
    assert.equal((await api('schedule')).id,partial.id)
    assert.equal((await request('/api/schedule/'+partial.id+'/publish',{method:'POST',body:JSON.stringify({schedule:partial.schedule}),headers:{'Content-Type':'application/json'}})).status,400)
    assert.equal((await request('/api/schedule/'+partial.id,{method:'DELETE'})).status,200)
    await client.query("UPDATE shift_templates SET is_active=false WHERE organization_id=$1 AND name='Short'",[org])
    await client.query("UPDATE shift_templates SET start_time='08:00',end_time='12:00' WHERE organization_id=$1 AND name='Morning'",[org])
    await client.query("UPDATE employment_policies SET min_weekly_minutes=840,max_weekly_minutes=1200 WHERE organization_id=$1",[org])
  }
  check(live ? 'Generate, publish and reload via FastAPI' : 'Generate, publish and reload via local solver fixture')
  const draft=await api('schedule',{})
  assert.equal(draft.status,'DRAFT')
  assert.equal(draft.schedule.length,7)
  assert.ok(draft.schedule.every(day=>day.shifts.length===1 && day.shifts[0].hours===4))
  if (live) {
    const {rows:[run]}=await client.query(
      'SELECT solver_statistics FROM schedule_runs WHERE organization_id=$1 AND schedule_id=$2',[org,draft.id])
    for (const key of ['branches','conflicts','wall_time']) assert.ok(Number.isFinite(run.solver_statistics[key]))
    console.log('Verified solver statistics and seven four-hour shifts')
  }
  await api('schedule/'+draft.id+'/publish',{schedule:draft.schedule})
  assert.equal((await api('schedule')).status,'PUBLISHED')
  check('Employee authentication and permissions')
  cookies.clear()
  await form('/auth/login',{email:'Anna'+email,password})
  const employee=await api('auth/session')
  assert.equal(employee.user.role,'employee')
  for (const path of ['employees','preferences','schedule']) {
    assert.equal((await request('/api/'+path)).status,403)
  }
  assert.equal((await request('/api/schedule',{method:'POST'})).status,403)
  assert.equal((await request('/api/employees/'+employees[0].id,{method:'DELETE'})).status,403)
  assert.equal((await request('/api/getUserPreferences/'+user.id)).status,404)
  assert.equal((await request('/api/me/schedule/'+user.id)).status,404)
  // Either employee may receive the fourth shift in a tied optimum.
  const assigned=draft.schedule.filter(day=>day.shifts[0].id===employee.user.id)
  assert.ok([3,4].includes(assigned.length))
  assert.deepEqual((await api('me/schedule')).map(item=>item.day),assigned.map(day=>day.day))
  check('Manager can deactivate the selected employee')
  cookies.clear()
  await form('/auth/login',{email,password})
  assert.equal((await request('/api/employees/'+employee.user.id,{method:'DELETE'})).status,200)
  assert.equal((await api('employees')).length,1)
  console.log('PASS')
} catch (error) {
  process.exitCode=1
  console.error('Failed:',step,error.code || error.name,typeof error.actual==='number'?error.actual:'')
} finally {
  server?.kill()
  solver?.close()
  if (verified) {
    try {
      const {rows:[org]}=await client.query('SELECT id FROM organizations WHERE name=$1',[tag])
      if (org) {
        await client.query('BEGIN')
        for (const table of ['shift_assignments','schedule_runs','schedule_shifts','schedules','shift_preferences','shift_templates','scheduling_configs','users','employment_policies'])
          await client.query('DELETE FROM '+table+' WHERE organization_id=$1',[org.id])
        await client.query('DELETE FROM organizations WHERE id=$1 AND name=$2',[org.id,tag])
        await client.query('COMMIT')
        console.log('Removed temporary tenant')
      }
    } catch {
      console.error('Fixture cleanup failed')
      process.exitCode=1
    }
  }
  await client.end()
}
