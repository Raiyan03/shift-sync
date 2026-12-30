export default function DayCard({day, preferences, shiftList, handlePreferenceChange}) {
  return (
    <label className="m-3 p-3 rounded shadow">
      <span className="block font-bold mb-3 capitalize">{day}</span>
      <select className="border p-2" value={preferences?.[day] || ''}
        onChange={event => handlePreferenceChange(day,event.target.value)}>
        <option disabled value="">Unconfirmed</option>
        {shiftList.map(t=><option key={t.id} value={t.id}>{t.shiftStart} – {t.shiftClose}</option>)}
        <option value="any">Any shift</option>
        <option value="NA">Unavailable</option>
      </select>
    </label>
  )
}
