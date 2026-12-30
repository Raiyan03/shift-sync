"use client";
import { useState, useEffect } from "react";
import Policies from "@/components/manager/employees/policies";
import Evaluation from "@/components/manager/evaluation/evaluation";
import UserTable from "@/components/manager/employees/employees";
import { getEmployees } from "@/server/calls";

export default function Employees() {
    const [employeeData, setEmployeeData] = useState();
    const [loading, setLoading] = useState(true);

    const fetchData = async () => {
      setLoading(true);
      const employees = await getEmployees();
      const data = {
        employees,
      };
      setEmployeeData(data);
      setLoading(false);
    };
  
    useEffect(() => {
      fetchData();
    }, []);
    
    return (
        <div className="flex flex-col gap-3">
            <Policies onChange={fetchData}/>
            <UserTable employeeData={employeeData} setEmployeeData={setEmployeeData} Loading={loading} fetch={fetchData} />
            <div className="flex flex-col bg-secondary shadow-md border rounded-md p-4">
                <h1 className="text-xl font-bold mb-4">Evaluation</h1>
                <Evaluation />
            </div>
        </div>
    );
}
