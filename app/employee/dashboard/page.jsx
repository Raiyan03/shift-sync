"use client"
import { useEffect, useState } from "react"
import { getMySchedule } from "@/server/calls"
import ShiftTable from "@/components/employee/shiftPref/shif-table"
import ShiftPref from "@/components/employee/shiftPref/shiftPref"

export default function Page() {
  const [schedule, setSchedule] = useState()
  useEffect(() => {
    getMySchedule().then(setSchedule).catch(() => setSchedule(null))
  }, [])

  return (
    <div className="flex min-h-screen flex-col gap-3">
      {schedule === null && <p role="alert">Could not load your schedule. Refresh to retry.</p>}
      {schedule && <ShiftTable schedule={schedule} />}
      <ShiftPref />
    </div>
  )
}
