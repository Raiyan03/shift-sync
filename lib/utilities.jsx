export function filterShifts(scheduleData) {
  const daysOfWeek = 7;
  const employees = {};
  const total_hours = [];

  scheduleData.schedule.forEach((day) => {
    day.shifts.map((shift, index) => {
      if (!employees[shift.id]) {
        employees[shift.id] = new Array(daysOfWeek).fill({
          name: shift.employee, id: shift.id,
          ["shift"]: "Not Working",
          ["requested"]: false,
          ["hours"]: 0,
        });
        // employees[shift.id] = new Array(daysOfWeek).fill("Not Working");
      }
      employees[shift.id][day.day] = {
        name: shift.employee, day: day.day,
        id: shift.id,
        shift: convertTimeStamp(shift.shift),
        requested: shift.requested,
        hours: shift.hours,
      };
    });
  });

  const result = Object.keys(employees).map((employeeName) => {
    return {
      name: employees[employeeName][0].name,
      shifts: employees[employeeName],
      total_hours: employees[employeeName].reduce((sum, shift) => sum + shift.hours, 0),
    };
  });

  return { result };
}

export function convertTimeStamp(data) {
  if (!data) {
    return;
  }
  let [start, end] = [data[0], data[1]];
  const startDate = new Date(parseInt(start, 10));

  let startHours = startDate.getUTCHours();
  let startMin = parseInt("0" + startDate.getUTCMinutes(), 10);

  const period = startHours < 12 ? "AM" : "PM";

  // Adjust the hours for 12-hour format
  startHours = startHours % 12;
  startHours = startHours ? startHours : 12; // If hours is 0, set it to 12

  // Format the hours and minutes to be always two digits
  const startformattedHours = startHours < 10 ? "0" + startHours : startHours;
  const startformattedMinutes = startMin < 10 ? "0" + startMin : startMin;

  const endDate = new Date(parseInt(end, 10));

  let endHours = endDate.getUTCHours();
  let endMins = parseInt("0" + endDate.getUTCMinutes(), 10);

  const period2 = endHours < 12 ? "AM" : "PM";

  // Adjust the hours for 12-hour format
  endHours = endHours % 12;
  endHours = endHours ? endHours : 12; // If hours is 0, set it to 12

  // Format the hours and minutes to be always two digits
  const endformattedHours = endHours < 10 ? "0" + endHours : endHours;
  const endformattedMinutes = endMins < 10 ? "0" + endMins : endMins;

  // Return the formatted time
  return `${startformattedHours}:${startformattedMinutes} ${period} - ${endformattedHours}:${endformattedMinutes} ${period2}`;
}


//Done for api route
export const timeStampConversion = (data) => {
  if (!data) {
    return;
  }
  let [start, end] = [data[0], data[1]];

  const startDate = new Date(parseInt(start, 10));

  let startHours = startDate.getUTCHours();
  let startMin = parseInt("0" + startDate.getUTCMinutes(), 10);

  const period = startHours < 12 ? "AM" : "PM";

  // Adjust the hours for 12-hour format
  startHours = startHours % 12;
  startHours = startHours ? startHours : 12; // If hours is 0, set it to 12

  // Format the hours and minutes to be always two digits
  const startformattedHours = startHours < 10 ? "0" + startHours : startHours;
  const startformattedMinutes = startMin < 10 ? "0" + startMin : startMin;

  const endDate = new Date(parseInt(end, 10));

  let endHours = endDate.getUTCHours();
  let endMins = parseInt("0" + endDate.getUTCMinutes(), 10);

  const period2 = endHours < 12 ? "AM" : "PM";

  // Adjust the hours for 12-hour format
  endHours = endHours % 12;
  endHours = endHours ? endHours : 12; // If hours is 0, set it to 12

  // Format the hours and minutes to be always two digits
  const endformattedHours = endHours < 10 ? "0" + endHours : endHours;
  const endformattedMinutes = endMins < 10 ? "0" + endMins : endMins;

  // Return the formatted time
  return `${startformattedHours}:${startformattedMinutes} ${period} - ${endformattedHours}:${endformattedMinutes} ${period2}`;
};

export const stringToTime = (timeString) => {
  const [startTime, endTime] = timeString.split(' - ');
  let [startHour, startMinute] = startTime.split(':');
  let [endHour, endMinute] = endTime.split(':');

  if (startTime.includes('AM') || startTime.includes('PM')) {
    const startAmPm = startTime.includes('PM')? 'PM' : 'AM';
    startHour = parseInt(startHour) % 12;
    if (startAmPm === 'PM' && startHour!== 12) {
      startHour += 12;
    }
  } else {
    startHour = parseInt(startHour);
  }

  if (endTime.includes('AM') || endTime.includes('PM')) {
    const endAmPm = endTime.includes('PM')? 'PM' : 'AM';
    endHour = parseInt(endHour) % 12;
    if (endAmPm === 'PM' && endHour!== 12) {
      endHour += 12;
    }
  } else {
    endHour = parseInt(endHour);
  }

  const startDate = new Date('2000-01-03T00:00:00Z');
  startDate.setUTCHours(startHour);
  startDate.setUTCMinutes(parseInt(startMinute));
  startDate.setUTCSeconds(0);

  const endDate = new Date('2000-01-03T00:00:00Z');
  endDate.setUTCHours(endHour);
  endDate.setUTCMinutes(parseInt(endMinute));
  endDate.setUTCSeconds(0);

  if(startDate > endDate){
    endDate.setUTCDate(endDate.getUTCDate() +1)
  }

  return [startDate.getTime(), endDate.getTime()];
};

export function newConvertTimeStamp(data) {
  if (!data) {
    return;
  }
  let [start, end] = data.split(",");
  const startDate = new Date(parseInt(start, 10));

  let startHours = startDate.getUTCHours();
  let startMin = parseInt("0" + startDate.getUTCMinutes(), 10);

  const period = startHours < 12 ? "AM" : "PM";

  // Adjust the hours for 12-hour format
  startHours = startHours % 12;
  startHours = startHours ? startHours : 12; // If hours is 0, set it to 12

  // Format the hours and minutes to be always two digits
  const startformattedHours = startHours < 10 ? "0" + startHours : startHours;
  const startformattedMinutes = startMin < 10 ? "0" + startMin : startMin;

  const endDate = new Date(parseInt(end, 10));

  let endHours = endDate.getUTCHours();
  let endMins = parseInt("0" + endDate.getUTCMinutes(), 10);

  const period2 = endHours < 12 ? "AM" : "PM";

  // Adjust the hours for 12-hour format
  endHours = endHours % 12;
  endHours = endHours ? endHours : 12; // If hours is 0, set it to 12

  // Format the hours and minutes to be always two digits
  const endformattedHours = endHours < 10 ? "0" + endHours : endHours;
  const endformattedMinutes = endMins < 10 ? "0" + endMins : endMins;

  // Return the formatted time
  return `${startformattedHours}:${startformattedMinutes} ${period} - ${endformattedHours}:${endformattedMinutes} ${period2}`;
}

export { getEmployeeData, deleteEmployee, updateShiftForUser } from "@/data/user";
export { updateShifts, getScheduleData } from "@/data/shift";
