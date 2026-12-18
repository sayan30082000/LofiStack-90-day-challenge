"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Layers, List, Network, RefreshCcw, Search, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";

/* ============================================================
 * Graph logic (pure)
 * ========================================================== */

/** A package, module or task, with the ids it depends on. */
export interface DepNode {
  id: string;
  /** Shown on the node. Defaults to the id. */
  label?: string;
  /** Optional group, shown as a small tag (e.g. "app", "package"). */
  group?: string;
  /** Ids this node depends on. Unknown ids are ignored. */
  deps?: string[];
  description?: string;
}

type Edges = Record<string, string[]>;

function edgesOf(nodes: DepNode[]) {
  const ids = new Set(nodes.map((n) => n.id));
  const deps: Edges = {};
  const dependents: Edges = {};
  for (const n of nodes) {
    deps[n.id] = (n.deps ?? []).filter((d) => ids.has(d) && d !== n.id);
    dependents[n.id] ??= [];
  }
  for (const n of nodes) for (const d of deps[n.id]) (dependents[d] ??= []).push(n.id);
  return { deps, dependents };
}

/**
 * Dependency cycles (a → b → … → a), one per strongly connected group, as an ordered path.
 * Tarjan's algorithm, then a walk inside each group to spell the loop out.
 */
export function findCycles(nodes: DepNode[]): string[][] {
  const { deps } = edgesOf(nodes);
  let index = 0;
  const idx: Record<string, number> = {};
  const low: Record<string, number> = {};
  const stack: string[] = [];
  const on = new Set<string>();
  const groups: string[][] = [];
  const visit = (v: string) => {
    idx[v] = low[v] = index++;
    stack.push(v);
    on.add(v);
    for (const w of deps[v]) {
      if (idx[w] === undefined) {
        visit(w);
        low[v] = Math.min(low[v], low[w]);
      } else if (on.has(w)) low[v] = Math.min(low[v], idx[w]);
    }
    if (low[v] === idx[v]) {
      const g: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        on.delete(w);
        g.push(w);
      } while (w !== v);
      if (g.length > 1) groups.push(g);
    }
  };
  for (const n of nodes) if (idx[n.id] === undefined) visit(n.id);
  // Spell each group as a loop: follow dependencies inside the group until we come back.
  return groups.map((g) => {
    const set = new Set(g);
    const start = nodes.find((n) => set.has(n.id))!.id;
    const path = [start];
    const seen = new Set([start]);
    let cur = start;
    for (;;) {
      const next = deps[cur].find((d) => set.has(d) && (d === start ? path.length > 1 : !seen.has(d))) ?? deps[cur].find((d) => set.has(d));
      if (!next || next === start) break;
      path.push(next);
      seen.add(next);
      cur = next;
      if (path.length > g.length) break;
    }
    return [...path, start];
  });
}

/**
 * Layers for drawing and for build order: a node sits one layer after its deepest dependency,
 * so layer 0 has no dependencies and everything in one layer can be built in parallel. Edges that
 * close a cycle are left out of the layering (and returned as backEdges, "from>to").
 * Within each layer, nodes are ordered to reduce crossing lines (barycenter sweeps).
 */
export function layoutLayers(nodes: DepNode[]): { layers: string[][]; layerOf: Record<string, number>; backEdges: Set<string> } {
  const { deps, dependents } = edgesOf(nodes);
  // Find back edges with a depth-first walk over dependencies.
  const backEdges = new Set<string>();
  const state: Record<string, 0 | 1 | 2> = {};
  const dfs = (v: string) => {
    state[v] = 1;
    for (const w of deps[v]) {
      if (state[w] === 1) backEdges.add(`${v}>${w}`);
      else if (!state[w]) dfs(w);
    }
    state[v] = 2;
  };
  for (const n of nodes) if (!state[n.id]) dfs(n.id);
  const forward = (v: string) => deps[v].filter((w) => !backEdges.has(`${v}>${w}`));

  const layerOf: Record<string, number> = {};
  const depth = (v: string): number => {
    if (layerOf[v] !== undefined) return layerOf[v];
    const fw = forward(v);
    layerOf[v] = fw.length ? 1 + Math.max(...fw.map(depth)) : 0;
    return layerOf[v];
  };
  nodes.forEach((n) => depth(n.id));

  const count = Math.max(0, ...Object.values(layerOf)) + 1;
  const layers: string[][] = Array.from({ length: nodes.length ? count : 0 }, () => []);
  for (const n of nodes) layers[layerOf[n.id]].push(n.id);

  // Barycenter sweeps: order each layer by the average position of its neighbours.
  const pos = () => Object.fromEntries(layers.flatMap((l) => l.map((id, i) => [id, i])));
  const sortBy = (layer: string[], neighbours: (id: string) => string[], p: Record<string, number>) =>
    layer
      .map((id, i) => {
        const ns = neighbours(id).filter((x) => p[x] !== undefined);
        return { id, key: ns.length ? ns.reduce((s, x) => s + p[x], 0) / ns.length : i };
      })
      .sort((a, b) => a.key - b.key)
      .map((x) => x.id);
  for (let sweep = 0; sweep < 4; sweep++) {
    for (let l = 1; l < layers.length; l++) layers[l] = sortBy(layers[l], (id) => forward(id), pos());
    for (let l = layers.length - 2; l >= 0; l--) layers[l] = sortBy(layers[l], (id) => dependents[id].filter((d) => !backEdges.has(`${d}>${id}`)), pos());
  }
  return { layers, layerOf, backEdges };
}

/** Everything reachable from id: what it depends on ("deps"), or what depends on it ("dependents"). */
export function reach(nodes: DepNode[], id: string, direction: "deps" | "dependents"): Set<string> {
  const e = edgesOf(nodes)[direction];
  const seen = new Set<string>();
  const queue = [...(e[id] ?? [])];
  while (queue.length) {
    const v = queue.shift()!;
    if (seen.has(v) || v === id) continue;
    seen.add(v);
    queue.push(...e[v]);
  }
  return seen;
}

/** The shortest chain of dependencies from `from` to `to` (both included), or null. */
export function dependencyPath(nodes: DepNode[], from: string, to: string): string[] | null {
  const { deps } = edgesOf(nodes);
  const prev: Record<string, string | null> = { [from]: null };
  const queue = [from];
  while (queue.length) {
    const v = queue.shift()!;
    if (v === to) {
      const path = [to];
      while (prev[path[0]]) path.unshift(prev[path[0]]!);
      return path;
    }
    for (const w of deps[v] ?? []) {
      if (w in prev) continue;
      prev[w] = v;
      queue.push(w);
    }
  }
  return null;
}

/* ============================================================
 * Component
 * ========================================================== */

export type FlowFocus = "both" | "deps" | "dependents";

export interface DependencyFlowLabels {
  graph: string;
  list: string;
  search: string;
  dependsOn: string;
  usedBy: string;
  both: string;
  clear: string;
  buildOrder: string;
  stage: (n: number) => string;
  parallel: string;
  cycles: (n: number) => string;
  showCycle: string;
  impact: (n: number) => string;
  nothing: string;
  hint: string;
  columns: [node: string, dependsOn: string, usedBy: string, stage: string];
}

export interface DependencyFlowProps {
  nodes: DepNode[];
  /** Accessible name and heading, e.g. "Monorepo packages". */
  label?: string;
  /** Node selected at first. */
  defaultSelected?: string;
  /** Called when the selection changes (null when cleared). */
  onSelect?: (id: string | null) => void;
  /** "auto" lays layers left to right when there is room (40rem), else top to bottom. */
  orientation?: "auto" | "horizontal" | "vertical";
  /** Show the build order (stages that can run in parallel). */
  showBuildOrder?: boolean;
  /** Moving dashes along highlighted edges. Off with reduced motion. */
  animateFlow?: boolean;
  /** Colour classes for groups, e.g. { app: "bg-violet-…", package: "…" }. */
  groupClassName?: Record<string, string>;
  labels?: Partial<DependencyFlowLabels>;
  className?: string;
}

const DEFAULT_LABELS: DependencyFlowLabels = {
  graph: "Graph",
  list: "List",
  search: "Find a node",
  dependsOn: "Depends on",
  usedBy: "Used by",
  both: "Both",
  clear: "Clear",
  buildOrder: "Build order",
  stage: (n) => `Stage ${n}`,
  parallel: "can run in parallel",
  cycles: (n) => `${n} dependency ${n === 1 ? "cycle" : "cycles"}`,
  showCycle: "Show",
  impact: (n) => `Changing it affects ${n} ${n === 1 ? "node" : "nodes"}`,
  nothing: "nothing",
  hint: "Select a node to trace what it depends on and what depends on it. Arrow keys move along the lines.",
  columns: ["Node", "Depends on", "Used by", "Stage"],
};

/** One colour per flow path (each direct dependency or dependent of the selected node starts a path). */
const FLOW_COLORS = [
  { stroke: "stroke-indigo-600 dark:stroke-indigo-400", fill: "fill-indigo-600 dark:fill-indigo-400", dot: "bg-indigo-600 dark:bg-indigo-400" },
  { stroke: "stroke-emerald-600 dark:stroke-emerald-400", fill: "fill-emerald-600 dark:fill-emerald-400", dot: "bg-emerald-600 dark:bg-emerald-400" },
  { stroke: "stroke-amber-500 dark:stroke-amber-400", fill: "fill-amber-500 dark:fill-amber-400", dot: "bg-amber-500 dark:bg-amber-400" },
  { stroke: "stroke-sky-600 dark:stroke-sky-400", fill: "fill-sky-600 dark:fill-sky-400", dot: "bg-sky-600 dark:bg-sky-400" },
  { stroke: "stroke-fuchsia-600 dark:stroke-fuchsia-400", fill: "fill-fuchsia-600 dark:fill-fuchsia-400", dot: "bg-fuchsia-600 dark:bg-fuchsia-400" },
  { stroke: "stroke-orange-600 dark:stroke-orange-400", fill: "fill-orange-600 dark:fill-orange-400", dot: "bg-orange-600 dark:bg-orange-400" },
  { stroke: "stroke-teal-600 dark:stroke-teal-400", fill: "fill-teal-600 dark:fill-teal-400", dot: "bg-teal-600 dark:bg-teal-400" },
  { stroke: "stroke-lime-600 dark:stroke-lime-400", fill: "fill-lime-600 dark:fill-lime-400", dot: "bg-lime-600 dark:bg-lime-400" },
];

const W = 148;
const H = 44;
const GAP_X = 72;
const GAP_Y = 18;
const V_GAP_X = 16;
const V_GAP_Y = 56;

const STYLES = `
@keyframes lofi-dependency-flow-dash { to { stroke-dashoffset: -24; } }
.lofi-dependency-flow-run { stroke-dasharray: 6 6; animation: lofi-dependency-flow-dash 900ms linear infinite; }
@media (prefers-reduced-motion: reduce) { .lofi-dependency-flow-run { animation: none; stroke-dasharray: none; } }
`;

/** Names separated by commas, each with a dot in the colour of its path in the graph. */
function ColoredList({ ids, name, color }: { ids: string[]; name: (id: string) => string; color: (id: string) => string }) {
  return (
    <>
      {ids.map((id, i) => (
        <Fragment key={id}>
          {i > 0 && ", "}
          <span className="whitespace-nowrap">
            <span aria-hidden className={cn("mr-1 inline-block size-2 rounded-full align-middle", color(id))} />
            {name(id)}
          </span>
        </Fragment>
      ))}
    </>
  );
}

/**
 * Interactive dependency graph: layered layout, upstream and downstream tracing with the impact of
 * a change, cycle detection, build order stages, search, keyboard navigation and a list view.
 */
export function DependencyFlow({
  nodes,
  label = "Dependencies",
  defaultSelected,
  onSelect,
  orientation = "auto",
  showBuildOrder = true,
  animateFlow = true,
  groupClassName = {},
  labels: labelsProp,
  className,
}: DependencyFlowProps) {
  const L = { ...DEFAULT_LABELS, ...labelsProp };
  const uid = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(defaultSelected ?? null);
  const [focus, setFocus] = useState<FlowFocus>("both");
  const [view, setView] = useState<"graph" | "list">("graph");
  const [query, setQuery] = useState("");
  const [cycleShown, setCycleShown] = useState<number | null>(null);
  const [space, setSpace] = useState(Infinity);

  // Measure the space: "auto" lays out left to right from 640px, and the graph shrinks its gaps to fit.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setSpace(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const { deps, dependents } = useMemo(() => edgesOf(nodes), [nodes]);
  const { layers, layerOf, backEdges } = useMemo(() => layoutLayers(nodes), [nodes]);
  // "auto" goes left to right only when every layer fits side by side at the narrowest spacing.
  const horizontal =
    orientation === "horizontal" ||
    (orientation === "auto" && space >= 640 && space - 34 >= layers.length * 112 + (layers.length - 1) * 28);
  // Room below for the loops of cycle edges (left to right). Top to bottom, the loops sit in the
  // region padding on the right, so they cost no width on a phone.
  const loopRoom = backEdges.size && horizontal ? 40 : 0;
  const cycles = useMemo(() => findCycles(nodes), [nodes]);
  const name = (id: string) => byId.get(id)?.label ?? id;

  const up = useMemo(() => (selected ? reach(nodes, selected, "deps") : new Set<string>()), [nodes, selected]);
  const down = useMemo(() => (selected ? reach(nodes, selected, "dependents") : new Set<string>()), [nodes, selected]);
  const cycleSet = cycleShown !== null ? new Set(cycles[cycleShown] ?? []) : null;
  const q = query.trim().toLowerCase();
  const matches = q ? nodes.filter((n) => name(n.id).toLowerCase().includes(q) || n.id.toLowerCase().includes(q)).map((n) => n.id) : [];

  const select = (id: string | null, moveFocus = false) => {
    setSelected(id);
    setCycleShown(null);
    onSelect?.(id);
    if (id && moveFocus) setTimeout(() => document.getElementById(`${uid}-n-${id}`)?.focus(), 0);
  };

  // Positions: layers along the main axis, each layer centred on the cross axis.
  const longest = Math.max(1, ...layers.map((l) => l.length));
  // Fit the row of boxes into the measured width (minus the region's padding and border, and the
  // room for cycle loops on the right when vertical): first narrower gaps, then narrower boxes,
  // and only below that does the graph scroll.
  const across = horizontal ? layers.length : longest;
  const fit = (() => {
    const avail = space - 34 - (horizontal ? 0 : loopRoom);
    const [gapMax, gapMin, wMin] = horizontal ? [GAP_X, 28, 112] : [V_GAP_X, 6, 84];
    if (!Number.isFinite(avail) || across < 2 || across * W + (across - 1) * gapMax <= avail) return { nw: W, gap: gapMax };
    const gap = Math.max(gapMin, Math.floor((avail - across * W) / (across - 1)));
    const nw = Math.max(wMin, Math.min(W, Math.floor((avail - (across - 1) * gap) / across)));
    return { nw, gap };
  })();
  const nw = fit.nw;
  // Narrow boxes (phones) get less padding and a smaller label so whole names still fit.
  const narrow = nw < 120;
  const gapX = horizontal ? fit.gap : GAP_X;
  const vGapX = horizontal ? V_GAP_X : fit.gap;
  const position = (id: string) => {
    const l = layerOf[id];
    const i = layers[l].indexOf(id);
    const offset = (longest - layers[l].length) / 2;
    return horizontal
      ? { x: l * (nw + gapX), y: (i + offset) * (H + GAP_Y) }
      : { x: (i + offset) * (nw + vGapX), y: l * (H + V_GAP_Y) };
  };
  const width = horizontal ? layers.length * (nw + gapX) - gapX : longest * (nw + vGapX) - vGapX;
  const height = horizontal ? longest * (H + GAP_Y) - GAP_Y : layers.length * (H + V_GAP_Y) - V_GAP_Y;

  const lit = (id: string) => {
    if (cycleSet) return cycleSet.has(id);
    if (!selected) return true;
    return id === selected || ((focus !== "dependents" && up.has(id)) || (focus !== "deps" && down.has(id)));
  };
  // An edge dep → node is lit when it lies on a highlighted path.
  const edgeLit = (node: string, dep: string) => {
    if (cycleSet) return cycleSet.has(node) && cycleSet.has(dep);
    if (!selected) return false;
    const upEdge = focus !== "dependents" && (node === selected || up.has(node)) && up.has(dep);
    const downEdge = focus !== "deps" && (dep === selected || down.has(dep)) && down.has(node);
    return upEdge || downEdge;
  };

  // Each direct dependent (downstream) and direct dependency (upstream) of the selection starts a
  // path with its own colour; nodes further along inherit the colour of the first path that reaches them.
  const branches = useMemo(() => {
    const down = new Map<string, number>();
    const up = new Map<string, number>();
    if (!selected) return { down, up };
    let next = 0;
    const spread = (start: string[], map: Map<string, number>, step: Record<string, string[]>) => {
      const queue: string[] = [];
      for (const id of start) {
        if (map.has(id) || id === selected) continue;
        map.set(id, next++);
        queue.push(id);
      }
      while (queue.length) {
        const v = queue.shift()!;
        for (const w of step[v] ?? []) {
          if (map.has(w) || w === selected) continue;
          map.set(w, map.get(v)!);
          queue.push(w);
        }
      }
    };
    spread(dependents[selected] ?? [], down, dependents);
    spread(deps[selected] ?? [], up, deps);
    return { down, up };
  }, [selected, deps, dependents]);
  const colorOf = (branch: number | undefined) => FLOW_COLORS[(branch ?? 0) % FLOW_COLORS.length];
  /** The path colour of a lit edge dep → node: the branch of the node it flows out of. */
  const edgeBranch = (node: string, dep: string) => {
    if (focus !== "deps" && (dep === selected || down.has(dep)) && down.has(node)) return dep === selected ? branches.down.get(node) : branches.down.get(dep);
    return node === selected ? branches.up.get(dep) : branches.up.get(node);
  };

  /* ---------- Keyboard: arrows follow the lines ---------- */

  const onNodeKey = (id: string) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const l = layerOf[id];
    const i = layers[l].indexOf(id);
    const toward = (list: string[]) => list.sort((a, b) => Math.abs(layers[layerOf[a]].indexOf(a) - i) - Math.abs(layers[layerOf[b]].indexOf(b) - i))[0];
    const keys = horizontal
      ? { prevLayer: "ArrowLeft", nextLayer: "ArrowRight", prevIn: "ArrowUp", nextIn: "ArrowDown" }
      : { prevLayer: "ArrowUp", nextLayer: "ArrowDown", prevIn: "ArrowLeft", nextIn: "ArrowRight" };
    let target: string | undefined;
    if (e.key === keys.prevLayer) target = toward([...deps[id]]) ?? layers[l - 1]?.[Math.min(i, (layers[l - 1]?.length ?? 1) - 1)];
    else if (e.key === keys.nextLayer) target = toward([...dependents[id]]) ?? layers[l + 1]?.[Math.min(i, (layers[l + 1]?.length ?? 1) - 1)];
    else if (e.key === keys.prevIn) target = layers[l][i - 1];
    else if (e.key === keys.nextIn) target = layers[l][i + 1];
    else if (e.key === "Escape" && selected) {
      e.preventDefault();
      select(null);
      return;
    } else return;
    e.preventDefault();
    if (target) document.getElementById(`${uid}-n-${target}`)?.focus();
  };

  const impact = selected ? down.size : 0;
  const listOf = (ids: string[] | Set<string>) => {
    const arr = [...ids];
    return arr.length ? arr.map(name).join(", ") : L.nothing;
  };

  const nodeButton = (id: string, extra?: ReactNode) => {
    const n = byId.get(id)!;
    const isSel = id === selected;
    const inUp = up.has(id);
    const inDown = down.has(id);
    const match = matches.includes(id);
    const p = position(id);
    return (
      <button
        key={id}
        id={`${uid}-n-${id}`}
        type="button"
        aria-pressed={isSel}
        aria-describedby={`${uid}-d-${id}`}
        onClick={() => select(isSel ? null : id)}
        onKeyDown={onNodeKey(id)}
        style={{ left: p.x, top: p.y, width: nw, height: H }}
        className={cn(
          narrow ? "px-1.5" : "px-2.5",
          "absolute flex flex-col justify-center rounded-lg border text-left outline-none transition-[opacity,box-shadow,background-color] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900",
          !lit(id)
            ? // Dimmed with lighter colours, not opacity: the label stays readable (AA).
              "border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400"
            : isSel
            ? "border-indigo-600 bg-indigo-600 text-white shadow-md dark:border-indigo-400 dark:bg-indigo-500"
            : inUp && focus !== "dependents"
              ? "border-sky-400 bg-sky-50 text-sky-950 dark:border-sky-400/60 dark:bg-sky-500/15 dark:text-sky-50"
              : inDown && focus !== "deps"
                ? "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-400/60 dark:bg-amber-500/15 dark:text-amber-50"
                : cycleSet?.has(id)
                  ? "border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-400 dark:bg-rose-500/15 dark:text-rose-50"
                  : "border-zinc-300 bg-white text-zinc-900 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100",
          match && "ring-2 ring-indigo-400 ring-offset-1 dark:ring-offset-zinc-900",
        )}
      >
        <span className={cn("truncate font-mono font-semibold leading-tight", narrow ? "text-[11px]" : "text-[13px]")}>{n.label ?? n.id}</span>
        {n.group && (
          <span className={cn("mt-0.5 w-fit truncate rounded px-1 text-[10px] font-medium uppercase leading-4 tracking-wide", isSel ? "bg-indigo-900 text-white dark:bg-indigo-950" : (groupClassName[n.group] ?? "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"))}>
            {n.group}
          </span>
        )}
        {extra}
      </button>
    );
  };

  const edgePath = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    if (horizontal) {
      const x1 = from.x + nw;
      const y1 = from.y + H / 2;
      const x2 = to.x;
      const y2 = to.y + H / 2;
      const c = Math.max(24, (x2 - x1) / 2);
      return `M ${x1} ${y1} C ${x1 + c} ${y1}, ${x2 - c} ${y2}, ${x2} ${y2}`;
    }
    const x1 = from.x + nw / 2;
    const y1 = from.y + H;
    const x2 = to.x + nw / 2;
    const y2 = to.y;
    const c = Math.max(20, (y2 - y1) / 2);
    return `M ${x1} ${y1} C ${x1} ${y1 + c}, ${x2} ${y2 - c}, ${x2} ${y2}`;
  };
  // A cycle-closing edge goes backwards: draw it as a loop outside the layers.
  const backPath = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    if (horizontal) {
      const y = Math.max(from.y, to.y) + H + 28;
      return `M ${from.x + nw / 2} ${from.y + H} C ${from.x + nw / 2} ${y}, ${to.x + nw / 2} ${y}, ${to.x + nw / 2} ${to.y + H}`;
    }
    const x = Math.max(from.x, to.x) + nw + 14;
    return `M ${from.x + nw} ${from.y + H / 2} C ${x} ${from.y + H / 2}, ${x} ${to.y + H / 2}, ${to.x + nw} ${to.y + H / 2}`;
  };

  return (
    <div ref={wrapRef} className={cn("flex w-full min-w-0 flex-col gap-3 text-sm text-zinc-800 dark:text-zinc-200", className)}>
      <style href="lofi-dependency-flow" precedence="default">
        {STYLES}
      </style>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-48">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500 dark:text-zinc-400" />
          <input
            type="search"
            value={query}
            aria-label={L.search}
            placeholder={L.search}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches[0]) {
                e.preventDefault();
                select(matches[0], true);
              }
            }}
            className="h-10 w-full rounded-lg border border-zinc-300 bg-white pl-9 pr-3 text-sm outline-none placeholder:text-zinc-500 focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-500/30 dark:border-zinc-700 dark:bg-zinc-950 dark:placeholder:text-zinc-400"
          />
        </div>
        <div role="group" aria-label="Trace" className="inline-flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
          {(
            [
              ["deps", L.dependsOn, ArrowUpFromLine],
              ["both", L.both, Network],
              ["dependents", L.usedBy, ArrowDownToLine],
            ] as const
          ).map(([v, text, Icon]) => (
            <button
              key={v}
              type="button"
              aria-pressed={focus === v}
              onClick={() => setFocus(v)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                focus === v ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
              )}
            >
              <Icon aria-hidden className="size-3.5" />
              {text}
            </button>
          ))}
        </div>
        <div role="group" aria-label="View" className="inline-flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
          {(
            [
              ["graph", L.graph, Network],
              ["list", L.list, List],
            ] as const
          ).map(([v, text, Icon]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                view === v ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-100" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100",
              )}
            >
              <Icon aria-hidden className="size-3.5" />
              {text}
            </button>
          ))}
        </div>
      </div>

      {/* Cycles */}
      {cycles.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">
          <p className="flex items-center gap-2 text-[13px] font-semibold">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            {L.cycles(cycles.length)}
          </p>
          <ul className="flex flex-col gap-1">
            {cycles.map((c, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 font-mono text-[13px]">
                <RefreshCcw aria-hidden className="size-3.5 shrink-0" />
                <span className="min-w-0">{c.map(name).join(" → ")}</span>
                <button
                  type="button"
                  aria-pressed={cycleShown === i}
                  onClick={() => {
                    setSelected(null);
                    setCycleShown(cycleShown === i ? null : i);
                  }}
                  className="inline-flex h-8 items-center rounded-md px-2 font-sans text-xs font-semibold underline underline-offset-2 outline-none hover:bg-rose-100 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-rose-500/15"
                >
                  {L.showCycle}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {view === "graph" ? (
        <div
          role="region"
          aria-label={`${label}: ${L.graph}`}
          tabIndex={-1}
          className="overflow-auto rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-950/40"
        >
          <div className="relative" style={{ width: width + (horizontal ? 0 : loopRoom), height: height + (horizontal ? loopRoom : 0) }}>
            <svg aria-hidden className="absolute inset-0 overflow-visible" width={width} height={height}>
              <defs>
                <marker id={`${uid}-arrow`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L8,4 L0,8 z" className="fill-zinc-400 dark:fill-zinc-500" />
                </marker>
                <marker id={`${uid}-arrow-cycle`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L8,4 L0,8 z" className="fill-rose-500" />
                </marker>
                {FLOW_COLORS.map((c, i) => (
                  <marker key={i} id={`${uid}-arrow-${i}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0,0 L8,4 L0,8 z" className={c.fill} />
                  </marker>
                ))}
              </defs>
              {nodes.flatMap((n) =>
                deps[n.id].map((d) => {
                  const back = backEdges.has(`${n.id}>${d}`);
                  const on = edgeLit(n.id, d);
                  // Cycles are rose; a traced path gets its branch colour.
                  const tone = cycleSet ? null : on ? edgeBranch(n.id, d) ?? 0 : null;
                  const from = position(d);
                  const to = position(n.id);
                  return (
                    <path
                      key={`${d}>${n.id}`}
                      d={back ? backPath(to, from) : edgePath(from, to)}
                      fill="none"
                      strokeWidth={on ? 2.25 : 1.5}
                      markerEnd={`url(#${uid}-arrow${tone !== null ? `-${tone % FLOW_COLORS.length}` : on || back ? "-cycle" : ""})`}
                      className={cn(
                        tone !== null ? colorOf(tone).stroke : back || on ? "stroke-rose-500" : "stroke-zinc-300 dark:stroke-zinc-700",
                        on && animateFlow && "lofi-dependency-flow-run",
                        (selected || cycleSet) && !on && "opacity-40",
                      )}
                    />
                  );
                }),
              )}
            </svg>
            {nodes.map((n) => nodeButton(n.id))}
          </div>
        </div>
      ) : (
        <div role="region" aria-label={`${label}: ${L.list}`} tabIndex={0} className="overflow-auto rounded-xl border border-zinc-200 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-zinc-800">
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">{label}</caption>
            <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
              <tr>
                {L.columns.map((c) => (
                  <th key={c} scope="col" className="px-3 py-2 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {layers.flatMap((layer, li) =>
                layer.map((id) => (
                  <tr key={id} className={cn("border-t border-zinc-100 dark:border-zinc-800", id === selected && "bg-indigo-50 dark:bg-indigo-500/10")}>
                    <th scope="row" className="px-3 py-2 font-mono font-semibold">
                      <button type="button" onClick={() => select(id === selected ? null : id)} aria-pressed={id === selected} className="rounded text-left underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-indigo-500">
                        {name(id)}
                      </button>
                    </th>
                    <td className="px-3 py-2">{listOf(deps[id])}</td>
                    <td className="px-3 py-2">{listOf(dependents[id])}</td>
                    <td className="px-3 py-2 tabular-nums">{li + 1}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Hidden descriptions for each node button */}
      <div hidden>
        {nodes.map((n) => (
          <span key={n.id} id={`${uid}-d-${n.id}`}>
            {`${L.dependsOn}: ${listOf(deps[n.id])}. ${L.usedBy}: ${listOf(dependents[n.id])}.`}
          </span>
        ))}
      </div>

      {/* Details of the selection, and build order */}
      <div className="grid gap-3 @container">
        <div aria-live="polite" className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
          {selected ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-50">{name(selected)}</p>
                  {byId.get(selected)?.description && <p className="text-[13px] text-zinc-600 dark:text-zinc-400">{byId.get(selected)!.description}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => select(null)}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-zinc-700 outline-none hover:bg-zinc-100 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <X aria-hidden className="size-3.5" />
                  {L.clear}
                </button>
              </div>
              <p className={cn("w-fit rounded-md px-2 py-1 text-[13px] font-semibold", impact ? "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-100" : "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-100")}>
                {L.impact(impact)}
              </p>
              <dl className="grid gap-x-4 gap-y-1 text-[13px] @md:grid-cols-[8rem_minmax(0,1fr)]">
                <dt className="flex items-center gap-1.5 font-medium text-sky-800 dark:text-sky-300">
                  <ArrowUpFromLine aria-hidden className="size-3.5" />
                  {L.dependsOn}
                </dt>
                <dd>
                  {deps[selected].length ? <ColoredList ids={deps[selected]} name={name} color={(id) => colorOf(branches.up.get(id)).dot} /> : L.nothing}
                  {up.size > deps[selected].length && <span className="text-zinc-600 dark:text-zinc-400"> (+{up.size - deps[selected].length} indirectly)</span>}
                </dd>
                <dt className="flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300">
                  <ArrowDownToLine aria-hidden className="size-3.5" />
                  {L.usedBy}
                </dt>
                <dd>
                  {dependents[selected].length ? <ColoredList ids={dependents[selected]} name={name} color={(id) => colorOf(branches.down.get(id)).dot} /> : L.nothing}
                  {down.size > dependents[selected].length && <span className="text-zinc-600 dark:text-zinc-400"> (+{down.size - dependents[selected].length} indirectly)</span>}
                </dd>
              </dl>
            </div>
          ) : (
            <p className="text-[13px] text-zinc-600 dark:text-zinc-400">{L.hint}</p>
          )}
        </div>

        {showBuildOrder && layers.length > 0 && (
          <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
              <Layers aria-hidden className="size-3.5" />
              {L.buildOrder}
            </p>
            <ol className="flex flex-col gap-1.5">
              {layers.map((layer, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[13px]">
                  <span className="w-16 shrink-0 font-semibold text-zinc-900 dark:text-zinc-100">{L.stage(i + 1)}</span>
                  <span className="font-mono">{layer.map(name).join(", ")}</span>
                  {layer.length > 1 && <span className="text-xs text-zinc-600 dark:text-zinc-400">({L.parallel})</span>}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
