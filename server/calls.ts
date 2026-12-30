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

export const getShifts = () => request('shifts')
export const getMySchedule = () => request('me/schedule')
export const getPreferences = () => request('preferences')
export const getEmployees = () => request('employees')
export const addEmployee = (employee: unknown) => request('employees', 'POST', employee)
export const removeEmployee = (employeeId: string) =>
  request('employees/' + encodeURIComponent(employeeId), 'DELETE')

export const getSchedule = () => request('schedule')
export const generateSchedule = () => request('schedule', 'POST')
export const discardDraft = (scheduleId: string) =>
  request('schedule/' + encodeURIComponent(scheduleId), 'DELETE')
export const publishDraft = ({id,schedule}: {id:string, schedule:unknown[]}) =>
  request('schedule/' + encodeURIComponent(id) + '/publish', 'POST', {schedule})
