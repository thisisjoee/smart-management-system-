import { DateTime } from "luxon";
import { clock, Doctor, Patient, Visit } from "./models.js";

export const zone = "Africa/Cairo";
export const check = (ok, message = "Access denied", status = 403) => {
  if (!ok) throw Object.assign(new Error(message), { publicStatus: status });
};
export const valid = (ok, msg = "Check form values") => check(ok, msg, 400);
export const isDay = (day) =>
  typeof day === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  DateTime.fromISO(day, { zone }).isValid;
export const canSchedule = (d, s, now = clock()) => {
  if (
    typeof s !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:(00|30)$/.test(s) ||
    s <= now
  )
    return false;
  const time = DateTime.fromISO(s, { zone });
  return (
    time.isValid &&
    time.toFormat("yyyy-MM-dd'T'HH:mm") === s &&
    time.getPossibleOffsets().length === 1 &&
    d.days.includes(String(time.weekday % 7)) &&
    time.hour >= d.start &&
    time.hour < d.end
  );
};
export async function available(d, day, patient, period = "any") {
  valid(isDay(day), "Please provide a valid date.");
  const resources = [{ doctor: d.id }];
  if (patient) resources.push({ patient });
  const busy = new Set(
    await Visit.find({ day, reserved: true, $or: resources }).distinct("slot"),
  );
  const slots = [],
    now = clock();
  for (let i = d.start * 2; i < d.end * 2; i++) {
    const h = Math.floor(i / 2);
    if (
      (period === "morning" && h >= 12) ||
      (period === "afternoon" && (h < 12 || h >= 18)) ||
      (period === "evening" && h < 18)
    )
      continue;
    const s = day + "T" + String(h).padStart(2, "0") + (i % 2 ? ":30" : ":00");
    if (canSchedule(d, s, now) && !busy.has(s)) slots.push(s);
  }
  return slots;
}
// All manual and assistant reservations use this transaction-bound service.
async function assign(v, slot) {
  const d = await Doctor.findByIdAndUpdate(v.doctor, {
    $inc: { __v: 1 },
  }).orFail();
  await Patient.findByIdAndUpdate(v.patient, { $inc: { __v: 1 } }).orFail();
  valid(
    canSchedule(d, slot),
    "Choose a future half-hour within the doctor’s working days and hours (Cairo).",
  );
  check(
    !(await Visit.exists({
      _id: { $ne: v._id },
      reserved: true,
      slot,
      $or: [{ patient: v.patient }, { doctor: v.doctor }],
    })),
    "That slot is already booked. Please choose another time.",
    409,
  );
  Object.assign(v, { slot, day: slot.slice(0, 10), fee: d.fee });
  return v.save();
}
export function book({ staff, scope, role }, b) {
  check(staff || role === "patient");
  return assign(
    new Visit({ doctor: b.doctor, patient: scope.patient || b.patient }),
    b.slot,
  );
}
export async function changeBooking({ staff, scope }, b, id) {
  const v = await Visit.findOne({ ...scope, _id: id }).orFail();
  check(staff || scope.patient);
  valid(
    v.status === "Booked" && (staff || v.slot > clock()),
    "Booking cannot be changed",
  );
  if (b.action === "cancel") {
    v.status = "Cancelled";
    v.reserved = false;
  } else if (b.action === "move") return assign(v, b.slot);
  else {
    check(staff);
    valid(
      b.action === "checkin" && v.day === clock().slice(0, 10),
      "Check in on visit day",
    );
    // Serialize ticket allocation for this doctor across processes.
    await Doctor.updateOne({ _id: v.doctor }, { $inc: { __v: 1 } });
    const last = await Visit.findOne({ doctor: v.doctor, day: v.day }).sort(
      "-ticket",
    );
    v.ticket = (last?.ticket || 0) + 1;
    v.status = "Waiting";
  }
  return v.save();
}
