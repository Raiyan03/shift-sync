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
async function api(path,body,method="POST") {
  const r=await request('/api/'+path,body?{method,body:JSON.stringify(body),headers:{'Content-Type':'application/json'}}:{})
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
  check('Named shifts, staffing levels and custom employment policies')
  const [morning,evening]=await api('shifts',[
    {name:'Morning',shiftStart:'08:00',shiftClose:'12:00',staff:2},
    {name:'Evening',shiftStart:'16:00',shiftClose:'20:00',staff:1}
  ],'PUT')
  const policy=await api('policies',{name:'Casual',minimum:720,maximum:1200})
  const full=(await api('policies')).find(p=>p.name==='Full-time')
  await api('policies',{id:policy.id,name:'Relief',minimum:720,maximum:1200})
  const shift=await api('shifts')
  assert.equal(shift.templates[0].staff,2)
  assert.ok(!('hour_bank' in shift || 'flex_hours' in shift))
  const preferences={[morning.id]:Array(7).fill('AVAILABLE'),[evening.id]:Array(7).fill('UNAVAILABLE')}
  for (const name of ['Anna','Ben']) {
    await api('employees',{email:name+email,name,password,policyId:policy.id,role:'employee',preferences})
  }
  const employees=await api('employees')
  assert.equal(employees.length,2)
  assert.equal(employees[0].policy,'Relief')
  await api('employees/'+employees[0].id,{...employees[0],policyId:full.id,preferences},'PUT')
  assert.equal((await api('employees'))[0].policyId,full.id)
  await api('employees/'+employees[0].id,{...employees[0],preferences},'PUT')
  check('Duplicate policy conflict and employee transaction rollback')
  const json = (body,method='POST')=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  assert.equal((await request('/api/policies',json({name:'Relief',minimum:600,maximum:900}))).status,409)
  const invalidEdit = {...employees[0],name:'Rollback',preferences:{[morning.id]:['INVALID']}}
  assert.equal((await request('/api/employees/'+employees[0].id,json(invalidEdit,'PUT'))).status,400)
  assert.deepEqual(await api('employees'),employees)
  async function replaceShifts(list) {
    const configured = await api('shifts',list,'PUT')
    const availability = Object.fromEntries(configured.map(t=>[t.id,Array(7).fill('AVAILABLE')]))
    for (const employee of employees) await api('employees/'+employee.id,{...employee,preferences:availability},'PUT')
  }
  const future=new Date(shift.week)
  future.setUTCDate(future.getUTCDate()+7)
  const week=future.toISOString().slice(0,10)
  check('Independent availability, full-day and single-shift time off')
  cookies.clear()
  await form('/auth/login',{email:'Anna'+email,password})
  assert.equal((await request('/api/policies')).status,403)
  assert.equal((await request('/api/shifts',{method:'PUT',body:'[]'})).status,403)
  const self=await api('me/preferences')
  assert.deepEqual(self.choices,preferences)
  preferences[morning.id][0]='PREFERRED'
  await api('me/preferences',preferences,'PUT')
  assert.deepEqual((await api('me/preferences')).choices,preferences)
  const single=await api('time-off',{date:week,template:morning.id})
  assert.equal((await api('time-off')).rows.length,1)
  assert.equal((await request('/api/time-off?id='+single.id,{method:'DELETE'})).status,200)
  const absence=await api('time-off',{date:week})
  cookies.clear()
  await form('/auth/login',{email,password})
  assert.equal((await api('time-off')).rows[0].id,absence.id)
  assert.deepEqual((await api('preferences?week='+week)).employees[0].availability[0],['UNAVAILABLE','UNAVAILABLE'])
  assert.deepEqual((await api('preferences')).employees[0].availability[0],['PREFERRED','UNAVAILABLE'])
  const [saved]=await api('shifts',[{...morning,name:'Early',staff:1}],'PUT')
  assert.equal(saved.id,morning.id)
  assert.equal((await api('preferences')).employees[0].availability[0][0],'PREFERRED')
  if (live) {
    check('Partial draft with two employees, two daily shifts and a 40-hour maximum')
    await api('policies',{id:policy.id,name:'Relief',minimum:1800,maximum:2400})
    await replaceShifts([{name:'Morning',shiftStart:'08:08',shiftClose:'20:00',staff:1},
      {name:'Short',shiftStart:'08:09',shiftClose:'14:09',staff:1}])
    const partial=await api('schedule',{})
    const assigned=partial.schedule.flatMap(day=>day.shifts)
    console.log('Filled',assigned.length,'of 14')
    // Ten would require one worker to take five short shifts plus a long one.
    assert.equal(assigned.length,9)
    assert.ok(Object.values(partial.total_hours_per_employee).every(h=>h<=40))
    assert.equal((await api('schedule')).id,partial.id)
    assert.equal((await request('/api/schedule/'+partial.id+'/publish',{method:'POST',body:JSON.stringify({schedule:partial.schedule}),headers:{'Content-Type':'application/json'}})).status,400)
    assert.equal((await request('/api/schedule/'+partial.id,{method:'DELETE'})).status,200)
    await replaceShifts([{name:'Morning',shiftStart:'08:00',shiftClose:'12:00',staff:1}])
    await api('policies',{id:policy.id,name:'Relief',minimum:840,maximum:1200})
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
  if(live){
    check('Future generation, stale draft protection and publication')
    const next=await api('schedule?week='+week,{})
    assert.equal(next.week,week)
    assert.equal(next.schedule[0].shifts[0].id,employees[1].id)
    const [current]=(await api('shifts')).templates
    await api('shifts',[{...current,staff:2}],'PUT')
    assert.equal((await request('/api/schedule/'+next.id+'/publish',{method:'POST',body:JSON.stringify({schedule:next.schedule})})).status,400)
    await api('shifts',[current],'PUT')
    await api('schedule/'+next.id+'/publish',{schedule:next.schedule})
    assert.equal((await api('schedule?week='+week)).status,'PUBLISHED')
    assert.equal((await api('schedule')).id,draft.id)
    check('Two staff per shift, overnight boundaries and failed publication rollback')
    const later = days=>new Date(Date.parse(week)+86400000*days).toISOString().slice(0,10)
    await replaceShifts([{name:'Night',shiftStart:'23:00',shiftClose:'01:00',staff:2}])
    const night=await api('schedule?week='+later(7),{})
    assert.ok(night.schedule.every(day=>day.shifts.length===2 && day.shifts.every(s=>s.hours===2)))
    await api('schedule/'+night.id+'/publish',{schedule:night.schedule})
    await replaceShifts([{name:'Night',shiftStart:'00:00',shiftClose:'02:00',staff:2}])
    const conflict=await api('schedule?week='+later(14),{})
    assert.equal((await request('/api/schedule/'+conflict.id+'/publish',json({schedule:conflict.schedule}))).status,400)
    assert.deepEqual(await api('schedule?week='+later(14)),conflict)
    assert.equal((await api('schedule?week='+later(7))).status,'PUBLISHED')
  }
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
  if(live) assert.ok((await api('me/schedule?week='+week)).every(x=>x.day!==0))
  check('Manager can deactivate the selected employee')
  cookies.clear()
  await form('/auth/login',{email,password})
  assert.equal((await request('/api/employees/'+employee.user.id,{method:'DELETE'})).status,200)
  assert.equal((await api('employees')).length,1)
  console.log('PASS')
} catch (error) {
  process.exitCode=1
  console.error('Failed:',step,error.stack?.match(/test-neon.mjs:(\d+)/)?.[1],error.code || error.name,typeof error.actual==='number'?error.actual:'')
} finally {
  server?.kill()
  solver?.close()
  if (verified) {
    try {
      const {rows:[org]}=await client.query('SELECT id FROM organizations WHERE name=$1',[tag])
      if (org) {
        await client.query('BEGIN')
        for (const table of ['shift_assignments','schedule_runs','schedule_shifts','schedules','availability_exceptions','shift_preferences','shift_templates','scheduling_configs','users','employment_policies'])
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
