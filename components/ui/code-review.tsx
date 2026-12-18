"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Check,
  CheckCheck,
  ChevronsUpDown,
  CircleDot,
  FileCode2,
  Keyboard,
  MessageSquarePlus,
  MessageSquareText,
  RotateCcw,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

/* ============================================================
 * Diff (pure)
 * ========================================================== */

/** One line of a line diff. Equal lines carry both line numbers. */
export interface DiffOp {
  type: "equal" | "del" | "add";
  text: string;
  oldNo?: number;
  newNo?: number;
}

/** Largest comparison table diffLines builds (cells), to keep memory bounded on huge files. */
const MAX_DIFF_CELLS = 4_000_000;

const splitLines = (text: string) => text.replace(/\r\n?/g, "\n").split("\n");

/**
 * Line diff by longest common subsequence: the fewest added and removed lines that turn
 * oldText into newText. Fine for files of a few thousand lines.
 */
export function diffLines(oldText: string, newText: string): DiffOp[] {
  const A = splitLines(oldText);
  const B = splitLines(newText);
  // Identical lines at the start and end need no table; only the middle is compared.
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
  const head: DiffOp[] = A.slice(0, pre).map((text, k) => ({ type: "equal", text, oldNo: k + 1, newNo: k + 1 }));
  const tail: DiffOp[] = A.slice(A.length - suf).map((text, k) => ({ type: "equal", text, oldNo: A.length - suf + k + 1, newNo: B.length - suf + k + 1 }));
  const a = A.slice(pre, A.length - suf);
  const b = B.slice(pre, B.length - suf);
  const n = a.length;
  const m = b.length;
  // The table needs (n+1)(m+1) cells: past ~4 million (about 16 MB), show the middle as one change.
  if ((n + 1) * (m + 1) > MAX_DIFF_CELLS) {
    return [
      ...head,
      ...a.map((text, k): DiffOp => ({ type: "del", text, oldNo: pre + k + 1 })),
      ...b.map((text, k): DiffOp => ({ type: "add", text, newNo: pre + k + 1 })),
      ...tail,
    ];
  }
  // lcs[i][j] = length of the LCS of a[i..] and b[j..], in one flat array.
  const lcs = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[at(i, j)] = a[i] === b[j] ? lcs[at(i + 1, j + 1)] + 1 : Math.max(lcs[at(i + 1, j)], lcs[at(i, j + 1)]);
  const ops: DiffOp[] = [...head];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      ops.push({ type: "equal", text: a[i], oldNo: pre + i + 1, newNo: pre + j + 1 });
      i++;
      j++;
    } else if (j < m && (i === n || lcs[at(i, j + 1)] > lcs[at(i + 1, j)])) {
      // On a tie the removal goes first, so an edited line reads as "old, then new" in one change.
      ops.push({ type: "add", text: b[j], newNo: pre + j + 1 });
      j++;
    } else {
      ops.push({ type: "del", text: a[i], oldNo: pre + i + 1 });
      i++;
    }
  }
  return [...ops, ...tail];
}

/** A run of removed and/or added lines that can be accepted or rejected as one decision. */
export interface ReviewChange {
  id: string;
  /** 1-based number within its file. */
  number: number;
  del: DiffOp[];
  add: DiffOp[];
}

export type DiffBlock = { kind: "context"; lines: DiffOp[] } | { kind: "change"; change: ReviewChange };

/** Groups a line diff into unchanged context and changes (adjacent removed + added lines). */
export function toBlocks(ops: DiffOp[], idPrefix = "c"): DiffBlock[] {
  const blocks: DiffBlock[] = [];
  let n = 0;
  for (const op of ops) {
    const last = blocks[blocks.length - 1];
    if (op.type === "equal") {
      if (last?.kind === "context") last.lines.push(op);
      else blocks.push({ kind: "context", lines: [op] });
    } else {
      let change = last?.kind === "change" ? last.change : null;
      // A deletion after additions starts a new change, so each change reads "old, then new".
      if (!change || (op.type === "del" && change.add.length > 0)) {
        change = { id: `${idPrefix}${++n}`, number: n, del: [], add: [] };
        blocks.push({ kind: "change", change });
      }
      (op.type === "del" ? change.del : change.add).push(op);
    }
  }
  return blocks;
}

export type Decision = "accepted" | "rejected";

/**
 * The file as it would be after the review: accepted changes take the new lines, rejected
 * changes keep the old ones, and undecided changes follow `pending`.
 */
export function mergeResult(blocks: DiffBlock[], decisions: Record<string, Decision | undefined>, pending: "new" | "old" = "new"): string {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.kind === "context") out.push(...b.lines.map((l) => l.text));
    else {
      const d = decisions[b.change.id] ?? (pending === "new" ? "accepted" : "rejected");
      out.push(...(d === "accepted" ? b.change.add : b.change.del).map((l) => l.text));
    }
  }
  return out.join("\n");
}

export interface WordPart {
  text: string;
  changed: boolean;
}

/** Word-level diff of two versions of a line, so a modified line shows exactly what changed. */
export function wordDiff(oldLine: string, newLine: string): { old: WordPart[]; new: WordPart[] } {
  const tok = (s: string) => s.match(/\s+|\w+|[^\w\s]/g) ?? [];
  const a = tok(oldLine);
  const b = tok(newLine);
  const m = b.length;
  const lcs = new Uint16Array((a.length + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[at(i, j)] = a[i] === b[j] ? lcs[at(i + 1, j + 1)] + 1 : Math.max(lcs[at(i + 1, j)], lcs[at(i, j + 1)]);
  const oldParts: WordPart[] = [];
  const newParts: WordPart[] = [];
  const push = (list: WordPart[], text: string, changed: boolean) => {
    const last = list[list.length - 1];
    if (last && last.changed === changed) last.text += text;
    else list.push({ text, changed });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < m) {
    if (i < a.length && j < m && a[i] === b[j]) {
      push(oldParts, a[i], false);
      push(newParts, b[j], false);
      i++;
      j++;
    } else if (j < m && (i === a.length || lcs[at(i, j + 1)] > lcs[at(i + 1, j)])) push(newParts, b[j++], true);
    else push(oldParts, a[i++], true);
  }
  return { old: oldParts, new: newParts };
}

/* ============================================================
 * Types
 * ========================================================== */

export interface CodeReviewFile {
  /** Shown in the file list and above the diff, e.g. "src/cart.ts". */
  path: string;
  oldText: string;
  newText: string;
}

export interface ReviewComment {
  id: string;
  /** Where it sits: "fileIndex:old:12" or "fileIndex:new:14". */
  lineKey: string;
  author: string;
  body: string;
  resolved?: boolean;
}

export type ReviewStatus = "in-review" | "changes-requested" | "approved";

export interface Reviewer {
  name: string;
  status: ReviewStatus | "pending";
}

/** What onSubmit receives when the review is approved or sent back. */
export interface ReviewSummary {
  status: Exclude<ReviewStatus, "in-review">;
  decisions: Record<string, Decision>;
  comments: ReviewComment[];
  /** Each file as it would be with the decisions applied (undecided changes kept as new). */
  merged: { path: string; text: string }[];
}

export type CodeReviewView = "auto" | "split" | "unified" | "result";

export interface CodeReviewLabels {
  split: string;
  unified: string;
  result: string;
  accept: string;
  reject: string;
  undo: string;
  approve: string;
  requestChanges: string;
  comment: string;
  reply: string;
  resolve: string;
  reopen: string;
  cancel: string;
  save: string;
  files: string;
  shortcuts: string;
  commentPlaceholder: string;
  showUnchanged: (n: number) => string;
  changeOf: (n: number, total: number) => string;
  commentOn: (side: "old" | "new", line: number) => string;
  progress: (decided: number, total: number) => string;
  unresolved: (n: number) => string;
  approveBlocked: (pendingChanges: number, unresolved: number) => string;
  status: Record<ReviewStatus | "pending", string>;
  announceDecision: (n: number, decision: Decision | null, decided: number, total: number) => string;
}

export interface CodeReviewProps {
  files: CodeReviewFile[];
  /** Title of the change under review, e.g. "Add a coupon field to the cart". */
  title?: ReactNode;
  /** Who wrote the change. */
  author?: string;
  /** Name used for new comments and for your own reviewer status. */
  currentUser?: string;
  /** Other reviewers and where they stand. Your own entry is added and kept up to date. */
  reviewers?: Reviewer[];
  /** Comments already on the change. */
  defaultComments?: ReviewComment[];
  /** Called when you approve or request changes. */
  onSubmit?: (summary: ReviewSummary) => void;
  /** Called on every accept, reject or undo. */
  onDecisionsChange?: (decisions: Record<string, Decision>) => void;
  /** "auto" is side by side when there is room (48rem), else one column. */
  defaultView?: CodeReviewView;
  /** Unchanged lines kept around each change; longer stretches fold. */
  contextLines?: number;
  labels?: Partial<CodeReviewLabels>;
  className?: string;
}

const DEFAULT_LABELS: CodeReviewLabels = {
  split: "Split",
  unified: "Unified",
  result: "Result",
  accept: "Accept",
  reject: "Reject",
  undo: "Undo",
  approve: "Approve",
  requestChanges: "Request changes",
  comment: "Comment",
  reply: "Reply",
  resolve: "Resolve",
  reopen: "Reopen",
  cancel: "Cancel",
  save: "Comment",
  files: "Files",
  shortcuts: "Keyboard shortcuts",
  commentPlaceholder: "Leave a comment… (Ctrl+Enter to post)",
  showUnchanged: (n) => `Show ${n} unchanged ${n === 1 ? "line" : "lines"}`,
  changeOf: (n, t) => `Change ${n} of ${t}`,
  commentOn: (side, line) => `Comment on ${side === "old" ? "old" : "new"} line ${line}`,
  progress: (d, t) => `${d} of ${t} changes reviewed`,
  unresolved: (n) => `${n} unresolved ${n === 1 ? "comment" : "comments"}`,
  approveBlocked: (p, u) =>
    [p ? `${p} ${p === 1 ? "change" : "changes"} still undecided` : "", u ? `${u} unresolved ${u === 1 ? "comment" : "comments"}` : ""]
      .filter(Boolean)
      .join(" and ") + ".",
  status: { "in-review": "In review", "changes-requested": "Changes requested", approved: "Approved", pending: "Pending" },
  announceDecision: (n, d, decided, total) => `Change ${n} ${d ?? "reset"}. ${decided} of ${total} reviewed.`,
};

const SHORTCUTS: [string, string][] = [
  ["j / k", "Next / previous change"],
  ["a", "Accept the change"],
  ["r", "Reject the change"],
  ["u", "Undo the decision"],
  ["c", "Comment on the change"],
  ["] / [", "Next / previous file"],
  ["v", "Split / unified view"],
  ["?", "Show these shortcuts"],
];

const STATUS_STYLE: Record<ReviewStatus | "pending", string> = {
  "in-review": "bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-400/25",
  "changes-requested": "bg-rose-50 text-rose-800 ring-rose-600/20 dark:bg-rose-500/10 dark:text-rose-200 dark:ring-rose-400/25",
  approved: "bg-emerald-50 text-emerald-800 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-200 dark:ring-emerald-400/25",
  pending: "bg-zinc-100 text-zinc-700 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-500/30",
};

/** In "auto" view both layouts exist and CSS shows one: act on the element that is visible. */
function visible(selector: string): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(selector));
  // Without layout information (no CSS engine) none looks visible: take the first.
  return all.find((el) => el.getClientRects().length > 0) ?? all[0] ?? null;
}

/* ============================================================
 * Component
 * ========================================================== */

/**
 * A code review workspace: side-by-side or unified diff with word-level highlights, accept or
 * reject each change, inline comment threads, review status and approval tracking, and
 * keyboard shortcuts.
 */
export function CodeReview({
  files,
  title,
  author,
  currentUser = "You",
  reviewers = [],
  defaultComments = [],
  onSubmit,
  onDecisionsChange,
  defaultView = "auto",
  contextLines = 3,
  labels: labelsProp,
  className,
}: CodeReviewProps) {
  const L = { ...DEFAULT_LABELS, ...labelsProp };
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const commentSeq = useRef(0);

  const [fileIndex, setFileIndex] = useState(0);
  const [view, setView] = useState<CodeReviewView>(defaultView);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [comments, setComments] = useState<ReviewComment[]>(defaultComments);
  const [draftFor, setDraftFor] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [status, setStatus] = useState<ReviewStatus>("in-review");
  const [showHelp, setShowHelp] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [blockedNote, setBlockedNote] = useState(false);
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 768));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Diff every file once: blocks, and the changes in order.
  const parsed = useMemo(
    () =>
      files.map((f, i) => {
        const blocks = toBlocks(diffLines(f.oldText, f.newText), `${i}-`);
        const changes = blocks.flatMap((b) => (b.kind === "change" ? [b.change] : []));
        return { blocks, changes };
      }),
    [files],
  );
  const allChanges = parsed.flatMap((p) => p.changes);
  const decidedCount = allChanges.filter((c) => decisions[c.id]).length;
  const unresolved = comments.filter((c) => !c.resolved).length;
  const pendingChanges = allChanges.length - decidedCount;
  const canApprove = pendingChanges === 0 && unresolved === 0;
  const file = files[fileIndex];
  const current = parsed[fileIndex];
  const changes = current?.changes ?? [];

  const announce = (text: string) => setAnnouncement(text);

  /* ---------- Decisions ---------- */

  const decide = (change: ReviewChange, d: Decision | null) => {
    // Callbacks run here, not inside a state updater (which React may call twice).
    const next = { ...decisions };
    if (d) next[change.id] = d;
    else delete next[change.id];
    setDecisions(next);
    onDecisionsChange?.(next);
    announce(L.announceDecision(change.number, d, allChanges.filter((c) => next[c.id]).length, allChanges.length));
    setActiveId(change.id);
    setBlockedNote(false);
    if (status !== "in-review") setStatus("in-review");
  };

  /* ---------- Comments ---------- */

  const openDraft = (key: string) => {
    setDraftFor(key);
    setDraft("");
    setTimeout(() => visible(`[data-draft="${uid}"]`)?.focus(), 0);
  };
  const postComment = () => {
    const body = draft.trim();
    if (!body || !draftFor) return;
    setComments((list) => [...list, { id: `${uid}-n${++commentSeq.current}`, lineKey: draftFor, author: currentUser, body }]);
    setDraftFor(null);
    setDraft("");
    announce("Comment added.");
  };
  const setResolved = (id: string, resolved: boolean) => {
    setComments((list) => list.map((c) => (c.id === id ? { ...c, resolved } : c)));
    announce(resolved ? "Comment resolved." : "Comment reopened.");
  };

  /* ---------- Navigation ---------- */

  const focusChange = (change: ReviewChange) => {
    setActiveId(change.id);
    setTimeout(() => {
      const el = visible(`[data-change="${uid}-${change.id}"]`);
      el?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el?.focus({ preventScroll: true });
    }, 0);
  };
  const stepChange = (delta: number) => {
    if (!changes.length) return;
    const i = changes.findIndex((c) => c.id === activeId);
    const next = changes[i < 0 ? (delta > 0 ? 0 : changes.length - 1) : Math.min(changes.length - 1, Math.max(0, i + delta))];
    focusChange(next);
  };
  const goFile = (i: number) => {
    if (i < 0 || i >= files.length) return;
    setFileIndex(i);
    setActiveId(null);
    setDraftFor(null);
    announce(`${files[i].path}, ${parsed[i].changes.length} changes.`);
  };

  const activeChange = changes.find((c) => c.id === activeId) ?? null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
    let handled = true;
    switch (e.key) {
      case "j":
        stepChange(1);
        break;
      case "k":
        stepChange(-1);
        break;
      case "a":
        if (activeChange) decide(activeChange, "accepted");
        break;
      case "r":
        if (activeChange) decide(activeChange, "rejected");
        break;
      case "u":
        if (activeChange) decide(activeChange, null);
        break;
      case "c": {
        const line = activeChange?.add[0] ?? activeChange?.del[0];
        if (line) openDraft(`${fileIndex}:${line.newNo ? "new" : "old"}:${line.newNo ?? line.oldNo}`);
        break;
      }
      case "]":
        goFile(fileIndex + 1);
        break;
      case "[":
        goFile(fileIndex - 1);
        break;
      case "v":
        setView((v) => (v === "unified" ? "split" : "unified"));
        break;
      case "?":
        setShowHelp((s) => !s);
        break;
      case "Escape":
        if (showHelp) setShowHelp(false);
        else handled = false;
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  };

  /* ---------- Submit ---------- */

  const submit = (next: Exclude<ReviewStatus, "in-review">) => {
    if (next === "approved" && !canApprove) {
      setBlockedNote(true);
      announce(L.approveBlocked(pendingChanges, unresolved));
      return;
    }
    setStatus(next);
    setBlockedNote(false);
    announce(L.status[next]);
    onSubmit?.({
      status: next,
      decisions,
      comments,
      merged: files.map((f, i) => ({ path: f.path, text: mergeResult(parsed[i].blocks, decisions) })),
    });
  };

  const people: Reviewer[] = [...reviewers.filter((r) => r.name !== currentUser), { name: currentUser, status: status === "in-review" ? "pending" : status }];

  /* ---------- Render ---------- */

  // "auto" follows the measured width (the same 48rem the layout CSS uses), so the pressed button is the shown layout.
  const resolvedView: "split" | "unified" | "result" = view === "auto" ? (wide ? "split" : "unified") : view;

  return (
    <div
      ref={rootRef}
      onKeyDown={onKeyDown}
      className={cn("@container w-full min-w-0 rounded-2xl border border-zinc-200 bg-white text-sm text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200", className)}
    >
      {/* Header: what is reviewed, who reviews, how far along */}
      <div className="flex flex-col gap-3 border-b border-zinc-200 p-4 dark:border-zinc-800">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <p className="text-base font-semibold text-zinc-900 dark:text-zinc-50">{title}</p>}
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-zinc-600 dark:text-zinc-400">
              <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset", STATUS_STYLE[status])}>
                <CircleDot aria-hidden className="size-3" />
                {L.status[status]}
              </span>
              {author && <span>by {author}</span>}
              <span>·</span>
              <span>
                {files.length} {files.length === 1 ? "file" : "files"}, {allChanges.length} {allChanges.length === 1 ? "change" : "changes"}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => submit("changes-requested")}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-800 outline-none hover:bg-zinc-50 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              <MessageSquareText aria-hidden className="size-4" />
              {L.requestChanges}
            </button>
            <button
              type="button"
              onClick={() => submit("approved")}
              aria-disabled={!canApprove || undefined}
              aria-describedby={!canApprove ? `${uid}-blocked` : undefined}
              className={cn(
                "inline-flex h-10 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900",
                canApprove
                  ? "bg-emerald-700 text-white hover:bg-emerald-800"
                  : "cursor-not-allowed bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400",
              )}
            >
              <CheckCheck aria-hidden className="size-4" />
              {L.approve}
            </button>
          </div>
        </div>

        {/* Progress and reviewers */}
        <div className="flex flex-col gap-2 @2xl:flex-row @2xl:items-center @2xl:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div
              role="progressbar"
              aria-label={L.progress(decidedCount, allChanges.length)}
              aria-valuemin={0}
              aria-valuemax={allChanges.length}
              aria-valuenow={decidedCount}
              className="h-2 w-32 shrink-0 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
            >
              <div
                className="h-full rounded-full bg-indigo-600 transition-[width] motion-reduce:transition-none dark:bg-indigo-400"
                style={{ width: `${allChanges.length ? (decidedCount / allChanges.length) * 100 : 100}%` }}
              />
            </div>
            <p className="text-[13px] text-zinc-600 dark:text-zinc-400">
              {L.progress(decidedCount, allChanges.length)}
              {unresolved > 0 && <> · {L.unresolved(unresolved)}</>}
            </p>
          </div>
          <ul aria-label="Reviewers" className="flex flex-wrap gap-1.5">
            {people.map((r) => (
              <li key={r.name} className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", STATUS_STYLE[r.status])}>
                <span className="font-semibold">{r.name}</span>
                <span aria-hidden>·</span>
                {L.status[r.status]}
              </li>
            ))}
          </ul>
        </div>
        <p id={`${uid}-blocked`} className={cn(blockedNote ? "text-[13px] font-medium text-rose-700 dark:text-rose-400" : "sr-only")}>
          {!canApprove && `${L.approve}: ${L.approveBlocked(pendingChanges, unresolved)}`}
        </p>
      </div>

      <div className="grid min-w-0 @3xl:grid-cols-[14rem_minmax(0,1fr)]">
        {/* File list */}
        <nav aria-label={L.files} className="min-w-0 border-b border-zinc-200 p-2 @3xl:border-b-0 @3xl:border-r dark:border-zinc-800">
          <ul className="flex gap-1 overflow-x-auto @3xl:flex-col">
            {files.map((f, i) => {
              const fc = parsed[i].changes;
              const done = fc.filter((c) => decisions[c.id]).length;
              const open = comments.filter((c) => !c.resolved && c.lineKey.startsWith(`${i}:`)).length;
              return (
                <li key={f.path} className="shrink-0">
                  <button
                    type="button"
                    aria-current={i === fileIndex ? "true" : undefined}
                    onClick={() => goFile(i)}
                    className={cn(
                      "flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                      i === fileIndex ? "bg-indigo-50 font-medium text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-100" : "hover:bg-zinc-100 dark:hover:bg-zinc-800",
                    )}
                  >
                    <FileCode2 aria-hidden className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate font-mono">{f.path}</span>
                    <span className="shrink-0 text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                      {done === fc.length && fc.length > 0 ? <Check aria-label="all reviewed" className="size-4 text-emerald-700 dark:text-emerald-400" /> : `${done}/${fc.length}`}
                    </span>
                    {open > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-amber-800 dark:text-amber-300">
                        <MessageSquareText aria-hidden className="size-3.5" />
                        {open}
                        <span className="sr-only"> unresolved</span>
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Diff */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
            <p className="min-w-0 truncate font-mono text-[13px] font-medium text-zinc-900 dark:text-zinc-100">{file?.path}</p>
            <div className="flex items-center gap-1.5">
              <div role="group" aria-label="View" className="inline-flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
                {(["split", "unified", "result"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={resolvedView === v}
                    onClick={() => setView(v)}
                    className={cn(
                      "h-9 rounded-md px-2.5 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                      v === "split" && view === "auto" && "hidden @3xl:inline-block",
                      resolvedView === v ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
                    )}
                  >
                    {L[v]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-expanded={showHelp}
                aria-controls={`${uid}-help`}
                onClick={() => setShowHelp((s) => !s)}
                className="inline-flex size-10 items-center justify-center rounded-lg text-zinc-600 outline-none hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <Keyboard aria-hidden className="size-4" />
                <span className="sr-only">{L.shortcuts}</span>
              </button>
            </div>
          </div>

          {showHelp && (
            <div id={`${uid}-help`} className="border-b border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/40">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">{L.shortcuts}</p>
              <dl className="grid gap-x-6 gap-y-1.5 text-[13px] @xl:grid-cols-2">
                {SHORTCUTS.map(([k, d]) => (
                  <div key={k} className="flex items-center gap-2">
                    <dt>
                      <kbd className="rounded border border-zinc-300 bg-white px-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900">{k}</kbd>
                    </dt>
                    <dd className="text-zinc-700 dark:text-zinc-300">{d}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {current && resolvedView === "result" ? (
            <pre
              tabIndex={0}
              aria-label={`${file.path} after the review`}
              className="max-h-[32rem] overflow-auto p-4 font-mono text-[13px] leading-6 text-zinc-800 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 dark:text-zinc-200"
            >
              {mergeResult(current.blocks, decisions)}
            </pre>
          ) : (
            current && (
              <DiffTable
                uid={uid}
                fileIndex={fileIndex}
                path={file.path}
                blocks={current.blocks}
                total={changes.length}
                view={view === "auto" ? "auto" : (resolvedView as "split" | "unified")}
                contextLines={contextLines}
                expanded={expanded}
                onExpand={(key) => setExpanded((s) => new Set(s).add(key))}
                decisions={decisions}
                onDecide={decide}
                activeId={activeId}
                onActivate={setActiveId}
                comments={comments}
                draftFor={draftFor}
                draft={draft}
                onDraft={setDraft}
                onOpenDraft={openDraft}
                onCancelDraft={() => setDraftFor(null)}
                onPost={postComment}
                onResolve={setResolved}
                L={L}
              />
            )
          )}
        </div>
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

/* ============================================================
 * Diff table
 * ========================================================== */

interface DiffTableProps {
  uid: string;
  fileIndex: number;
  path: string;
  blocks: DiffBlock[];
  total: number;
  view: "auto" | "split" | "unified";
  contextLines: number;
  expanded: Set<string>;
  onExpand: (key: string) => void;
  decisions: Record<string, Decision>;
  onDecide: (change: ReviewChange, d: Decision | null) => void;
  activeId: string | null;
  onActivate: (id: string) => void;
  comments: ReviewComment[];
  draftFor: string | null;
  draft: string;
  onDraft: (v: string) => void;
  onOpenDraft: (key: string) => void;
  onCancelDraft: () => void;
  onPost: () => void;
  onResolve: (id: string, resolved: boolean) => void;
  L: CodeReviewLabels;
}

const ROW_BG = {
  equal: "",
  del: "bg-rose-50 dark:bg-rose-500/10",
  add: "bg-emerald-50 dark:bg-emerald-500/10",
  empty: "bg-zinc-50 dark:bg-zinc-950/40",
};
const MARK = {
  del: "rounded-sm bg-rose-200 text-rose-950 dark:bg-rose-500/40 dark:text-rose-50",
  add: "rounded-sm bg-emerald-200 text-emerald-950 dark:bg-emerald-500/40 dark:text-emerald-50",
};
const KIND_LABEL = { del: "removed", add: "added", mod: "changed" } as const;

function Code({ parts, kind, text }: { parts?: WordPart[]; kind: "del" | "add" | "equal"; text: string }) {
  if (!parts || kind === "equal") return <>{text || " "}</>;
  return (
    <>
      {parts.map((p, i) =>
        p.changed ? (
          <mark key={i} className={MARK[kind]}>
            {p.text}
          </mark>
        ) : (
          <Fragment key={i}>{p.text}</Fragment>
        ),
      )}
    </>
  );
}

function DiffTable(props: DiffTableProps) {
  const { uid, fileIndex, path, blocks, total, view, contextLines, expanded, onExpand, decisions, onDecide, activeId, onActivate, comments, draftFor, L } = props;

  // In "auto" both layouts render and a container query picks one, so there is no layout jump.
  const layouts: ("split" | "unified")[] = view === "auto" ? ["split", "unified"] : [view];

  return (
    <>
      {layouts.map((layout) => {
        const split = layout === "split";
        const cols = split ? 4 : 3;
        const rows: ReactNode[] = [];

        const lineButton = (side: "old" | "new", no: number) => (
          <button
            type="button"
            onClick={() => props.onOpenDraft(`${fileIndex}:${side}:${no}`)}
            aria-label={L.commentOn(side, no)}
            className="absolute left-0.5 top-1/2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded text-indigo-700 opacity-0 outline-none hover:bg-indigo-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-indigo-500 group-hover/row:opacity-100 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
          >
            <MessageSquarePlus aria-hidden className="size-3.5" />
          </button>
        );

        const lineNo = (side: "old" | "new", no: number | undefined) => (
          <td className="relative select-none border-r border-zinc-100 pr-2 text-right align-top font-mono text-xs tabular-nums text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
            {no !== undefined && (
              <>
                {lineButton(side, no)}
                <span className="inline-block py-0.5 pl-6">{no}</span>
              </>
            )}
          </td>
        );

        const codeCell = (kind: "del" | "add" | "equal" | "empty", text: string, parts?: WordPart[], srKind?: string) => (
          <td className={cn("whitespace-pre-wrap break-all px-3 py-0.5 align-top font-mono text-[13px] leading-6", ROW_BG[kind])}>
            {srKind && <span className="sr-only">{srKind}: </span>}
            {kind !== "empty" && (
              <>
                <span aria-hidden className="mr-1.5 select-none text-zinc-500 dark:text-zinc-400">
                  {kind === "del" ? "−" : kind === "add" ? "+" : " "}
                </span>
                <Code parts={parts} kind={kind} text={text} />
              </>
            )}
          </td>
        );

        // Comment threads and the editor sit in a full-width row under their line.
        const threadRows = (keys: string[], rowKey: string) => {
          const here = comments.filter((c) => keys.includes(c.lineKey));
          const drafting = draftFor && keys.includes(draftFor);
          if (!here.length && !drafting) return null;
          return (
            <tr key={`t-${rowKey}`}>
              <td colSpan={cols} className="border-y border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950/40">
                <div className="flex max-w-2xl flex-col gap-2">
                  {here.map((c) => (
                    <div
                      key={c.id}
                      className={cn("rounded-lg border bg-white p-2.5 dark:bg-zinc-900", c.resolved ? "border-zinc-200 dark:border-zinc-800" : "border-amber-300 dark:border-amber-400/40")}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100">
                          {c.author}
                          {c.resolved && <span className="ml-2 text-xs font-normal text-zinc-600 dark:text-zinc-400">resolved</span>}
                        </p>
                        <button
                          type="button"
                          onClick={() => props.onResolve(c.id, !c.resolved)}
                          className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-indigo-700 outline-none hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300 dark:hover:bg-indigo-500/10"
                        >
                          {c.resolved ? <RotateCcw aria-hidden className="size-3.5" /> : <Check aria-hidden className="size-3.5" />}
                          {c.resolved ? L.reopen : L.resolve}
                        </button>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-[13px] text-zinc-700 dark:text-zinc-300">{c.body}</p>
                    </div>
                  ))}
                  {drafting ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        props.onPost();
                      }}
                      className="flex flex-col gap-2"
                    >
                      <label htmlFor={`${uid}-draft-${layout}`} className="sr-only">
                        {L.comment}
                      </label>
                      <textarea
                        id={`${uid}-draft-${layout}`}
                        data-draft={uid}
                        rows={3}
                        value={props.draft}
                        onChange={(e) => props.onDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault();
                            props.onPost();
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            props.onCancelDraft();
                          }
                        }}
                        placeholder={L.commentPlaceholder}
                        className="w-full rounded-lg border border-zinc-300 bg-white p-2 text-[13px] text-zinc-900 outline-none placeholder:text-zinc-500 focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-500/30 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-400"
                      />
                      <div className="flex gap-2">
                        <button type="submit" className="inline-flex h-9 items-center rounded-lg bg-indigo-600 px-3 text-[13px] font-semibold text-white outline-none hover:bg-indigo-700 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900">
                          {L.save}
                        </button>
                        <button type="button" onClick={props.onCancelDraft} className="inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-medium text-zinc-700 outline-none hover:bg-zinc-200/60 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-zinc-300 dark:hover:bg-zinc-800">
                          {L.cancel}
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>
              </td>
            </tr>
          );
        };

        const contextRow = (l: DiffOp) => {
          const keys = [`${fileIndex}:old:${l.oldNo}`, `${fileIndex}:new:${l.newNo}`];
          rows.push(
            <tr key={`e-${l.oldNo}-${l.newNo}`} className="group/row">
              {split ? (
                <>
                  {lineNo("old", l.oldNo)}
                  {codeCell("equal", l.text)}
                  {lineNo("new", l.newNo)}
                  {codeCell("equal", l.text)}
                </>
              ) : (
                <>
                  {lineNo("old", l.oldNo)}
                  {lineNo("new", l.newNo)}
                  {codeCell("equal", l.text)}
                </>
              )}
            </tr>,
          );
          const t = threadRows(keys, `e-${l.oldNo}`);
          if (t) rows.push(t);
        };

        blocks.forEach((b, bi) => {
          if (b.kind === "context") {
            const first = bi === 0;
            const last = bi === blocks.length - 1;
            const key = `${fileIndex}:${bi}`;
            const head = first ? 0 : contextLines;
            const tail = last ? 0 : contextLines;
            // Never fold away lines that carry comments: they must stay findable to be resolved.
            const hiddenHasComment = b.lines
              .slice(head, b.lines.length - tail)
              .some((l) => comments.some((c) => c.lineKey === `${fileIndex}:old:${l.oldNo}` || c.lineKey === `${fileIndex}:new:${l.newNo}`));
            if (expanded.has(key) || hiddenHasComment || b.lines.length <= head + tail + 1) {
              b.lines.forEach(contextRow);
            } else {
              b.lines.slice(0, head).forEach(contextRow);
              const hidden = b.lines.length - head - tail;
              rows.push(
                <tr key={`f-${bi}`}>
                  <td colSpan={cols} className="border-y border-zinc-100 bg-indigo-50/50 p-0 dark:border-zinc-800 dark:bg-indigo-500/5">
                    <button
                      type="button"
                      onClick={() => onExpand(key)}
                      className="flex min-h-9 w-full items-center gap-2 px-3 text-[13px] font-medium text-indigo-800 outline-none hover:bg-indigo-100/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 dark:text-indigo-200 dark:hover:bg-indigo-500/15"
                    >
                      <ChevronsUpDown aria-hidden className="size-4" />
                      {L.showUnchanged(hidden)}
                    </button>
                  </td>
                </tr>,
              );
              b.lines.slice(b.lines.length - tail).forEach(contextRow);
            }
            return;
          }

          const c = b.change;
          const d = decisions[c.id];
          const active = activeId === c.id;
          // Header row: which change, its decision, and Accept / Reject.
          rows.push(
            <tr key={`h-${c.id}`}>
              <td colSpan={cols} className="p-0">
                <div
                  data-change={`${uid}-${c.id}`}
                  tabIndex={-1}
                  onFocus={() => onActivate(c.id)}
                  className={cn(
                    "flex flex-wrap items-center gap-2 border-y px-3 py-1.5 outline-none",
                    active ? "border-indigo-300 bg-indigo-50 dark:border-indigo-500/40 dark:bg-indigo-500/10" : "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950/40",
                  )}
                >
                  <p className="mr-auto text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    {L.changeOf(c.number, total)}
                    <span className="ml-2 font-normal text-zinc-600 dark:text-zinc-400">
                      {c.del.length ? `−${c.del.length}` : ""} {c.add.length ? `+${c.add.length}` : ""}
                    </span>
                    {d && (
                      <span className={cn("ml-2 rounded px-1.5 py-0.5 font-semibold", d === "accepted" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200" : "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200")}>
                        {d === "accepted" ? "Accepted" : "Rejected"}
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    aria-pressed={d === "accepted"}
                    aria-label={`${L.accept} ${L.changeOf(c.number, total).toLowerCase()} in ${path}`}
                    onClick={() => onDecide(c, d === "accepted" ? null : "accepted")}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                      d === "accepted" ? "bg-emerald-700 text-white hover:bg-emerald-800" : "border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800",
                    )}
                  >
                    <Check aria-hidden className="size-3.5" />
                    {L.accept}
                  </button>
                  <button
                    type="button"
                    aria-pressed={d === "rejected"}
                    aria-label={`${L.reject} ${L.changeOf(c.number, total).toLowerCase()} in ${path}`}
                    onClick={() => onDecide(c, d === "rejected" ? null : "rejected")}
                    className={cn(
                      "inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                      d === "rejected" ? "bg-rose-700 text-white hover:bg-rose-800" : "border border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800",
                    )}
                  >
                    <X aria-hidden className="size-3.5" />
                    {L.reject}
                  </button>
                </div>
              </td>
            </tr>,
          );

          // Lines of the change. Pairs of removed + added lines are "changed" lines with word highlights.
          const pairs = Math.max(c.del.length, c.add.length);
          // Rejected lines turn grey (not faded: text keeps its full contrast).
          const faded = d === "rejected" ? "grayscale" : "";
          if (split) {
            for (let i = 0; i < pairs; i++) {
              const o = c.del[i];
              const n = c.add[i];
              const wd = o && n ? wordDiff(o.text, n.text) : null;
              const kind = o && n ? "mod" : o ? "del" : "add";
              rows.push(
                <tr key={`p-${c.id}-${i}`} className={cn("group/row", faded)}>
                  {lineNo("old", o?.oldNo)}
                  {o ? codeCell("del", o.text, wd?.old, KIND_LABEL[kind]) : codeCell("empty", "")}
                  {lineNo("new", n?.newNo)}
                  {n ? codeCell("add", n.text, wd?.new, KIND_LABEL[kind]) : codeCell("empty", "")}
                </tr>,
              );
              const t = threadRows([o && `${fileIndex}:old:${o.oldNo}`, n && `${fileIndex}:new:${n.newNo}`].filter(Boolean) as string[], `p-${c.id}-${i}`);
              if (t) rows.push(t);
            }
          } else {
            const wds = c.del.map((o, i) => (c.add[i] ? wordDiff(o.text, c.add[i].text) : null));
            c.del.forEach((o, i) => {
              rows.push(
                <tr key={`ud-${c.id}-${i}`} className={cn("group/row", faded)}>
                  {lineNo("old", o.oldNo)}
                  {lineNo("new", undefined)}
                  {codeCell("del", o.text, wds[i]?.old, c.add[i] ? KIND_LABEL.mod : KIND_LABEL.del)}
                </tr>,
              );
              const t = threadRows([`${fileIndex}:old:${o.oldNo}`], `ud-${c.id}-${i}`);
              if (t) rows.push(t);
            });
            c.add.forEach((n, i) => {
              rows.push(
                <tr key={`ua-${c.id}-${i}`} className={cn("group/row", faded)}>
                  {lineNo("old", undefined)}
                  {lineNo("new", n.newNo)}
                  {codeCell("add", n.text, wds[i]?.new, c.del[i] ? KIND_LABEL.mod : KIND_LABEL.add)}
                </tr>,
              );
              const t = threadRows([`${fileIndex}:new:${n.newNo}`], `ua-${c.id}-${i}`);
              if (t) rows.push(t);
            });
          }
        });

        return (
          <div
            key={layout}
            role="region"
            aria-label={`${path} diff`}
            tabIndex={0}
            className={cn(
              "max-h-[36rem] overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500",
              view === "auto" && (split ? "hidden @3xl:block" : "@3xl:hidden"),
            )}
          >
            {/* Fixed layout with set number columns, so long code wraps instead of widening the table. */}
            <table className="w-full table-fixed border-collapse">
              <colgroup>
                {split ? (
                  <>
                    <col className="w-14" />
                    <col />
                    <col className="w-14" />
                    <col />
                  </>
                ) : (
                  <>
                    <col className="w-14" />
                    <col className="w-14" />
                    <col />
                  </>
                )}
              </colgroup>
              <caption className="sr-only">
                {path}: {split ? "old on the left, new on the right" : "removed lines then added lines"}
              </caption>
              <thead className="sr-only">
                <tr>
                  {split ? (
                    <>
                      <th scope="col">Old line</th>
                      <th scope="col">Old code</th>
                      <th scope="col">New line</th>
                      <th scope="col">New code</th>
                    </>
                  ) : (
                    <>
                      <th scope="col">Old line</th>
                      <th scope="col">New line</th>
                      <th scope="col">Code</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>{rows}</tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}
