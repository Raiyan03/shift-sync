"use client"
import { useEffect, useState } from "react"
import { getTimeOff, takeTimeOff, cancelTimeOff } from "@/server/calls"

export default function TimeOff({templates,manager=false}) {
  const [data,setData]=useState()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  async function refresh(action) {
    setBusy(true)
    setError("")
    try {
      if (action) await action()
      setData(await getTimeOff())
    } catch {
      setError(action ? "Could not update time off. Check for an existing entry on that date." : "Could not load time off.")
    } finally { setBusy(false) }
  }
  useEffect(()=>{refresh()},[])
  return <section className="space-y-3 rounded-xl border bg-white p-5 shadow-sm">
    <h2 className="text-lg font-semibold">{manager ? "Upcoming team time off" : "Time off"}</h2>
    <p className="text-sm text-slate-600">Applies immediately to new schedules for shifts starting on that date. Published assignments stay in place.
      {manager ? " Regenerate and republish affected weeks." : " Contact your manager about any published shifts."}</p>
    {!manager && data && <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{
      e.preventDefault()
      const fields=new FormData(e.currentTarget)
      refresh(()=>takeTimeOff(fields.get("date"),fields.get("template")))
    }}>
      <label className="grid gap-1 text-sm">Date<input name="date" required type="date" min={data.today} className="rounded-md border p-2"/></label>
      <label className="grid gap-1 text-sm">Shift<select name="template" className="rounded-md border bg-white p-2">
        <option value="">Whole day</option>
        {templates.map(t=><option key={t.id} value={t.id}>{t.name} · {t.shiftStart} – {t.shiftClose}</option>)}
      </select></label>
      <button disabled={busy} className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50">Add time off</button>
    </form>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {data?.rows.length===0 && <p className="text-sm">No upcoming time off.</p>}
    <ul className="divide-y text-sm">{data?.rows.map(row=><li key={row.id} className="flex flex-wrap gap-4 py-2">
      <time>{row.date}</time>{manager && <strong>{row.employee}</strong>}
      <span>{row.shift || "Whole day"}</span>
      {!manager && <button disabled={busy} className="ml-auto text-red-700" onClick={()=>refresh(()=>cancelTimeOff(row.id))}>Cancel time off</button>}
    </li>)}</ul>
  </section>
}
