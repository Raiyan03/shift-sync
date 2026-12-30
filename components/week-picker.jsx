"use client"
import { useEffect, useState } from "react"
import { getShifts } from "@/server/calls"

export function addDays(iso,n) {
  const date=new Date(iso+"T00:00:00Z")
  date.setUTCDate(date.getUTCDate()+n)
  return date.toISOString().slice(0,10)
}

export default function WeekPicker({children}) {
  const [week,setWeek]=useState("")
  const [settings,setSettings]=useState()
  useEffect(()=>{
    getShifts().then(config=>{
      setSettings(config)
      setWeek(config.week)
    }).catch(()=>setSettings(null))
  },[])
  if (!settings) return <p role="status">{settings===null ? "Could not load the schedule calendar." : "Loading calendar…"}</p>
  if (!week) return null
  const choose=value=>{
    if (!value || value<settings.week) return
    setWeek(addDays(value,-((new Date(value+"T00:00:00Z").getUTCDay()+6)%7)))
  }
  return <>
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-white p-4 text-sm shadow-sm">
      <div className="mr-auto">
        <h2 className="text-lg font-semibold">{week} – {addDays(week,6)}</h2>
        <p className="text-slate-600">Monday to Sunday · {settings.timezone}</p>
      </div>
      <button type="button" disabled={week===settings.week} className="rounded-md border px-3 py-2 disabled:opacity-40"
        onClick={()=>setWeek(addDays(week,-7))}>Previous</button>
      <label className="flex items-center gap-2">Jump to
        <input className="rounded-md border p-2" type="date" min={settings.week} value={week}
          onChange={e=>choose(e.target.value)}/>
      </label>
      <button type="button" className="rounded-md border px-3 py-2" onClick={()=>setWeek(addDays(week,7))}>Next week</button>
      {week!==settings.week && <button className="underline" type="button" onClick={()=>setWeek(settings.week)}>This week</button>}
    </div>
    {children(week)}
  </>
}
