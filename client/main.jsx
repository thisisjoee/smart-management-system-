import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter/index.css";
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  Stethoscope,
  ListOrdered,
  ReceiptText,
  ShieldCheck,
  LogOut,
  ChartColumn,
  Pill,
  Mic,
  Plus,
  Menu,
  X,
  MapPin,
  Clock3,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import { brand, api, Avatar, pretty } from "./common";
import Auth from "./Auth";
import Editor from "./Editor";
import { Records } from "./Records";
import { Analytics, AuditLog } from "./Dashboard";
import Assistant from "./Assistant";
import "./style.css";
const icons = {
  Overview: LayoutDashboard,
  Appointments: CalendarDays,
  Patients: Users,
  Doctors: Stethoscope,
  Queue: ListOrdered,
  Prescriptions: Pill,
  Billing: ReceiptText,
  Analytics: ChartColumn,
  Accounts: ShieldCheck,
};
function App() {
  const [resetToken, setResetToken] = useState(() =>
    new URLSearchParams(location.hash.slice(1)).get("reset"),
  );
  const [billing, setBilling] = useState(""),
    [menu, setMenu] = useState(false),
    [ai, openAI] = useState("");
  const generation = useRef(0);

  const [d, set] = useState(resetToken === null ? undefined : null),
    [page, go] = useState("Overview"),
    [msg, say] = useState(""),
    [modal, open] = useState(null),
    [query, search] = useState(""),
    [filter, select] = useState(""),
    [day, date] = useState(""),
    [busy, wait] = useState(false);
  async function load() {
    const request = ++generation.current;
    try {
      const snapshot = await api("data");
      if (request === generation.current) set(snapshot);
    } catch (e) {
      if (request !== generation.current) return;
      if (e.status === 401) {
        set(null);
        openAI("");
        open(null);
      } else say(e.message);
    }
  }
  useEffect(() => {
    if (resetToken === null) load();
    else history.replaceState(null, "", "/");
    const followResetLink = () => {
      if (location.hash.startsWith("#reset=")) location.reload();
    };
    window.addEventListener("hashchange", followResetLink);
    return () => window.removeEventListener("hashchange", followResetLink);
  }, []);
  useEffect(() => {
    if (d) {
      const timer = setInterval(load, 5000);
      return () => clearInterval(timer);
    }
  }, [d?.user._id]);
  function nav(p) {
    go(p);
    setMenu(false);
    setBilling("");
    say("");
    search("");
    select("");
    date("");
    open(null);
  }
  async function run(
    path,
    body = {},
    method = "POST",
    message = "Changes saved",
  ) {
    wait(true);
    say("");
    try {
      await api(path, body, method);
      open(null);
      if (path === "logout") {
        nav("Overview");
        openAI("");
        ++generation.current;
        set(null);
        return;
      }
      if (body.action === "call") nav("Queue");
      if (body.slot && (path === "visits" || body.action === "move")) {
        nav("Appointments");
        date(body.slot.slice(0, 10));
      }
      await load();
      say(message);
    } catch (e) {
      say(e.message);
    } finally {
      wait(false);
    }
  }
  const notice = msg && (
    <p className="notice" role="status">
      {msg}
    </p>
  );
  if (d === undefined) return <main>{msg || "Loading clinic…"}</main>;

  if (!d) return <Auth resetToken={resetToken} clearToken={() => setResetToken(null)} />;
  const { user, visits, now } = d;
  const admin = user.role === "admin",
    doc = user.role === "doctor",
    patient = user.role === "patient",
    staff = !doc && !patient;
  const today = now.slice(0, 10),
    daily = visits.filter((v) => v.day === today);
  const tabs = [
    "Overview",
    "Appointments",
    "Queue",
    ...(!patient ? ["Patients"] : []),
    "Doctors",
    ...(!staff ? ["Prescriptions"] : []),
    ...(!doc ? ["Billing"] : []),
    ...(admin ? ["Analytics", "Accounts"] : []),
  ];
  const tab = tabs.includes(page) ? page : "Overview";
  const waiting = daily
    .filter((v) => v.status === "Waiting")
    .sort((a, b) => a.ticket - b.ticket);
  const call =
    doc && waiting.length > 0 && !visits.some((v) => v.status === "Consulting");
  const action =
    tab === "Accounts"
      ? "Account"
      : tab === "Patients" && staff
        ? "Patient"
        : tab === "Doctors" && admin
          ? "Doctor"
          : !doc
            ? "Appointment"
            : "";
  const edit = (type, item = {}) => {
    say("");
    open({ type, item });
  };
  const hour = +now.slice(11, 13);
  const title =
    tab === "Overview"
      ? "Good " +
        (hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening") +
        ", " +
        user.name.split(" ")[0]
      : tab;
  const descriptions = {
    Overview: pretty(today, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
    Appointments: "Manage your schedule in Cairo local time.",
    Queue: "Live check-ins and consultations by doctor.",
    Patients: "Patient profiles and contact information.",
    Doctors: "Specialties, fees and working hours.",
    Billing: "Completed visits, invoices and payment status.",
    Prescriptions: "Prescriptions from your visits.",
    Accounts: "Manage access and linked profiles.",
    Analytics: "Collections, visit volumes and assistant activity.",
  };
  return (
    <div className="layout">
      {menu && (
        <button
          className="scrim"
          aria-label="Dismiss menu"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={"sidebar " + (menu ? "expanded" : "")}>
        <div className="flex justify-between items-center">
          {brand}
          <button
            className="mobileOnly icon"
            onClick={() => setMenu(false)}
            aria-label="Close menu"
          >
            <X />
          </button>
        </div>
        <nav>
          {tabs.map((t, i) => {
            const Icon = icons[t];
            return (
              <React.Fragment key={t}>
                {(i === 0 || t === "Analytics") && (
                  <small>{i === 0 ? "Workspace" : "Management"}</small>
                )}
                <button
                  aria-label={t}
                  aria-current={tab === t ? "page" : undefined}
                  className={tab === t ? "selected" : ""}
                  onClick={() => nav(t)}
                >
                  <Icon size={19} />
                  {t}
                  {t === "Queue" && !!waiting.length && <b>{waiting.length}</b>}
                </button>
              </React.Fragment>
            );
          })}
          {admin && (
            <button
              className="aiLink"
              onClick={() => {
                setMenu(false);
                openAI("text");
              }}
            >
              <Sparkles size={19} />
              Flow Assistant
            </button>
          )}
        </nav>
        <footer>
          <div>
            <Avatar name={user.name} />
            <div>
              <h4>{user.name}</h4>
              <small>{user.role}</small>
            </div>
          </div>
          <button onClick={() => run("logout", {}, "POST", "")}>
            <LogOut size={17} />
            Sign out
          </button>
        </footer>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <button
            className="mobileOnly icon"
            aria-label="Open menu"
            onClick={() => setMenu(true)}
          >
            <Menu />
          </button>
          <div className="crumb">
            <MapPin size={17} />
            Cairo Clinic
            <ChevronRight size={15} />
            <b>{tab}</b>
          </div>
          <div className="flex items-center gap-4 ml-auto">
            <span className="time">
              <Clock3 size={15} />
              {now.slice(11)} Cairo
            </span>
            <span className="live">
              <i />
              Live
            </span>
            <Avatar name={user.name} />
          </div>
        </div>
        <main>
          <header>
            <div>
              <h1>{title}</h1>
              <p>{descriptions[tab]}</p>
            </div>
            {action && (
              <button
                className="primary"
                onClick={() =>
                  edit(action, action === "Appointment" && day ? { day } : {})
                }
              >
                <Plus size={17} />
                New {action.toLowerCase()}
              </button>
            )}
            {call && (
              <button
                className="primary"
                onClick={() =>
                  run("visits/" + waiting[0]._id, { action: "call" }, "PUT")
                }
              >
                Call next · #{waiting[0].ticket}
              </button>
            )}
          </header>
          {!modal && notice}
          {tab === "Analytics" ? (
            <>
              <Analytics d={d} />
              <AuditLog d={d} />
            </>
          ) : (
            <Records
              {...{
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
              }}
            />
          )}
          <p className="fineprint">
            {d.demo ? "Fictional demo · " : ""}Cairo local time · Wait estimates
            assume 30 minutes per visit
          </p>
        </main>
      </div>
      {admin && (
        <button
          className="fab"
          title="Speak to Flow Assistant"
          aria-label="Speak to Flow Assistant"
          onClick={() => openAI("voice")}
        >
          <Mic size={25} />
        </button>
      )}
      {modal && (
        <Editor
          {...modal}
          {...{ d, run, notice, busy }}
          close={() => {
            open(null);
            say("");
          }}
        />
      )}
      {admin && (
        <Assistant
          key={user._id}
          config={d.assistant}
          mode={ai}
          close={() => openAI("")}
          refresh={load}
          viewBooking={(result) => {
            openAI("");
            nav("Appointments");
            date(result.date);
            search(result.patient);
          }}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
