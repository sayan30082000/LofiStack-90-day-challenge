import { siteConfig } from "./site";

export type ComponentType =
  | "button"
  | "form"
  | "card"
  | "modal"
  | "navbar"
  | "table"
  | "loader"
  | "section"
  | "chart"
  | "input";

export interface RegistryEntry {
  /** Number from the prompt library. */
  number: number;
  slug: string;
  name: string;
  /** Plain label used in the lofidb submission. */
  type: ComponentType;
  /** Challenge week this was submitted in. */
  week: number;
  description: string;
  /** ISO date (YYYY-MM-DD). */
  addedAt: string;
  /** Main source file, relative to components/ui/. Used for the GitHub code link. */
  codePath: string;
}

/** Every built component, released or not. */
const allComponents: RegistryEntry[] = [
  {
    number: 54,
    slug: "typing-indicator",
    name: "Typing Indicator",
    type: "loader",
    week: 1,
    description:
      "A typing indicator that shows how someone is writing, not just that they are: speed, pauses, rewrites, long drafts, \"changed their mind\" when a draft is erased, voice notes, attachments and AI thinking. Plus a hook that reads it all from any input, sharing only length, never text.",
    addedAt: "2026-10-01",
    codePath: "typing-indicator/index.tsx",
  },
  {
    number: 49,
    slug: "tree-view",
    name: "Tree View",
    type: "table",
    week: 1,
    description:
      "A change-aware tree: git-style added/modified/removed markers, folders that sum up what changed inside them, dots for changes you haven't seen since your last visit, a changes-only view and Alt+arrow jumps between changes. Plus tri-state checkboxes, filtering and lazy loading.",
    addedAt: "2026-10-01",
    codePath: "tree-view.tsx",
  },
  {
    number: 71,
    slug: "bangla-phonetic-input",
    name: "Bangla Phonetic Input",
    type: "input",
    week: 2,
    description:
      "Type Bangla with English letters, Avro-style: ami tomake bhalobashi becomes আমি তোমাকে ভালোবাসি as you type, with a suggestion bar, a dictionary of common words, paste-to-convert and Ctrl+M to switch language.",
    addedAt: "2026-10-11",
    codePath: "bangla-phonetic-input/index.tsx",
  },
  {
    number: 72,
    slug: "ticket-card",
    name: "Tear-off Ticket Card",
    type: "card",
    week: 2,
    description:
      "A ticket whose stub tears off along a perforated edge when you drag it, like real paper, with a real scannable Code 39 barcode, an Add to calendar (.ics) button and a stamped used state.",
    addedAt: "2026-10-11",
    codePath: "ticket-card.tsx",
  },
  {
    number: 40,
    slug: "animated-tabs",
    name: "Animated Tabs",
    type: "navbar",
    week: 3,
    description:
      "Tabs that act on intent: the indicator leans toward the tab you're about to pick, panels can prefetch before the click, and the open tab lives in the URL so shared links and reloads restore it. WAI-ARIA keyboard support, badges, pill and vertical modes.",
    addedAt: "2026-10-02",
    codePath: "animated-tabs.tsx",
  },
  {
    number: 51,
    slug: "skeleton",
    name: "Skeleton Loader Kit",
    type: "loader",
    week: 3,
    description:
      "Skeletons that remember the real shape: after content loads once, every text line, image and button is measured and the next load draws that exact layout, so nothing jumps. Plus primitives, presets, a page-wide shimmer and a gentle 'still loading' message.",
    addedAt: "2026-10-02",
    codePath: "skeleton.tsx",
  },
  {
    number: 23,
    slug: "pricing-cards",
    name: "Pricing Cards",
    type: "card",
    week: 4,
    description:
      "Pricing cards with a plan finder: set team size and storage, and the cheapest plan that fits is marked \"Best fit for you\" while too-small plans say why. Plus a monthly/yearly toggle with odometer prices.",
    addedAt: "2026-10-02",
    codePath: "pricing-cards.tsx",
  },
  {
    number: 32,
    slug: "confirm-dialog",
    name: "Type-to-Confirm Dialog",
    type: "modal",
    week: 4,
    description:
      "A delete confirmation whose friction matches the damage: it shows exactly what will be lost, asks you to type the name only when that's a lot, and gives an undo window before anything is deleted.",
    addedAt: "2026-10-02",
    codePath: "confirm-dialog.tsx",
  },
  {
    number: 7,
    slug: "otp-input",
    name: "OTP Input",
    type: "input",
    week: 5,
    description: "Code boxes you can paste a whole SMS into: finds the code, with WebOTP, expiry and resend cooldown.",
    addedAt: "2026-10-02",
    codePath: "otp-input.tsx",
  },
  {
    number: 63,
    slug: "activity-heatmap",
    name: "Activity Heatmap",
    type: "chart",
    week: 5,
    description: "Contribution calendar whose insight buttons light up your streaks, busiest weekday and best month.",
    addedAt: "2026-10-02",
    codePath: "activity-heatmap.tsx",
  },
  {
    number: 18,
    slug: "file-dropzone",
    name: "File Dropzone",
    type: "form",
    week: 6,
    description: "Dropzone that checks files first: strips GPS from photos, flags blurry or small images, shrinks big ones, checks CSV columns.",
    addedAt: "2026-10-02",
    codePath: "file-dropzone.tsx",
  },
  {
    number: 24,
    slug: "tilt-card",
    name: "3D Tilt Card",
    type: "card",
    week: 6,
    description: "3D tilt card under a fixed light with a sliding shine; on phones you tilt the phone.",
    addedAt: "2026-10-02",
    codePath: "tilt-card.tsx",
  },
  {
    number: 31,
    slug: "command-palette",
    name: "Command Palette",
    type: "modal",
    week: 7,
    description: "Cmd/Ctrl+K palette that takes values inline (\"accent pink\"), learns your picks and teaches you shortcuts.",
    addedAt: "2026-10-02",
    codePath: "command-palette.tsx",
  },
  {
    number: 60,
    slug: "logo-marquee",
    name: "Logo Marquee",
    type: "section",
    week: 7,
    description: "Logo strip that sizes every logo optically, so wide, tall, thin and heavy logos look equally big.",
    addedAt: "2026-10-02",
    codePath: "logo-marquee.tsx",
  },
  {
    number: 17,
    slug: "multi-step-form",
    name: "Multi-Step Form Wizard",
    type: "form",
    week: 8,
    description: "Form wizard whose steps follow your answers, with a resumable draft and a time-left estimate.",
    addedAt: "2026-10-02",
    codePath: "multi-step-form.tsx",
  },
  {
    number: 64,
    slug: "donut-chart",
    name: "Donut Chart",
    type: "chart",
    week: 8,
    description: "Donut that groups tiny slices into an openable Other and compares with last period.",
    addedAt: "2026-10-02",
    codePath: "donut-chart.tsx",
  },
  {
    number: 19,
    slug: "newsletter-signup",
    name: "Newsletter Signup",
    type: "form",
    week: 9,
    description: "Signup that catches mistyped email domains and opens the subscriber's inbox after joining.",
    addedAt: "2026-10-02",
    codePath: "newsletter-signup.tsx",
  },
  {
    number: 46,
    slug: "data-table",
    name: "Data Table",
    type: "table",
    week: 9,
    description: "Table whose search takes filters like role:admin spend>5000, with chips and a summary row.",
    addedAt: "2026-10-02",
    codePath: "data-table.tsx",
  },
  {
    number: 35,
    slug: "toast",
    name: "Toast System",
    type: "modal",
    week: 10,
    description: "Toasts that merge repeats (×3), stay long enough to read, and undo with Ctrl/⌘+Z before committing.",
    addedAt: "2026-10-02",
    codePath: "toast.tsx",
  },
  {
    number: 42,
    slug: "breadcrumbs",
    name: "Breadcrumbs",
    type: "navbar",
    week: 10,
    description: "Breadcrumbs with a sibling switcher on every level, plus collapsing and a mobile back link.",
    addedAt: "2026-10-02",
    codePath: "breadcrumbs.tsx",
  },
  {
    number: 73,
    slug: "code-review",
    name: "Code Review Workspace",
    type: "table",
    week: 11,
    description: "Side-by-side diff with word highlights, accept/reject per change, inline comments and approvals.",
    addedAt: "2026-12-18",
    codePath: "code-review.tsx",
  },
  {
    number: 74,
    slug: "dependency-flow",
    name: "Dependency Flow Visualizer",
    type: "chart",
    week: 11,
    description: "Dependency graph that traces the impact of a change, finds cycles and shows the build order.",
    addedAt: "2026-12-18",
    codePath: "dependency-flow.tsx",
  },
  {
    number: 75,
    slug: "audio-annotator",
    name: "Audio Waveform Annotator",
    type: "input",
    week: 12,
    description: "Click a waveform to add timestamped notes and segments, snapped to pauses, exported as JSON.",
    addedAt: "2026-12-18",
    codePath: "audio-annotator.tsx",
  },
  {
    number: 10,
    slug: "range-slider",
    name: "Dual Range Slider",
    type: "input",
    week: 12,
    description: "Range slider that can space its track by item density, with live counts, data presets and an empty-range guard.",
    addedAt: "2026-10-02",
    codePath: "range-slider.tsx",
  },
  {
    number: 38,
    slug: "mega-menu-navbar",
    name: "Mega Menu Navbar",
    type: "navbar",
    week: 13,
    description: "Site header with multi-column mega panels and mobile menu.",
    addedAt: "2026-10-02",
    codePath: "mega-menu-navbar.tsx",
  },
  {
    number: 55,
    slug: "countdown-timer",
    name: "Countdown Timer",
    type: "loader",
    week: 13,
    description: "Drift-free countdown with flip digits and completion state.",
    addedAt: "2026-10-02",
    codePath: "countdown-timer.tsx",
  },
  {
    number: 62,
    slug: "before-after-slider",
    name: "Before/After Slider",
    type: "section",
    week: 14,
    description: "Draggable image comparison with keyboard support.",
    addedAt: "2026-10-02",
    codePath: "before-after-slider.tsx",
  },
  {
    number: 68,
    slug: "date-range-picker",
    name: "Date Range Picker",
    type: "input",
    week: 14,
    description: "Two-month calendar with presets and disabled dates.",
    addedAt: "2026-10-02",
    codePath: "date-range-picker.tsx",
  },
  {
    number: 27,
    slug: "kpi-card",
    name: "KPI Stat Card",
    type: "card",
    week: 15,
    description: "Metric tile with count-up value, trend delta and sparkline.",
    addedAt: "2026-10-02",
    codePath: "kpi-card.tsx",
  },
  {
    number: 36,
    slug: "product-tour",
    name: "Onboarding Tour",
    type: "modal",
    week: 15,
    description: "Step-by-step spotlight tour over real UI.",
    addedAt: "2026-10-02",
    codePath: "product-tour.tsx",
  },
];

/** Components that are live: weeks up to siteConfig.releasedThroughWeek. Later ones 404 until released. */
export const registry: RegistryEntry[] = allComponents.filter((c) => c.week <= siteConfig.releasedThroughWeek);

export function getComponent(slug: string): RegistryEntry | undefined {
  return registry.find((c) => c.slug === slug);
}
