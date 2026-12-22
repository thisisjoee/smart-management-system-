import { DateTime } from "luxon";
import { Visit, Bill } from "../server/models.js";
import { zone } from "../server/rules.js";
export async function seedHistory(p, day) {
  const base = DateTime.fromISO(day, { zone });
  const doctors = [p.doctor, p.doctor2, p.doctor3];
  const patients = [
    p.patient,
    p.patient2,
    p.patient3,
    p.patient4,
    p.patient5,
    p.patient6,
    p.patient7,
    p.patient8,
  ];
  for (let i = 0; i < 14; i++) {
    const date = base.minus({ days: i });
    const count = [3, 6, 4, 7, 5, 8, 5, 4, 6, 3, 6, 5, 4, 3][i];
    for (let j = 0; j < count; j++) {
      const hour = i === 0 ? 8 + Math.floor(j / 2) : 9 + j;
      const t = date.set({ hour, minute: (j % 2) * 30 });
      const doctor = doctors[(j + i + 1) % 3];
      const v = await Visit.create({
        doctor: doctor.id,
        patient: patients[(j + i + 3) % patients.length].id,
        day: date.toISODate(),
        slot: t.toFormat("yyyy-MM-dd'T'HH:mm"),
        fee: doctor.fee,
        status: "Completed",
      });
      const paid = (i + j) % 4 !== 0;
      await Bill.create({
        appointment: v.id,
        amount: v.fee,
        paid,
        paidAt: paid ? t.plus({ minutes: 30 }).toJSDate() : undefined,
      });
    }
  }
  for (const [i, hour] of [14, 15, 16, 17].entries()) {
    await Visit.create({
      doctor: p.doctor2.id,
      patient: patients[i + 4].id,
      day,
      slot: day + "T" + hour + ":00",
      status: i === 0 ? "Waiting" : "Booked",
      ...(i === 0 ? { ticket: 1 } : {}),
      fee: 450,
    });
  }
}
