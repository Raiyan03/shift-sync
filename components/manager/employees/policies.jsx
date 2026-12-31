"use client"
import { useEffect,useState } from "react"
import { getPolicies,savePolicy } from "@/server/calls"

function PolicyRow({policy={},onSaved}) {
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState("")
  async function submit(event) {
    event.preventDefault()
    const form=event.currentTarget
    const values=new FormData(form)
    const minimum=Math.round(Number(values.get("min"))*60)
    const maximum=Math.round(Number(values.get("max"))*60)
    if (minimum>maximum) return setError("Minimum cannot exceed maximum.")
    setSaving(true)
    setError("")
    try {
      await savePolicy({id:policy.id,name:values.get("name"),minimum,maximum})
      if (!policy.id) form.reset()
      await onSaved()
    } catch { setError("Could not save. Check for a duplicate name or invalid hours.") }
    finally { setSaving(false) }
  }
  return <form onSubmit={submit} className="flex flex-wrap items-end gap-3 border-t py-3 text-sm">
    <label className="grid flex-1 gap-1">Policy name
      <input className="rounded-md border p-2" name="name" required maxLength={100} defaultValue={policy.name} placeholder="Casual"/>
    </label>
    {["min","max"].map(key=><label className="grid gap-1" key={key}>{key==="min"?"Min hours":"Max hours"}
      <input className="w-24 rounded-md border p-2" type="number" min="0" max="168" step="0.01" name={key} required
        defaultValue={policy.id?Number((policy[key+"imum"]/60).toFixed(2)):""}/>
    </label>)}
    <button disabled={saving} className="rounded-md bg-black px-4 py-2 text-white disabled:opacity-50">
      {saving?"Saving…":policy.id?"Save":"Add policy"}
    </button>
    {error && <p role="alert" className="w-full text-red-700">{error}</p>}
  </form>
}

export default function Policies({onChange}) {
  const [list,setList]=useState([])
  const [message,setMessage]=useState("")
  useEffect(()=>{getPolicies().then(setList).catch(()=>setMessage("Could not load policies."))},[])
  async function refresh(){
    setList(await getPolicies())
    setMessage("Policy saved.")
    await onChange()
  }
  return <details className="rounded-xl border bg-white p-5 shadow-sm">
    <summary className="cursor-pointer text-lg font-semibold">Employment policies</summary>
    <p className="my-3 text-sm text-slate-600">Weekly minimums are targets. Maximums are enforced for everyone on the policy. Hours are rounded to the nearest minute.</p>
    {list.map(p=><PolicyRow key={p.id} policy={p} onSaved={refresh}/>)}
    <PolicyRow onSaved={refresh}/>
    <p role="status" className="text-sm">{message}</p>
  </details>
}
