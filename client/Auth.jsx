import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  AudioLines,
  Clock3,
  ShieldCheck,
  Stethoscope,
  CalendarCheck,
  HeartPulse,
  MailCheck,
  KeyRound,
} from "lucide-react";
import { brand, Field, PatientFields, api } from "./common";
import googleLogo from "./google.png";

let googleScript;
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!googleScript) {
    googleScript = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const fail = () => {
        script.remove();
        googleScript = null;
        reject(Error("Google sign-in could not load. Check your connection or use email."));
      };
      const timeout = setTimeout(fail, 12000);
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => {
        clearTimeout(timeout);
        if (window.google?.accounts?.id) resolve(window.google.accounts.id);
        else fail();
      };
      script.onerror = () => {
        clearTimeout(timeout);
        fail();
      };
      document.head.appendChild(script);
    });
  }
  return googleScript;
}

function GoogleButton({ clientId, busy, submit }) {
  const target = useRef(null);
  const latest = useRef(submit);
  latest.current = submit;
  const [attempt, retry] = useState(0);
  const [status, change] = useState("loading");
  const [explain, toggle] = useState(false);
  useEffect(() => {
    if (!clientId) return;
    let active = true;
    const node = target.current;
    change("loading");
    Promise.all([loadGoogle(), api("google/start", {})])
      .then(([google, { nonce }]) => {
        if (!active) return;
        google.initialize({
          client_id: clientId,
          nonce,
          auto_select: false,
          callback: ({ credential }) => {
            if (active) latest.current("google", { credential });
          },
        });
        google.renderButton(node, {
          type: "standard",
          size: "large",
          text: "continue_with",
          width: Math.min(400, node.clientWidth),
        });
        change("ready");
      })
      .catch(() => { if (active) change("error"); });
    return () => {
      active = false;
      node.replaceChildren();
    };
  }, [clientId, attempt]);
  return (
    <div className="googleAuth">
      {clientId ? (
        <>
          <div ref={target} className="googleTarget" inert={busy} />
          {status === "loading" && <small role="status">Loading Google sign-in…</small>}
          {status === "error" && (
            <button type="button" className="outlineBtn" onClick={() => retry(attempt + 1)}>
              Google sign-in unavailable · Retry
            </button>
          )}
        </>
      ) : (
        <>
          <button type="button" className="googleSetup" disabled={busy}
            aria-expanded={explain} onClick={() => toggle(!explain)}>
            <img src={googleLogo} width="20" height="20" alt="" />
            Continue with Google
            <small>Setup needed</small>
          </button>
          {explain && (
            <small role="status">Google sign-in needs a Google web client ID. Set GOOGLE_CLIENT_ID on the server and restart ClinicFlow. You can still sign in with email.</small>
          )}
        </>
      )}
      <div className="authDivider">or use email</div>
    </div>
  );
}

export default function Auth({ resetToken, clearToken }) {
  const [config, configure] = useState(null);
  const [page, go] = useState(resetToken === null ? "login" : "reset");
  const [busy, wait] = useState(false);
  const [address, remember] = useState("");
  const [google, identify] = useState(null);
  const [googleAttempt, retryGoogle] = useState(0);
  const [message, say] = useState("");
  const [error, fail] = useState("");
  useEffect(() => {
    api("config")
      .then(configure)
      .catch(() => fail("Sign-in settings unavailable. Please reload the page."));
  }, []);
  const enter = page === "login";
  const onboarding = page === "patient" || page === "link";
  const forgot = page === "forgot";
  const reset = page === "reset";
  const [heading, intro, action] = {
    login: ["Welcome back", "Sign in to your clinic workspace.", "Sign in"],
    signup: ["Patient registration", "Create an account to book your first visit.", "Create account"],
    link: ["Connect Google", "Enter your existing ClinicFlow password once to link your account.", "Link and sign in"],
    patient: ["Complete your profile", "Add your details to register as a patient with Google.", "Create patient account"],
    forgot: ["Forgot password?", "Enter your clinic account email to receive a reset link.", "Send reset link"],
    sent: ["Check your email", "If an account exists for " + address + ", a reset link will arrive shortly. It expires in 15 minutes. Check your spam folder too."],
    reset: ["Choose a new password", "Use at least eight characters. Changing your password signs you out on all devices.", "Save new password"],
  }[page];
  function navigate(next, note = "") {
    if (reset) clearToken();
    identify(null);
    fail("");
    say(note);
    go(next);
  }
  async function submit(path, body) {
    if (busy) return;
    wait(true);
    fail("");
    say("");
    try {
      const result = await api(path, body);
      if (path === "forgot") navigate("sent");
      else if (path === "signup") navigate("login", "Account created. Sign in to continue.");
      else if (path === "reset") navigate("login", "Password updated. Sign in with your new password.");
      else if (path === "google" && result.step) {
        identify(result);
        remember(result.email);
        go(result.step);
      } else {
        // Load the signed-in workspace in a fresh document without the Google SDK.
        window.location.replace("/");
      }
    } catch (e) {
      if (path === "google") retryGoogle((n) => n + 1);
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  function send(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (reset) {
      if (body.password !== body.confirmPassword) return fail("The two passwords must match.");
      return submit("reset", { password: body.password, token: resetToken });
    }
    if (onboarding) return submit("google/finish", { ...body, flowId: google.flowId });
    remember(body.email);
    submit(page, body);
  }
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

          {page === "sent" && <MailCheck className="authSymbol" aria-hidden="true" />}
          {(reset || forgot) && <KeyRound className="authSymbol" aria-hidden="true" />}
          <h2>{heading}</h2>
          <p>{intro}</p>
          {(enter || page === "signup") && config && !config.demo && (
            <GoogleButton key={googleAttempt} clientId={config.googleClientId} busy={busy} submit={submit} />
          )}
          {page === "sent" ? (
            <button className="submit w-full" onClick={() => navigate("login")}>Back to sign in</button>
          ) : (
            <form key={page} onSubmit={send}>
              {onboarding && <div className="linkedAddress">{google.email}</div>}
              {(page === "signup" || page === "patient") && (
                <PatientFields item={google || {}} />
              )}
              {!reset && !onboarding && (
                <Field
                  name="email"
                  label="Email address"
                  type="email"
                  value={address}
                  placeholder="you@example.com"
                  autoComplete="email"
                  onChange={(e) => remember(e.target.value)}
                />
              )}
              {!forgot && page !== "patient" && (
                <Field
                  name="password"
                  label={reset ? "New password" : page === "link" ? "ClinicFlow password" : "Password"}
                  type="password"
                  autoComplete={enter || page === "link" ? "current-password" : "new-password"}
                  minLength={8}
                  placeholder={enter || page === "link" ? "Enter your password" : "At least 8 characters"}
                />
              )}
              {reset && (
                <Field
                  name="confirmPassword"
                  label="Confirm new password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  placeholder="Repeat your new password"
                />
              )}
              {(enter || page === "link") && !config?.demo && (
                <button type="button" className="link justify-self-end" disabled={busy}
                  onClick={() => navigate("forgot")}>
                  Forgot password?
                </button>
              )}
              {forgot && config && !config.resetAvailable && (
                <small role="status">Reset email is unavailable. The clinic needs to configure SMTP_URL and MAIL_FROM on the server.</small>
              )}
              {message && <div className="authSuccess" role="status">{message}</div>}
              {error && <div role="alert">{error}</div>}
              <button className="submit" disabled={busy || (forgot && !config?.resetAvailable)}>
                {busy ? "Please wait…" : action}
                <ArrowRight size={17} />
              </button>
              {reset && error && (
                <button type="button" disabled={busy} className="link" onClick={() => navigate("forgot")}>
                  Request another reset link
                </button>
              )}
            </form>
          )}
          <div className="signup">
            {enter ? "New patient? " : page === "sent" ? "No email yet? " : ""}
            <button className="link" disabled={busy}
              onClick={() => navigate(enter ? "signup" : page === "sent" ? "forgot" : "login")}>
              {enter ? "Create patient account" : page === "sent" ? "Request another link" : "Back to sign in"}
            </button>
          </div>
          {config?.demo && enter && (
            <section className="demo">
              <small>Fictional demo · Quick sign-in</small>
              <div className="grid grid-cols-2 gap-2">
                {[
                  ["admin", "Admin"],
                  ["doctor", "Dr. Nour Ali"],
                  ["doctor2", "Dr. Karim Omar"],
                  ["doctor3", "Dr. Sara Fawzy"],
                ].map(([account, label]) => {
                  const Icon = account === "admin" ? ShieldCheck : Stethoscope;
                  return (
                    <button
                      key={account}
                      className="outlineBtn"
                      disabled={busy}
                      onClick={() =>
                        submit("login", {
                          email: account + "@demo.test",
                          password: "Clinic384!",
                        })
                      }
                    >
                      <Icon size={16} />
                      {label}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
