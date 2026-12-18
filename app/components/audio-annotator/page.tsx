import type { Metadata } from "next";
import { ComponentPage } from "@/components/gallery/ComponentPage";
import { PodcastDemo, TranscriptionDemo } from "./demos";

export const metadata: Metadata = {
  title: "Audio Waveform Annotator",
  description:
    "A waveform you click to drop timestamp markers or drag to mark segments, with notes on each, playback speed, segment looping, snapping to pauses between words, and JSON export. For podcast editing, interview transcription and voice-over production.",
};

const podcastCode = `
<AudioAnnotator
  src="/audio/episode-42.wav"          // decoded in the browser for the waveform
  title="episode-42.wav"
  defaultAnnotations={[
    { id: "intro", type: "segment", start: 0.2, end: 3.3, note: "Intro sting: keep 2 s" },
    { id: "cough", type: "segment", start: 18.25, end: 18.75, note: "Cough: cut it." },
    { id: "quote", type: "marker", start: 31.8, note: "Best line for the trailer." },
  ]}
  allowOpenFile                         // open a local file (never uploaded)
/>`;

const transcriptionCode = `
const [notes, setNotes] = useState<AudioAnnotation[]>([]);

<AudioAnnotator
  src={url}
  annotations={notes}
  onAnnotationsChange={setNotes}       // save them anywhere
  resumeRewind={2}                      // replay the last 2 s on resume
  rates={[0.5, 0.75, 1]}
/>

// Export format (also what "Export JSON" downloads):
annotationsToJSON(notes, { title: "interview.wav", duration: 31 })
// { "version": 1, "source": "interview.wav", "duration": 31,
//   "annotations": [{ "id": "q1", "type": "segment", "start": 0.4, "end": 4.8, "note": "Q1…" }] }`;

const usage = `
import { AudioAnnotator } from "@/components/ui/audio-annotator";

export function Notes() {
  return <AudioAnnotator src="/talk.mp3" title="talk.mp3" />;
}`;

export default function Page() {
  return (
    <ComponentPage
      slug="audio-annotator"
      examples={[
        {
          title: "Edit a podcast episode",
          description:
            "Click the waveform to drop a marker, drag across it to mark a segment, and type a note for each. Markers and segment edges snap to the nearest pause, so a cut lands between words, not inside one. Press a timestamp to play from it (a segment plays just that range, and Loop repeats it), change the speed, zoom in for precise marks, then export the notes as JSON or copy them as show notes. The demo audio is synthesised in your browser (a speech-like voice, an intro chime and a cough), and Open audio annotates your own file without uploading it.",
          preview: <PodcastDemo />,
          code: podcastCode,
          minHeight: 760,
          center: false,
        },
        {
          title: "Transcribe an interview",
          description:
            "Controlled annotations with the JSON updating live below. Resuming playback jumps back 2 seconds so you hear the last words again, and Escape plays or pauses while you're typing in a note, so your hands stay on the keyboard.",
          preview: <TranscriptionDemo />,
          code: transcriptionCode,
          minHeight: 860,
          center: false,
        },
      ]}
      usage={usage}
      props={[
        { name: "src", type: "string", description: "Audio URL or object URL. Its waveform is computed in the browser (Web Audio)." },
        { name: "peaks / duration", type: "number[] / number", description: "Precomputed peaks (0–1) and length in seconds, to skip decoding long files." },
        { name: "title", type: "string", description: "Recording name, shown and used in the export." },
        { name: "annotations / defaultAnnotations", type: "AudioAnnotation[]", description: "Controlled or initial annotations: { id, type: \"marker\" | \"segment\", start, end?, note }." },
        { name: "onAnnotationsChange", type: "(list) => void", description: "Every change, sorted by time." },
        { name: "rates", type: "number[]", default: "[0.5, 0.75, 1, 1.25, 1.5, 2]", description: "Playback speeds (pitch is kept)." },
        { name: "snapToPauses", type: "boolean", default: "true", description: "Start with snapping on: new marks move to a pause within 0.35 s." },
        { name: "resumeRewind", type: "number", default: "0", description: "Seconds to jump back on resume (transcription)." },
        { name: "allowOpenFile", type: "boolean", default: "false", description: "Show an Open audio button for local files." },
        { name: "height", type: "number", default: "96", description: "Waveform height in px." },
        { name: "labels", type: "Partial<AudioAnnotatorLabels>", description: "Every visible string." },
      ]}
      types={[
        {
          name: "Exported helpers (pure)",
          props: [
            { name: "computePeaks(channels, buckets)", type: "number[]", description: "Loudest sample per slice across channels, scaled to 0–1." },
            { name: "findPauses(peaks, duration)", type: "number[]", description: "Middles of quiet runs (≥ 0.15 s), relative to the recording's own noise floor." },
            { name: "snapTime(t, pauses, window)", type: "number", description: "The nearest pause within the window, or t." },
            { name: "annotationsToJSON / parseAnnotations", type: "string / AudioAnnotation[]", description: "Versioned export and a forgiving import (skips bad entries, fixes swapped ends)." },
            { name: "annotationsToShowNotes(list)", type: "string", description: "\"0:12 Guest starts…\" lines for show notes." },
          ],
        },
      ]}
      accessibility={[
        "The waveform is a slider (aria-valuetext “0:12.4 of 0:44.0”): arrow keys move 5 s (Shift 1 s), Home and End jump to the ends, M drops a marker at the playhead, Delete removes the selected annotation.",
        "Every annotation is in a list with a real button to play it (“Play from 0:12.0”), a labelled note field and a delete button, so nothing depends on pointing at the waveform.",
        "Space or K plays and pauses, [ and ] move between annotations, - and = change speed, and Escape plays or pauses from inside a note. The shortcut list is one button away.",
        "Adding, deleting, exporting and speed changes are announced in a polite live region; after a delete, focus moves to the next item.",
        "Markers and segments use colour plus a label (Marker / Segment) and their times in text. The demo audio never autoplays.",
      ]}
    />
  );
}
