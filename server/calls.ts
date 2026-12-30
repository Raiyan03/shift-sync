async function request(path: string, method = 'GET', body?: unknown) {
  const response = await fetch('/api/' + path, {
    method,
    cache: 'no-store',
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.message || 'Request failed')
  return result
}

function forWeek(path: string, week?: string) {
  return week ? path + '?week=' + encodeURIComponent(week) : path
}

export const getShifts = () => request('shifts')
export const getMySchedule = (week?: string) => request(forWeek('me/schedule',week))
export const getPreferences = (week?: string) => request(forWeek('preferences',week))
export const getEmployees = () => request('employees')
export const addEmployee = (employee: unknown) => request('employees', 'POST', employee)
export const removeEmployee = (employeeId: string) =>
  request('employees/' + encodeURIComponent(employeeId), 'DELETE')

export const getSchedule = (week?: string) => request(forWeek('schedule',week))
export const generateSchedule = (week?: string) => request(forWeek('schedule',week), 'POST')
export const discardDraft = (scheduleId: string) =>
  request('schedule/' + encodeURIComponent(scheduleId), 'DELETE')
export const publishDraft = ({id,schedule}: {id:string, schedule:unknown[]}) =>
  request('schedule/' + encodeURIComponent(id) + '/publish', 'POST', {schedule})

export const saveShifts = (shifts: unknown[]) => request('shifts','PUT',shifts)
export const getPolicies = () => request('policies')
export const savePolicy = (policy: unknown) => request('policies','POST',policy)
export const editEmployee = (id:string, data:unknown) => request('employees/'+encodeURIComponent(id),'PUT',data)
export const getMyAvailability = () => request('me/preferences')
export const saveMyAvailability = (choices:unknown) => request('me/preferences','PUT',choices)
export const getTimeOff = () => request('time-off')
export const takeTimeOff = (date:string,template:string) => request('time-off','POST',{date,template})
export const cancelTimeOff = (id:string) => request('time-off?id='+encodeURIComponent(id),'DELETE')
