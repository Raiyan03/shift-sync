import { convertTimeStamp } from '@/lib/utilities'

export default function TableData({scheduleData}) {
  return scheduleData.employees.map(employee=>(
    <tr key={employee.id}>
      <td className="p-2">{employee.name}</td>
      {Object.entries(employee.shiftPref).map(([day, pref])=>(
        <td key={day} className="p-2">
          {pref==='NA'?'Unavailable':pref==='any'?'Any shift':convertTimeStamp(scheduleData.shifts[pref])}
        </td>
      ))}
    </tr>
  ))
}
