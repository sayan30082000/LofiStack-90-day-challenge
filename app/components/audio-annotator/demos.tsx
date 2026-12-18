"use client";

import { useEffect, useState } from "react";
import { AudioAnnotator, annotationsToJSON, type AudioAnnotation } from "@/components/ui/audio-annotator";

/* ---------- Demo audio, synthesised in the browser (no file to download) ---------- */

type Part =
  | { kind: "chime"; at: number }
  | { kind: "voice"; at: number; dur: number; f0: number; seed: number }
  | { kind: "cough"; at: number };

/** Small seeded random numbers, so the demo waveform is the same on every visit. */
function rng(seed: number) {
  let a = seed * 9301 + 49297;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VOWELS = [
  [800, 1200],
  [500, 1900],
  [320, 2300],
  [520, 900],
  [340, 800],
];

/** A speech-like voice: a buzzing tone through vowel filters, in syllables with short pauses between words. */
function voice(ctx: OfflineAudioContext, out: AudioNode, { at, dur, f0, seed }: Extract<Part, { kind: "voice" }>) {
  const r = rng(seed);
  const osc = ctx.createOscillator();
  osc.type = "sawtooth";
  const env = ctx.createGain();
  env.gain.value = 0;
  const f1 = ctx.createBiquadFilter();
  const f2 = ctx.createBiquadFilter();
  for (const f of [f1, f2]) {
    f.type = "bandpass";
    f.Q.value = 6;
    osc.connect(f).connect(env);
  }
  env.connect(out);
  let t = at;
  while (t < at + dur - 0.15) {
    const syl = 0.11 + r() * 0.18;
    const [v1, v2] = VOWELS[Math.floor(r() * VOWELS.length)];
    osc.frequency.setValueAtTime(f0 * (0.85 + r() * 0.35), t);
    f1.frequency.setValueAtTime(v1, t);
    f2.frequency.setValueAtTime(v2, t);
    const peak = 0.5 + r() * 0.5;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.025);
    env.gain.setValueAtTime(peak * 0.8, t + syl - 0.04);
    env.gain.linearRampToValueAtTime(0, t + syl);
    // Mostly short gaps inside words, sometimes a real pause between words.
    t += syl + (r() < 0.22 ? 0.2 + r() * 0.15 : 0.02 + r() * 0.05);
  }
  osc.start(at);
  osc.stop(at + dur);
}

function chime(ctx: OfflineAudioContext, out: AudioNode, at: number) {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    const g = ctx.createGain();
    const t = at + i * 0.22;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.45, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 2.3);
  });
}

function cough(ctx: OfflineAudioContext, out: AudioNode, at: number) {
  const len = Math.floor(ctx.sampleRate * 0.4);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const r = rng(7);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1400;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(1, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.01, at + 0.38);
  src.connect(lp).connect(g).connect(out);
  src.start(at);
}

/** 16-bit mono WAV. */
function toWav(buffer: AudioBuffer): Blob {
  const data = buffer.getChannelData(0);
  const bytes = new ArrayBuffer(44 + data.length * 2);
  const v = new DataView(bytes);
  const text = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + data.length * 2, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, buffer.sampleRate, true);
  v.setUint32(28, buffer.sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 0x7fff, true);
  return new Blob([bytes], { type: "audio/wav" });
}

async function synth(parts: Part[], duration: number): Promise<string> {
  const ctx = new OfflineAudioContext(1, Math.ceil(duration * 22050), 22050);
  const master = ctx.createGain();
  master.gain.value = 0.6;
  master.connect(ctx.destination);
  for (const p of parts) {
    if (p.kind === "voice") voice(ctx, master, p);
    else if (p.kind === "chime") chime(ctx, master, p.at);
    else cough(ctx, master, p.at);
  }
  return URL.createObjectURL(toWav(await ctx.startRendering()));
}

function useSynth(parts: Part[], duration: number) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let made: string | undefined;
    let cancelled = false;
    if (typeof OfflineAudioContext === "undefined") return;
    synth(parts, duration).then((u) => {
      made = u;
      if (cancelled) URL.revokeObjectURL(u);
      else setUrl(u);
    });
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
    // The parts are module constants.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return url;
}

/* ---------- 1. Podcast edit ---------- */

const EPISODE: Part[] = [
  { kind: "chime", at: 0.2 },
  { kind: "voice", at: 3.6, dur: 7.4, f0: 112, seed: 1 },
  { kind: "voice", at: 12, dur: 6, f0: 205, seed: 2 },
  { kind: "cough", at: 18.3 },
  { kind: "voice", at: 18.9, dur: 5.1, f0: 200, seed: 3 },
  { kind: "voice", at: 24.8, dur: 6, f0: 118, seed: 4 },
  { kind: "voice", at: 31.8, dur: 8.2, f0: 210, seed: 5 },
  { kind: "chime", at: 40.8 },
];

const EPISODE_NOTES: AudioAnnotation[] = [
  { id: "intro", type: "segment", start: 0.2, end: 3.3, note: "Intro sting: keep 2 s, then fade it under the host." },
  { id: "guest", type: "marker", start: 12, note: "Guest starts. Chapter: Why we ship every week" },
  { id: "cough", type: "segment", start: 18.25, end: 18.75, note: "Cough: cut it." },
  { id: "quote", type: "marker", start: 31.8, note: "Best line for the trailer." },
];

export function PodcastDemo() {
  const src = useSynth(EPISODE, 44);
  return (
    <div className="w-full min-w-0 max-w-4xl">
      <AudioAnnotator
        src={src}
        title="episode-42-building-in-public.wav"
        defaultAnnotations={EPISODE_NOTES}
        allowOpenFile
        labels={{ noAudio: "Generating the demo audio…" }}
      />
    </div>
  );
}

/* ---------- 2. Interview transcription ---------- */

const INTERVIEW: Part[] = [
  { kind: "voice", at: 0.4, dur: 4.4, f0: 120, seed: 11 },
  { kind: "voice", at: 5.6, dur: 10.2, f0: 190, seed: 12 },
  { kind: "voice", at: 16.6, dur: 3.6, f0: 122, seed: 13 },
  { kind: "voice", at: 21, dur: 9, f0: 186, seed: 14 },
];

export function TranscriptionDemo() {
  const src = useSynth(INTERVIEW, 31);
  const [notes, setNotes] = useState<AudioAnnotation[]>([
    { id: "q1", type: "segment", start: 0.4, end: 4.8, note: "Q1: How did the project start?" },
  ]);
  return (
    <div className="flex w-full min-w-0 max-w-4xl flex-col gap-3">
      <AudioAnnotator
        src={src}
        title="interview-maya.wav"
        annotations={notes}
        onAnnotationsChange={setNotes}
        resumeRewind={2}
        rates={[0.5, 0.75, 1]}
        labels={{ noAudio: "Generating the demo audio…" }}
      />
      <div>
        <p className="mb-1 text-[13px] font-medium text-zinc-700 dark:text-zinc-300">Exported JSON (updates as you annotate)</p>
        <pre
          tabIndex={0}
          role="region"
          aria-label="Exported JSON"
          className="max-h-56 overflow-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3 font-mono text-[12px] leading-relaxed text-zinc-800 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
        >
          {annotationsToJSON(notes, { title: "interview-maya.wav", duration: 31 })}
        </pre>
      </div>
    </div>
  );
}
