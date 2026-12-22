import React, { useState, useEffect } from "react";
import { api, PatientFields, Field, roles, hours, byId } from "./common";
import { X, CalendarClock } from "lucide-react";

function SlotPicker({ d, x, staff, slot, choose }) {
  const today = d.now.slice(0, 10);
  const [doctor, setDoctor] = useState(x.doctor || d.doctors[0]?._id);
  const [patient, setPatient] = useState(x.patient || d.patients[0]?._id);
  const [day, setDay] = useState(x.day && x.day >= today ? x.day : today);
  const [options, set] = useState(null),
    [error, fail] = useState("");
  const dr = byId(d.doctors, doctor);
  useEffect(() => {
    let current = true;
    choose("");
    set(null);
    fail("");
    if (!doctor || !patient) return;
    api("slots?" + new URLSearchParams({ doctor, patient, day }))
      .then((r) => {
        if (current) set(r.slots);
      })
      .catch((e) => {
        if (current) fail(e.message);
      });
    return () => {
      current = false;
    };
  }, [doctor, patient, day]);
  if (!patient || !doctor)
    return (
      <p>
        No available profiles. Register a doctor and patient before booking.
      </p>
    );
  return (
    <>
      {x._id ? (
        <p>
          {byId(d.patients, patient)?.name} with Dr. {dr.name} ·{" "}
          {x.slot.replace("T", " ")}
        </p>
      ) : (
        <>
          {staff && (
            <label>
              Patient
              <select
                value={patient}
                name="patient"
                onChange={(e) => setPatient(e.target.value)}
              >
                {d.patients.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} · {p.phone} · {p._id.slice(-5)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Doctor
            <select
              value={doctor}
              name="doctor"
              onChange={(e) => setDoctor(e.target.value)}
            >
              {d.doctors.map((p) => (
                <option key={p._id} value={p._id}>
                  Dr. {p.name} · {p.specialty}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <p>{hours(dr)}</p>
      <label>
        Visit date
        <input
          required
          type="date"
          min={today}
          name="day"
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
      </label>
      <h4 className="flex gap-2 items-center">
        <CalendarClock size={17} />
        Open slots · Cairo time
      </h4>
      {error ? (
        <p role="alert">{error}</p>
      ) : !options ? (
        <p>Checking availability…</p>
      ) : !options.length ? (
        <p>No free times. Try another working day.</p>
      ) : (
        <div className="slots">
          {options.map((t) => (
            <label key={t}>
              <input
                type="radio"
                checked={slot === t}
                onChange={() => choose(t)}
                name="slot"
                required
                value={t}
              />
              <span>{t.slice(11)}</span>
            </label>
          ))}
        </div>
      )}
    </>
  );
}
function Schedule({ x }) {
  const [days, set] = useState(x.days ?? "01234");
  return (
    <>
      <Field name="specialty" label="Specialty" value={x.specialty} />
      <fieldset>
        <legend>Working days</legend>
        <div className="grid grid-cols-7 gap-1">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((name, i) => (
            <button
              type="button"
              key={name}
              className={days.includes(i) ? "" : "outlineBtn"}
              aria-pressed={days.includes(i)}
              onClick={() =>
                set(days.includes(i) ? days.replace(i, "") : days + i)
              }
            >
              {name}
            </button>
          ))}
        </div>
      </fieldset>
      <input type="hidden" name="days" value={days} />
      <div className="grid grid-cols-3 gap-3">
        {["start", "end", "fee"].map((n, i) => (
          <Field
            key={n}
            name={n}
            label={["Start hour", "End hour", "Fee (EGP)"][i]}
            type="number"
            min={0}
            max={[23, 24, 100000][i]}
            value={x[n] ?? [8, 17, 450][i]}
          />
        ))}
      </div>
    </>
  );
}
export default function Editor({ type, item: x, d, run, notice, busy, close }) {
  const admin = d.user.role === "admin",
    staff = admin || d.user.role === "receptionist";
  const [slot, choose] = useState("");
  const [role, change] = useState(
    x.role || (type === "Doctor" ? "doctor" : "patient"),
  );
  const id = x._id,
    booking = ["Appointment", "Reschedule"].includes(type),
    notes = type === "Visit notes",
    rx = type === "Prescription",
    bill = type === "Invoice";
  const save = (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    if (bill) return run("invoices/" + id, b, "PUT");
    if (rx) return run("prescriptions/" + id, b, x.text ? "PUT" : "POST");
    if (booking && !b.slot) return;
    if (notes || type === "Reschedule")
      return run(
        "visits/" + id,
        { ...b, action: notes ? "notes" : "move" },
        "PUT",
      );
    if (booking) return run("visits", b);
    const changeRole = !!id && role !== x.role;
    if (
      changeRole &&
      !confirm("Change account role and replace any existing unlinked profile?")
    )
      return;
    run(
      id ? "users/" + id : "users",
      { ...b, role, changeRole },
      id ? "PUT" : "POST",
    );
  };
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
      aria-label={type}
    >
      <form onSubmit={save}>
        <div className="flex items-center justify-between">
          <h2>
            {!id ? "New " : ""}
            {type}
          </h2>
          <button
            type="button"
            className="icon"
            aria-label="Close"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {booking ? (
          <SlotPicker d={d} x={x} staff={staff} slot={slot} choose={choose} />
        ) : bill ? (
          <Field
            name="amount"
            label="Amount (EGP)"
            type="number"
            value={x.amount}
            min={0}
            max={100000}
          />
        ) : notes || rx ? (
          <label>
            {type}
            <textarea
              required
              maxLength={2000}
              name={notes ? "notes" : "text"}
              defaultValue={notes ? x.notes : x.text}
            />
          </label>
        ) : (
          <>
            {admin && type === "Account" && id !== d.user._id && (
              <label>
                Role
                <select value={role} onChange={(e) => change(e.target.value)}>
                  {roles.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </label>
            )}
            {role === "patient" ? (
              <PatientFields item={x} />
            ) : (
              <Field
                name="name"
                label="Full name"
                value={x.name}
                maxLength={80}
              />
            )}
            <Field
              name="email"
              label="Email"
              type="email"
              value={x.email}
              readOnly={!admin && !!id}
            />
            {(!id || admin) && (
              <Field
                name="password"
                autoComplete="new-password"
                minLength={8}
                type="password"
                label={
                  id
                    ? "Password (blank keeps current)"
                    : "Password · 8+ characters"
                }
                required={!id}
              />
            )}
            {role === "doctor" && <Schedule x={x} />}
          </>
        )}
        {notice}
        <div className="flex justify-end gap-2">
          <button type="button" className="outlineBtn" onClick={close}>
            Close
          </button>
          <button disabled={busy || (booking && !slot)}>Save</button>
        </div>
      </form>
    </dialog>
  );
}
