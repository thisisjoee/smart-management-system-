import { chromium } from "playwright";
import assert from "node:assert/strict";
import { once } from "node:events";
import m from "mongoose";
import { DateTime } from "luxon";
import { db } from "../scripts/run.js";
import { app } from "../server/app.js";
import { Audit, Visit, clock } from "../server/models.js";
import { zone } from "../server/rules.js";
assert(db);
delete process.env.LLM_API_KEY;
process.env.STT_PROVIDER = "browser";
process.env.TTS_PROVIDER = "browser";
process.env.VOICE_LANGUAGE = "en-US";
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const url = (app.locals.testOrigin =
  "http://127.0.0.1:" + server.address().port);
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());
page.setDefaultTimeout(4500);
const click = (name, root = page) =>
  root.getByRole("button", { name, exact: true }).first().click();
const field = (name) => page.locator('[name="' + name + '"]');
const shot = async (name) => {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "docs/" + name + ".png" });
};
const login = async (role) => {
  await page.goto(url);
  await field("email").fill(role + "@demo.test");
  await field("password").fill("Clinic384!");
  await click("Sign in");
  await page.getByText("Today’s schedule").waitFor();
  console.log(role);
};
const logout = async () => {
  await click("Sign out");
  await field("email").waitFor();
};
const ask = async (text) => {
  await page.getByLabel("Message", { exact: true }).fill(text);
  await click("Send request");
};
const checkWidth = async () =>
  assert(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    "Page overflows the viewport.",
  );
// Test-only substitutes for browser speech hardware. All app/API/DB paths stay real.
await page.addInitScript(() => {
  window.voiceMode = "denied";
  window.spoken = [];
  window.SpeechRecognition = class {
    start() {
      this.onstart();
      setTimeout(() => {
        if (window.voiceMode === "denied")
          this.onerror({ error: "not-allowed" });
        else if (window.voiceMode === "interrupted")
          this.onerror({ error: "aborted" });
        else
          this.onresult({
            resultIndex: 0,
            results: [{ 0: { transcript: window.voiceMode }, isFinal: true }],
          });
      }, 60);
    }
    abort() {}
    stop() {
      this.onend();
    }
  };
  Object.defineProperty(window, "speechSynthesis", {
    value: {
      cancel() {},
      speak(u) {
        window.spoken.push(u.text);
        setTimeout(() => u.onend?.(), 30);
      },
    },
  });
});
try {
  await page.goto(url);
  await page.getByText(/Quick sign-in/).waitFor();
  await shot("signin");
  await login("admin");
  await shot("overview");
  await page.setViewportSize({ width: 1024, height: 768 });
  await checkWidth();
  await page.setViewportSize({ width: 1440, height: 960 });
  await click("Next week");
  await click("Today");
  await click("Speak to Flow Assistant");
  await page.getByText(/Microphone permission denied/).waitFor();
  await page.evaluate(() => (window.voiceMode = "interrupted"));
  await click("Start listening");
  await page.getByText(/Listening interrupted/).waitFor();
  await page.evaluate(
    () => (window.voiceMode = "How many patients are waiting?"),
  );
  await click("Start listening");
  await page
    .getByText(/waiting on/)
    .first()
    .waitFor();
  assert(
    await page.evaluate(() =>
      window.spoken.some((s) => s.includes("waiting on")),
    ),
  );
  console.log(
    "PASS simulated microphone denial, interruption, transcription and spoken reply",
  );
  await ask("Book Ahmed Hassan with Dr. Sara tomorrow at 4");
  await page.getByText("Confirm booking").waitFor();
  assert.equal(await Audit.countDocuments(), 0);
  await shot("assistant");
  await click("Confirm booking");
  await page.getByText(/Booked · Ahmed/).waitFor();
  assert.equal(await Audit.countDocuments(), 1);
  await click("View appointment");
  await page
    .locator("article")
    .filter({ hasText: "Ahmed Hassan" })
    .filter({ hasText: "16:00" })
    .waitFor();
  await click("Flow Assistant");
  await ask("Move it to Thursday morning");
  await click("09:00", page.locator(".samples"));
  await click("Confirm move");
  await page.getByText(/Rescheduled · Ahmed/).waitFor();
  await ask("Cancel it");
  await click("Discard");
  assert.equal(await Audit.countDocuments(), 2);
  await click("Close assistant");
  await click("Analytics");
  await page.getByText("Confirmed assistant actions").waitFor();
  await page.getByLabel("Chart range").selectOption("14");
  await shot("analytics");
  await click("Doctors");
  await click("New doctor");
  await field("name").fill("Demo Specialist");
  await field("email").fill("sample-doctor@demo.test");
  await field("password").fill("Clinic384!");
  await field("specialty").fill("Family medicine");
  await click("Fri");
  await click("Save");
  const doctor = page.locator("article").filter({ hasText: "Demo Specialist" });
  await doctor.getByText(/Fri/).waitFor();
  await click("Edit", doctor);
  await field("fee").fill("720");
  await click("Save");
  await doctor.getByText(/720 EGP/).waitFor();
  await click("Delete", doctor);
  await doctor.waitFor({ state: "hidden" });
  await click("Accounts");
  await page
    .getByText(/doctor2@demo.test/)
    .first()
    .waitFor();
  await click("Patients");
  await click("New patient");
  await field("name").fill("Rami Example");
  await field("phone").fill("01012345678");
  await field("dob").fill("1992-02-01");
  await field("email").fill("rami@demo.test");
  await field("password").fill("Clinic384!");
  await click("Save");
  const row = page.locator("article").filter({ hasText: "Rami Example" });
  await click("Edit", row);
  await field("name").fill("Rami Edited");
  await click("Save");
  await click(
    "Delete",
    page.locator("article").filter({ hasText: "Rami Edited" }),
  );
  await page.getByText("Rami Edited").waitFor({ state: "hidden" });
  console.log(
    "PASS calendar, assistant card, confirmations, discard, analytics and patient CRUD",
  );
  await logout();
  await login("doctor");
  await click("Call next · #1");
  await click("Queue");
  await click("Notes");
  await page.locator("textarea").fill("Fictional visit");
  await click("Save");
  await click("Prescribe");
  await page.locator("textarea").fill("Teaching example only");
  await click("Save");
  await page.getByText(/Prescription · Teaching/).waitFor();
  await shot("consult");
  await click("Complete");
  await page.getByText(/Prescription · Teaching/).waitFor({ state: "hidden" });
  await logout();
  await login("receptionist");
  await click("Appointments");
  const first = page
    .locator("article")
    .filter({ hasText: "Laila Samir" })
    .filter({ hasText: "10:00" })
    .filter({ hasText: clock().slice(0, 10) });
  await click(
    "Check in",
    page
      .locator("article")
      .filter({ hasText: "Ziad Tarek" })
      .filter({ hasText: "12:00" })
      .filter({ hasText: clock().slice(0, 10) }),
  );
  await page
    .getByText(/Ticket #3/)
    .first()
    .waitFor();
  await click("Record payment", first);
  await first.getByText(/Paid · 450/).waitFor();
  assert.equal(await page.getByText(/Prescription · Teaching/).count(), 0);
  await logout();
  await login("patient");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.getByText("Today’s schedule").waitFor();
  await checkWidth();
  await shot("patient");
  await click("New appointment");
  const day = DateTime.fromISO(clock(), { zone }).plus({ days: 2 }).toISODate();
  await field("day").fill(day);
  await page
    .locator(".slots span")
    .filter({ hasText: "10:00" })
    .first()
    .click({ force: true });
  await click("Save");
  await page.getByText("Changes saved").waitFor();
  await click("Open menu");
  await click("Appointments");
  const booking = page
    .locator("article")
    .filter({ hasText: day })
    .filter({ hasText: "10:00" });
  await click("Move", booking);
  await page
    .locator(".slots span")
    .filter({ hasText: "11:30" })
    .first()
    .click({ force: true });
  await click("Save");
  await click(
    "Cancel",
    page
      .locator("article")
      .filter({ hasText: day })
      .filter({ hasText: "11:30" }),
  );
  await page
    .locator("article")
    .filter({ hasText: day })
    .getByText("Cancelled", { exact: true })
    .waitFor();
  await checkWidth();
  await click("Open menu");
  await logout();
  await login("admin");
  await checkWidth();
  await shot("mobile");
  await click("Open menu");
  await click("Flow Assistant");
  await ask("Show unpaid invoices");
  await page.getByText(/unpaid invoices totaling/).waitFor();
  await checkWidth();
  await click("Close assistant");
  await click("Open menu");
  await logout();
  await click("Create patient account");
  await field("name").fill("Example Patient");
  await field("phone").fill("01011111111");
  await field("dob").fill("1999-07-01");
  await field("email").fill("example@demo.test");
  await field("password").fill("Clinic384!");
  await click("Register");
  await page.getByText("Please sign in.").waitFor();
  await login("example");
  await page.getByText("No appointments on this day.").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS doctor, reception, mobile booking, rescheduling, cancellation, session restore and mobile assistant",
  );
} catch (e) {
  console.log(
    errors,
    await page
      .locator("body")
      .innerText()
      .then((x) => x.slice(-1400)),
  );
  await page.screenshot({ path: "dist/failed.png" });
  throw e;
} finally {
  await browser.close();
  server.close();
  await m.disconnect();
  await db.stop();
}
