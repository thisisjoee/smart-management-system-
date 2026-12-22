import React, { useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Users,
  Clock3,
  Wallet,
  Stethoscope,
  CheckCheck,
  AudioLines,
  Sparkles,
  Activity,
} from "lucide-react";
import { Avatar, Wave, plus, pretty, byId, money, local } from "./common";

export function Calendar({ day, select, visits, today }) {
  const start = plus(day, -new Date(day).getUTCDay());
  return (
    <div className="week">
      <button
        className="icon"
        aria-label="Previous week"
        onClick={() => select(plus(day, -7))}
      >
        <ChevronLeft />
      </button>
      {Array.from({ length: 7 }, (_, i) => {
        const key = plus(start, i);
        return (
          <button
            className={day === key ? "chosen" : today === key ? "today" : ""}
            key={key}
            onClick={() => select(key)}
            aria-label={pretty(key)}
            aria-pressed={day === key}
          >
            <small>{pretty(key, { weekday: "short" })}</small>
            {Number(key.slice(-2))}
            <i
              className={
                visits.some((v) => v.day === key && v.reserved)
                  ? "hasVisit"
                  : ""
              }
            />
          </button>
        );
      })}
      <button
        className="icon"
        aria-label="Next week"
        onClick={() => select(plus(day, 7))}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
function series(d, count = 7) {
  const today = d.now.slice(0, 10);
  return Array.from({ length: count }, (_, i) => {
    const day = plus(today, i - count + 1);
    const visits = d.visits.filter((v) => v.day === day && v.reserved);
    const paid = d.invoices.filter(
      (b) => b.paid && b.paidAt && local(b.paidAt).startsWith(day),
    );
    return {
      day,
      visits: visits.length,
      patients: new Set(visits.map((v) => v.patient)).size,
      paid: paid.reduce((sum, b) => sum + b.amount, 0),
      complete: visits.filter((v) => v.status === "Completed").length,
    };
  });
}
function Sparkline({ values }) {
  const max = Math.max(...values, 1);
  const points = values
    .map((x, i) => i * 14 + "," + (31 - (x / max) * 27))
    .join(" ");
  return (
    <svg className="spark" viewBox="0 0 84 36" aria-hidden="true">
      <polygon
        points={"0,36 " + points + " 84,36"}
        fill="currentColor"
        opacity=".09"
      />
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}
export function Metrics({ d, nav }) {
  const list = series(d),
    today = list.at(-1);
  const staff = ["admin", "receptionist"].includes(d.user.role);
  const daily = d.visits.filter((v) => v.day === today.day);
  const waiting = daily.filter((v) => v.status === "Waiting").length;
  const active = daily.filter((v) => v.status === "Consulting").length;
  const due = d.invoices
    .filter((b) => !b.paid)
    .reduce((n, b) => n + b.amount, 0);
  const cards = [
    [
      CalendarDays,
      "Appointments",
      today.visits,
      "Today",
      "Appointments",
      "visits",
    ],
    [Clock3, "Waiting now", waiting, active + " in consultation", "Queue"],
    staff
      ? [
          Users,
          "Patients",
          d.patients.length,
          "Registered",
          "Patients",
          "patients",
        ]
      : [
          CheckCheck,
          "Completed",
          today.complete,
          "Today",
          "Appointments",
          "complete",
        ],
    staff
      ? [
          Wallet,
          "Revenue today",
          money(today.paid),
          "EGP collected",
          "Billing",
          "paid",
        ]
      : d.user.role === "patient"
        ? [Wallet, "Balance due", money(due), "EGP unpaid", "Billing"]
        : [Stethoscope, "In consultation", active, "Current", "Queue"],
  ];
  return (
    <section className="metrics grid grid-cols-2 xl:grid-cols-4 gap-3 lg:gap-5">
      {cards.map(([Icon, label, value, desc, link, prop], i) => (
        <button
          key={label}
          className={"panel stat stat" + i}
          onClick={() => nav(link)}
        >
          <div className="flex items-center gap-2">
            <i>
              <Icon size={19} />
            </i>
            {label}
          </div>
          <div className="flex items-end justify-between">
            <div>
              <strong>{value}</strong>
              <small>{desc}</small>
            </div>
            {prop ? (
              <Sparkline values={list.map((x) => x[prop])} />
            ) : (
              <div className="liveBars" aria-hidden="true">
                {Array.from({ length: 9 }, (_, j) => (
                  <i
                    key={j}
                    style={{
                      height: 7 + j * 3,
                      opacity: j < waiting ? 1 : 0.17,
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </button>
      ))}
    </section>
  );
}
export function Analytics({ d }) {
  const [count, set] = useState(7);
  const rows = series(d, count);
  return (
    <section className="analytics">
      <div className="sectionTitle">
        <h3>Clinic trends</h3>
        <select
          aria-label="Chart range"
          value={count}
          onChange={(e) => set(+e.target.value)}
        >
          <option value="7">Last 7 days</option>
          <option value="14">Last 14 days</option>
        </select>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {["paid", "visits"].map((key, i) => {
          const max = Math.max(1, ...rows.map((r) => r[key]));
          return (
            <div className={"panel graph graph" + i} key={key}>
              <div className="sectionTitle">
                <div>
                  <small>{i ? "Appointments" : "Revenue collected"}</small>
                  <h2>
                    {money(rows.reduce((n, r) => n + r[key], 0))}
                    {i ? "" : " EGP"}
                  </h2>
                </div>
                {i ? <CalendarDays /> : <Activity />}
              </div>
              <div className="columns">
                {rows.map((r) => (
                  <div key={r.day} title={r.day + " · " + r[key]}>
                    <span>{money(r[key])}</span>
                    <i
                      style={{ height: Math.round((r[key] / max) * 83) + "px" }}
                    />
                    <small>
                      {count === 7
                        ? pretty(r.day, { weekday: "short" })
                        : r.day.slice(-2)}
                    </small>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
function Queue({ d, nav }) {
  const daily = d.visits.filter((v) => v.day === d.now.slice(0, 10));
  const rows = daily
    .filter((v) => ["Waiting", "Consulting"].includes(v.status))
    .sort((a, b) => a.status.localeCompare(b.status) || a.ticket - b.ticket);
  return (
    <div className="panel queue">
      <div className="sectionTitle">
        <h3>Waiting room</h3>
        <span className="live">
          <i />
          Live
        </span>
      </div>
      {!rows.length && <p className="empty">The waiting room is empty.</p>}
      {rows.slice(0, 5).map((v) => (
        <button key={v._id} className="queueRow" onClick={() => nav("Queue")}>
          <b>#{String(v.ticket).padStart(2, "0")}</b>
          <div>
            <h4>{byId(d.patients, v.patient)?.name}</h4>
            <small>Dr. {byId(d.doctors, v.doctor)?.name}</small>
          </div>
          <small>
            {v.status === "Consulting"
              ? "In visit"
              : d.queue[v._id]
                ? "~" + d.queue[v._id] * 30 + " min"
                : "Up next"}
          </small>
        </button>
      ))}
      <button className="link w-full" onClick={() => nav("Queue")}>
        View queue <ArrowRight />
      </button>
    </div>
  );
}
export function Overview({ d, nav, day, select, renderVisit, openAI }) {
  const today = d.now.slice(0, 10),
    chosen = day || today;
  const rows = d.visits.filter((v) => v.day === chosen);
  const admin = d.user.role === "admin";
  return (
    <>
      <Metrics d={d} nav={nav} />
      <section className="dashGrid">
        <div className="panel schedule">
          <div className="sectionTitle">
            <h3>{chosen === today ? "Today’s schedule" : pretty(chosen)}</h3>
            {chosen !== today ? (
              <button className="link" onClick={() => select(today)}>
                Today
              </button>
            ) : (
              <button className="link" onClick={() => nav("Appointments")}>
                View all <ArrowUpRight />
              </button>
            )}
          </div>
          <Calendar
            day={chosen}
            today={today}
            select={select}
            visits={d.visits}
          />
          <div className="agenda">
            {rows.length ? (
              rows.map(renderVisit)
            ) : (
              <p className="empty">No appointments on this day.</p>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-5 min-w-0">
          {admin && (
            <button className="assistantTeaser" onClick={() => openAI("text")}>
              <div className="flex justify-between items-center">
                <span className="flex items-center gap-2">
                  <Sparkles size={18} />
                  Flow Assistant
                </span>
                <ArrowUpRight size={17} />
              </div>
              <div className="flex gap-3 items-center">
                <i>
                  <AudioLines />
                </i>
                <Wave count={39} />
              </div>
              <span>Ask about your day or book a visit</span>
            </button>
          )}
          <Queue d={d} nav={nav} />
          {!admin && (
            <section className="panel info">
              <h3>Clinic hours</h3>
              {d.doctors.map((p) => (
                <div className="sectionTitle" key={p._id}>
                  <div>
                    <h4>Dr. {p.name}</h4>
                    <small>{p.specialty}</small>
                  </div>
                  <span>
                    {p.start}:00 – {p.end}:00
                  </span>
                </div>
              ))}
              <button className="link" onClick={() => nav("Doctors")}>
                Working days <ArrowRight />
              </button>
            </section>
          )}
        </div>
      </section>
      {admin && <Analytics d={d} />}
    </>
  );
}
export function AuditLog({ d }) {
  return (
    <div className="panel">
      <div className="sectionTitle">
        <h3>Confirmed assistant actions</h3>
        <small>Last 30 · Cairo</small>
      </div>
      {d.audit.length === 0 && (
        <p className="empty">
          Confirmed bookings, moves and cancellations will appear here.
        </p>
      )}
      {d.audit.map((a) => {
        const v = byId(d.visits, a.appointment);
        return (
          <article key={a._id}>
            <div>
              <h4 className="capitalize">
                {a.action} · {byId(d.users, a.admin)?.name || "Former admin"}
              </h4>
              <small>{local(a.createdAt)}</small>
            </div>
            <div>
              <h4>
                {v ? byId(d.patients, v.patient)?.name : "Deleted visit"}{" "}
                {v && " · Dr. " + byId(d.doctors, v.doctor)?.name}
              </h4>
              <p>
                {[a.previous, a.next]
                  .filter(Boolean)
                  .map((t) => t.replace("T", " "))
                  .join(" → ")}
              </p>
            </div>
          </article>
        );
      })}
    </div>
  );
}
