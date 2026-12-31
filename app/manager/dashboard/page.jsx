"use client"
import WeekPicker from "@/components/week-picker"
import { useState } from "react"
import ScheduleTable from "@/components/manager/dashboard/Schedule-Table"
import ShiftConfig from "@/components/manager/dashboard/shift-config"

export default function Page() {
  const [dirty,setDirty] = useState(false)
  const [revision,setRevision] = useState(0)
  return <div className="space-y-5 text-slate-900">
    <ShiftConfig onDirty={setDirty} onSave={()=>setRevision(v=>v+1)} />
    <WeekPicker>{week=><ScheduleTable key={week+revision} week={week} dirty={dirty} />}</WeekPicker>
  </div>
}
