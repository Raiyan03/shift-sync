import React, { useState } from "react";
import { generateSchedule } from "@/server/calls";
import { filterShifts } from "@/app/lib/utilities";
import Table from "./table";

const Schedule = ({ schedule, setSchedule, hourDetail, setHourDetail }) => {
  // const [schedule, setSchedule] = useState();

  const fetchAndLogData = async () => {

    const scheduleData = await generateSchedule();
    setHourDetail(scheduleData);
    const filteredSchedule = filterShifts(scheduleData);
    setSchedule(filteredSchedule);



  };

  return (
    <div className="flex w-3/4 h-auto m-auto items-center justify-center p-2 mt-2">
      {schedule && (
        <div>
          <table className="w-full table-fixed bg-bgSoft">
            <thead>
              <tr className="border-2 border-solid">
                <td className="p-2 w-2/12 border-x-2">Name</td>
                <td className="p-2 w-2/12 border-x-2">Monday</td>
                <td className="p-2 w-2/12 border-x-2">Tuesday</td>
                <td className="p-2 w-2/12 border-x-2">Wednesday</td>
                <td className="p-2 w-2/12 border-x-2">Thursday</td>
                <td className="p-2 w-2/12 border-x-2">Friday</td>
                <td className="p-2 w-2/12 border-x-2">Saturday</td>
                <td className="p-2 w-2/12 border-x-2">Sunday</td>
                <td className="p-2 w-2/12 border-x-2">Total Hours</td>
              </tr>
            </thead>
            <tbody>
              <Table scheduleData={schedule} />
            </tbody>
          </table>
          </div>
      )}

      {!schedule && (
        <button
          className="flex bg-green-500 p-3 rounded-md"
          onClick={fetchAndLogData}
        >
          Generate
        </button>
      )}
    </div>
  );
};

export default Schedule;
