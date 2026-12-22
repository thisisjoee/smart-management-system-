import React, { useState, useEffect, useRef } from "react";
import {
  Mic,
  Volume2,
  VolumeX,
  Check,
  X,
  RotateCcw,
  Sparkles,
  Send,
  Square,
  ShieldCheck,
} from "lucide-react";
import { api, Wave } from "./common";
import { useVoice } from "./voice";
const suggestions = [
  "Show today’s appointments",
  "How many patients are waiting?",
  "Book Ahmed Hassan with Dr. Sara tomorrow at 4",
  "Show unpaid invoices",
  "Revenue this month",
];
const arabic = [
  "مواعيد النهارده",
  "كام واحد في الانتظار؟",
  "احجز احمد حسن مع دكتورة سارة بكرة الساعة ٤",
  "الفواتير غير المدفوعة",
  "إيرادات الشهر",
];
function Review({ card, busy, discard, approve }) {
  const task = {
    book: "Book appointment",
    move: "Move appointment",
    cancel: "Cancel appointment",
  }[card.action];
  return (
    <div className="review">
      <small className="flex items-center gap-2">
        <ShieldCheck size={16} />
        Admin confirmation · 2 min
      </small>
      <h3>{task}</h3>
      <dl>
        {[
          ["Patient", card.patient + " · " + card.patientRef],
          ["Doctor", "Dr. " + card.doctor + " · " + card.doctorRef],
          ["Current", card.previous?.replace("T", " ")],
          ["New time", card.next?.replace("T", " ")],
          [
            "Fee",
            card.action === "cancel"
              ? "No invoice"
              : (card.oldFee != null && card.oldFee !== card.fee
                  ? card.oldFee + " → "
                  : "") +
                card.fee +
                " EGP",
          ],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      <div className="flex gap-2">
        <button className="outlineBtn" disabled={busy} onClick={discard}>
          Discard
        </button>
        <button disabled={busy} onClick={approve}>
          <Check size={16} />
          Confirm{" "}
          {card.action === "book"
            ? "booking"
            : card.action === "move"
              ? "move"
              : "cancellation"}
        </button>
      </div>
    </div>
  );
}
export default function Assistant({
  config,
  close,
  mode,
  refresh,
  viewBooking,
}) {
  const [lang, language] = useState(config.language),
    [messages, update] = useState([]),
    [input, set] = useState(""),
    [busy, wait] = useState(false);
  const end = useRef(null);
  const voice = useVoice(config, lang, (text) => send(text));
  const listening = voice.state === "listening",
    speaking = voice.state === "speaking";
  const ar = lang === "ar-EG";
  const audioAvailable = config.tts === "browser" && !!window.speechSynthesis;
  const last = messages.at(-1);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);
  useEffect(() => {
    if (mode === "voice" && !busy) voice.listen();
    if (!mode) voice.interrupt();
  }, [mode]);
  const visible = useRef(false);
  visible.current = !!mode;
  async function request(endpoint, body, caption) {
    if (busy) return;
    voice.interrupt();
    voice.fail("");
    wait(true);
    update((prev) => [...prev, { user: true, reply: caption }]);
    try {
      const result = await api("assistant/" + endpoint, { ...body, lang });
      if (result.saved) await refresh();
      update((prev) => [...prev, result]);
      if (visible.current) voice.speak(result.reply);
    } catch (e) {
      update((prev) => [
        ...prev,
        {
          error: true,
          reply: e.message + " Refresh the schedule before retrying a change.",
        },
      ]);
      if (endpoint === "confirm") await refresh();
    } finally {
      wait(false);
    }
  }
  function send(value) {
    if (!value.trim()) return;
    set("");
    request("message", { text: value.trim() }, value);
  }
  async function reset() {
    voice.interrupt();
    voice.fail("");
    wait(true);
    try {
      await api("assistant/reset", {});
      update([]);
      set("");
    } catch (e) {
      voice.fail(e.message);
    } finally {
      wait(false);
    }
  }
  if (!mode) return null;
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
      className="assistant"
      aria-label="Flow Assistant"
    >
      <div className="voiceHead">
        <div className="flex justify-between items-center gap-2">
          <h3 className="flex gap-2 items-center">
            <Sparkles size={19} />
            Flow Assistant
          </h3>
          <div className="flex gap-1">
            <button
              className="icon"
              onClick={reset}
              disabled={busy}
              aria-label="Clear conversation"
            >
              <RotateCcw />
            </button>
            {audioAvailable && (
              <button
                className="icon"
                onClick={voice.toggle}
                aria-label={
                  voice.sound ? "Mute replies" : "Enable spoken replies"
                }
              >
                {voice.sound ? <Volume2 /> : <VolumeX />}
              </button>
            )}
            <button
              className="icon"
              onClick={close}
              aria-label="Close assistant"
            >
              <X />
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 my-3">
          <button
            className="round"
            aria-label={
              listening
                ? "Finish recording"
                : speaking
                  ? "Interrupt and speak"
                  : "Start listening"
            }
            disabled={
              busy || ["requesting", "transcribing"].includes(voice.state)
            }
            onClick={voice.listen}
          >
            {listening ? <Square size={19} fill="currentColor" /> : <Mic />}
          </button>
          <div className="flex-1 min-w-0">
            <Wave active={listening || speaking || busy} />
            <small role="status">
              {busy
                ? "Working…"
                : {
                    idle: "Tap the mic or type",
                    speaking: "Speaking…",
                    listening: "Listening…",
                    requesting: "Starting microphone…",
                    transcribing: "Transcribing…",
                  }[voice.state]}
            </small>
          </div>
          <select
            aria-label="Voice language"
            value={lang}
            disabled={busy}
            onChange={(e) => {
              voice.interrupt();
              language(e.target.value);
            }}
          >
            <option value="en-US">English</option>
            <option value="ar-EG">مصري</option>
          </select>
        </div>
        {voice.state !== "idle" && (
          <button className="stop" onClick={voice.interrupt}>
            {speaking ? "Stop speaking" : "Discard audio"}
          </button>
        )}
      </div>
      <div className="transcript" aria-live="polite">
        <p className="config">
          {config.llm
            ? "AI model configured"
            : "Local commands · Set LLM_MODEL and LLM_API_KEY for AI."}{" "}
          {config.stt === "remote"
            ? "Audio goes to the configured speech provider."
            : config.stt === "missing"
              ? "Set STT_API_KEY for remote speech."
              : "Browser speech may use online services."}{" "}
          {!audioAvailable ? "Audio replies unavailable." : ""} All times are
          Cairo local.
        </p>
        {!messages.length && (
          <>
            <h3>{ar ? "أقدر أساعدك إزاي؟" : "How can I help?"}</h3>
            <p>
              {ar
                ? "جرب سؤال أو اختار أمر."
                : "Try a request or ask a follow-up. Only the confirmation button can change a booking."}
            </p>
            <div className="samples">
              {(ar ? arabic : suggestions).map((s) => (
                <button
                  dir="auto"
                  key={s}
                  disabled={busy}
                  onClick={() => send(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.user ? "mine" : "theirs"}>
            <div className={"bubble " + (m.error ? "error" : "")} dir="auto">
              {m.reply}
            </div>
            {m.rows?.map((row, j) => (
              <p key={j} className="result">
                {row}
              </p>
            ))}
          </div>
        ))}
        {last?.options?.length > 0 && (
          <div className="samples">
            {last.options.map((option, i) => (
              <button
                key={i}
                disabled={busy}
                onClick={() => request("message", { choice: i }, option)}
              >
                {option}
              </button>
            ))}
          </div>
        )}
        {last?.saved && (
          <button className="link" onClick={() => viewBooking(last)}>
            View appointment
          </button>
        )}
        {last?.card && (
          <Review
            card={last.card}
            busy={busy}
            discard={reset}
            approve={() =>
              request(
                "confirm",
                { id: last.card.id, confirm: true },
                "Confirmed " + last.card.action,
              )
            }
          />
        )}
        {busy && <p>Checking clinic records…</p>}
        <div ref={end} />
      </div>
      <div className="voiceFoot">
        {voice.error && <p role="alert">{voice.error}</p>}
        {voice.partial && <p dir="auto">{voice.partial}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input
            aria-label="Message"
            autoComplete="off"
            maxLength={500}
            dir="auto"
            placeholder={ar ? "اكتب طلبك…" : "Ask Flow…"}
            value={input}
            onChange={(e) => set(e.target.value)}
          />
          <button disabled={busy || !input.trim()} aria-label="Send request">
            <Send size={18} />
          </button>
        </form>
      </div>
    </dialog>
  );
}
