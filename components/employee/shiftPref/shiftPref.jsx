"use client"
import { useEffect, useState } from "react"
import AvailabilityGrid from "@/components/availability-grid"
import TimeOff from "@/components/time-off"
import { getMyAvailability, saveMyAvailability } from "@/server/calls"

export default function EmployeePreferences() {
  const [data,setData]=useState()
  const [message,setMessage]=useState("")
  const [saving,setSaving]=useState(false)
  useEffect(()=>{
    getMyAvailability().then(setData).catch(()=>setMessage("Could not load availability."))
  },[])
  async function save(){
    setSaving(true)
    try {
      await saveMyAvailability(data.choices)
      setMessage("Weekly availability saved.")
    } catch { setMessage("Unable to save. Refresh to check for shift changes.") }
    finally { setSaving(false) }
  }
  if (!data) return <p role="status">{message || "Loading availability…"}</p>
  return <>
    <section className="min-w-0 space-y-4 rounded-xl border bg-white p-5 shadow-sm">
      <AvailabilityGrid {...data} onChange={choices=>{setData({...data,choices});setMessage("")}} />
      <button disabled={saving || !data.templates.length} className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50" onClick={save}>
        {saving ? "Saving…" : "Save availability"}
      </button>
      <p role="status">{message}</p>
    </section>
    <TimeOff templates={data.templates}/>
  </>
}
