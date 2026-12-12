"use client";

import { useEffect, useRef, useState } from "react";

type VoiceState = "idle" | "listening" | "processing" | "speaking" | "error";

type SpeechResult = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechResult) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type AskResult = { answer: string; spokenText: string };

function recognitionCtor(): (new () => SpeechRec) | null {
  if (typeof window === "undefined") return null;
  const candidate = window as Window & {
    SpeechRecognition?: new () => SpeechRec;
    webkitSpeechRecognition?: new () => SpeechRec;
  };
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

export function VoiceControls(props: {
  onAsk: (question: string) => Promise<AskResult | null>;
}) {
  const [state, setState] = useState<VoiceState>("idle");
  const [transcript, setTranscript] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const timerRef = useRef<number | null>(null);
  const generation = useRef(0);
  const mode = useRef<VoiceState>("idle");

  function setMode(next: VoiceState) {
    mode.current = next;
    setState(next);
  }

  useEffect(() => {
    const load = () => undefined;
    window.speechSynthesis?.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis?.removeEventListener("voiceschanged", load);
  }, []);

  function stopSpeech() {
    window.speechSynthesis?.cancel();
  }

  function speak(text: string) {
    stopSpeech();
    const token = ++generation.current;
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    utterance.voice = voices.find((voice) => voice.lang === "en-US") ?? voices[0] ?? null;
    utterance.onend = () => {
      if (generation.current === token && mode.current === "speaking") setMode("idle");
    };
    setMode("speaking");
    window.speechSynthesis.speak(utterance);
  }

  async function submit(text: string) {
    const question = text.trim();
    if (!question) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    recRef.current?.abort();
    stopSpeech();
    speak("Looking that up.");
    setMode("processing");
    try {
      const result = await props.onAsk(question);
      if (!result) return;
      speak(result.spokenText);
    } catch (error) {
      setMode("error");
      setNote(error instanceof Error ? error.message : "Voice question failed. Type it instead.");
    }
  }

  function startListening() {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setMode("error");
      setNote("This browser has no speech recognition. Type the question instead.");
      return;
    }
    stopSpeech();
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = "en-US";
    rec.onresult = (event) => {
      let text = "";
      let isFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        text += event.results[i][0].transcript;
        if (event.results[i].isFinal) isFinal = true;
      }
      setTranscript(text);
      if (isFinal) {
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => void submit(text), 800);
      }
    };
    rec.onerror = (event) => {
      const friendly: Record<string, string> = {
        "not-allowed": "Microphone permission was blocked. Type the question instead.",
        "no-speech": "No speech was heard. Type the question instead.",
        network: "Speech recognition needs a network connection. Type the question instead.",
        aborted: "Listening stopped.",
      };
      if (event.error === "aborted") return;
      setMode("error");
      setNote(friendly[event.error] ?? "Listening failed. Type the question instead.");
    };
    rec.onend = () => {
      setState((current) => {
        if (current !== "listening") return current;
        mode.current = "idle";
        return "idle";
      });
    };
    recRef.current = rec;
    setNote(null);
    setMode("listening");
    rec.start();
  }

  function onMic() {
    if (state === "speaking" || state === "processing") {
      stopSpeech();
      startListening();
      return;
    }
    if (state === "listening") {
      recRef.current?.stop();
      setMode("idle");
      return;
    }
    startListening();
  }

  return (
    <section className="rounded-lg border border-stone-300 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="rounded-md border border-stone-400 px-3 py-2 text-sm" onClick={onMic}>
          {state === "listening" ? "Stop mic" : "Push to talk"}
        </button>
        <button
          type="button"
          className="rounded-md border border-stone-400 px-3 py-2 text-sm"
          onClick={() => void submit("Summarize the permits, competitors, demand, and next actions.")}
        >
          Read summary
        </button>
        <span className="text-xs uppercase tracking-wide text-stone-500">{state}</span>
      </div>
      <label className="mt-2 block text-sm" htmlFor="transcript">
        Transcript
        <textarea
          id="transcript"
          className="mt-1 w-full rounded-md border border-stone-300 px-3 py-2"
          value={transcript}
          onChange={(event) => {
            if (timerRef.current) window.clearTimeout(timerRef.current);
            setTranscript(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void submit(transcript);
            }
          }}
        />
      </label>
      {note && <p className="mt-2 text-sm text-amber-900">{note}</p>}
    </section>
  );
}
