import { convertTimeStamp } from "@/lib/utilities"

export default function ShiftSwapCard({person,day,item,options,locked,onChange}) {
  if (locked) return <span>{item ? item.label+" · "+convertTimeStamp(item.shift) : "Off"}</span>
  const available = person.availability[day]
  const current = item ? options.shifts.findIndex(pair=>pair.join()===item.shift.join()) : -1
  const invalid = item && (current<0 || available[current]==="UNAVAILABLE")
  return <select aria-label={person.name+" day "+(day+1)}
    className={"w-full rounded-md border p-2 "+(invalid ? "bg-red-50" :
      available[current]==="PREFERRED" ? "bg-emerald-50 text-emerald-900" : "bg-white")}
    value={invalid ? "invalid" : current} onChange={e=>onChange(person,day,Number(e.target.value))}>
    {invalid && <option disabled value="invalid">Review assignment</option>}
    <option value={-1}>{available.every(v=>v==="UNAVAILABLE") ? "Unavailable" : "Off"}</option>
    {options.shifts.map((pair,i)=>available[i]!=="UNAVAILABLE" &&
      <option key={i} value={i}>{options.names[i]} · {convertTimeStamp(pair)}{available[i]==="PREFERRED" ? " ★" : ""}</option>)}
  </select>
}
