import "dotenv/config";
import express from "express";
import cookies from "cookie-parser";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import mail from "nodemailer";
import { rateLimit } from "express-rate-limit";
import m from "mongoose";
import {
  Audit,
  User,
  Doctor,
  Patient,
  Visit,
  Rx,
  Bill,
  clock,
  profileFor,
} from "./models.js";
import {
  book,
  changeBooking,
  valid,
  check,
  canSchedule,
  available,
} from "./rules.js";
import { assistantRoutes, assistantConfig } from "./assistant.js";
m.set("transactionAsyncLocalStorage", true);
const local = ["demo", "test", "local"].includes(process.argv[2]);
const secret = local ? crypto.randomUUID() : process.env.JWT_SECRET;
const origin = local ? "http://localhost:3850" : process.env.APP_URL;
const password = (p) => {
  valid(
    typeof p === "string" && p.length >= 8 && Buffer.byteLength(p) <= 72,
    "Password must be 8-72 bytes and at least eight characters",
  );
  return bcrypt.hash(p, 10);
};
const email = (b) => {
  valid(typeof b.email === "string" && b.email.length < 255);
  return b.email.trim().toLowerCase();
};
const digest = (t) => crypto.createHash("sha256").update(t).digest("hex");
export async function account(b, id, actor) {
  let user = id ? await User.findById(id).orFail() : new User({ role: b.role });
  if (actor === "receptionist") check(user.role === "patient");
  if (id && b.role && b.role !== user.role) {
    check(
      actor === "admin" && b.changeRole === true,
      "Use the role editor to change a role.",
    );
    valid(["admin", "receptionist", "patient", "doctor"].includes(b.role));
    await removeProfile(user);
    user.role = b.role;
    user.version++;
  }
  valid(typeof b.name === "string" && b.name.trim());
  user.name = b.name.trim();
  user.email = email(b);
  if (!id || b.password) {
    user.hash = await password(b.password);
    user.version++;
  }
  if (id && user.isModified("email")) user.version++;
  user.reset = undefined;
  user.expires = undefined;
  await user.save();
  const Model = profileFor(user.role);
  if (!Model) return;
  if (user.role === "doctor") {
    valid(
      typeof b.specialty === "string" &&
        b.specialty.trim() &&
        typeof b.days === "string" &&
        /^[0-6]{1,7}$/.test(b.days),
      "Enter specialty and working days.",
    );
    valid(
      ["start", "end", "fee"].every(
        (key) =>
          ["string", "number"].includes(typeof b[key]) &&
          String(b[key]).trim() &&
          Number.isInteger(+b[key]),
      ),
      "Use whole hours and a fee in EGP.",
    );
    if (id) {
      const doctor = await Doctor.findOne({ user: id });
      if (doctor) {
        const future = await Visit.find({
          doctor: doctor.id,
          status: "Booked",
          slot: { $gt: clock() },
        });
        valid(
          future.every((v) => canSchedule(b, v.slot)),
          "Move conflicting future bookings before changing hours.",
        );
      }
    }
  } else
    valid(
      typeof b.phone === "string" && /^\+?[0-9]{8,15}$/.test(b.phone),
      "Enter a phone number of 8–15 digits.",
    );
  const data =
    user.role === "doctor"
      ? {
          specialty: b.specialty,
          days: b.days,
          start: +b.start,
          end: +b.end,
          fee: +b.fee,
        }
      : { phone: b.phone, dob: b.dob };
  if (user.role === "doctor")
    valid(
      Number.isInteger(data.start) &&
        Number.isInteger(data.end) &&
        data.start < data.end,
      "Check working hours",
    );
  else
    valid(
      /^\d{4}-\d\d-\d\d$/.test(b.dob) &&
        new Date(b.dob).toISOString().startsWith(b.dob) &&
        b.dob <= clock().slice(0, 10),
      "Check birth date",
    );
  return Model.findOneAndUpdate(
    { user: user.id },
    { ...data, user: user.id, name: user.name },
    { upsert: true, returnDocument: "after", runValidators: true },
  );
}
async function removeProfile(target) {
  const Model = profileFor(target.role);
  if (!Model) return;
  const p = await Model.findOne({ user: target.id }).orFail();
  check(
    !(await Visit.exists({ [target.role]: p.id })),
    "Profile has linked appointments",
    409,
  );
  await p.deleteOne();
}
export const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  next();
});
app.use(cookies());
const api = express.Router();
app.use("/api", api);
api.use(express.json({ limit: "24kb" }));
api.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method !== "GET") {
    check(
      req.get("X-Clinic") === "1" &&
        (!req.get("origin") ||
          req.get("origin") ===
            ((process.argv[2] === "test" && app.locals.testOrigin) || origin)),
      "Invalid request origin",
    );
    req.body ??= {};
    valid(
      typeof req.body === "object" &&
        !Array.isArray(req.body) &&
        Object.values(req.body).every((v) =>
          ["string", "number", "boolean"].includes(typeof v),
        ),
    );
  }
  next();
});
const limit = rateLimit({
  windowMs: 600000,
  limit: 30,
  message: { error: "Try again later" },
});
api.get("/config", (req, res) => res.json({ demo: local }));
api.post("/login", limit, async ({ body: b }, res) => {
  const u = await User.findOne({ email: email(b) }).select("+hash");
  check(
    u &&
      typeof b.password === "string" &&
      Buffer.byteLength(b.password) <= 72 &&
      (await bcrypt.compare(b.password, u.hash)),
    "Incorrect email or password",
    401,
  );
  res
    .cookie(
      "clinicflow",
      jwt.sign({ jti: crypto.randomUUID(), id: u.id, v: u.version }, secret, {
        expiresIn: "6h",
      }),
      {
        httpOnly: true,
        sameSite: "strict",
        secure: origin.startsWith("https"),
        maxAge: 21600000,
      },
    )
    .json({});
});
api.post("/logout", (req, res) => res.clearCookie("clinicflow").json({}));
api.post("/signup", limit, async ({ body: b }, res) => {
  await m.connection.transaction(() => account({ ...b, role: "patient" }));
  res.json({});
});
api.post("/forgot", limit, async ({ body: b }, res) => {
  const address = email(b);
  check(
    !local && process.env.SMTP_URL && process.env.MAIL_FROM,
    "Email service is not configured",
    503,
  );
  const token = crypto.randomBytes(32).toString("hex");
  const u = await User.findOneAndUpdate(
    { email: address },
    { reset: digest(token), expires: Date.now() + 900000 },
  );
  if (u)
    await mail.createTransport(process.env.SMTP_URL).sendMail({
      from: process.env.MAIL_FROM,
      to: address,
      text: origin + "/#reset=" + token,
      subject: "Reset ClinicFlow password within 15 minutes",
    });
  res.json({});
});
api.post("/reset", limit, async ({ body: b }, res) => {
  valid(typeof b.token === "string");
  valid(
    await User.findOneAndUpdate(
      { reset: digest(b.token), expires: { $gt: new Date() } },
      {
        $set: { hash: await password(b.password) },
        $unset: { reset: 1, expires: 1 },
        $inc: { version: 1 },
      },
    ),
    "Invalid or expired link",
  );
  res.json({});
});
async function context(req) {
  let token;
  try {
    token = jwt.verify(req.cookies.clinicflow, secret);
  } catch {
    check(false, "Sign in required", 401);
  }
  const user = await User.findOne({ _id: token.id, version: token.v });
  check(user, "Sign in required", 401);
  const role = user.role,
    staff = ["admin", "receptionist"].includes(role);
  const profile = staff
    ? null
    : await profileFor(role).findOne({ user: user.id }).orFail();
  return {
    sessionId: token.jti,
    user,
    role,
    staff,
    scope: staff ? {} : { [role]: profile.id },
  };
}
assistantRoutes(api, context);
api.get("/slots", async (req, res) => {
  const { staff, role, scope } = await context(req);
  check(staff || role === "patient");
  const { doctor, day, patient } = req.query;
  valid(
    m.isObjectIdOrHexString(doctor) &&
      (!staff || m.isObjectIdOrHexString(patient)),
  );
  const d = await Doctor.findById(doctor).orFail();
  res.json({ slots: await available(d, day, scope.patient || patient) });
});
api.get("/data", async (req, res) => {
  const { user, role, staff, scope } = await context(req);
  const visits = await Visit.find(scope)
    .select(role === "doctor" ? "" : "-notes")
    .sort("slot");
  const linked = { appointment: { $in: visits.map((v) => v.id) } };
  const patients = await Patient.find(
    staff
      ? {}
      : {
          _id: {
            $in:
              role === "patient"
                ? [scope.patient]
                : visits.map((v) => v.patient),
          },
        },
  ).lean();
  if (staff) {
    const emails = await User.find({
      _id: { $in: patients.map((p) => p.user) },
    }).select("email");
    const table = new Map(emails.map((u) => [u.id, u.email]));
    for (const p of patients) p.email = table.get(String(p.user));
  }
  const doctors = await Doctor.find(
    role === "doctor" ? { _id: scope.doctor } : {},
  );
  const users = role === "admin" ? await User.find() : [];
  const prescriptions = ["doctor", "patient"].includes(role)
    ? await Rx.find(linked)
    : [];
  const invoices = role === "doctor" ? [] : await Bill.find(linked);
  const queue = {};
  for (const v of visits.filter((x) => x.status === "Waiting")) {
    const ahead = await Visit.countDocuments({
      doctor: v.doctor,
      day: v.day,
      $or: [
        { status: "Waiting", ticket: { $lt: v.ticket } },
        { status: "Consulting" },
      ],
    });
    queue[v.id] = ahead;
  }
  res.json({
    user,
    visits,
    patients,
    doctors,
    users,
    prescriptions,
    invoices,
    queue,
    demo: local,
    ...(role === "admin"
      ? {
          assistant: assistantConfig(),
          audit: await Audit.find()
            .sort("-createdAt")
            .limit(30)
            .select("-confirmation"),
        }
      : {}),
    now: clock(),
  });
});
const write = (verb, path, fn) =>
  api[verb](path, async (req, res) => {
    await m.connection.transaction(async () => {
      const ctx = await context(req);
      await fn(ctx, req.body, req.params.id);
    });
    res.json({});
  });
for (const [verb, path] of [
  ["post", "/users"],
  ["put", "/users/:id"],
])
  write(verb, path, async ({ staff, role, user }, b, id) => {
    check(staff);
    if (id && role === "admin" && b.changeRole) {
      await guardAdmin(user, await User.findById(id).orFail());
    }
    if (role === "receptionist") {
      check(!b.role || b.role === "patient");
      b.role = "patient";
      if (id) {
        check(!b.password);
        b.email = (await User.findById(id).orFail()).email;
      }
    }
    await account(b, id, role);
  });
async function guardAdmin(user, target) {
  // Serializes cross-demotions and concurrent admin deletion.
  await User.updateOne({ _id: user.id }, { $inc: { __v: 1 } });

  check(
    !target.equals(user) &&
      !(
        target.role === "admin" &&
        (await User.countDocuments({ role: "admin" })) <= 1
      ),
    "Cannot remove current or last admin",
  );
}
write("delete", "/users/:id", async ({ user, role }, b, id) => {
  check(role === "admin");
  const target = await User.findById(id).orFail();
  await guardAdmin(user, target);
  await removeProfile(target);
  await target.deleteOne();
});
write("post", "/visits", book);
write("delete", "/visits/:id", async ({ role }, b, id) => {
  check(role === "admin");
  const v = await Visit.findById(id).orFail();
  valid(v.status === "Cancelled", "Only cancelled bookings can be deleted.");
  await v.deleteOne();
});
write("put", "/visits/:id", async (ctx, b, id) => {
  const { scope, role, staff } = ctx;
  if (staff && b.action === "undoCheckin") {
    const v = await Visit.findById(id).orFail();
    valid(v.status === "Waiting", "Only waiting patients can leave the queue.");
    v.status = "Booked";
    v.ticket = undefined;
    await v.save();
    return;
  }
  if (role !== "doctor") return changeBooking(ctx, b, id);
  const v = await Visit.findOne({ ...scope, _id: id }).orFail();
  if (b.action === "call") {
    const next = await Visit.findOne({
      ...scope,
      day: clock().slice(0, 10),
      status: "Waiting",
    }).sort("ticket");
    valid(next?.equals(v), "Call the first waiting ticket");
    v.status = "Consulting";
  } else {
    valid(
      v.status === "Consulting" ||
        (v.status === "Completed" && b.action === "notes"),
    );
    valid(["notes", "complete"].includes(b.action));
    if (b.action === "notes") {
      valid(typeof b.notes === "string");
      v.notes = b.notes;
    } else {
      v.status = "Completed";
      await new Bill({ appointment: id, amount: v.fee }).save();
    }
  }
  await v.save();
});
for (const verb of ["post", "put", "delete"])
  write(verb, "/prescriptions/:id", async ({ role, scope }, b, id) => {
    check(role === "doctor");
    const v = await Visit.findOne({ ...scope, _id: id }).orFail();
    valid(["Consulting", "Completed"].includes(v.status));
    if (verb === "delete")
      return Rx.findOneAndDelete({ appointment: id }).orFail();
    valid(typeof b.text === "string");
    if (verb === "post")
      return new Rx({ appointment: id, text: b.text }).save();
    await Rx.findOneAndUpdate(
      { appointment: id },
      { text: b.text },
      { runValidators: true },
    ).orFail();
  });
write("post", "/invoices", async ({ staff }, b) => {
  check(staff);
  const visit = await Visit.findById(b.appointment).orFail();
  valid(visit.status === "Completed", "Only completed visits can be billed.");
  await Bill.create({ appointment: visit.id, amount: visit.fee });
});
write("delete", "/invoices/:id", async ({ role }, b, id) => {
  check(role === "admin");
  const bill = await Bill.findById(id).orFail();
  valid(!bill.paid, "Paid invoices cannot be removed.");
  await bill.deleteOne();
});
write("put", "/invoices/:id", async ({ staff }, b, id) => {
  check(staff);
  const bill = await Bill.findById(id).orFail();
  if (b.amount !== undefined) {
    valid(
      !bill.paid && b.paid === undefined && /^\d{1,6}$/.test(String(b.amount)),
      "Use a whole EGP amount on an unpaid invoice.",
    );
    bill.amount = +b.amount;
  } else {
    valid(
      typeof b.paid === "boolean" && bill.paid !== b.paid,
      "Payment status has changed. Refresh and retry.",
    );
    bill.paid = b.paid;
    bill.paidAt = b.paid ? new Date() : undefined;
  }
  await bill.save();
});
api.use((req, res) => res.status(404).json({ error: "Unknown endpoint" }));
api.use((err, req, res, next) => {
  if (err.type === "entity.too.large")
    return res.status(413).json({ error: "Request too large." });
  const duplicate = err.code === 11000;
  const bad = [
    "ValidationError",
    "CastError",
    "RangeError",
    "SyntaxError",
  ].includes(err.name);
  res
    .status(
      err.publicStatus ||
        (duplicate
          ? 409
          : bad
            ? 400
            : err.name === "DocumentNotFoundError"
              ? 404
              : 500),
    )
    .json({
      error: err.publicStatus
        ? err.message
        : duplicate
          ? "Conflict. Check email, reserved slot or active consultation. Refresh and retry."
          : bad
            ? "Check required fields, email, phone and dates."
            : err.name === "DocumentNotFoundError"
              ? "Record unavailable"
              : "Request failed",
    });
});
if (!["dev", "local"].includes(process.argv[2]))
  app.use(express.static("dist/flow"));
