/**
 * Send an uncached request to a ShiftSync API route using the browser session.
 * @param path Route relative to /api/, including any query string.
 * @param body Optional value to serialize as JSON.
 * @returns The parsed JSON response.
 * @throws The API error message when the response is unsuccessful.
 */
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

/** Append the requested ISO week start, or let the server select the current week. */
function forWeek(path: string, week?: string) {
  return week ? path + '?week=' + encodeURIComponent(week) : path
}

/** Load active daily templates, the current week start and the organization's timezone. */
export const getShifts = () => request('shifts')
/** Get only the signed-in user's published assignments for the selected week. */
export const getMySchedule = (week?: string) => request(forWeek('me/schedule',week))
/** Load the team's effective availability for a week, including time off. */
export const getPreferences = (week?: string) => request(forWeek('preferences',week))
/** List active staff and their employment policies for the manager's organization. */
export const getEmployees = () => request('employees')
/** Create an employee and their initial recurring preferences in one transaction. */
export const addEmployee = (employee: unknown) => request('employees', 'POST', employee)
/** Deactivate the selected employee while retaining their schedule history. */
export const removeEmployee = (employeeId: string) =>
  request('employees/' + encodeURIComponent(employeeId), 'DELETE')

/** Load the latest ready draft, falling back to the published schedule or null. */
export const getSchedule = (week?: string) => request(forWeek('schedule',week))
/** Ask the server to generate a weekly draft. The draft may have unfilled positions. */
export const generateSchedule = (week?: string) => request(forWeek('schedule',week), 'POST')
/** Discard a draft by schedule ID without changing the published schedule. */
export const discardDraft = (scheduleId: string) =>
  request('schedule/' + encodeURIComponent(scheduleId), 'DELETE')
/** Send the edited weekly assignments for validation and publication under the draft ID. */
export const publishDraft = ({id,schedule}: {id:string, schedule:unknown[]}) =>
  request('schedule/' + encodeURIComponent(id) + '/publish', 'POST', {schedule})

/** Replace the full list of active daily shifts and return the saved templates. */
export const saveShifts = (shifts: unknown[]) => request('shifts','PUT',shifts)
/** List active employment policies with weekly limits expressed in minutes. */
export const getPolicies = () => request('policies')
/** Create a policy or update the policy identified by its ID. Limits are in minutes. */
export const savePolicy = (policy: unknown) => request('policies','POST',policy)
/** Update the selected employee's profile and any supplied weekly availability. */
export const editEmployee = (id:string, data:unknown) => request('employees/'+encodeURIComponent(id),'PUT',data)
/** Load the signed-in employee's recurring choices before date-specific overrides. */
export const getMyAvailability = () => request('me/preferences')
/** Save seven choices per supplied template ID, ordered Monday through Sunday. */
export const saveMyAvailability = (choices:unknown) => request('me/preferences','PUT',choices)
/** List upcoming absences for the signed-in employee or, for managers, the whole team. */
export const getTimeOff = () => request('time-off')
/** Block a shift on its start date. Pass an empty template ID to block the whole day. */
export const takeTimeOff = (date:string,template:string) => request('time-off','POST',{date,template})
/** Remove an upcoming absence owned by the signed-in employee. */
export const cancelTimeOff = (id:string) => request('time-off?id='+encodeURIComponent(id),'DELETE')
