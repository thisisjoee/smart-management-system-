import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { rateLimit } from "express-rate-limit";
import mail from "nodemailer";
import mongoose from "mongoose";
import { User } from "./models.js";
import { check, valid } from "./rules.js";

const minute = 60_000;
const random = () => crypto.randomBytes(32).toString("hex");
const digest = (value) => crypto.createHash("sha256").update(value).digest("hex");
const googleKeys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

export function email(b) {
  valid(typeof b.email === "string" && b.email.length < 255);
  const address = b.email.trim().toLowerCase();
  valid(/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address), "Enter a valid email address.");
  return address;
}
export function password(value) {
  valid(
    typeof value === "string" && value.length >= 8 && Buffer.byteLength(value) <= 72,
    "Use at least eight characters and at most 72 bytes.",
  );
  return bcrypt.hash(value, 10);
}
async function verifyPassword(user, value) {
  check(
    user?.hash && typeof value === "string" && Buffer.byteLength(value) <= 72 &&
      (await bcrypt.compare(value, user.hash)),
    "Incorrect email or password.",
    401,
  );
}

export function authRoutes(api, { origin, local, secret, account }) {
  // Only public web client IDs can be returned by /config.
  const configuredId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const googleClientId = !local && /^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(configuredId)
    ? configuredId : "";
  if (!local && configuredId && !googleClientId)
    console.warn("GOOGLE_CLIENT_ID must be a Google web client ID ending in .apps.googleusercontent.com.");
  const resetAvailable = Boolean(!local && process.env.SMTP_URL && process.env.MAIL_FROM);
  const limit = rateLimit({
    windowMs: 10 * minute,
    limit: 30,
    message: { error: "Too many attempts. Please try again later." },
  });
  const cookie = { httpOnly: true, sameSite: "strict", secure: origin?.startsWith("https:") };
  function signIn(res, user) {
    const token = jwt.sign(
      { jti: crypto.randomUUID(), id: user.id, v: user.version },
      secret,
      { expiresIn: "6h" },
    );
    res.cookie("clinicflow", token, { ...cookie, maxAge: 360 * minute }).json({});
  }
  api.get("/config", (req, res) => res.json({ demo: local, googleClientId, resetAvailable }));
  api.post("/login", limit, async ({ body }, res) => {
    const user = await User.findOne({ email: email(body) }).select("+hash");
    await verifyPassword(user, body.password);
    signIn(res, user);
  });
  api.post("/logout", (req, res) => res.clearCookie("clinicflow", cookie).json({}));
  api.post("/signup", limit, async ({ body }, res) => {
    await mongoose.connection.transaction(() => account({ ...body, role: "patient" }));
    res.json({});
  });

  // The browser receives a challenge and an independent HTTP-only cookie.
  // Each verified identity can finish just one link or patient registration.
  const flows = new Map();
  const flowCookie = { ...cookie, path: "/api/google" };
  const expired = "Google sign-in expired. Please start again.";
  setInterval(() => {
    for (const [key, flow] of flows)
      if (flow.until <= Date.now()) flows.delete(key);
  }, minute).unref();
  api.post("/google/start", rateLimit({ windowMs: minute, limit: 30 }), (req, res) => {
    check(googleClientId, "Google sign-in is not configured.", 503);
    flows.delete(req.cookies.clinicflow_google);
    const key = random(), nonce = random();
    flows.set(key, { nonce, until: Date.now() + 10 * minute });
    res.cookie("clinicflow_google", key, { ...flowCookie, maxAge: 10 * minute })
      .json({ nonce });
  });
  api.post("/google", limit, async (req, res) => {
    const key = req.cookies.clinicflow_google;
    const flow = flows.get(key);
    check(googleClientId && flow?.nonce && flow.until > Date.now(), expired, 401);
    const { credential } = req.body;
    valid(typeof credential === "string" && credential.length <= 8192);
    let identity;
    try {
      const result = await jwtVerify(credential, googleKeys, {
        algorithms: ["RS256"],
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: googleClientId,
        requiredClaims: ["exp", "iat", "sub", "nonce", "email"],
        maxTokenAge: "10min",
      });
      identity = result.payload;
    } catch {
      check(false, "Google could not be verified. Retry or sign in with email.", 401);
    }
    check(
      identity.nonce === flow.nonce && identity.email_verified === true &&
        typeof identity.sub === "string" && identity.sub.length > 0 &&
        (!identity.azp || identity.azp === googleClientId),
      "Choose a verified Google account and try again.",
      401,
    );
    check(flows.delete(key), expired, 401);
    const address = email(identity);
    const user = await User.findOne({ email: address }).select("+googleSub");
    if (user?.googleSub) {
      check(user.googleSub === identity.sub, "Sign in with the linked Google account.", 403);
      res.clearCookie("clinicflow_google", flowCookie);
      return signIn(res, user);
    }
    check(
      !(await User.exists({ googleSub: identity.sub })),
      "Your clinic email has changed. Contact the clinic to update your account.",
      409,
    );
    check(
      user || address.endsWith("@gmail.com") || identity.hd,
      "Register with email first, then connect Google using your ClinicFlow password.",
      403,
    );
    const pending = random(), flowId = random();
    flows.set(pending, {
      flowId, email: address, sub: identity.sub, userId: user?.id,
      until: Date.now() + 5 * minute,
    });
    res.cookie("clinicflow_google", pending, { ...flowCookie, maxAge: 5 * minute })
      .json({
        step: user ? "link" : "patient",
        flowId,
        email: address,
        name: typeof identity.name === "string" ? identity.name.slice(0, 80) : "",
      });
  });
  api.post("/google/finish", limit, async (req, res) => {
    const key = req.cookies.clinicflow_google;
    const flow = flows.get(key);
    const b = req.body;
    check(flow?.flowId && flow.flowId === b.flowId && flow.until > Date.now(), expired, 401);
    check(!flow.busy, "Google sign-in already in progress.", 409);
    flow.busy = true;
    try {
      const user = await mongoose.connection.transaction(async () => {
        if (flow.userId) {
          const existing = await User.findOne({
            _id: flow.userId, email: flow.email, googleSub: { $exists: false },
          }).select("+hash");
          await verifyPassword(existing, b.password);
          existing.googleSub = flow.sub;
          return existing.save();
        }
        const patient = await account({
          role: "patient", email: flow.email, name: b.name, dob: b.dob, phone: b.phone,
        }, undefined, undefined, flow.sub);
        return User.findById(patient.user).orFail();
      });
      flows.delete(key);
      res.clearCookie("clinicflow_google", flowCookie);
      signIn(res, user);
    } finally {
      flow.busy = false;
    }
  });

  const recoveryLimit = rateLimit({
    windowMs: 15 * minute,
    limit: 3,
    keyGenerator: (req) => digest(email(req.body)),
    message: { error: "Please wait before requesting another reset link." },
  });
  api.post("/forgot", limit, recoveryLimit, async ({ body }, res) => {
    const address = email(body);
    check(resetAvailable, "Password reset email is not configured. Contact the clinic.", 503);
    const token = random(), reset = digest(token);
    const user = await User.findOneAndUpdate(
      { email: address },
      { reset, expires: Date.now() + 15 * minute },
    );
    // Same response for every address, independent of mail delivery.
    res.status(202).json({});
    if (!user) return;
    const link = new URL("/#reset=" + token, origin).href;
    try {
      const transport = mail.createTransport({
        url: process.env.SMTP_URL,
        requireTLS: true,
        connectionTimeout: 10000,
        socketTimeout: 20000,
      });
      await transport.sendMail({
        from: process.env.MAIL_FROM,
        to: { address: user.email },
        subject: "Reset your ClinicFlow password",
        text: [
          "Open this link to choose a new ClinicFlow password.",
          link,
          "It expires in 15 minutes and works once.",
          "If you didn't request a password reset, you can ignore this email.",
        ].join("\n\n"),
      });
    } catch {
      console.error("Password reset email failed. Check SMTP_URL and MAIL_FROM.");
      await User.updateOne(
        { _id: user.id, reset },
        { $unset: { reset: 1, expires: 1 } },
      ).catch(() => console.error("Could not invalidate undelivered reset link."));
    }
  });
  api.post("/reset", limit, async ({ body }, res) => {
    check(!local, "Password reset requires the connected clinic.", 503);
    const invalid = "This link has expired or was already used. Request another link.";
    valid(typeof body.token === "string" && /^[a-f0-9]{64}$/.test(body.token), invalid);
    const hash = await password(body.password);
    const user = await User.findOneAndUpdate(
      { reset: digest(body.token), expires: { $gt: new Date() } },
      { $set: { hash }, $unset: { reset: 1, expires: 1 }, $inc: { version: 1 } },
    );
    valid(user, invalid);
    res.clearCookie("clinicflow", cookie).json({});
  });
}
