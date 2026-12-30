"use client"
import { useEffect,useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { getUserData } from "@/data/user"
import { getShifts,getPolicies,addEmployee,editEmployee } from "@/server/calls"
import AvailabilityGrid from "@/components/availability-grid"

const input="rounded-md border bg-white p-2"
export default function EmployeeForm({id}) {
  const router=useRouter()
  const [options,setOptions]=useState()
  const [choices,setChoices]=useState({})
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  useEffect(()=>{
    Promise.all([getShifts(),getPolicies(),id ? getUserData(id) : {}]).then(([config,policies,employee])=>{
      setChoices(employee.shiftPref || {})
      setOptions({templates:config.templates,policies,employee})
    }).catch(()=>setError("Could not load employee details. Refresh to retry."))
  },[id])
  async function submit(event) {
    event.preventDefault()
    const data=Object.fromEntries(new FormData(event.currentTarget))
    data.preferences=choices
    setBusy(true)
    try {
      if (id) await editEmployee(id,data)
      else await addEmployee(data)
      router.push("/manager/employees")
    } catch {
      setError("Could not save. Check the email, password, policy and shift availability.")
      setBusy(false)
    }
  }
  if (!options) return <p role="status">{error || "Loading employee form…"}</p>
  const {employee,templates,policies}=options
  return <form onSubmit={submit} className="min-w-0 space-y-6 rounded-xl border bg-white p-5 shadow-sm">
    <h1 className="text-xl font-semibold">{id ? "Edit employee" : "Add employee"}</h1>
    <div className="grid gap-4 text-sm md:grid-cols-2">
      <label className="grid gap-1">Name<input className={input} name="name" defaultValue={employee.name} required/></label>
      <label className="grid gap-1">Email<input className={input} type="email" name="email" defaultValue={employee.email} required/></label>
      <label className="grid gap-1">Employment policy
        <select className={input} name="policyId" defaultValue={employee.policyId || ""} required>
          <option value="" disabled>Choose a policy</option>
          {policies.map(p=><option value={p.id} key={p.id}>{p.name} · {p.minimum/60}–{p.maximum/60} h/week</option>)}
        </select>
      </label>
      <label className="grid gap-1">Job role
        <select className={input} name="role" defaultValue={employee.role || "employee"}>
          <option value="employee">Employee</option><option value="supervisor">Supervisor</option>
        </select>
      </label>
      <label className="grid gap-1">{id ? "New password (optional)" : "Password"}
        <input className={input} type="password" name="password" minLength={6} required={!id} autoComplete="new-password"/>
      </label>
    </div>
    <AvailabilityGrid templates={templates} choices={choices} onChange={setChoices}/>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="flex items-center gap-4">
      <button disabled={busy} className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50">
        {busy ? "Saving…" : id ? "Save employee" : "Add employee"}
      </button>
      <Link href="/manager/employees">Cancel</Link>
    </div>
  </form>
}
