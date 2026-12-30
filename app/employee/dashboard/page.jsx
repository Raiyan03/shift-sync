"use client"
import { useEffect, useState } from "react"
import { getMySchedule } from "@/server/calls"
import WeekPicker from "@/components/week-picker"
import ShiftTable from "@/components/employee/shiftPref/shif-table"
import ShiftPref from "@/components/employee/shiftPref/shiftPref"

function Week({week}) {
  const [schedule,setSchedule] = useState()
  useEffect(()=>{getMySchedule(week).then(setSchedule).catch(()=>setSchedule(null))},[week])
  if (!schedule) return <p role="status">{schedule===null?"Could not load schedule.":"Loading schedule…"}</p>
  return schedule.length ? <ShiftTable schedule={schedule}/> : <p>No published shifts for this week.</p>
}

export default function Page() {
  return <div className="min-w-0 space-y-4">
    <WeekPicker>{week=><Week key={week} week={week}/>}</WeekPicker>
    <ShiftPref />
  </div>
}
