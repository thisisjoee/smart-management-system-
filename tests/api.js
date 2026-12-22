import crypto from "node:crypto";
import { User } from "../server/models.js";
import { db } from "../scripts/run.js";
import { app } from "../server/app.js";
import request from "supertest";
import assert from "node:assert/strict";
import mongoose from "mongoose";
assert(db);
function session() {
  const agent = request.agent(app);
  return async (path, b, method = b ? "post" : "get", expected = 200) => {
    let r = agent[method]("/api/" + path).set("X-Clinic", "1");
    if (b) r.send(b);
    const res = await r;
    if (expected)
      assert.equal(res.status, expected, path + " " + res.body.error);
    return expected ? res.body : res.status;
  };
}
try {
  const [a, r, d, p, q] = Array.from({ length: 5 }, session);
  const password = "Clinic384!";
  await p(
    "login",
    { email: "patient@demo.test", password: "wrong" },
    "post",
    401,
  );
  for (const [agent, name] of [
    [a, "admin"],
    [r, "receptionist"],
    [d, "doctor"],
    [p, "patient"],
    [q, "patient2"],
  ])
    await agent("login", { email: name + "@demo.test", password });
  const b = {
    name: "Test Person",
    email: "sample@demo.test",
    password,
    phone: "01234567890",
    dob: "1990-01-01",
    role: "admin",
  };
  const s = session();
  await s("signup", b);
  await s("login", b);
  assert.equal((await s("data")).user.role, "patient");
  await p("users", b, "post", 403);
  await r("users", b, "post", 403);
  const token = crypto.randomUUID();
  await User.updateOne(
    { email: b.email },
    {
      reset: crypto.createHash("sha256").update(token).digest("hex"),
      expires: Date.now() + 10000,
    },
  );
  await s("reset", { token, password: "Replacement384!" });
  await s("reset", { token, password }, "post", 400);
  await s("data", undefined, "get", 401);
  await s("login", { email: b.email, password: "Replacement384!" });
  console.log("PASS single-use reset and session invalidation");
  console.log("PASS authentication and escalation");
  const data = await a("data");
  await a("users/" + data.user._id, {}, "delete", 403);
  await a("users/" + data.patients[0].user, {}, "delete", 409);
  for (const role of ["patient", "doctor", "receptionist"]) {
    const input = {
      ...b,
      email: role + "x@demo.test",
      role,
      start: 9,
      end: 18,
      fee: 100,
      specialty: "Demo",
      days: "01234",
    };
    await a("users", input);
    const id = (await a("data")).users.find((u) => u.email === input.email)._id;
    await a("users/" + id, { ...input, name: "Changed" }, "put");
    const out = await a("data");
    assert.equal(out.users.find((u) => u._id === id).name, "Changed");
    if (role !== "receptionist")
      assert.equal(out[role + "s"].find((x) => x.user === id).name, "Changed");
    await a("users/" + id, {}, "delete");
    assert(!(await a("data")).users.some((x) => x._id === id));
  }
  console.log("PASS account and profile CRUD and guards");
  const date = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
  const slot = {
    doctor: data.doctors[0]._id,
    patient: data.patients[1]._id,
    slot: date + "T09:00",
  };
  for (const time of ["09:15", "23:00"])
    await p("visits", { ...slot, slot: date + "T" + time }, "post", 400);
  assert.deepEqual(
    (await Promise.all([p, q].map((f) => f("visits", slot, "post", 0)))).sort(),
    [200, 409],
  );
  const winner = (await p("data")).visits.length === 2 ? p : q,
    other = winner === p ? q : p;
  const v = (await winner("data")).visits.at(-1);
  assert.equal(v.patient, (await winner("data")).patients[0]._id);
  await other("visits/" + v._id, { action: "cancel" }, "put", 404);
  await winner("visits", { ...slot, doctor: data.doctors[1]._id }, "post", 409);
  await winner("visits/" + v._id, { action: "cancel" }, "put");
  await other("visits", slot);
  console.log(
    "PASS ownership, invalid slots, racing reservations and rebooking",
  );
  const [first, second, third] = data.visits.map((x) => "visits/" + x._id);
  await r(third, { action: "checkin" }, "put");
  await r(third, { action: "undoCheckin" }, "put");
  const removed = (await a("data")).visits.find(
    (v) => "visits/" + v._id === third,
  );
  assert.equal(removed.status, "Booked");
  assert(!removed.ticket);
  await r(third, { action: "checkin" }, "put");
  await a(third, {}, "delete", 400);
  await a("visits/" + v._id, {}, "delete");
  await a("visits/" + v._id, {}, "delete", 404);
  await a(
    "users/" + data.user._id,
    { ...b, role: "receptionist", changeRole: true },
    "put",
    403,
  );
  await a(
    "users/" + data.patients[0].user,
    { ...b, role: "admin", changeRole: true },
    "put",
    409,
  );
  const registered = (await a("data")).users.find((u) => u.email === b.email);
  await a(
    "users/" + registered._id,
    { ...b, role: "receptionist", changeRole: true },
    "put",
  );
  assert(!(await a("data")).patients.some((p) => p.user === registered._id));
  await s("data", undefined, "get", 401);
  await request(app).post("/api/signup").send(b).expect(403);
  await request(app)
    .post("/api/login")
    .set("Origin", "https://invalid.example")
    .set("X-Clinic", "1")
    .send(b)
    .expect(403);
  await request(app)
    .post("/api/login")
    .type("json")
    .send("{bad json")
    .expect(400);
  console.log(
    "PASS undo check-in, cancellation deletion, role changes, session and origin guards",
  );
  await d(second, { action: "call" }, "put", 400);
  await d(first, { action: "call" }, "put");
  await d(second, { action: "call" }, "put", 409);
  await d(first, { action: "notes", notes: "Demo visit" }, "put");
  const rx = "prescriptions/" + data.visits[0]._id;
  await d(rx, { text: "Sample" });
  await d(rx, { text: "Updated" }, "put");
  assert.equal((await p("data")).prescriptions[0].text, "Updated");
  for (const f of [q, r]) {
    assert.equal((await f("data")).prescriptions.length, 0);
    await f(rx, {}, "delete", 403);
  }
  assert(!(await r("data")).visits[0].notes);
  await d(rx, {}, "delete");
  await d(first, { action: "complete" }, "put");
  const total = async () =>
    (await a("data")).invoices.reduce((n, i) => n + (i.paid ? i.amount : 0), 0);
  assert.equal(await total(), 0);
  await r(
    "invoices/" + (await r("data")).invoices[0]._id,
    { paid: true },
    "put",
  );
  assert.equal(await total(), 450);
  const invoice = "invoices/" + (await r("data")).invoices[0]._id;
  assert((await r("data")).invoices[0].paidAt);
  await p(invoice, { paid: false }, "put", 403);
  await a(invoice, {}, "delete", 400);
  await r(invoice, { paid: false }, "put");
  assert.equal(await total(), 0);
  await r(invoice, { amount: -20 }, "put", 400);
  await r(invoice, { amount: 495 }, "put");
  assert.equal((await p("data")).invoices[0].amount, 495);
  await r(invoice, {}, "delete", 403);
  await a(invoice, {}, "delete");
  assert.equal((await a("data")).invoices.length, 0);
  await r("invoices", { appointment: data.visits[0]._id });
  await r("invoices", { appointment: data.visits[0]._id }, "post", 409);
  await r("invoices", { appointment: data.visits[1]._id }, "post", 400);
  await d(first, { action: "notes", notes: "Updated notes" }, "put");
  await d(first, { action: "notes", notes: "" }, "put");
  assert.equal((await d("data")).visits[0].notes, "");
  await p("logout", {});
  await p("data", undefined, "get", 401);
  console.log(
    "PASS queue, clinical privacy, prescription CRUD, billing and logout",
  );
} finally {
  await mongoose.disconnect();
  await db.stop();
}
