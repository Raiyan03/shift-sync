"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import Table, { coverage } from "./table"
import { deleteGeneratedScheduleFromDB, getStoredScheduleDataFromDB,
  getUserPreferencesForTheBackend, storeGeneratedScheduleToDB } from "@/server/calls"

const primary = "rounded-md bg-black px-4 py-2 text-white disabled:opacity-40"

export default function ScheduleTable({id,dirty}) {
  const [data,setData] = useState(null)
  const [options,setOptions] = useState(null)
  const [busy,setBusy] = useState("Loading")
  const [error,setError] = useState("")
  const [edited,setEdited] = useState(false)

  async function load() {
    const [current,prefs] = await Promise.all([getStoredScheduleDataFromDB(id),getUserPreferencesForTheBackend(id)])
    setOptions(prefs)
    setData(current)
    setEdited(false)
  }
  async function run(label,action) {
    setError("")
    setBusy(label)
    try { await action() }
    catch (e) { setError(e.message) }
    finally { setBusy("") }
  }
  useEffect(()=>{run("Loading",load)},[id])

  async function generate() {
    const response = await fetch("/api/schedule",{method:"POST"})
    const result = await response.json()
    if (!response.ok) throw new Error(result.message)
    setOptions(await getUserPreferencesForTheBackend(id))
    setData(result)
    setEdited(false)
  }
  async function publish() {
    try { await storeGeneratedScheduleToDB(id,data) }
    catch { throw new Error("Publication failed. Check availability, weekly maximums and overlapping shifts, then regenerate if needed.") }
    await load()
  }
  function change(person,day,index) {
    const schedule = data.schedule.slice()
    const shifts = schedule[day].shifts.filter(item=>item.id!==person.id)
    if (index>=0) {
      const shift = options.shifts[index]
      shifts.push({id:person.id,employee:person.name,shift,hours:(shift[1]-shift[0])/3600000})
    }
    schedule[day] = {day,shifts}
    setData({...data,schedule})
    setEdited(true)
    setError("")
  }

  const draft = data?.status==="DRAFT"
  const {gaps,excess} = draft ? coverage(data,options) : {gaps:[],excess:false}
  return <section className="space-y-4 rounded-xl border bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">This week {data && <span className="ml-2 rounded-full bg-slate-100 px-3 py-1 text-sm">{draft ? "Draft" : "Published"}</span>}</h2>
      <button className={primary} disabled={!!busy || dirty} onClick={()=>run("Generating",generate)}>
        {busy ? busy+"…" : data ? "Regenerate" : "Generate draft"}
      </button>
    </div>
    {dirty && <p role="status">Save your daily shifts before generating or publishing.</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    {!data && !busy && <p className="text-sm text-slate-600">Generate a draft using confirmed availability. You can review openings before publishing.</p>}
    {draft && (gaps.length || excess) ? <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
      {gaps.length>0 && <>
        <strong>Open shifts</strong>
        <ul className="my-2 grid gap-1 lg:grid-cols-2">{gaps.map(gap=><li key={gap}>{gap}</li>)}</ul>
        Fill each opening or adjust staffing and regenerate before publishing.
      </>}
      {excess && <p>Remove extra assignments from overstaffed shifts.</p>}
    </div> : null}
    {data && <Table data={data} options={options} locked={!draft || !!busy} onChange={change} />}
    {draft && <p className="text-sm text-slate-600">Green marks preferred shifts. Weekly minimums are targets. Maximums still apply.
      {edited && " Manual edits are saved on publication. Regenerating or changing daily shifts replaces them."}</p>}
    <div className="flex flex-wrap items-center gap-4">
      <Link href="/manager/availability" className="mr-auto text-sm underline">View availability</Link>
      {draft && <>
        <button disabled={!!busy} onClick={()=>run("Discarding",async()=>{
          await deleteGeneratedScheduleFromDB(data.id)
          await load()
        })}>Discard draft</button>
        <button disabled={!!busy || dirty || gaps.length>0 || excess} className={primary}
          onClick={()=>run("Publishing",publish)}>Publish</button>
      </>}
    </div>
  </section>
}
