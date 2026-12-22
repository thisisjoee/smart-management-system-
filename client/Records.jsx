import React from "react";
import { ChevronRight, Search } from "lucide-react";
import { byId, hours, Avatar, local } from "./common";
import { Overview, Calendar } from "./Dashboard";
export function Records({
  d,
  tab,
  query,
  search,
  filter,
  select,
  day,
  date,
  billing,
  setBilling,
  run,
  edit,
  nav,
  openAI,
}) {
  const {
    user,
    patients,
    doctors,
    visits,
    invoices,
    prescriptions,
    users,
    now,
    queue,
  } = d;
  const admin = user.role === "admin",
    doc = user.role === "doctor",
    patient = user.role === "patient",
    staff = !doc && !patient;
  const today = now.slice(0, 10),
    daily = visits.filter((v) => v.day === today);
  const match = (s) => s.toLowerCase().includes(query.toLowerCase());
  const list = { Patients: patients, Doctors: doctors, Accounts: users }[tab];
  function record(x) {
    const u = x.role
      ? x
      : byId(users, x.user) || {
          _id: x.user,
          role: tab === "Doctors" ? "doctor" : "patient",
          email: x.email,
        };
    const p = [...patients, ...doctors].find((p) => p.user === u._id);
    if (!match([x.name, x.email, x.phone, x.specialty, u.role].join(" ")))
      return null;
    return (
      <article key={x._id} className="record">
        <Avatar name={x.name} />
        <div className="grow">
          <h3>{x.name}</h3>
          <small>
            {x.email} {x.role && " · " + x.role}
          </small>
          <p>
            {p?.specialty
              ? hours(p)
              : p?.phone && p.phone + " · Born " + p.dob.slice(0, 10)}
          </p>
        </div>
        <div>
          {(admin || (staff && p?.phone)) && (
            <button
              onClick={() =>
                edit(
                  tab === "Accounts"
                    ? "Account"
                    : p?.specialty
                      ? "Doctor"
                      : "Patient",
                  { ...p, ...u, name: x.name },
                )
              }
            >
              Edit
            </button>
          )}
          {admin && u._id !== user._id && (
            <button
              className="danger"
              onClick={() =>
                confirm("Delete account and profile?") &&
                run("users/" + u._id, {}, "DELETE")
              }
            >
              Delete
            </button>
          )}
          {patient && (
            <button onClick={() => edit("Appointment", { doctor: x._id })}>
              Book
            </button>
          )}
          {doc && p?.phone && (
            <button
              onClick={() => {
                nav("Appointments");
                search(x.name);
              }}
            >
              Visit history
            </button>
          )}
        </div>
      </article>
    );
  }
  function visit(v) {
    const rx = prescriptions.find((r) => r.appointment === v._id),
      bill = invoices.find((r) => r.appointment === v._id);
    const name = byId(patients, v.patient)?.name,
      dr = byId(doctors, v.doctor)?.name;
    if (
      !match([name, dr, v.slot, rx?.text, v.notes].join(" ")) ||
      (filter && filter !== v.status) ||
      (day && day !== v.day) ||
      (tab === "Billing" &&
        (v.status !== "Completed" ||
          (!staff && !bill) ||
          (billing === "Paid" && !bill?.paid) ||
          (billing === "Unpaid" && bill?.paid))) ||
      (tab === "Prescriptions" && !rx)
    )
      return null;
    const update = (action) => run("visits/" + v._id, { action }, "PUT");
    const compact = tab === "Overview";
    if (compact)
      return (
        <button
          className="appointmentRow"
          key={v._id}
          onClick={() => {
            nav("Appointments");
            date(v.day);
            search(patient ? dr : name);
          }}
        >
          <time>{v.slot.slice(11)}</time>
          <Avatar name={patient ? dr : name} />
          <div>
            <h4>{patient ? "Dr. " + dr : name}</h4>
            <small>{patient ? v.fee + " EGP" : "Dr. " + dr}</small>
          </div>
          <span className={"badge " + v.status}>{v.status}</span>
          <ChevronRight size={15} />
        </button>
      );
    return (
      <article key={v._id} className="visit">
        <time>
          {v.slot.slice(11)}
          <small>{v.day}</small>
        </time>
        <div className="grow">
          <h3>{patient ? "Dr. " + dr : name}</h3>
          {!patient && "Dr. " + dr + " · "}
          {v.fee} EGP
          {v.ticket && (
            <p>
              Ticket #{v.ticket}{" "}
              {v.status === "Waiting" &&
                " · " +
                  queue[v._id] +
                  " ahead · ~" +
                  queue[v._id] * 30 +
                  " min"}
            </p>
          )}
          {v.notes && <p>Notes · {v.notes}</p>}
          {rx && <p>Prescription · {rx.text}</p>}
          {bill && (
            <p className={bill.paid ? "collected" : "outstanding"}>
              {bill.paid ? "Paid" : "Unpaid"} · {bill.amount} EGP
              {bill.paidAt && " · " + local(bill.paidAt)}
            </p>
          )}
        </div>
        <span className={"badge " + v.status}>{v.status}</span>
        <div className="actions">
          {staff && v.status === "Waiting" && (
            <button
              className="outlineBtn"
              onClick={() =>
                confirm("Remove this ticket and return to Booked?") &&
                update("undoCheckin")
              }
            >
              Undo check-in
            </button>
          )}
          {admin && v.status === "Cancelled" && (
            <button
              className="danger"
              onClick={() =>
                confirm("Permanently delete this cancelled booking?") &&
                run("visits/" + v._id, {}, "DELETE")
              }
            >
              Delete booking
            </button>
          )}
          {doc && v.status === "Completed" && (
            <button onClick={() => edit("Visit notes", v)}>Notes</button>
          )}
          {doc && v.notes && (
            <button
              className="danger"
              onClick={() =>
                confirm("Clear these visit notes?") &&
                run("visits/" + v._id, { action: "notes", notes: "" }, "PUT")
              }
            >
              Clear notes
            </button>
          )}
          {staff && v.status === "Completed" && !bill && (
            <button onClick={() => run("invoices", { appointment: v._id })}>
              Create invoice
            </button>
          )}
          {staff && bill && !bill.paid && tab === "Billing" && (
            <>
              <button
                className="outlineBtn"
                onClick={() => edit("Invoice", bill)}
              >
                Edit amount
              </button>
              {admin && (
                <button
                  className="danger"
                  onClick={() =>
                    confirm("Delete this unpaid invoice?") &&
                    run("invoices/" + bill._id, {}, "DELETE")
                  }
                >
                  Delete invoice
                </button>
              )}
            </>
          )}
          {!doc && v.status === "Booked" && (staff || v.slot > now) && (
            <>
              {staff && today === v.day && (
                <button onClick={() => update("checkin")}>Check in</button>
              )}
              <button onClick={() => edit("Reschedule", v)}>Move</button>
              <button
                className="danger"
                onClick={() =>
                  confirm("Cancel appointment?") && update("cancel")
                }
              >
                Cancel
              </button>
            </>
          )}
          {doc && v.status === "Consulting" && (
            <>
              <button onClick={() => edit("Visit notes", v)}>Notes</button>
              <button
                onClick={() =>
                  confirm("Complete visit and issue invoice?") &&
                  update("complete")
                }
              >
                Complete
              </button>
            </>
          )}
          {doc && ["Consulting", "Completed"].includes(v.status) && (
            <>
              <button
                onClick={() => edit("Prescription", { ...v, text: rx?.text })}
              >
                {rx ? "Edit prescription" : "Prescribe"}
              </button>
              {rx && (
                <button
                  className="danger"
                  onClick={() =>
                    confirm("Delete prescription?") &&
                    run("prescriptions/" + v._id, {}, "DELETE")
                  }
                >
                  Delete
                </button>
              )}
            </>
          )}
          {staff && bill && (
            <button
              onClick={() =>
                run("invoices/" + bill._id, { paid: !bill.paid }, "PUT")
              }
            >
              {bill.paid ? "Mark unpaid" : "Record payment"}
            </button>
          )}
        </div>
      </article>
    );
  }

  if (tab === "Overview")
    return (
      <Overview
        d={d}
        nav={nav}
        day={day}
        select={date}
        renderVisit={visit}
        openAI={openAI}
      />
    );
  const line = daily
    .filter((v) => ["Consulting", "Waiting"].includes(v.status))
    .sort(
      (a, b) =>
        a.doctor.localeCompare(b.doctor) ||
        a.status.localeCompare(b.status) ||
        a.ticket - b.ticket,
    );
  const rows = (
    list
      ? list.map(record)
      : (tab === "Queue"
          ? line
          : tab === "Billing" || tab === "Prescriptions"
            ? [...visits].reverse()
            : day
              ? visits
              : [
                  ...visits.filter((v) => v.day >= today),
                  ...visits.filter((v) => v.day < today).reverse(),
                ]
        ).map(visit)
  ).filter(Boolean);
  return (
    <section className="panel directory">
      <div className="tools">
        <label className="search">
          <Search size={17} />
          <input
            aria-label="Search"
            placeholder={"Search " + tab.toLowerCase() + "…"}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {tab === "Appointments" && (
          <>
            <select
              aria-label="Status"
              value={filter}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">All statuses</option>
              {[
                "Booked",
                "Waiting",
                "Consulting",
                "Completed",
                "Cancelled",
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <input
              aria-label="Day"
              type="date"
              value={day}
              onChange={(e) => date(e.target.value)}
            />
            {day && (
              <button className="link" onClick={() => date("")}>
                All dates
              </button>
            )}
          </>
        )}
        {tab === "Billing" && (
          <select
            aria-label="Payment status"
            value={billing}
            onChange={(e) => setBilling(e.target.value)}
          >
            <option value="">All invoices</option>
            <option>Paid</option>
            <option>Unpaid</option>
          </select>
        )}
        <small>
          {rows.length} {rows.length === 1 ? "record" : "records"}
        </small>
      </div>
      {tab === "Appointments" && (
        <Calendar
          day={day || today}
          select={date}
          today={today}
          visits={visits}
        />
      )}
      {rows.length ? rows : <p className="empty">No matching records.</p>}
    </section>
  );
}
