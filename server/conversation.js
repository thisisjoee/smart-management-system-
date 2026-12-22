import crypto from "node:crypto";
import { DateTime } from "luxon";
import { Doctor, Patient, Visit, clock } from "./models.js";
import { check, valid, zone, isDay, available } from "./rules.js";
import { interpret, translated, peopleIn, ambiguousDate } from "./language.js";
import { byId, fmt, label, summary, inPeriod, readRequest } from "./queries.js";

const actions = ["book", "move", "cancel"];
export function clear(thread) {
  thread.intent = null;
  thread.pending = null;
  thread.options = [];
  thread.question = null;
}
function ask(thread, reply, field, options = []) {
  thread.question = field;
  thread.options = options;
  return { reply, options: options.map((x) => x.label) };
}
function personChoice(row) {
  return {
    label:
      row.name +
      " · " +
      (row.specialty || "…" + row.phone.slice(-4)) +
      " · " +
      row.id.slice(-5),
    value: row.id,
  };
}
export async function respond(thread, body) {
  const ar = body.lang === "ar-EG";
  const lang = (en, egy) => (ar ? egy : en);
  const now = clock(),
    today = now.slice(0, 10);
  const patients = await Patient.find().select("name phone");
  const doctors = await Doctor.find();
  const text = translated(body.text || "");
  const old = thread.intent;
  const choice = text.match(/^(?:option |اختيار )?(\d+)$/);
  const pick =
    body.choice !== undefined
      ? body.choice
      : choice && thread.options.length && thread.question !== "time"
        ? +choice[1] - 1
        : null;
  const question = thread.question;
  if (pick !== null) {
    valid(
      Number.isInteger(pick) && thread.options[pick] && old,
      "Please choose one of the current options.",
    );
    old[question] = thread.options[pick].value;
  } else {
    if (
      /^(yes|confirm|ok|confirm it|نعم|اكد|تمام)$/.test(text) &&
      thread.pending
    )
      return {
        reply: lang(
          "Use the confirmation button to approve this exact change.",
          "اضغط على زر التأكيد لتنفيذ التغيير.",
        ),
        card: thread.pending.card,
      };
    if (/^(no|stop|discard|start over|لا|خلاص)$/.test(text)) {
      clear(thread);
      return { reply: lang("Draft discarded.", "تم إلغاء الطلب.") };
    }
    let cmd;
    try {
      cmd = await interpret(text, now, old?.action, [...patients, ...doctors]);
    } catch {
      check(
        false,
        lang(
          "AI service unavailable or invalid tool response. No changes made. Check the model and API key, or use the manual forms.",
          "خدمة الذكاء الاصطناعي غير متاحة. لم يتم إجراء تغييرات.",
        ),
        502,
      );
    }
    valid(
      !cmd.day || isDay(cmd.day),
      "Please enter a valid date in YYYY-MM-DD format.",
    );
    const follow = cmd.action === "followup";
    if (cmd.action === "help" || (follow && !old)) {
      clear(thread);
      return {
        reply: lang(
          "I can help with bookings, availability, the queue and billing. Medical decisions belong to doctors.",
          "أقدر أساعدك في الحجز والمواعيد والانتظار والحسابات. القرارات الطبية للدكتور.",
        ),
      };
    }
    const { patient, doctor } = peopleIn(text, patients, doctors);
    const action = follow ? old.action : cmd.action;
    const keep =
      follow || (old?.action === action && question && !thread.pending);
    const s = keep ? { ...old } : { action, period: "any" };
    if (
      !keep &&
      old &&
      /\b(it|that appointment|same patient|him|her|them)\b|نفس المريض|ميعاده/.test(
        text,
      )
    ) {
      s.patient = old.patient;
      s.doctor = old.doctor;
      if (["move", "cancel"].includes(action)) s.visit = old.visit;
    }
    if (!keep && old?.action === "availability" && action === "book") {
      s.doctor = old.doctor;
      s.day = old.day;
    }
    if (ambiguousDate(text)) {
      cmd.day = "";
      delete s.day;
      s.askDay = true;
    }
    if (cmd.day) {
      delete s.askDay;
      s.day = cmd.day;
      if (!cmd.time && cmd.period !== "any") delete s.time;
    }
    if (cmd.time) s.time = cmd.time;
    if (cmd.period !== "any" || cmd.time) s.period = cmd.period;
    if (cmd.month || !follow) s.month = cmd.month;
    if (follow && cmd.day && !cmd.month) s.month = false;
    for (const match of [patient, doctor]) {
      if (match.matches.length) {
        if (s[match.kind] !== match.matches[0].id) delete s.visit;
        delete s[match.kind];
        if (match.matches.length === 1) {
          s[match.kind] = match.matches[0].id;
          delete s[match.kind + "Options"];
        } else s[match.kind + "Options"] = match.matches.map((x) => x.id);
      }
    }
    if (
      old &&
      follow &&
      !patient.matches.length &&
      !doctor.matches.length &&
      !cmd.day &&
      !cmd.time &&
      cmd.period === "any" &&
      !cmd.month
    ) {
      return {
        reply: lang(
          "Please give a name, date, time or choose a listed option.",
          "من فضلك اكتب الاسم أو اليوم أو الساعة أو اختار من القائمة.",
        ),
        options: thread.options.map((x) => x.label),
        card: thread.pending?.card,
      };
    }
    thread.intent = s;
  }
  thread.pending = null;
  thread.options = [];
  thread.question = null;
  const s = thread.intent;
  for (const [field, people] of [
    ["patient", patients],
    ["doctor", doctors],
  ]) {
    const options = s[field + "Options"];
    if (!s[field] && options)
      return ask(
        thread,
        field === "doctor"
          ? lang("Which doctor do you mean?", "تقصد أنهي دكتور؟")
          : lang("Which patient do you mean?", "تقصد أنهي مريض؟"),
        field,
        people.filter((x) => options.includes(x.id)).map(personChoice),
      );
  }
  if (s.askDay && !s.day)
    return ask(
      thread,
      lang(
        "Which single date do you mean? Please use YYYY-MM-DD.",
        "تقصد أنهي يوم؟ اكتب التاريخ بصيغة YYYY-MM-DD.",
      ),
      "day",
    );
  if (!actions.includes(s.action))
    return readRequest(s, patients, doctors, ar, today);
  if (s.action === "book") {
    if (!s.patient)
      return ask(
        thread,
        lang("Which registered patient should I book?", "الحجز لأي مريض؟"),
        "patient",
        patients.slice(0, 20).map(personChoice),
      );
    if (!s.doctor)
      return ask(
        thread,
        lang("Which doctor should they see?", "الحجز مع أنهي دكتور؟"),
        "doctor",
        doctors.slice(0, 20).map(personChoice),
      );
  }
  let v;
  if (s.action !== "book") {
    // The requested move date is the destination. Ask which original visit if several match.
    const where = {
      status: "Booked",
      ...(s.patient && { patient: s.patient }),
      ...(s.doctor && { doctor: s.doctor }),
      ...(s.visit && { _id: s.visit }),
    };
    if (s.action === "cancel" && s.day) where.day = s.day;
    else if (!s.visit) where.day = { $gte: today };
    const matches = (
      await Visit.find(where).select("-notes").sort("slot")
    ).filter(
      (row) =>
        s.action !== "cancel" ||
        ((!s.time || row.slot.endsWith(s.time)) &&
          inPeriod(row.slot, s.period)),
    );
    if (!matches.length) {
      clear(thread);
      return {
        reply: lang(
          "No matching booked appointment. Check the name or date and try again.",
          "مفيش حجز مطابق. راجع الاسم والتاريخ.",
        ),
      };
    }
    if (
      matches.length !== 1 ||
      (!s.visit && !s.patient && (!s.day || s.action === "move"))
    ) {
      return ask(
        thread,
        lang(
          "Which booking do you mean? Select the original visit.",
          "تقصد أنهي حجز؟ اختار الموعد الأصلي.",
        ),
        "visit",
        matches.map((row) => ({
          label: summary(row, patients, doctors) + " · " + row.id.slice(-5),
          value: row.id,
        })),
      );
    }
    v = matches[0];
    s.visit = v.id;
    s.patient = String(v.patient);
    s.doctor = String(v.doctor);
  }
  const p = byId(patients, s.patient),
    d = byId(doctors, s.doctor);
  check(p && d, "Record changed. Start again.", 409);
  let next;
  if (s.action !== "cancel") {
    if (!s.day || s.day < today) {
      return ask(
        thread,
        lang(
          "Which date in Cairo? Try tomorrow or YYYY-MM-DD.",
          "تحب أنهي يوم؟ ممكن تقول بكرة.",
        ),
        "day",
        [1, 2, 3].map((n) => {
          const date = DateTime.fromISO(today, { zone }).plus({ days: n });
          return {
            label: date.toFormat("ccc, dd LLL"),
            value: date.toISODate(),
          };
        }),
      );
    }
    const availableSlots = await available(d, s.day, s.patient, s.period);
    if (!availableSlots.length) {
      delete s.time;
      s.period = "any";
      return ask(
        thread,
        lang(
          "No matching slots on " +
            s.day +
            ". Which other date would you like?",
          "مفيش مواعيد متاحة. تحب يوم تاني؟",
        ),
        "day",
      );
    }
    if (!s.time || !availableSlots.includes(s.day + "T" + s.time)) {
      const lead = s.time
        ? lang("That time is unavailable. ", "الموعد ده مش متاح. ")
        : "";
      delete s.time;
      return ask(
        thread,
        lead +
          lang(
            "Choose a free time on " + s.day + " (Cairo).",
            "اختار ميعاد يوم " + s.day + " بتوقيت القاهرة.",
          ),
        "time",
        availableSlots.map((slot) => ({
          label: slot.slice(11),
          value: slot.slice(11),
        })),
      );
    }
    next = s.day + "T" + s.time;
  }
  const card = {
    id: crypto.randomUUID(),
    action: s.action,
    patient: p.name,
    doctor: d.name,
    patientRef: p.id.slice(-5),
    doctorRef: d.id.slice(-5),
    previous: v?.slot,
    next,
    fee: s.action === "cancel" ? v.fee : d.fee,
    oldFee: v?.fee,
  };
  thread.pending = {
    card,
    patient: p.id,
    doctor: d.id,
    visit: v?.id,
    version: v?.updatedAt.getTime(),
    until: Date.now() + 120000,
  };
  const verb = { book: "Book", move: "Move", cancel: "Cancel" }[s.action];
  const changes = label(p, d, next || v.slot);
  return {
    reply: lang(
      verb + " " + changes + "? Review and confirm below.",
      "راجع تفاصيل " +
        { book: "حجز", move: "تعديل", cancel: "إلغاء" }[s.action] +
        " موعد " +
        p.name +
        " مع دكتور " +
        d.name +
        " يوم " +
        fmt(next || v.slot) +
        " وأكد من الزر.",
    ),
    card,
  };
}
