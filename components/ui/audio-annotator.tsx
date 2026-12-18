"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Bookmark, Download, FileUp, Keyboard, Magnet, Minus, Pause, Play, Plus, Repeat, Rows3, Trash2, Upload } from "lucide-react";
import { cn } from "@/lib/utils";

/* ---------- Types ---------- */

export interface AudioAnnotation {
  id: string;
  /** A marker is one moment; a segment has an end. */
  type: "marker" | "segment";
  /** Seconds. */
  start: number;
  /** Seconds, segments only. */
  end?: number;
  note: string;
}

export interface AudioAnnotatorLabels {
  play: string;
  pause: string;
  speed: string;
  zoomIn: string;
  zoomOut: string;
  snap: string;
  loop: string;
  exportJson: string;
  copyNotes: string;
  importJson: string;
  openFile: string;
  shortcuts: string;
  position: string;
  waveformHint: string;
  empty: string;
  notePlaceholder: string;
  remove: string;
  loading: string;
  error: string;
  noAudio: string;
  marker: string;
  segment: string;
}

const DEFAULT_LABELS: AudioAnnotatorLabels = {
  play: "Play",
  pause: "Pause",
  speed: "Playback speed",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  snap: "Snap to pauses",
  loop: "Loop segment",
  exportJson: "Export JSON",
  copyNotes: "Copy show notes",
  importJson: "Import JSON",
  openFile: "Open audio",
  shortcuts: "Keyboard shortcuts",
  position: "Playback position",
  waveformHint: "Click the waveform to drop a marker, drag to mark a segment. Click the time ruler to move the playhead.",
  empty: "No annotations yet. Click the waveform or press M while it plays.",
  notePlaceholder: "Add a note…",
  remove: "Delete",
  loading: "Reading the audio…",
  error: "Couldn't read this audio file.",
  noAudio: "No audio loaded.",
  marker: "Marker",
  segment: "Segment",
};

export interface AudioAnnotatorProps {
  /** Audio URL (or an object URL from a File). Its waveform is computed in the browser. */
  src?: string;
  /** Precomputed peaks (0–1). With them, the audio isn't decoded for the waveform. */
  peaks?: number[];
  /** Duration in seconds, needed with `peaks` when there's no `src`. */
  duration?: number;
  /** Name of the recording, used in the export. */
  title?: string;
  annotations?: AudioAnnotation[];
  defaultAnnotations?: AudioAnnotation[];
  onAnnotationsChange?: (annotations: AudioAnnotation[]) => void;
  rates?: number[];
  /** Pull new markers and segment edges to the nearest pause (within 0.35 s), so cuts land between words. */
  snapToPauses?: boolean;
  /** Seconds to jump back when playback resumes: transcription-style, so you hear the last words again. */
  resumeRewind?: number;
  /** Show an "Open audio" button for local files (never uploaded). */
  allowOpenFile?: boolean;
  height?: number;
  labels?: Partial<AudioAnnotatorLabels>;
  className?: string;
}

/* ---------- Pure helpers ---------- */

/** The loudest sample in each of `buckets` slices, across channels, scaled so the loudest is 1. */
export function computePeaks(channels: ArrayLike<number>[], buckets = 2000): number[] {
  const length = channels[0]?.length ?? 0;
  if (!length || buckets < 1) return [];
  const n = Math.min(buckets, length);
  const out = new Array<number>(n).fill(0);
  for (let b = 0; b < n; b++) {
    const from = Math.floor((b * length) / n);
    const to = Math.floor(((b + 1) * length) / n);
    let max = 0;
    for (const ch of channels) for (let i = from; i < to; i++) max = Math.max(max, Math.abs(ch[i]));
    out[b] = max;
  }
  const top = Math.max(...out);
  return top > 0 ? out.map((v) => v / top) : out;
}

/** Peaks shrunk or stretched to `n` bars, keeping the loudest value in each range. */
export function resamplePeaks(peaks: number[], n: number): number[] {
  if (!peaks.length || n < 1) return [];
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const from = Math.floor((i * peaks.length) / n);
    const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / n));
    let max = 0;
    for (let j = from; j < to && j < peaks.length; j++) max = Math.max(max, peaks[j]);
    out[i] = max;
  }
  return out;
}

/**
 * Pauses between words or speakers: runs of quiet peaks at least `minLength` seconds long.
 * Quiet means close to the recording's own floor (its quietest 2%), so it works for quiet and loud files alike.
 * Returns the middle of each pause, in seconds.
 */
export function findPauses(peaks: number[], duration: number, minLength = 0.15): number[] {
  if (!peaks.length || duration <= 0) return [];
  const sorted = [...peaks].sort((a, b) => a - b);
  // The floor from the quietest 2%: speech can fill 95% of a recording, so a higher percentile
  // would mistake talking for silence.
  const floor = sorted[Math.floor(sorted.length * 0.02)];
  const loud = sorted[Math.floor(sorted.length * 0.9)];
  const threshold = floor + Math.max(0.02, (loud - floor) * 0.12);
  const step = duration / peaks.length;
  const pauses: number[] = [];
  let runStart = -1;
  for (let i = 0; i <= peaks.length; i++) {
    const quiet = i < peaks.length && peaks[i] <= threshold;
    if (quiet && runStart < 0) runStart = i;
    if (!quiet && runStart >= 0) {
      if ((i - runStart) * step >= minLength) pauses.push(((runStart + i) / 2) * step);
      runStart = -1;
    }
  }
  return pauses;
}

/** The nearest pause within `window` seconds, or the time itself. */
export function snapTime(time: number, pauses: number[], window = 0.35): number {
  let best = time;
  let bestGap = window;
  for (const p of pauses) {
    const gap = Math.abs(p - time);
    if (gap <= bestGap) {
      best = p;
      bestGap = gap;
    }
  }
  return best;
}

/** 75.25 → "1:15.2"; with hours when needed ("1:02:03.0"). */
export function formatTime(seconds: number, decimals = 1): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  let sec = rest.toFixed(decimals);
  // 59.96 rounds to "60.0": carry instead of showing 0:60.0.
  if (Number(sec) >= 60) return formatTime(Math.ceil(s), decimals);
  sec = sec.padStart(decimals ? decimals + 3 : 2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The export format: versioned, times in seconds (to the millisecond), sorted by time. */
export function annotationsToJSON(annotations: AudioAnnotation[], meta: { title?: string; duration?: number } = {}): string {
  return JSON.stringify(
    {
      version: 1,
      source: meta.title ?? null,
      duration: meta.duration ? round3(meta.duration) : null,
      annotations: sortAnnotations(annotations).map((a) =>
        a.type === "segment"
          ? { id: a.id, type: a.type, start: round3(a.start), end: round3(a.end ?? a.start), note: a.note }
          : { id: a.id, type: a.type, start: round3(a.start), note: a.note },
      ),
    },
    null,
    2,
  );
}

/**
 * Reads an export back (or a bare array of annotations). Invalid entries are skipped, segments
 * with their ends swapped are fixed, and missing ids are filled in. Throws if it isn't JSON.
 */
export function parseAnnotations(json: string): AudioAnnotation[] {
  const data: unknown = JSON.parse(json);
  const list = Array.isArray(data) ? data : (data as { annotations?: unknown })?.annotations;
  if (!Array.isArray(list)) return [];
  const out: AudioAnnotation[] = [];
  list.forEach((raw, i) => {
    if (!raw || typeof raw !== "object") return;
    const r = raw as Record<string, unknown>;
    const start = Number(r.start);
    if (!Number.isFinite(start) || start < 0) return;
    const end = r.end === undefined || r.end === null ? undefined : Number(r.end);
    const isSegment = end !== undefined && Number.isFinite(end) && end !== start;
    const [a, b] = isSegment ? [Math.min(start, end), Math.max(start, end)] : [start, undefined];
    out.push({
      id: typeof r.id === "string" && r.id ? r.id : `import-${i + 1}`,
      type: isSegment ? "segment" : "marker",
      start: a,
      ...(isSegment ? { end: b } : {}),
      note: typeof r.note === "string" ? r.note : "",
    });
  });
  return sortAnnotations(out);
}

/** Plain-text timestamps for podcast show notes or a transcript: "1:15 Intro — keep it short". */
export function annotationsToShowNotes(annotations: AudioAnnotation[]): string {
  return sortAnnotations(annotations)
    .map((a) => {
      const time = a.type === "segment" ? `${formatTime(a.start, 0)}–${formatTime(a.end ?? a.start, 0)}` : formatTime(a.start, 0);
      return `${time} ${a.note.split("\n")[0] || "(no note)"}`;
    })
    .join("\n");
}

const sortAnnotations = (list: AudioAnnotation[]) => [...list].sort((a, b) => a.start - b.start || (a.end ?? a.start) - (b.end ?? b.start));

/** A tick step (seconds) that keeps ruler labels at least `minPx` apart. */
function tickStep(duration: number, width: number, minPx = 64) {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  return steps.find((s) => (s / duration) * width >= minPx) ?? 3600;
}

let idCounter = 0;
const newId = () => `a${Date.now().toString(36)}${(idCounter++).toString(36)}`;

/* ---------- Component ---------- */

/**
 * Audio waveform annotator: a waveform you click to drop timestamp markers or drag to mark
 * segments, notes on each, playback speed, segment playback and looping, snapping to pauses,
 * and JSON export/import. For podcast editing, interview transcription and voice-over notes.
 */
export function AudioAnnotator({
  src,
  peaks: peaksProp,
  duration: durationProp,
  title,
  annotations: annotationsProp,
  defaultAnnotations = [],
  onAnnotationsChange,
  rates = [0.5, 0.75, 1, 1.25, 1.5, 2],
  snapToPauses = true,
  resumeRewind = 0,
  allowOpenFile = false,
  height = 96,
  labels: labelsProp,
  className,
}: AudioAnnotatorProps) {
  const L = { ...DEFAULT_LABELS, ...labelsProp };
  const uid = useId();
  const audioRef = useRef<HTMLAudioElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const openRef = useRef<HTMLInputElement>(null);

  /* Source: the prop, or a file the user opened. */
  const [opened, setOpened] = useState<{ url: string; name: string } | null>(null);
  const source = opened?.url ?? src;
  const name = opened?.name ?? title;
  useEffect(() => () => void (opened && URL.revokeObjectURL(opened.url)), [opened]);

  /* Waveform data. */
  const [decoded, setDecoded] = useState<{ source: string; peaks: number[]; duration: number } | null>(null);
  const [failed, setFailed] = useState<{ source: string; message: string } | null>(null);
  const [metaDuration, setMetaDuration] = useState(0);
  useEffect(() => {
    if (!source || (peaksProp && !opened)) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(source);
        const bytes = await res.arrayBuffer();
        const Ctx = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
        if (!Ctx) throw new Error("Web Audio is not available");
        // An offline context decodes without needing a click first (no autoplay rules).
        const buffer = await new Ctx(1, 1, 44100).decodeAudioData(bytes);
        const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
        if (!cancelled) setDecoded({ source, peaks: computePeaks(channels, 2000), duration: buffer.duration });
      } catch (e) {
        if (!cancelled) setFailed({ source, message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source, peaksProp, opened]);

  const usingDecoded = decoded && decoded.source === source && (!peaksProp || opened);
  const loadError = failed && failed.source === source ? failed.message : null;
  const peaks = useMemo(() => (usingDecoded ? decoded.peaks : opened ? [] : (peaksProp ?? [])), [usingDecoded, decoded, opened, peaksProp]);
  const duration = (usingDecoded ? decoded.duration : opened ? 0 : durationProp) || metaDuration || 0;
  const ready = peaks.length > 0 && duration > 0;
  const pauses = useMemo(() => (ready ? findPauses(peaks, duration) : []), [peaks, duration, ready]);

  /* Annotations (controlled or not). */
  const [inner, setInner] = useState<AudioAnnotation[]>(() => sortAnnotations(defaultAnnotations));
  const annotations = useMemo(() => sortAnnotations(annotationsProp ?? inner), [annotationsProp, inner]);
  const commit = (next: AudioAnnotation[]) => {
    const sorted = sortAnnotations(next);
    if (annotationsProp === undefined) setInner(sorted);
    onAnnotationsChange?.(sorted);
  };
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = annotations.find((a) => a.id === selectedId) ?? null;

  /* Playback. */
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(false);
  const [snap, setSnap] = useState(snapToPauses);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [help, setHelp] = useState(false);
  const [status, setStatus] = useState("");
  const range = useRef<{ start: number; end: number } | null>(null);
  const loopRef = useRef(loop);
  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, source]);

  // While playing, follow the audio every frame (timeupdate alone is ~4 times a second).
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const a = audioRef.current;
      if (!a) return;
      let t = a.currentTime;
      const r = range.current;
      if (r && t >= r.end) {
        if (loopRef.current) {
          a.currentTime = r.start;
          t = r.start;
        } else {
          a.pause();
          range.current = null;
        }
      }
      setTime(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // Keep the playhead in view when zoomed in.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || zoom === 1 || !duration) return;
    const x = (time / duration) * el.scrollWidth;
    if (x < el.scrollLeft + 24 || x > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = Math.max(0, x - el.clientWidth / 3);
  }, [time, zoom, duration]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const seek = useCallback(
    (t: number, keepRange = false) => {
      const clamped = Math.min(Math.max(0, t), duration || 0);
      if (!keepRange) range.current = null;
      if (audioRef.current) audioRef.current.currentTime = clamped;
      setTime(clamped);
    },
    [duration],
  );

  const play = async () => {
    const a = audioRef.current;
    if (!a) return;
    if (resumeRewind > 0 && a.currentTime > 0 && !range.current) seek(a.currentTime - resumeRewind);
    try {
      await a.play();
    } catch {
      /* Autoplay refused or no source: the button stays on Play. */
    }
  };
  const togglePlay = () => (playing ? audioRef.current?.pause() : void play());
  const playRange = (start: number, end: number) => {
    seek(start, true);
    range.current = { start, end };
    void audioRef.current?.play().catch(() => undefined);
  };

  /* Creating annotations. */
  const snapped = (t: number) => (snap ? snapTime(t, pauses) : t);
  const add = (a: Omit<AudioAnnotation, "id" | "note">, focusNote: boolean, wasSnapped = false) => {
    // A marker already at this moment (two clicks snapping to the same pause): select it instead.
    const existing = a.type === "marker" && annotations.find((x) => x.type === "marker" && Math.abs(x.start - a.start) < 0.05);
    if (existing) {
      setSelectedId(existing.id);
      setStatus(`Marker at ${formatTime(existing.start)} already exists: selected it.`);
      if (focusNote) setTimeout(() => document.getElementById(`${uid}-note-${existing.id}`)?.focus({ preventScroll: true }), 0);
      return;
    }
    const annotation: AudioAnnotation = { id: newId(), note: "", ...a };
    commit([...annotations, annotation]);
    setSelectedId(annotation.id);
    setStatus(
      a.type === "segment"
        ? `Segment added, ${formatTime(a.start)} to ${formatTime(a.end ?? a.start)}.`
        : `Marker added at ${formatTime(a.start)}${wasSnapped ? ", snapped to a pause" : ""}.`,
    );
    if (focusNote) setTimeout(() => document.getElementById(`${uid}-note-${annotation.id}`)?.focus({ preventScroll: true }), 0);
  };
  const addMarkerAtPlayhead = () => {
    if (!ready) return;
    const at = snapped(time);
    add({ type: "marker", start: round3(at) }, false, at !== time);
  };

  const update = (id: string, patch: Partial<AudioAnnotation>) => commit(annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const remove = (id: string) => {
    const i = annotations.findIndex((a) => a.id === id);
    const a = annotations[i];
    if (!a) return;
    commit(annotations.filter((x) => x.id !== id));
    if (selectedId === id) setSelectedId(null);
    setStatus(`${a.type === "segment" ? L.segment : L.marker} at ${formatTime(a.start)} deleted.`);
    // Keep focus in the list: on the next item, or the previous one.
    const next = annotations[i + 1] ?? annotations[i - 1];
    setTimeout(() => (next ? document.getElementById(`${uid}-time-${next.id}`) : waveRef.current)?.focus(), 0);
  };
  const choose = (a: AudioAnnotation, playIt = false) => {
    setSelectedId(a.id);
    if (playIt && a.type === "segment") playRange(a.start, a.end ?? a.start);
    else {
      seek(a.start);
      if (playIt) void play();
    }
  };

  /* Pointer on the waveform: click = marker, drag = segment. */
  const drag = useRef<{ x: number; t: number; moved: boolean } | null>(null);
  const [dragRange, setDragRange] = useState<[number, number] | null>(null);
  const timeAt = (clientX: number) => {
    const el = waveRef.current;
    if (!el || !duration) return 0;
    const r = el.getBoundingClientRect();
    return Math.min(Math.max(0, (clientX - r.left) / r.width), 1) * duration;
  };
  const onWavePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!ready || e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, t: timeAt(e.clientX), moved: false };
  };
  const onWavePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x) < 5) return;
    d.moved = true;
    const t = timeAt(e.clientX);
    setDragRange([Math.min(d.t, t), Math.max(d.t, t)]);
  };
  const onWavePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    setDragRange(null);
    if (!d) return;
    const t = timeAt(e.clientX);
    if (d.moved) {
      let [a, b] = [snapped(Math.min(d.t, t)), snapped(Math.max(d.t, t))];
      if (b - a < 0.05) [a, b] = [Math.min(d.t, t), Math.max(d.t, t)];
      if (b - a < 0.05) return;
      add({ type: "segment", start: round3(a), end: round3(b) }, true);
      seek(a);
    } else {
      const at = snapped(d.t);
      add({ type: "marker", start: round3(at) }, true, at !== d.t);
      seek(at);
    }
  };

  /* Keyboard. */
  const stepRate = (dir: 1 | -1) => {
    const i = rates.indexOf(rate);
    const next = rates[Math.min(rates.length - 1, Math.max(0, (i < 0 ? rates.indexOf(1) : i) + dir))];
    if (next !== undefined && next !== rate) {
      setRate(next);
      setStatus(`Speed ${next}×.`);
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const typing = target.closest("input, textarea, select, [contenteditable=true]");
    if (typing) {
      // Transcription habit: Escape plays/pauses without leaving the note.
      if (e.key === "Escape" && target.tagName === "TEXTAREA") {
        e.preventDefault();
        togglePlay();
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = target.closest("button");
    const prevNext = (dir: 1 | -1) => {
      if (!annotations.length) return;
      const list = dir === 1 ? annotations : [...annotations].reverse();
      const next = list.find((a) => (dir === 1 ? a.start > time + 0.05 : a.start < time - 0.05)) ?? list[0];
      choose(next);
      document.getElementById(`${uid}-item-${next.id}`)?.scrollIntoView({ block: "nearest" });
    };
    const handled: Record<string, () => void> = {
      m: addMarkerAtPlayhead,
      M: addMarkerAtPlayhead,
      "[": () => prevNext(-1),
      "]": () => prevNext(1),
      "-": () => stepRate(-1),
      "=": () => stepRate(1),
      "+": () => stepRate(1),
      "?": () => setHelp((h) => !h),
    };
    if (!onButton) {
      handled[" "] = togglePlay;
      handled.k = togglePlay;
      handled.Escape = () => (help ? setHelp(false) : setSelectedId(null));
    }
    if (target === waveRef.current) {
      const big = e.shiftKey ? 1 : 5;
      handled.ArrowLeft = () => seek(time - big);
      handled.ArrowRight = () => seek(time + big);
      handled.Home = () => seek(0);
      handled.End = () => seek(duration);
      if (selected) {
        handled.Delete = () => remove(selected.id);
        handled.Backspace = () => remove(selected.id);
      }
    }
    const run = handled[e.key];
    if (run) {
      e.preventDefault();
      run();
    }
  };

  /* Export / import. */
  const exportJson = () => {
    const blob = new Blob([annotationsToJSON(annotations, { title: name, duration })], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(name ?? "audio").replace(/\.[a-z0-9]+$/i, "").replace(/[^\w.-]+/g, "-") || "audio"}-annotations.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Exported ${annotations.length} annotation${annotations.length === 1 ? "" : "s"} as JSON.`);
  };
  const copyNotes = async () => {
    try {
      await navigator.clipboard.writeText(annotationsToShowNotes(annotations));
      setStatus("Show notes copied.");
    } catch {
      setStatus("Couldn't copy: the browser blocked the clipboard.");
    }
  };
  const importJson = async (file: File) => {
    try {
      const list = parseAnnotations(await file.text()).filter((a) => !duration || a.start <= duration);
      commit(list);
      setSelectedId(null);
      setStatus(`Imported ${list.length} annotation${list.length === 1 ? "" : "s"}.`);
    } catch {
      setStatus(`${file.name} isn't valid JSON.`);
    }
  };
  const openFile = (file: File) => {
    audioRef.current?.pause();
    setOpened({ url: URL.createObjectURL(file), name: file.name });
    setMetaDuration(0);
    setTime(0);
    commit([]);
    setSelectedId(null);
    setZoom(1);
    setStatus(`Opened ${file.name}. Annotations start fresh: export first to keep the old ones.`);
  };

  /* Geometry. */
  const innerWidth = Math.max(1, (width || 600) * zoom);
  const bars = useMemo(() => resamplePeaks(peaks, Math.floor(innerWidth / 3)), [peaks, innerWidth]);
  const barsPath = useMemo(() => {
    const mid = height / 2;
    return bars
      .map((p, i) => {
        const h = Math.max(2, p * (height - 8));
        return `M${i * 3} ${(mid - h / 2).toFixed(1)}h2v${h.toFixed(1)}h-2z`;
      })
      .join("");
  }, [bars, height]);
  const xOf = (t: number) => (duration ? (t / duration) * innerWidth : 0);
  const step = duration ? tickStep(duration, innerWidth) : 1;
  const ticks = duration ? Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step) : [];
  const playheadX = xOf(time);

  const btn =
    "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[13px] font-medium text-zinc-700 outline-none hover:bg-zinc-50 focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:disabled:text-zinc-400";

  return (
    <div
      onKeyDown={onKeyDown}
      className={cn("@container flex w-full min-w-0 flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-3 text-zinc-900 shadow-sm sm:p-4 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100", className)}
    >
      {source && (
        <audio
          ref={audioRef}
          src={source}
          preload="metadata"
          onLoadedMetadata={(e) => setMetaDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            range.current = null;
          }}
          onTimeUpdate={(e) => !playing && setTime(e.currentTarget.currentTime)}
          className="hidden"
        />
      )}

      {/* Transport */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!source}
          aria-label={playing ? L.pause : L.play}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white outline-none hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:bg-zinc-300 disabled:text-zinc-600 dark:focus-visible:ring-offset-zinc-900 dark:disabled:bg-zinc-700 dark:disabled:text-zinc-300"
        >
          {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="ml-0.5 size-4" />}
        </button>
        <div className="min-w-0 flex-1">
          {name && <p className="truncate text-sm font-semibold">{name}</p>}
          <p className="font-mono text-[13px] tabular-nums text-zinc-600 dark:text-zinc-400">
            {formatTime(time)} <span aria-hidden>/</span>
            <span className="sr-only">of</span> {formatTime(duration)}
          </p>
        </div>
        <div role="group" aria-label={L.speed} className="flex items-center rounded-lg border border-zinc-200 p-0.5 dark:border-zinc-800">
          {rates.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={rate === r}
              onClick={() => setRate(r)}
              className={cn(
                "min-h-8 min-w-9 rounded-md px-1.5 font-mono text-[12px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                rate === r ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
              )}
            >
              {r}×
            </button>
          ))}
        </div>
      </div>

      {/* Waveform */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${uid}-hint`} className="text-[13px] text-zinc-500 dark:text-zinc-400">
          {L.waveformHint}
        </p>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-pressed={snap} onClick={() => setSnap((s) => !s)} className={cn(btn, snap && "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/50 dark:bg-indigo-500/15 dark:text-indigo-200")}>
            <Magnet aria-hidden className="size-3.5" />
            {L.snap}
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.max(1, z / 2))} disabled={zoom === 1} aria-label={L.zoomOut} className={cn(btn, "px-2")}>
            <Minus aria-hidden className="size-3.5" />
          </button>
          <span className="min-w-8 text-center font-mono text-[12px] tabular-nums text-zinc-600 dark:text-zinc-400" aria-live="polite">
            {zoom}×
          </span>
          <button type="button" onClick={() => setZoom((z) => Math.min(16, z * 2))} disabled={zoom === 16} aria-label={L.zoomIn} className={cn(btn, "px-2")}>
            <Plus aria-hidden className="size-3.5" />
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="overflow-x-auto overflow-y-hidden rounded-xl border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950/60">
        <div className="relative" style={{ width: innerWidth }}>
          {/* Time ruler: click to move the playhead. */}
          <div
            aria-hidden
            onPointerDown={(e) => {
              if (!ready) return;
              const el = waveRef.current;
              if (!el) return;
              const r = el.getBoundingClientRect();
              seek(Math.min(Math.max(0, (e.clientX - r.left) / r.width), 1) * duration);
            }}
            className="relative h-7 cursor-pointer border-b border-zinc-200 dark:border-zinc-800"
          >
            {ticks.map((t) => (
              <span key={t} className="absolute top-0 h-full border-l border-zinc-300 pl-1 font-mono text-[11px] leading-7 text-zinc-500 dark:border-zinc-700 dark:text-zinc-400" style={{ left: xOf(t) }}>
                {formatTime(t, step < 1 ? 1 : 0)}
              </span>
            ))}
            {/* Marker flags: click to select. */}
            {annotations.map((a) => (
              <span
                key={a.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  choose(a);
                }}
                className={cn(
                  "absolute bottom-0 z-10 h-3 w-3 -translate-x-1/2 rotate-45 cursor-pointer rounded-[2px] border-2",
                  a.type === "segment" ? "border-indigo-600 bg-indigo-200 dark:border-indigo-400 dark:bg-indigo-900" : "border-amber-600 bg-amber-200 dark:border-amber-400 dark:bg-amber-900",
                  a.id === selectedId && "scale-125 bg-white dark:bg-white",
                )}
                style={{ left: xOf(a.start) }}
              />
            ))}
          </div>

          <div
            ref={waveRef}
            role="slider"
            tabIndex={0}
            aria-label={L.position}
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(time)}
            aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
            aria-describedby={`${uid}-hint ${uid}-keys`}
            onPointerDown={onWavePointerDown}
            onPointerMove={onWavePointerMove}
            onPointerUp={onWavePointerUp}
            onPointerCancel={() => {
              drag.current = null;
              setDragRange(null);
            }}
            className="relative cursor-crosshair touch-pan-x outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500"
            style={{ height }}
          >
            {!ready && (
              <div className="absolute inset-0 flex items-center justify-center text-[13px] text-zinc-500 dark:text-zinc-400">
                {loadError ? `${L.error} (${loadError})` : source || peaksProp ? L.loading : L.noAudio}
              </div>
            )}
            {/* Segments under the bars. */}
            {annotations
              .filter((a) => a.type === "segment")
              .map((a) => (
                <div
                  key={a.id}
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute inset-y-0 border-x",
                    a.id === selectedId
                      ? "border-indigo-600 bg-indigo-500/25 dark:border-indigo-400 dark:bg-indigo-400/25"
                      : "border-indigo-300 bg-indigo-500/10 dark:border-indigo-500/50 dark:bg-indigo-400/10",
                  )}
                  style={{ left: xOf(a.start), width: Math.max(2, xOf(a.end ?? a.start) - xOf(a.start)) }}
                />
              ))}
            {dragRange && (
              <div aria-hidden className="pointer-events-none absolute inset-y-0 border-x border-dashed border-indigo-500 bg-indigo-500/15" style={{ left: xOf(dragRange[0]), width: xOf(dragRange[1]) - xOf(dragRange[0]) }} />
            )}
            {ready && (
              <svg aria-hidden className="pointer-events-none absolute inset-0" width={innerWidth} height={height}>
                <defs>
                  <clipPath id={`${uid}-played`}>
                    <rect x={0} y={0} width={playheadX} height={height} />
                  </clipPath>
                </defs>
                <path d={barsPath} className="fill-zinc-400 dark:fill-zinc-600" />
                <path d={barsPath} clipPath={`url(#${uid}-played)`} className="fill-indigo-600 dark:fill-indigo-400" />
              </svg>
            )}
            {/* Markers. */}
            {annotations
              .filter((a) => a.type === "marker")
              .map((a) => (
                <div
                  key={a.id}
                  aria-hidden
                  className={cn("pointer-events-none absolute inset-y-0 w-0 border-l-2", a.id === selectedId ? "border-amber-500" : "border-amber-500/70 border-dashed")}
                  style={{ left: xOf(a.start) }}
                />
              ))}
            {ready && <div aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-zinc-900 dark:bg-white" style={{ left: playheadX }} />}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={addMarkerAtPlayhead} disabled={!ready} className={btn}>
          <Bookmark aria-hidden className="size-3.5" />
          Add marker <kbd className="rounded border border-zinc-200 px-1 font-mono text-[11px] text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">M</kbd>
        </button>
        {selected?.type === "segment" && (
          <button type="button" aria-pressed={loop} onClick={() => setLoop((l) => !l)} className={cn(btn, loop && "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/50 dark:bg-indigo-500/15 dark:text-indigo-200")}>
            <Repeat aria-hidden className="size-3.5" />
            {L.loop}
          </button>
        )}
        <span className="flex-1" />
        <button type="button" onClick={exportJson} disabled={!annotations.length} className={btn}>
          <Download aria-hidden className="size-3.5" />
          {L.exportJson}
        </button>
        <button type="button" onClick={copyNotes} disabled={!annotations.length} className={btn}>
          <Rows3 aria-hidden className="size-3.5" />
          {L.copyNotes}
        </button>
        <button type="button" onClick={() => importRef.current?.click()} className={btn}>
          <Upload aria-hidden className="size-3.5" />
          {L.importJson}
        </button>
        <input
          ref={importRef}
          type="file"
          accept="application/json,.json"
          tabIndex={-1}
          aria-hidden
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importJson(f);
            e.target.value = "";
          }}
        />
        {allowOpenFile && (
          <>
            <button type="button" onClick={() => openRef.current?.click()} className={btn}>
              <FileUp aria-hidden className="size-3.5" />
              {L.openFile}
            </button>
            <input
              ref={openRef}
              type="file"
              accept="audio/*"
              tabIndex={-1}
              aria-hidden
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) openFile(f);
                e.target.value = "";
              }}
            />
          </>
        )}
        <button type="button" aria-expanded={help} aria-controls={`${uid}-keys`} onClick={() => setHelp((h) => !h)} aria-label={L.shortcuts} className={cn(btn, "px-2")}>
          <Keyboard aria-hidden className="size-4" />
        </button>
      </div>

      <div id={`${uid}-keys`} hidden={!help} className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-[13px] dark:border-zinc-800 dark:bg-zinc-950/60">
        <ul className="grid gap-x-6 gap-y-1 @md:grid-cols-2">
          {[
            ["Space or K", "play / pause"],
            ["M", "marker at the playhead"],
            ["← →", "back / forward 5 s (Shift: 1 s), on the waveform"],
            ["[ ]", "previous / next annotation"],
            ["- =", "slower / faster"],
            ["Delete", "remove the selected one, on the waveform"],
            ["Esc in a note", "play / pause while typing"],
            ["?", "show or hide this list"],
          ].map(([k, v]) => (
            <li key={k} className="flex gap-2">
              <kbd className="min-w-24 font-mono text-[12px] font-semibold">{k}</kbd>
              <span className="text-zinc-600 dark:text-zinc-400">{v}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Annotations */}
      {annotations.length ? (
        <ol aria-label={`Annotations (${annotations.length})`} className="flex max-h-[26rem] flex-col gap-1.5 overflow-y-auto">
          {annotations.map((a, i) => {
            const isSel = a.id === selectedId;
            const span = a.type === "segment" ? `${formatTime(a.start)}–${formatTime(a.end ?? a.start)}` : formatTime(a.start);
            return (
              <li
                key={a.id}
                id={`${uid}-item-${a.id}`}
                className={cn(
                  // Narrow: time and delete on top, the note full width below. Wide: one row, time column fixed.
                  "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-xl border p-2 @lg:grid-cols-[10.5rem_minmax(0,1fr)_auto]",
                  isSel ? "border-indigo-400 bg-indigo-50/70 dark:border-indigo-500/60 dark:bg-indigo-500/10" : "border-zinc-200 dark:border-zinc-800",
                )}
              >
                <div className="flex flex-wrap items-center gap-1 @lg:flex-col @lg:items-start">
                  <button
                    id={`${uid}-time-${a.id}`}
                    type="button"
                    onClick={() => choose(a, true)}
                    aria-label={`Play ${a.type === "segment" ? "segment" : "from"} ${span}`}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 font-mono text-[12px] font-semibold tabular-nums text-zinc-800 outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Play aria-hidden className="size-3" />
                    {span}
                  </button>
                  <span
                    className={cn(
                      "rounded px-1 text-[10px] @lg:ml-1.5 font-semibold uppercase tracking-wide",
                      a.type === "segment" ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200" : "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-100",
                    )}
                  >
                    {a.type === "segment" ? `${L.segment} · ${formatTime((a.end ?? a.start) - a.start)}` : L.marker}
                  </span>
                </div>
                <textarea
                  id={`${uid}-note-${a.id}`}
                  value={a.note}
                  rows={a.note.includes("\n") ? 3 : 2}
                  aria-label={`Note for ${a.type} ${i + 1}, at ${span}`}
                  placeholder={L.notePlaceholder}
                  onFocus={() => setSelectedId(a.id)}
                  onChange={(e) => update(a.id, { note: e.target.value })}
                  className="col-span-2 row-start-2 w-full resize-y rounded-lg border @lg:col-span-1 @lg:col-start-2 @lg:row-start-1 border-zinc-200 bg-white px-2 py-1.5 text-[13px] text-zinc-900 outline-none placeholder:text-zinc-500 focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-500/30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-400"
                />
                <button
                  type="button"
                  onClick={() => remove(a.id)}
                  aria-label={`${L.remove} ${a.type} at ${span}`}
                  className="col-start-2 row-start-1 inline-flex size-8 items-center justify-center rounded-md text-zinc-500 @lg:col-start-3 outline-none hover:bg-rose-50 hover:text-rose-700 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-zinc-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                >
                  <Trash2 aria-hidden className="size-4" />
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="rounded-xl border border-dashed border-zinc-300 p-3 text-center text-[13px] text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">{L.empty}</p>
      )}

      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
