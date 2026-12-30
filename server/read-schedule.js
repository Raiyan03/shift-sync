import 'server-only'
import { pool } from '@/prisma/db'
import { settings, clockPair, selectedWeek } from './configuration'

export async function readSchedule(user,personal,id=null,requested=null) {
  const org = user.organization_id
  const week = selectedWeek(user.timezone,(await settings(org)).weekStart,requested)
  const {rows:[selected]} = await pool.query(`SELECT id,status FROM schedules s
    WHERE organization_id=$1 AND week_start_date=$2 AND ($3::uuid IS NULL OR id=$3)
      AND (status='PUBLISHED' OR (NOT $4 AND status='DRAFT' AND EXISTS
        (SELECT 1 FROM schedule_runs WHERE schedule_id=s.id AND status IN ('FEASIBLE','OPTIMAL'))))
    ORDER BY (status='DRAFT') DESC, version DESC LIMIT 1`,[org,week,id,personal])
  if (!selected) return null
  const {rows} = await pool.query(`SELECT a.user_id AS id, u.first_name || ' ' || u.last_name AS employee,
    t.name AS label, a.preference_matched AS requested, a.work_date-$2::date AS day,
    to_char(t.starts_at AT TIME ZONE s.timezone,'HH24:MI') AS begin_time,
    to_char(t.ends_at AT TIME ZONE s.timezone,'HH24:MI') AS end_time,
    extract(epoch FROM t.ends_at-t.starts_at)::float8/3600 AS hours
    FROM shift_assignments a JOIN users u ON u.id=a.user_id
    JOIN schedule_shifts t ON t.id=a.schedule_shift_id JOIN schedules s ON s.id=a.schedule_id
    WHERE a.schedule_id=$1 AND a.organization_id=$3 AND ($4::uuid IS NULL OR a.user_id=$4)
    ORDER BY a.work_date,t.starts_at`,[selected.id,week,org,personal?user.id:null])
  const schedule = Array.from({length:7},(_,day)=>({day,shifts:[]}))
  const totals = Object.create(null)
  for (const {day,begin_time,end_time,...item} of rows) {
    schedule[day].shifts.push({...item,shift:clockPair(begin_time,end_time)})
    totals[item.employee]=(totals[item.employee]||0)+item.hours
  }
  return {week,id:selected.id,status:selected.status,schedule,total_hours_per_employee:totals}
}
