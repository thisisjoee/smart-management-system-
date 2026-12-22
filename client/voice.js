import { useEffect, useRef, useState } from "react";
const problems = {
  "not-allowed":
    "Microphone permission denied. Allow microphone access in your browser or type below.",
  "service-not-allowed":
    "Speech recognition is blocked by this browser. Try typing.",
  "no-speech": "No speech heard. Tap the mic to try again or type below.",
  network: "Speech recognition lost its connection. Please type instead.",
  "audio-capture": "No microphone found. You can still type below.",
  "language-not-supported":
    "Voice recognition is unavailable for this language. Try another language or type.",
  aborted: "Listening interrupted. Tap the mic to resume.",
};
export function useVoice(config, lang, submit) {
  const [state, set] = useState("idle"),
    [error, fail] = useState(""),
    [partial, preview] = useState("");
  const [sound, toggle] = useState(
    config.tts === "browser" && !!window.speechSynthesis,
  );
  const stop = useRef(null),
    epoch = useRef(0);
  function interrupt() {
    ++epoch.current;
    stop.current?.();
    stop.current = null;
    set("idle");
    preview("");
  }
  useEffect(
    () => () => {
      ++epoch.current;
      stop.current?.();
    },
    [],
  );
  function speak(text) {
    interrupt();
    if (!sound) return;
    const id = epoch.current;
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.rate = 1;
      utterance.onend = () => {
        if (id === epoch.current) set("idle");
      };
      utterance.onerror = () => {
        if (id === epoch.current) {
          set("idle");
          fail("Spoken playback unavailable. Read the reply below.");
        }
      };
      stop.current = () => window.speechSynthesis.cancel();
      set("speaking");
      window.speechSynthesis.speak(utterance);
    } catch {
      set("idle");
      fail("Playback unavailable. Read the reply below.");
    }
  }
  async function listen() {
    if (state === "listening") {
      stop.current?.(true);
      return;
    }
    interrupt();
    fail("");
    const id = epoch.current;
    const current = () => id === epoch.current;
    const reject = (message) => {
      if (current()) {
        interrupt();
        fail(message);
      }
    };
    const accept = (value) => {
      if (!current()) return;
      if (!value?.trim()) {
        reject(problems["no-speech"]);
        return;
      }
      interrupt();
      submit(value.trim());
    };
    if (config.stt === "missing")
      return reject(
        "Missing speech API key. Configure STT_API_KEY or use text.",
      );
    if (config.stt === "off")
      return reject("Microphone disabled by STT_PROVIDER. Type below.");
    if (config.stt === "remote") {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        !window.MediaRecorder?.isTypeSupported("audio/webm")
      )
        return reject(
          "This browser cannot record WebM. Use text or a supported browser on HTTPS or localhost.",
        );
      let stream;
      const release = () => stream?.getTracks().forEach((t) => t.stop());
      try {
        set("requesting");
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!current()) {
          release();
          return;
        }
        const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
        const data = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size) data.push(e.data);
        };
        recorder.onerror = () =>
          reject("Recording interrupted. Try again or type instead.");
        recorder.onstop = async () => {
          release();
          if (!current()) return;
          set("transcribing");
          try {
            const audio = new Blob(data, { type: "audio/webm" });
            if (!audio.size) return reject(problems["no-speech"]);
            const result = await fetch(
              "/api/assistant/transcribe?lang=" + lang,
              {
                method: "POST",
                headers: { "X-Clinic": "1", "Content-Type": "audio/webm" },
                body: audio,
                signal: AbortSignal.timeout(22000),
              },
            );
            const decoded = await result.json();
            if (!result.ok) return reject(decoded.error);
            accept(decoded.text);
          } catch {
            reject("Transcription interrupted. Try again or type instead.");
          }
        };
        recorder.start();
        const timer = setTimeout(() => {
          if (current() && recorder.state === "recording") recorder.stop();
        }, 20000);
        stop.current = () => {
          clearTimeout(timer);
          if (recorder.state === "recording") recorder.stop();
          release();
        };
        set("listening");
      } catch (e) {
        release();
        reject(
          problems[
            e.name === "NotAllowedError" ? "not-allowed" : "audio-capture"
          ],
        );
      }
      return;
    }
    const Recognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition)
      return reject(
        "Speech recognition is unavailable here. Type below or use a supported browser.",
      );
    try {
      const rec = new Recognition();
      const timer = setTimeout(() => reject(problems["no-speech"]), 30000);
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.onstart = () => {
        if (current()) set("listening");
      };
      rec.onresult = (e) => {
        if (!current()) return;
        const result = e.results[e.resultIndex];
        if (result.isFinal) accept(result[0].transcript);
        else preview(result[0].transcript);
      };
      rec.onerror = (e) =>
        reject(problems[e.error] || "Speech interrupted. Retry or type below.");
      rec.onend = () => reject(problems["no-speech"]);
      stop.current = (finish) => {
        try {
          if (finish) rec.stop();
          else {
            clearTimeout(timer);
            rec.abort();
          }
        } catch {}
      };
      set("requesting");
      rec.start();
    } catch {
      reject("Cannot start the microphone. Check permissions or type below.");
    }
  }
  return {
    state,
    sound,
    listen,
    speak,
    interrupt,
    error,
    partial,
    fail,
    toggle: () => {
      interrupt();
      toggle(!sound);
    },
  };
}
