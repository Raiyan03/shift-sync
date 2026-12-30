"use client"
export const days=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]
const labels={"":"Unconfirmed",AVAILABLE:"Available",PREFERRED:"Preferred",UNAVAILABLE:"Unavailable"}
const colors={AVAILABLE:"bg-blue-50 text-blue-950",PREFERRED:"bg-emerald-50 text-emerald-900",UNAVAILABLE:"bg-rose-50 text-rose-900"}

export default function AvailabilityGrid({templates,choices,onChange}) {
  function set(id,index,value) {
    const row=[...(choices[id] || days.map(()=>""))]
    if (index===null) row.fill(value)
    else row[index]=value
    onChange({...choices,[id]:row})
  }
  return <div className="min-w-0 space-y-2">
    <h2 className="text-lg font-semibold">Weekly availability</h2>
    <p className="text-sm text-slate-600">Only available and preferred shifts can be assigned. Time off overrides this pattern.</p>
    {!templates.length ? <p>No daily shifts configured yet.</p> :
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50"><tr><th className="p-3">Shift</th>
          {days.map(day=><th className="p-2" key={day}>{day}</th>)}</tr></thead>
        <tbody>{templates.map(t=><tr className="border-t" key={t.id}>
          <th className="min-w-40 p-3">{t.name}
            <div className="whitespace-nowrap font-normal">{t.shiftStart} – {t.shiftClose}</div>
            <select aria-label={t.name+" all week"} value="" onChange={e=>set(t.id,null,e.target.value)} className="mt-2 rounded border bg-white p-1 font-normal">
              <option value="" disabled>Set all days</option>
              {Object.keys(colors).map(v=><option key={v} value={v}>{labels[v]}</option>)}
            </select>
          </th>
          {days.map((day,i)=>{
            const value=choices[t.id]?.[i] || ""
            return <td className="p-1" key={day}>
              <select className={"w-full rounded-md border p-2 "+(colors[value] || "bg-white text-slate-600")}
                aria-label={day+" "+t.name} value={value} onChange={e=>set(t.id,i,e.target.value)}>
                {Object.entries(labels).map(([v,label])=><option value={v} key={v}>{label}</option>)}
              </select>
            </td>
          })}
        </tr>)}</tbody>
      </table>
    </div>}
  </div>
}
