import React from "react";
import { HeartPulse } from "lucide-react";
export const roles = ["patient", "doctor", "receptionist", "admin"];
export const byId = (list, id) => list.find((x) => x._id === id);
export const money = (n) => n.toLocaleString("en-US");
export async function api(path, body, method = "POST") {
  const response = await fetch("/api/" + path, {
    method: body ? method : "GET",
    headers: { "Content-Type": "application/json", "X-Clinic": "1" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(Error(data.error || "Could not complete request"), {
      status: response.status,
    });
  return data;
}
export const brand = (
  <div className="brand">
    <i>
      <HeartPulse size={27} strokeWidth={2.3} />
    </i>
    Clinic<span>Flow</span>
  </div>
);
export function Avatar({ name }) {
  return (
    <span className={"avatar tone" + (name.charCodeAt(0) % 5)}>
      {name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
export function Wave({ active = false, count = 35 }) {
  return (
    <div aria-hidden="true" className={"wave " + (active ? "moving" : "")}>
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          style={{
            height:
              12 + Math.abs(Math.sin(i * 3.59) * Math.cos(i * 1.7)) * 82 + "%",
            animationDelay: -i * 0.22 + "s",
          }}
        />
      ))}
    </div>
  );
}
export const pretty = (
  day,
  options = { weekday: "long", month: "long", day: "numeric" },
) =>
  new Date(day + "T12:00Z").toLocaleDateString("en-US", {
    ...options,
    timeZone: "UTC",
  });
export function plus(day, days) {
  return new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);
}

export const local = (date) =>
  new Date(date).toLocaleString("sv-SE", {
    timeZone: "Africa/Cairo",
    dateStyle: "short",
    timeStyle: "short",
  });
export function hours(d) {
  return (
    d.specialty +
    " · " +
    [..."SMTWTFS"]
      .map((_, i) =>
        d.days.includes(String(i))
          ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][i]
          : "",
      )
      .filter(Boolean)
      .join(" ") +
    " · " +
    d.start +
    ":00–" +
    d.end +
    ":00 · " +
    d.fee +
    " EGP"
  );
}
export function Field({ name, label = name, value, ...props }) {
  return (
    <label>
      {label}
      <input required name={name} defaultValue={value} {...props} />
    </label>
  );
}
export function PatientFields({ item = {} }) {
  return (
    <>
      <Field name="name" label="Full name" maxLength={80} value={item.name} />
      <Field name="phone" label="Phone number" type="tel" value={item.phone} />
      <Field
        name="dob"
        label="Date of birth"
        type="date"
        value={item.dob?.slice(0, 10)}
      />
    </>
  );
}
