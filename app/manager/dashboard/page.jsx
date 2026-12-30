"use client"
import { useEffect, useState } from "react"
import { getUser } from "@/action/actions"
import ScheduleTable from "@/components/manager/dashboard/Schedule-Table"
import ShiftConfig from "@/components/manager/dashboard/shift-config"
import Loader from "@/components/loader"

export default function Page() {
  const [id,setId] = useState()
  const [dirty,setDirty] = useState(false)
  const [revision,setRevision] = useState(0)
  useEffect(()=>{ getUser().then(user=>setId(user?.id)).catch(()=>setId(null)) },[])
  if (id === undefined) return <Loader />
  if (!id) return <p role="alert">Sign in again to manage shifts.</p>
  return <div className="space-y-5 text-slate-900">
    <ShiftConfig id={id} onDirty={setDirty} onSave={()=>setRevision(v=>v+1)} />
    <ScheduleTable key={revision} id={id} dirty={dirty} />
  </div>
}
