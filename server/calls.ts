export async function getShiftDataFromDB(id: string){
    const response = await fetch(`/api/getShiftData/${id}`)
    if (!response.ok) throw new Error("Request failed")
    const data = await response.json()
    return data
}
export async function getShiftDataForTheUserFromDB(id: string){
    const response = await fetch(`/api/getShiftDataForTheUser/${id}`)
    if (!response.ok) throw new Error("Request failed")
    const data = await response.json()
    return data
}

export async function getUserPreferencesForTheBackend(id: string){
    const response = await fetch(`/api/getUserPreferences/${id}`)
    if (!response.ok) throw new Error("Request failed")
    const data = await response.json()
    return data
}
export async function getEmployeesDataFromDB(collectionId: string){
    const response = await fetch(`/api/getEmployeesData/${collectionId}`)
    if (!response.ok) throw new Error("Request failed")
    const data = await response.json()
    return data
}

export async function deleteGeneratedScheduleFromDB(collectionId: string){
    const response = await fetch(`/api/deleteScheduleData/${collectionId}`, {method:"POST"})
    if (!response.ok) throw new Error("Request failed")
    const data = await response.json()
    return data
}

export async function setEmployeeDataForTheDB(collectionId: string, userData: any){
    const response = await fetch(`/api/setEmployeeData`, {
        method: "POST",
        body: JSON.stringify({
            collId: collectionId,
            data: userData
        }),
        headers: {
            "Content-type": "application/json",
        }
    })
    if (!response.ok) throw new Error("Could not save changes")
    return response.json()
}

export async function deleteEmployeeFromDB(collectionId: string, userId: string){
    const response = await fetch(`/api/deleteEmployee`, {
        method: "POST",
        body: JSON.stringify({
            collId: collectionId,
            userId: userId,
        }),
        headers: {
            "Content-type": "application/json",
        }
    })
    if (!response.ok) throw new Error("Could not remove employee")
}

export async function storeGeneratedScheduleToDB(userId: string, scheduleData: any){
    const response = await fetch(`/api/setGeneratedScheduleDataToDB`, {
        method: "POST",
        body: JSON.stringify({
            userId: userId,
            data: scheduleData
        }),
        headers: {
            "Content-type": "application/json",
        }
    })
    if (!response.ok) throw new Error("Could not save changes")
    return response.json()
}

export async function getStoredScheduleDataFromDB(collectionId: string){
    const response = await fetch(`/api/getStoredScheduleFromDB/${collectionId}`)
    if (!response.ok) throw new Error("Request failed")
    const data = await response.json()
    return data
}