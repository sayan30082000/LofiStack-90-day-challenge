import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AudioAnnotator,
  annotationsToJSON,
  annotationsToShowNotes,
  computePeaks,
  findPauses,
  formatTime,
  parseAnnotations,
  resamplePeaks,
  snapTime,
  type AudioAnnotation,
} from "@/components/ui/audio-annotator";

describe("peaks", () => {
  it("takes the loudest sample per slice across channels and scales to 1", () => {
    expect(computePeaks([[0, 0.25, -0.5, 0.1]], 2)).toEqual([0.5, 1]);
    expect(computePeaks([[0, 0.1], [0.2, 0]], 2)).toEqual([1, 0.5]);
    expect(computePeaks([[0, 0, 0]], 3)).toEqual([0, 0, 0]);
    expect(computePeaks([], 10)).toEqual([]);
  });
  it("resamples to any number of bars, keeping the peaks", () => {
    expect(resamplePeaks([0.1, 0.9, 0.2, 0.3], 2)).toEqual([0.9, 0.3]);
    expect(resamplePeaks([0.5, 1], 4)).toEqual([0.5, 0.5, 1, 1]);
  });
});

describe("pauses and snapping", () => {
  // 10 s in 100 buckets: loud, with a 0.5 s quiet gap at 3.0–3.5 s and a too-short one at 7.0–7.1 s.
  const peaks = Array.from({ length: 100 }, (_, i) => ((i >= 30 && i < 35) || i === 70 ? 0.01 : 0.6 + (i % 3) * 0.1));
  it("finds pauses long enough to cut in, relative to the noise floor", () => {
    const pauses = findPauses(peaks, 10);
    expect(pauses).toHaveLength(1);
    expect(pauses[0]).toBeCloseTo(3.25, 5);
  });
  it("snaps to the nearest pause within the window only", () => {
    expect(snapTime(3.0, [3.25])).toBe(3.25);
    expect(snapTime(2.5, [3.25])).toBe(2.5);
    expect(snapTime(5, [4.8, 5.1])).toBe(5.1);
  });
});

describe("formatTime", () => {
  it("formats minutes, hours and the 60-second carry", () => {
    expect(formatTime(75.2)).toBe("1:15.2");
    expect(formatTime(5)).toBe("0:05.0");
    expect(formatTime(59.96)).toBe("1:00.0");
    expect(formatTime(3723)).toBe("1:02:03.0");
    expect(formatTime(12.4, 0)).toBe("0:12");
  });
});

describe("export and import", () => {
  const list: AudioAnnotation[] = [
    { id: "b", type: "segment", start: 4.12345, end: 6, note: "Cut" },
    { id: "a", type: "marker", start: 1, note: "Intro\nsecond line" },
  ];
  it("exports versioned, sorted JSON with millisecond times and reads it back", () => {
    const json = annotationsToJSON(list, { title: "ep.wav", duration: 30 });
    const data = JSON.parse(json);
    expect(data).toMatchObject({ version: 1, source: "ep.wav", duration: 30 });
    expect(data.annotations.map((a: AudioAnnotation) => a.id)).toEqual(["a", "b"]);
    expect(data.annotations[1].start).toBe(4.123);
    expect(data.annotations[0]).not.toHaveProperty("end");
    expect(parseAnnotations(json)).toEqual([
      { id: "a", type: "marker", start: 1, note: "Intro\nsecond line" },
      { id: "b", type: "segment", start: 4.123, end: 6, note: "Cut" },
    ]);
  });
  it("forgives bad input: skips invalid entries, swaps reversed ends, fills ids", () => {
    expect(parseAnnotations(JSON.stringify([{ start: 9, end: 2 }, { start: "x" }, { start: -1 }, null, { start: 3, note: 5 }]))).toEqual([
      { id: "import-1", type: "segment", start: 2, end: 9, note: "" },
      { id: "import-5", type: "marker", start: 3, note: "" },
    ]);
    expect(parseAnnotations("{}")).toEqual([]);
    expect(() => parseAnnotations("not json")).toThrow();
  });
  it("writes show notes with the first line of each note", () => {
    expect(annotationsToShowNotes(list)).toBe("0:01 Intro\n0:04–0:06 Cut");
  });
});

/* ---------- Component (jsdom: precomputed peaks, no audio decoding) ---------- */

const PEAKS = Array.from({ length: 100 }, (_, i) => (i >= 30 && i < 35 ? 0.01 : 0.7));

function setup(props: Partial<Parameters<typeof AudioAnnotator>[0]> = {}) {
  const onAnnotationsChange = vi.fn();
  render(<AudioAnnotator peaks={PEAKS} duration={10} title="ep.wav" onAnnotationsChange={onAnnotationsChange} {...props} />);
  const wave = screen.getByRole("slider", { name: "Playback position" });
  // jsdom has no layout: give the waveform a 1000 px box, so 100 px = 1 s.
  wave.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 96, right: 1000, bottom: 96, x: 0, y: 0, toJSON: () => ({}) });
  const click = (x: number) => {
    fireEvent.pointerDown(wave, { clientX: x, button: 0, pointerId: 1 });
    fireEvent.pointerUp(wave, { clientX: x, button: 0, pointerId: 1 });
  };
  const dragAcross = (from: number, to: number) => {
    fireEvent.pointerDown(wave, { clientX: from, button: 0, pointerId: 1 });
    fireEvent.pointerMove(wave, { clientX: (from + to) / 2, pointerId: 1 });
    fireEvent.pointerUp(wave, { clientX: to, button: 0, pointerId: 1 });
  };
  return { wave, click, dragAcross, onAnnotationsChange };
}

describe("<AudioAnnotator />", () => {
  it("drops a marker on click, snapped to the nearby pause, and focuses its note", () => {
    vi.useFakeTimers();
    const { click, onAnnotationsChange } = setup();
    click(310); // 3.1 s, next to the pause centred at 3.25 s
    act(() => void vi.runAllTimers());
    vi.useRealTimers();
    expect(onAnnotationsChange).toHaveBeenLastCalledWith([expect.objectContaining({ type: "marker", start: 3.25, note: "" })]);
    expect(screen.getByRole("status").textContent).toBe("Marker added at 0:03.3, snapped to a pause.");
    expect(document.activeElement?.tagName).toBe("TEXTAREA");
  });

  it("doesn't snap when snapping is off, and selects instead of duplicating a marker", () => {
    const { click, onAnnotationsChange } = setup({ snapToPauses: false });
    click(310);
    expect(onAnnotationsChange).toHaveBeenLastCalledWith([expect.objectContaining({ start: 3.1 })]);
    click(312);
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("Marker at 0:03.1 already exists: selected it.");
  });

  it("marks a segment by dragging, and lists it with play and delete", () => {
    const { dragAcross } = setup({ snapToPauses: false });
    dragAcross(600, 800);
    expect(screen.getByRole("button", { name: "Play segment 0:06.0–0:08.0" })).toBeTruthy();
    expect(screen.getByText(/Segment · 0:02.0/)).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: /Note for segment 1/ }), { target: { value: "Ad break" } });
    expect(screen.getByRole("textbox", { name: /Note for segment 1/ })).toHaveProperty("value", "Ad break");
    fireEvent.click(screen.getByRole("button", { name: "Delete segment at 0:06.0–0:08.0" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Segment at 0:06.0 deleted.");
  });

  it("works from the keyboard on the waveform: arrows seek, M marks, Delete removes", () => {
    const { wave, onAnnotationsChange } = setup({ snapToPauses: false });
    wave.focus();
    fireEvent.keyDown(wave, { key: "ArrowRight" });
    expect(wave.getAttribute("aria-valuetext")).toBe("0:05.0 of 0:10.0");
    fireEvent.keyDown(wave, { key: "ArrowLeft", shiftKey: true });
    expect(wave.getAttribute("aria-valuetext")).toBe("0:04.0 of 0:10.0");
    fireEvent.keyDown(wave, { key: "m" });
    expect(onAnnotationsChange).toHaveBeenLastCalledWith([expect.objectContaining({ type: "marker", start: 4 })]);
    fireEvent.keyDown(wave, { key: "Delete" });
    expect(onAnnotationsChange).toHaveBeenLastCalledWith([]);
  });

  it("changes speed with the buttons and - / =", () => {
    const { wave } = setup();
    fireEvent.click(screen.getByRole("button", { name: "1.5×" }));
    expect(screen.getByRole("button", { name: "1.5×" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(wave, { key: "=" });
    expect(screen.getByRole("button", { name: "2×" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.keyDown(wave, { key: "-" });
    fireEvent.keyDown(wave, { key: "-" });
    expect(screen.getByRole("button", { name: "1.25×" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("moves between annotations with [ and ], and exports them as a JSON download", () => {
    const createObjectURL = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { wave } = setup({
      defaultAnnotations: [
        { id: "a", type: "marker", start: 2, note: "One" },
        { id: "b", type: "segment", start: 6, end: 7, note: "Two" },
      ],
    });
    fireEvent.keyDown(wave, { key: "]" });
    expect(wave.getAttribute("aria-valuetext")).toBe("0:02.0 of 0:10.0");
    fireEvent.keyDown(wave, { key: "]" });
    expect(wave.getAttribute("aria-valuetext")).toBe("0:06.0 of 0:10.0");
    fireEvent.keyDown(wave, { key: "[" });
    expect(wave.getAttribute("aria-valuetext")).toBe("0:02.0 of 0:10.0");
    fireEvent.click(screen.getByRole("button", { name: "Export JSON" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect((clickSpy.mock.contexts[0] as HTMLAnchorElement).download).toBe("ep-annotations.json");
    expect(screen.getByRole("status").textContent).toBe("Exported 2 annotations as JSON.");
    clickSpy.mockRestore();
  });
});
