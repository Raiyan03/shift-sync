import EmployeeForm from "@/components/manager/employees/employee-form"

export default function EditEmployee({params}) {
  return <EmployeeForm id={params.id}/>
}
