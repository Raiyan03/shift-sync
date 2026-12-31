"use client"
import { useEffect, useState } from "react"
import { getPreferences } from "@/server/calls"
import TimeOff from "@/components/time-off"
import WeekPicker from "@/components/week-picker"
import { days } from "@/components/availability-grid"

function TeamGrid({week}) {
  const [data,setData]=useState()
  useEffect(()=>{getPreferences(week).then(setData).catch(()=>setData(null))},[week])
  if (!data) return <p role="status">{data===null ? "Could not load availability." : "Loading availability…"}</p>
  return <section className="overflow-x-auto rounded-xl border bg-white p-4 shadow-sm">
    <h2 className="text-lg font-semibold">Team availability</h2>
    <p className="my-2 text-sm text-slate-600">Available shifts after time off. A star marks a preferred shift. A dash means no confirmed availability.</p>
    <table className="w-full text-left text-sm">
      <thead className="bg-slate-50"><tr>{["Employee",...days].map(day=><th key={day} className="p-3">{day}</th>)}</tr></thead>
      <tbody>{data.employees.map(person=><tr className="border-t" key={person.id}>
        <th className="p-3">{person.name}</th>
        {person.availability.map((row,i)=><td key={i} className="p-2">
          {row.every(v=>v==="UNAVAILABLE") ? "—" : row.map((v,j)=>v!=="UNAVAILABLE" &&
            <div key={j} className={"whitespace-nowrap "+(v==="PREFERRED"?"font-semibold text-emerald-800":"")}>
              {v==="PREFERRED" && "★ "}{data.names[j]}
            </div>)}
        </td>)}
      </tr>)}</tbody>
    </table>
  </section>
}

export default function Table(){
  return <div className="space-y-4">
    <WeekPicker>{week=><TeamGrid key={week} week={week}/>}</WeekPicker>
    <TimeOff manager/>
  </div>
}
