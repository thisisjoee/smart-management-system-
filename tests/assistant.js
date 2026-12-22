import { db } from "../scripts/run.js";
import { app, account } from "../server/app.js";
import { Visit, Audit, Patient, Doctor, clock } from "../server/models.js";
import { DateTime } from "luxon";
import { zone } from "../server/rules.js";
import request from "supertest";
import assert from "node:assert/strict";
import m from "mongoose";
import http from "node:http";
assert(db);
delete process.env.LLM_API_KEY;
process.env.STT_PROVIDER = "browser";
const agent = async (role) => {
  const session = request.agent(app);
  const send = async (path, body, status = 200) => {
    const res = await session
      .post("/api/" + path)
      .set("X-Clinic", "1")
      .send(body);
    assert.equal(res.status, status, path + " " + JSON.stringify(res.body));
    return res.body;
  };
  await send("login", { email: role + "@demo.test", password: "Clinic384!" });
  return send;
};
const msg = "assistant/message",
  approve = "assistant/confirm",
  reset = "assistant/reset";
let provider;
try {
  const admin = await agent("admin");
  const ask = async (text, lang = "en-US") => admin(msg, { text, lang });
  const confirm = async (card, status = 200) =>
    admin(approve, { id: card.id, confirm: true }, status);
  for (const role of ["receptionist", "patient", "doctor"]) {
    const send = await agent(role);
    await send(msg, { text: "waiting" }, 403);
    await send(approve, {}, 403);
    await send("assistant/transcribe", {}, 403);
  }
  await admin(msg, { text: "book", action: "book" }, 400);
  await admin(msg, { text: "a".repeat(501) }, 400);
  await admin("assistant/transcribe", {}, 503);
  assert.equal((await ask("How many patients are waiting?")).rows.length, 2);
  assert.equal((await ask("Show me today's appointments.")).rows.length, 3);
  assert.equal((await ask("Show me unpaid invoices.")).rows.length, 0);
  assert.match(
    (await ask("How much revenue did we collect this month?")).reply,
    /0 EGP/,
  );
  assert.equal(
    (await ask("Which doctor is available tomorrow afternoon?")).rows.length,
    3,
  );
  assert.equal((await ask("كام واحد في الانتظار؟", "ar-EG")).rows.length, 2);
  assert.match((await ask("Prescribe medication")).reply, /Medical/);
  console.log(
    "PASS assistant permissions, strict input, English and Arabic reads",
  );
  const tomorrow = DateTime.fromISO(clock(), { zone })
    .plus({ days: 1 })
    .toISODate();
  const uncertain = await ask("Book Ahmed Hassan with Dr. Sara 03/04 at 4");
  assert(!uncertain.card && uncertain.reply.includes("single date"));
  const clarified = await ask("tomorrow");
  assert.equal(clarified.card.next, tomorrow + "T16:00");
  await admin(reset, {});
  assert(
    (await ask("الفواتير غير المدفوعة", "ar-EG")).reply.includes("فواتير"),
  );
  const query = "Book Ahmed Hassan with Dr. Sara tomorrow at 4.";
  const { card } = await ask(query);
  assert.equal(card.next, tomorrow + "T16:00");
  assert.equal(card.patient, "Ahmed Hassan");
  assert.equal((await ask("yes")).card.id, card.id);
  assert.equal(await Visit.countDocuments(), 3);
  await admin(
    approve,
    { id: card.id, confirm: true, next: tomorrow + "T10:00" },
    400,
  );
  await admin(approve, { id: card.id, confirm: false }, 400);
  await (
    await agent("admin")
  )(approve, { id: card.id, confirm: true }, 409);
  const race = await Promise.allSettled([confirm(card), confirm(card)]);
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
  assert.match(
    race.find((x) => x.status === "rejected").reason.message,
    /expired|previous request/,
  );
  assert.equal(await Visit.countDocuments(), 4);
  await confirm(card, 409);
  assert.equal(await Audit.countDocuments(), 1);
  const slots = await ask("Move Ahmed's appointment to Thursday morning.");
  assert(slots.options.includes("09:00"), JSON.stringify(slots));
  const move = await ask("9 am");
  assert.equal(move.card.previous, card.next);
  assert(move.card.next.endsWith("09:00"));
  await confirm(move.card);
  const cancel = await ask("Cancel it");
  assert.equal(cancel.card.previous, move.card.next);
  await confirm(cancel.card);
  assert.equal(await Visit.countDocuments({ status: "Cancelled" }), 1);
  assert.deepEqual(
    (await Audit.find().sort("createdAt")).map((a) => a.action),
    ["book", "move", "cancel"],
  );
  console.log(
    "PASS context, explicit confirmation, tamper and replay guards, audit",
  );
  const draft = await ask(
    "احجز احمد حسن مع دكتورة سارة بكرة الساعة ٤",
    "ar-EG",
  );
  assert.equal(draft.card.next, card.next);
  await admin(reset, {});
  await confirm(draft.card, 409);
  const { card: conflict } = await ask(query);
  const doctor = await Doctor.findOne({ name: "Sara Fawzy" });
  await admin("visits", {
    patient: (await Patient.findOne({ name: "Yara Amin" })).id,
    doctor: doctor.id,
    slot: card.next,
  });
  await confirm(conflict, 409);
  assert.equal(await Audit.countDocuments(), 3);
  const full = await ask(query);
  assert(!full.card && !full.options.includes("16:00"));
  const candidate = await admin(msg, { choice: 0 });
  assert(candidate.card);
  await admin(reset, {});
  await account({
    name: "Ahmed Ali",
    email: "ahmed2@demo.test",
    password: "Clinic384!",
    phone: "01234567890",
    dob: "1990-01-01",
    role: "patient",
  });
  const names = await ask("Book Ahmed with Sara tomorrow at 11");
  assert.equal(names.options.length, 2);
  const selected = await admin(msg, {
    choice: names.options.findIndex((x) => x.includes("Hassan")),
  });
  assert.equal(selected.card.patient, "Ahmed Hassan");
  await confirm(selected.card);
  const toCancel = await ask("Cancel the appointment at 11 AM.");
  assert(!toCancel.card && toCancel.options.length === 1);
  const before = await admin(msg, { choice: 0 });
  await Visit.updateOne(
    { slot: before.card.previous },
    { $set: { slot: tomorrow + "T15:30" } },
  );
  await confirm(before.card, 409);
  console.log(
    "PASS ambiguity, Arabic proposal, discard, stale records and slot conflict",
  );
  // Exercise the HTTP adapters against a test-only loopback tool server.
  let mode = "normal",
    received = "";
  provider = http.createServer(async (req, res) => {
    const buffers = [];
    for await (const part of req) buffers.push(part);
    received = Buffer.concat(buffers).toString();
    if (mode === "failure") {
      res.writeHead(503);
      return res.end();
    }
    if (req.url.includes("transcriptions"))
      return res.end(JSON.stringify({ text: "how many waiting" }));
    const args = {
      action: "book",
      day: tomorrow,
      time: "12:00",
      period: "any",
      month: false,
    };
    if (mode === "bad") args.query = { $where: "no" };
    if (mode === "medical") args.action = "diagnose";
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              tool_calls: [
                {
                  function: {
                    name: mode === "tool" ? "write_to_db" : "clinic_request",
                    arguments: JSON.stringify(args),
                  },
                },
              ],
            },
          },
        ],
      }),
    );
  });
  await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
  process.env.LLM_BASE_URL = "http://127.0.0.1:" + provider.address().port;
  process.env.LLM_API_KEY = "test-only";
  process.env.LLM_MODEL = "test-model";
  await admin(reset, {});
  const intent = await ask(
    "Please arrange a visit for Ahmed Hassan with Dr. Sara",
  );
  assert.equal(intent.card.next, tomorrow + "T12:00");
  assert(!/ahmed|hassan|sara|01000000000/i.test(received));
  for (mode of ["bad", "medical", "tool", "failure"])
    await admin(msg, { text: "test" }, 502);
  assert.equal(await Audit.countDocuments(), 4);
  delete process.env.LLM_API_KEY;
  await admin(reset, {});
  const expires = await ask(
    "Book Ahmed Hassan with Dr. Sara tomorrow at 13:00",
  );
  const original = Date.now;
  try {
    Date.now = () => original() + 121000;
    await confirm(expires.card, 409);
  } finally {
    Date.now = original;
  }
  process.env.STT_PROVIDER = "remote";
  process.env.STT_API_KEY = "test-only";
  process.env.STT_BASE_URL = process.env.LLM_BASE_URL;
  const stt = request.agent(app);
  await stt
    .post("/api/login")
    .set("X-Clinic", "1")
    .send({ email: "admin@demo.test", password: "Clinic384!" })
    .expect(200);
  const clip = () =>
    stt
      .post("/api/assistant/transcribe")
      .set("X-Clinic", "1")
      .type("audio/webm")
      .send(Buffer.from("fixture"));
  await clip().expect(502);
  mode = "normal";
  assert.equal((await clip().expect(200)).body.text, "how many waiting");
  console.log(
    "PASS redaction, structured provider contract, rejected tools and speech transport failures",
  );
} finally {
  provider?.close();
  await m.disconnect();
  await db.stop();
}
