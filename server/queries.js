import { DateTime } from "luxon";
import { Bill, Visit } from "./models.js";
import { zone, available } from "./rules.js";
export const byId = (rows, id) => rows.find((x) => x.id === String(id));
export const fmt = (slot) => slot.replace("T", " ");
export const label = (p, d, s) => p.name + " · Dr. " + d.name + " · " + fmt(s);
export const summary = (v, patients, doctors) =>
  label(byId(patients, v.patient), byId(doctors, v.doctor), v.slot);
const dayRange = (day, month) => {
  const start = DateTime.fromISO(day, { zone }).startOf(
    month ? "month" : "day",
  );
  return {
    $gte: start.toJSDate(),
    $lt: start.plus(month ? { months: 1 } : { days: 1 }).toJSDate(),
  };
};
export const inPeriod = (slot, period) => {
  const h = +slot.slice(11, 13);
  return (
    period === "any" ||
    period === (h < 12 ? "morning" : h < 18 ? "afternoon" : "evening")
  );
};
export async function readRequest(s, patients, doctors, ar, today) {
  const { action, time, period, doctor, patient, month } = s,
    day = s.day || today;
  const where = { day, ...(doctor && { doctor }), ...(patient && { patient }) };
  const out = (en, arabic, rows = []) => ({ reply: ar ? arabic : en, rows });
  if (action === "revenue") {
    const filter = { paid: true, paidAt: dayRange(day, month || !s.day) };
    const totals = await Bill.aggregate([
      { $match: filter },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    const sum = (totals[0]?.total || 0).toLocaleString("en-US");
    const range = month || !s.day ? day.slice(0, 7) : day;
    return out(
      "Payments collected for " + range + " total " + sum + " EGP.",
      "المدفوعات في " + range + " هي " + sum + " جنيه.",
    );
  }
  if (action === "unpaid") {
    if (!s.day) delete where.day;
    const visits = await Visit.find(where).select("-notes");
    const bills = await Bill.find({
      paid: false,
      appointment: { $in: visits.map((v) => v.id) },
    });
    const amount = bills.reduce((total, i) => total + i.amount, 0);
    return out(
      bills.length + " unpaid invoices totaling " + amount + " EGP.",
      bills.length + " فواتير غير مدفوعة بإجمالي " + amount + " جنيه.",
      bills.map(
        (b) =>
          summary(byId(visits, b.appointment), patients, doctors) +
          " · " +
          b.amount +
          " EGP",
      ),
    );
  }
  if (action === "availability") {
    const rows = [];
    for (const d of doctors.filter((x) => !doctor || x.id === doctor)) {
      const slots = (await available(d, day, patient, period)).filter(
        (v) => !time || v.endsWith(time),
      );
      if (slots.length)
        rows.push(
          "Dr. " + d.name + " · " + slots.map((v) => v.slice(11)).join(", "),
        );
    }
    return out(
      rows.length
        ? "Available on " +
            day +
            " in Cairo. " +
            rows.map((x) => x.split(" · ")[0]).join(", ") +
            "."
        : "No open slots for " + day + ". Try another day.",
      rows.length
        ? "المتاح يوم " + day + " بتوقيت القاهرة."
        : "مفيش مواعيد متاحة يوم " + day + ".",
      rows,
    );
  }
  const waiting = action === "waiting";
  const matches = (
    await Visit.find({
      ...where,
      status: waiting ? "Waiting" : { $ne: "Cancelled" },
    })
      .select("-notes")
      .sort(waiting ? { doctor: 1, ticket: 1 } : { slot: 1 })
  ).filter((v) => (!time || v.slot.endsWith(time)) && inPeriod(v.slot, period));
  return out(
    matches.length +
      (waiting ? " waiting" : " appointments") +
      " on " +
      day +
      ".",
    matches.length +
      (waiting ? " في الانتظار" : " مواعيد") +
      " يوم " +
      day +
      ".",
    matches.map(
      (v) =>
        summary(v, patients, doctors) +
        " · " +
        (waiting ? "#" + v.ticket : v.status),
    ),
  );
}
