# Week 12 submissions

Post each block as its own message in lofidb. Links come from lib/site.ts; run `node build.js` again if you change them.

## Post 1

````text
Week: 12
Type: input
Component: Dual Range Slider
Live: lofistack-sayan.netlify.app/components/range-slider
Repo: github.com/sayan30082000/LofiStack-90-day-challenge/blob/main/components/ui/range-slider.tsx
Prompt:
Build the "Dual Range Slider" component (#10, Type: input) for my LofiStack component gallery.
Route: /components/range-slider

What it does:
- Two thumbs on one track with the selected range highlighted; thumbs cannot cross (minGap). Pointer drag with pointer capture; clicking the track moves the nearest thumb; two stacked thumbs are picked by drag direction. Step support, value tooltips, formatValue, optional number inputs synced both ways, hidden inputs for native forms.
- Histogram above the track with the bars inside the range highlighted (partial bars at the edges), a loading skeleton and an empty state.
- Density scale (twist): defaultScale="density" and an Even / By items switch (scaleToggle). Exported pure densityScale(histogram, min, max) maps values to track positions as 15% even spread + 85% share of items before that value, and back, so a crowded price band gets most of the track and is easy to pick in while empty stretches keep a little room. Histogram bars are placed on the same scale (wider where items crowd, animated when switching), and five tick labels under the track show the uneven spacing.
- Live count (showCount): "312 of 1,040 items (30%)" from exported countInRange (edge buckets counted by overlap), announced once when a change is committed, not on every drag frame. countLabel customises it.
- Presets from the data (presets="quantiles"): Lowest 25% / Middle 50% / Top 25% chips computed with exported quantileOf, each showing its range and pressed when it matches; or pass your own { label, value } list.
- Empty-range guard (emptyGuard, on with showCount): when the range holds no items it says "No items between $400 and $475" and offers Widen to the nearest items (exported widenToItems: the smallest widening that reaches a non-empty bucket, rounded outwards to the step).

Props (export an interface named RangeSliderProps):
min, max, step, value?: [number, number], defaultValue, onChange, onChangeEnd, minGap, formatValue?: (n) => string, showInputs, histogram?: number[], histogramLoading, defaultScale: 'linear' | 'density', scaleToggle, showCount, countLabel?(count, total), presets?: 'quantiles' | { label, value }[], emptyGuard, thumbLabels, label, error, name, disabled

Accessibility:
Each thumb is role=slider with aria-valuemin/max/now/valuetext; arrows step, PageUp/PageDown move 10 steps, Home/End jump to limits. The spacing switch and preset chips are buttons with aria-pressed; the count is announced politely once per committed change; the empty-range notice is text with a real button; tick labels are decorative because each thumb already reports its value.

Demo page shows:
1) A $0–$1000 price filter on skewed data (most products under $300) starting in By items spacing, with the count, quantile presets, inputs and the empty guard ($400–$475 holds no products). 2) An age range 18 to 65 (no histogram, so the track stays even). 3) A time-of-day range formatted as 9:00 AM.

Project context: this goes into my existing LofiStack gallery (Next.js App Router + TypeScript + Tailwind CSS v4, lucide-react icons, cn() helper in lib/utils.ts, shared <ComponentPage> layout in components/gallery/ComponentPage.tsx, registry in lib/registry.ts).

Deliver:
1. components/ui/range-slider.tsx (split into a folder components/ui/range-slider/ if it needs helpers or data). Export the component and its props interface. Add "use client" only where needed.
2. app/components/range-slider/page.tsx: demo page using <ComponentPage> with the live previews below, a usage code snippet and a props table.
3. The new entry for lib/registry.ts (slug "range-slider", type "input").

Rules:
- TypeScript interfaces for every prop, with short JSDoc comments. No `any`.
- Nothing hardcoded inside the component: text, data, sizes and colors come from props with sensible defaults.
- No UI kits (shadcn, MUI, Radix, Headless UI, etc.). Allowed dependencies: none beyond the project's existing ones.
- Fully responsive at 375px, 768px and 1280px; touch targets at least 40px.
- Include every state that applies: hover, active, focus-visible, disabled, loading, error, empty.
- Dark mode via Tailwind dark: variants, WCAG AA contrast in both themes.
- Respect prefers-reduced-motion (motion-safe: / motion-reduce:).
- The accessibility points above are required, not optional.
- Complete files only, no placeholders or TODOs. After the code, list 5 quick manual checks I can do to test it.
````

## Post 2

````text
Week: 12
Type: input
Component: Audio Waveform Annotator
Live: lofistack-sayan.netlify.app/components/audio-annotator
Repo: github.com/sayan30082000/LofiStack-90-day-challenge/blob/main/components/ui/audio-annotator.tsx
Prompt:
Build the "Audio Waveform Annotator" component (#75, Type: input) for my LofiStack component gallery.
Route: /components/audio-annotator

What it does:
- Waveform: decodes the audio in the browser with an OfflineAudioContext (no click needed first) and exported pure computePeaks(channels, buckets) takes the loudest sample per slice across channels, scaled to 0–1; or pass precomputed peaks + duration. Bars are drawn as one SVG path; the played part is the same path in indigo clipped at the playhead, so playback only moves one rectangle per frame. A time ruler with ticks spaced for the width; clicking the ruler moves the playhead. Zoom 1×–16× with the view following the playhead.
- Annotations: click the waveform to drop a marker, drag to mark a segment (dashed preview while dragging), M drops one at the playhead while it plays. Each has a note textarea (focused when created by pointer), a type tag, its time or range and length, a play button and delete. Selected segments are highlighted on the waveform; markers are dashed amber lines with diamond flags in the ruler that select them.
- Snap to pauses (on by default, toggle): exported pure findPauses(peaks, duration) finds quiet runs of at least 0.15 s relative to the recording's own floor (10th/90th percentile), and snapTime(t, pauses, 0.35) moves new markers and segment edges to the nearest pause, so cuts land between words.
- Playback: play/pause, speeds 0.5×–2× (configurable, pitch kept), a segment's play button plays just that range and Loop repeats it, resumeRewind jumps back N seconds on resume for transcription, Escape plays/pauses while typing a note.
- Export: Export JSON downloads a versioned file (version, source, duration, sorted annotations with times to the millisecond, from annotationsToJSON); Copy show notes copies "0:12 Guest starts…" lines (annotationsToShowNotes); Import JSON reads an export back with parseAnnotations (skips bad entries, fixes swapped segment ends, fills missing ids). Optional Open audio for local files, never uploaded.

Props (export an interface named AudioAnnotatorProps):
src?, peaks?, duration?, title?, annotations? / defaultAnnotations? / onAnnotationsChange?(list), rates, snapToPauses, resumeRewind, allowOpenFile, height, labels, className

Accessibility:
The waveform is a focusable slider with aria-valuetext (arrows ±5 s, Shift ±1 s, Home/End, M marker, Delete removes the selected one); every annotation is a list item with a play button whose name includes its time, a labelled note field and a delete button; Space/K, [ ], - = shortcuts with a visible list; additions, deletions, exports and speed changes are announced politely; focus moves to the next item after a delete; type shown as text, not only colour; no autoplay.

Demo page shows:
1) Podcast edit: a 44 s episode synthesised in the browser (speech-like voices with pauses, intro and outro chimes, a cough) with four notes (intro sting segment, guest-start marker, cough segment to cut, trailer quote marker) and Open audio for your own file. 2) Interview transcription: controlled annotations, resumeRewind 2, speeds up to 1×, and the exported JSON updating live below.

Project context: this goes into my existing LofiStack gallery (Next.js App Router + TypeScript + Tailwind CSS v4, lucide-react icons, cn() helper in lib/utils.ts, shared <ComponentPage> layout in components/gallery/ComponentPage.tsx, registry in lib/registry.ts).

Deliver:
1. components/ui/audio-annotator.tsx (split into a folder components/ui/audio-annotator/ if it needs helpers or data). Export the component and its props interface. Add "use client" only where needed.
2. app/components/audio-annotator/page.tsx: demo page using <ComponentPage> with the live previews below, a usage code snippet and a props table.
3. The new entry for lib/registry.ts (slug "audio-annotator", type "input").

Rules:
- TypeScript interfaces for every prop, with short JSDoc comments. No `any`.
- Nothing hardcoded inside the component: text, data, sizes and colors come from props with sensible defaults.
- No UI kits (shadcn, MUI, Radix, Headless UI, etc.). Allowed dependencies: none beyond the project's existing ones.
- Fully responsive at 375px, 768px and 1280px; touch targets at least 40px.
- Include every state that applies: hover, active, focus-visible, disabled, loading, error, empty.
- Dark mode via Tailwind dark: variants, WCAG AA contrast in both themes.
- Respect prefers-reduced-motion (motion-safe: / motion-reduce:).
- The accessibility points above are required, not optional.
- Complete files only, no placeholders or TODOs. After the code, list 5 quick manual checks I can do to test it.
````
