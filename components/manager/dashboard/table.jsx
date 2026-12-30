import ShiftSwapCard from "./shiftSwapCard"
import { convertTimeStamp } from "@/lib/utilities"

const days = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]

export function coverage(data,options) {
  const gaps = []
  let excess = false
  for (const {day,shifts} of data.schedule) {
    options.shifts.forEach((pair,i)=>{
      const count = shifts.filter(item=>item.shift.join()===pair.join()).length
      const missing = options.required[i]-count
      if (missing>0) gaps.push(days[day]+" · "+options.names[i]+" · "+convertTimeStamp(pair)+(missing>1 ? " × "+missing : ""))
      if (missing<0) excess = true
    })
  }
  return {gaps,excess}
}

export default function Table({data,options,onChange,locked}) {
  const people = [...options.employees]
  for (const item of data.schedule.flatMap(d=>d.shifts)) {
    if (!people.some(p=>p.id===item.id))
      people.push({id:item.id,name:item.employee,availability:days.map(()=>options.shifts.map(()=>"UNAVAILABLE"))})
  }
  return <div className="overflow-x-auto">
    <table className="w-full whitespace-nowrap text-left text-sm">
      <thead className="bg-slate-50 text-slate-600"><tr>
        {["Employee",...days,"Hours"].map(day=><th key={day} className="p-3">{day}</th>)}
      </tr></thead>
      <tbody>{people.map(person=>{
        const items = data.schedule.map(d=>d.shifts.find(item=>item.id===person.id))
        const minutes = Math.round(items.reduce((n,item)=>n+(item?.hours || 0),0)*60)
        return <tr key={person.id} className="border-t">
          <th className="p-3">{person.name}</th>
          {items.map((item,day)=><td key={day} className="p-2">
            <ShiftSwapCard {...{person,item,day,options,locked,onChange}} />
          </td>)}
          <td className={minutes>person.maximum ? "p-3 text-red-700" : "p-3"}>
            {Math.floor(minutes/60)}h {minutes%60}m{!locked && person.maximum!=null && " / "+person.maximum/60+"h"}
          </td>
        </tr>
      })}</tbody>
    </table>
  </div>
}
