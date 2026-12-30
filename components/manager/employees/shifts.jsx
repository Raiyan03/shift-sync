"use client";
import React, { useEffect, useState } from "react";
import { newConvertTimeStamp } from "@/lib/utilities";
import { getShiftData } from "@/data/shift";


export default function Shifts({ day, setPreference }) {
  const [schedule, setSchedule] = useState();
  const [pref, setPref] = useState();

  const fetchAndLogData = async () => {
    setSchedule(await getShiftData());
  };

  useEffect(() => {
    fetchAndLogData();
  }, []);

  return (
    <select
      name={day}
      value={pref}
      className="bg-transparent border-2 border-primary rounded-xl p-3 text-black mt-3"
      onChange={(e) => {setPreference(e.target.value)}}
      required
    >
      <option value="" disabled selected>
        Select your shift preference
      </option>
      <option value="any">Any Shift</option>

      {schedule? 
        schedule.shifts?.map((value, index) => {
          return <option value={schedule.templateIds[index]}>{newConvertTimeStamp(value)}</option>;
        }): ""}
        <option value="NA">Not Available</option>
    </select>
  );
}
