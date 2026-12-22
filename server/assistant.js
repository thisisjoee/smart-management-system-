import m from "mongoose";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { Doctor, Patient, Visit, Audit } from "./models.js";
import { check, valid, book, changeBooking } from "./rules.js";
import { configured } from "./language.js";
import { clear, respond } from "./conversation.js";
import { fmt } from "./queries.js";

const threads = new Map();
const ttl = 10 * 60 * 1000;
setInterval(() => {
  for (const [key, s] of threads)
    if (s.expires < Date.now()) threads.delete(key);
}, 60000).unref();
export function assistantConfig() {
  const stt = process.env.STT_PROVIDER || "browser";
  return {
    llm: configured(),
    stt: stt === "remote" && !process.env.STT_API_KEY ? "missing" : stt,
    tts: process.env.TTS_PROVIDER || "browser",
    language: process.env.VOICE_LANGUAGE === "ar-EG" ? "ar-EG" : "en-US",
  };
}
async function confirm(req, context, thread, id) {
  const proposal = thread.pending;
  check(
    proposal && proposal.card.id === id && proposal.until > Date.now(),
    "Draft expired or already used. Ask again.",
    409,
  );
  thread.pending = null;
  const { patient, doctor, visit, card, version } = proposal;
  const { previous, next, action, fee } = card;
  const savedId = await m.connection.transaction(async () => {
    const ctx = await context(req);
    check(ctx.role === "admin");
    const p = await Patient.findById(patient),
      d = await Doctor.findById(doctor);
    const stale = "The booking, profile or fee changed. Ask again.";
    check(
      p &&
        d &&
        p.name === card.patient &&
        d.name === card.doctor &&
        (action === "cancel" || d.fee === fee),
      stale,
      409,
    );
    if (visit)
      check(
        await Visit.exists({
          _id: visit,
          patient,
          doctor,
          status: "Booked",
          slot: previous,
          updatedAt: new Date(version),
        }),
        stale,
        409,
      );
    const saved =
      action === "book"
        ? await book(ctx, { patient, doctor, slot: next })
        : await changeBooking(ctx, { action, slot: next }, visit);
    await Audit.create({
      admin: ctx.user.id,
      appointment: saved.id,
      action,
      previous,
      next,
      confirmation: id,
    });
    return saved.id;
  });
  clear(thread);
  if (action !== "cancel")
    thread.intent = { action, patient, doctor, visit: savedId, period: "any" };
  const verb = { book: "Booked", move: "Rescheduled", cancel: "Cancelled" }[
    action
  ];
  return {
    reply:
      (req.body.lang === "ar-EG"
        ? { book: "تم الحجز", move: "تم التعديل", cancel: "تم الإلغاء" }[action]
        : verb) +
      " · " +
      card.patient +
      " · Dr. " +
      card.doctor +
      " · " +
      fmt(next || previous),
    saved: true,
    date: (next || previous).slice(0, 10),
    patient: card.patient,
  };
}
const language = z.enum(["en-US", "ar-EG"]).optional();
const input = z.union([
  z.strictObject({ text: z.string().trim().min(1).max(500), lang: language }),
  z.strictObject({ choice: z.number().int().nonnegative(), lang: language }),
]);
const approval = z.strictObject({
  id: z.uuid(),
  confirm: z.literal(true),
  lang: language,
});
export function assistantRoutes(api, context) {
  api.use(
    "/assistant",
    rateLimit({
      windowMs: 60000,
      limit: 60,
      message: { error: "Too many requests. Please pause for a minute." },
    }),
    async (req, res, next) => {
      const ctx = await context(req);
      check(ctx.role === "admin" && ctx.sessionId);
      req.assistantKey = ctx.sessionId;
      next();
    },
  );
  api.post(
    "/assistant/transcribe",
    express.raw({ type: "audio/webm", limit: "2mb" }),
    async (req, res) => {
      check(
        assistantConfig().stt === "remote",
        "Configure STT_PROVIDER and STT_API_KEY or use browser speech.",
        503,
      );
      valid(
        Buffer.isBuffer(req.body) && req.body.length > 0,
        "Record a short WebM clip.",
      );
      const form = new FormData();
      form.set(
        "file",
        new Blob([req.body], { type: "audio/webm" }),
        "speech.webm",
      );
      form.set("model", process.env.STT_MODEL || "gpt-transcribe");
      form.set("language", req.query.lang === "ar-EG" ? "ar" : "en");
      const url =
        (process.env.STT_BASE_URL || "https://api.openai.com/v1").replace(
          /\/$/,
          "",
        ) + "/audio/transcriptions";
      try {
        const response = await fetch(url, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(18000),
          headers: { Authorization: "Bearer " + process.env.STT_API_KEY },
          body: form,
        });
        if (!response.ok) throw Error();
        const { text } = await response.json();
        if (typeof text !== "string" || !text.trim() || text.length > 500)
          throw Error();
        res.json({ text });
      } catch {
        check(
          false,
          "Transcription failed. Check speech configuration or type instead.",
          502,
        );
      }
    },
  );
  for (const endpoint of ["message", "confirm", "reset"]) {
    api.post("/assistant/" + endpoint, async (req, res) => {
      const key = req.assistantKey;
      let thread = threads.get(key);
      if (!thread || thread.expires < Date.now()) {
        thread = {};
        clear(thread);
        threads.set(key, thread);
      }
      check(!thread.busy, "Wait for the previous request to finish.", 409);
      thread.expires = Date.now() + ttl;
      thread.busy = true;
      try {
        if (endpoint === "reset") {
          clear(thread);
          return res.json({});
        }
        const data = (endpoint === "confirm" ? approval : input).safeParse(
          req.body,
        );
        valid(data.success, "Invalid assistant request.");
        res.json(
          endpoint === "confirm"
            ? await confirm(req, context, thread, data.data.id)
            : await respond(thread, data.data),
        );
      } finally {
        thread.busy = false;
      }
    });
  }
}
