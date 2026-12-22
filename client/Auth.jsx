import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  AudioLines,
  Clock3,
  ShieldCheck,
  Stethoscope,
  CalendarCheck,
  UserRound,
  Headphones,
  HeartPulse,
} from "lucide-react";
import { brand, Field, PatientFields, api } from "./common";
export default function Auth({ page, nav, run, busy, notice, token }) {
  const [demo, show] = useState(false);
  useEffect(() => {
    api("config")
      .then((r) => show(r.demo))
      .catch(() => {});
  }, []);
  const auth = ["Sign in", "Register", "Forgot password", "Reset"].includes(
    page,
  )
    ? page
    : "Sign in";
  const enter = auth === "Sign in";
  const post = {
    "Sign in": "login",
    Register: "signup",
    "Forgot password": "forgot",
    Reset: "reset",
  };
  const heading = {
    "Sign in": "Welcome back",
    Register: "Patient registration",
    "Forgot password": "Forgot password?",
    Reset: "Set a new password",
  };
  return (
    <div className="login">
      <aside>
        {brand}
        <section>
          <div className="kicker">
            <i />
            CAIRO CLINIC
          </div>
          <h1>
            One place for
            <br />
            your <em>clinic day.</em>
          </h1>
          <p>
            Manage appointments, follow the live queue and keep your team in
            sync.
          </p>
          <div className="visual" aria-hidden="true">
            <div className="orbit">
              <i />
              <i />
              <i />
              <div>
                <HeartPulse size={62} strokeWidth={1.6} />
              </div>
            </div>
            <div className="float a">
              <CalendarCheck size={17} />
              Appointments
            </div>
            <div className="float b">
              <AudioLines size={18} />
              Flow Assistant
            </div>
            <div className="float c">
              <Clock3 size={16} />
              Live queue
            </div>
          </div>
        </section>
        <small>ClinicFlow &nbsp; / &nbsp; Outpatient operations</small>
      </aside>
      <div className="authBody">
        <div className="mobileBrand">{brand}</div>
        <div className="authCard">
          <h2>{heading[auth]}</h2>
          <p>
            {enter
              ? "Sign in to your clinic workspace."
              : auth === "Register"
                ? "Create an account to book your first visit."
                : auth === "Reset"
                  ? "Use at least eight characters."
                  : "Enter your email to request a reset link."}
          </p>
          <form
            key={auth}
            onSubmit={(e) => {
              e.preventDefault();
              const b = Object.fromEntries(new FormData(e.target));
              run(
                post[auth],
                { ...b, token },
                "POST",
                auth === "Forgot password"
                  ? "If registered, check your inbox."
                  : enter
                    ? ""
                    : "Please sign in.",
              );
            }}
          >
            {auth === "Register" && <PatientFields />}
            {auth !== "Reset" && (
              <Field
                name="email"
                label="Email address"
                type="email"
                placeholder="you@example.com"
                autoComplete="email"
              />
            )}
            {auth !== "Forgot password" && (
              <Field
                name="password"
                label="Password"
                type="password"
                autoComplete={enter ? "current-password" : "new-password"}
                minLength={8}
                placeholder="At least 8 characters"
              />
            )}
            {enter && (
              <button
                type="button"
                className="link justify-self-end"
                onClick={() => nav("Forgot password")}
              >
                Forgot password?
              </button>
            )}
            <button className="submit" disabled={busy}>
              {busy
                ? "Please wait…"
                : auth === "Forgot password"
                  ? "Send reset link"
                  : auth}
              <ArrowRight size={17} />
            </button>
            {notice}
          </form>
          <div className="signup">
            {enter ? "New patient? " : ""}
            <button
              className="link"
              onClick={() => nav(enter ? "Register" : "Sign in")}
            >
              {enter ? "Create patient account" : "Back to sign in"}
            </button>
          </div>
          {demo && enter && (
            <section className="demo">
              <small>Fictional demo · Quick sign-in</small>
              <div className="grid grid-cols-2 gap-2">
                {["admin", "doctor", "receptionist", "patient"].map(
                  (role, i) => {
                    const Icon = [
                      ShieldCheck,
                      Stethoscope,
                      Headphones,
                      UserRound,
                    ][i];
                    return (
                      <button
                        key={role}
                        className="outlineBtn"
                        disabled={busy}
                        onClick={() =>
                          run(
                            "login",
                            {
                              email: role + "@demo.test",
                              password: "Clinic384!",
                            },
                            "POST",
                            "",
                          )
                        }
                      >
                        <Icon size={16} />
                        {role}
                      </button>
                    );
                  },
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
