"use client"
import { useEffect, useState } from "react"
import { saveShifts, getShifts } from "@/server/calls"

const empty = {name:"",staff:1,shiftStart:"",shiftClose:""}
const minutes = value => Number(value.slice(0,2))*60 + Number(value.slice(3))
function duration({shiftStart,shiftClose}) {
  if (!shiftStart || !shiftClose) return 0
  return (minutes(shiftClose)-minutes(shiftStart)+1440)%1440
}

export default function ShiftConfig({onDirty,onSave}) {
  const [shifts,setShifts] = useState([])
  const [saved,setSaved] = useState([])
  const [busy,setBusy] = useState(true)
  const [error,setError] = useState("")
  useEffect(()=>{
    getShifts().then(data=>{
      setSaved(data.templates)
      setShifts(data.templates.length ? data.templates : [empty])
    }).catch(()=>setError("Could not load daily shifts. Refresh to retry.")).finally(()=>setBusy(false))
  },[])

  function change(next) {
    setShifts(next)
    setError("")
    onDirty(true)
  }
  async function save(event) {
    event.preventDefault()
    if (shifts.some(s=>!duration(s))) return setError("Choose different start and end times.")
    if (new Set(shifts.map(s=>s.shiftStart+s.shiftClose)).size !== shifts.length)
      return setError("Each shift needs a unique time range.")
    const names=shifts.map(s=>s.name.trim().toLowerCase())
    if (names.includes("") || new Set(names).size!==names.length)
      return setError("Give each shift a unique name.")
    setBusy(true)
    try {
      const updated=await saveShifts(shifts)
      setShifts(updated)
      setSaved(updated)
      onDirty(false)
      onSave()
    } catch {
      setError("Could not save shifts. Check the times and try again.")
    } finally { setBusy(false) }
  }
  const total = shifts.reduce((sum,s)=>sum+duration(s)*(s.staff || 1)*7,0)
  return <form onSubmit={save} className="rounded-xl border bg-white p-5 shadow-sm">
    <div className="flex flex-wrap justify-between gap-2">
      <h2 className="text-xl font-semibold">Daily shifts</h2>
      <span className="text-sm font-medium text-slate-600">{Math.floor(total/60)}h {total%60}m per week</span>
    </div>
    <p className="mt-1 text-sm text-slate-600">Each shift repeats Monday through Sunday. Changing a shift’s hours requires fresh availability. Renaming a shift or changing headcount keeps existing preferences.</p>
    <fieldset disabled={busy} className="mt-4 space-y-3">
      {shifts.map((s,i)=><div key={i} className="flex flex-wrap items-end gap-4 rounded-lg bg-slate-50 p-3 text-sm">
        <label className="grid flex-1 gap-1 font-medium">Shift name
          <input required maxLength={100} value={s.name} placeholder="Night" className="min-w-32 rounded-md border p-2"
            onChange={e=>change(shifts.map((row,k)=>i===k ? {...row,name:e.target.value} : row))}/>
        </label>
        <label className="grid gap-1 font-medium">Staff needed
          <input required min="1" type="number" value={s.staff} className="w-24 rounded-md border p-2"
            onChange={e=>change(shifts.map((row,k)=>i===k ? {...row,staff:e.target.value===""?"":Number(e.target.value)} : row))}/>
        </label>
        {["shiftStart","shiftClose"].map((field,j)=><label key={field} className="grid gap-1 font-medium">
          {j ? "End" : "Start"}
          <input type="time" required value={s[field]} className="rounded-md border bg-white p-2"
            onChange={e=>change(shifts.map((row,k)=>i===k ? {...row,[field]:e.target.value} : row))} />
        </label>)}
        <span className="py-2 text-slate-600">{Math.floor(duration(s)/60)}h {duration(s)%60}m
          {s.shiftClose && s.shiftClose<s.shiftStart && " · Next day"}</span>
        {shifts.length>1 && <button type="button" className="ml-auto p-2 text-red-700"
          onClick={()=>change(shifts.filter((_,k)=>i!==k))}>Remove</button>}
      </div>)}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="rounded-md border px-3 py-2" onClick={()=>change([...shifts,empty])}>+ Add shift</button>
        <button disabled={saved===shifts || !shifts.length} className="ml-auto rounded-md bg-black px-4 py-2 text-white disabled:opacity-50">
          {busy ? "Please wait…" : saved===shifts ? "Saved" : "Save shifts"}
        </button>
      </div>
    </fieldset>
    {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
  </form>
}
