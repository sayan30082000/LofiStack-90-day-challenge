"use client";

import { useState } from "react";
import { DependencyFlow, type DepNode } from "@/components/ui/dependency-flow";

const GROUPS = {
  app: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200",
  package: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200",
  config: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

/* A made-up monorepo: two apps on top of shared packages. */
const MONOREPO: DepNode[] = [
  { id: "web", group: "app", deps: ["ui", "api-client", "auth", "analytics"], description: "The customer-facing Next.js app." },
  { id: "docs", group: "app", deps: ["ui", "utils"], description: "The documentation site." },
  { id: "admin", group: "app", deps: ["ui", "api-client", "auth"], description: "Internal admin dashboard." },
  { id: "ui", group: "package", deps: ["utils", "tokens"], description: "Shared React components." },
  { id: "api-client", group: "package", deps: ["types", "utils"], description: "Typed fetch wrapper for the API." },
  { id: "auth", group: "package", deps: ["api-client", "types"], description: "Sessions and sign-in helpers." },
  { id: "analytics", group: "package", deps: ["utils"], description: "Event tracking." },
  { id: "utils", group: "package", deps: ["types"], description: "Small shared helpers." },
  { id: "tokens", group: "config", deps: [], description: "Design tokens: colours, spacing, type." },
  { id: "types", group: "package", deps: [], description: "Shared TypeScript types." },
];

export function MonorepoDemo() {
  const [cycle, setCycle] = useState(false);
  // Toggle a mistake: utils importing from auth closes a loop auth → api-client → utils → auth.
  const nodes = cycle ? MONOREPO.map((n) => (n.id === "utils" ? { ...n, deps: [...(n.deps ?? []), "auth"] } : n)) : MONOREPO;
  return (
    <div className="flex w-full min-w-0 max-w-5xl flex-col gap-3">
      <label className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
        <input type="checkbox" checked={cycle} onChange={(e) => setCycle(e.target.checked)} className="size-4 accent-indigo-600" />
        Make utils import from auth (creates a cycle)
      </label>
      <DependencyFlow nodes={nodes} label="Monorepo packages" defaultSelected="utils" groupClassName={GROUPS} />
    </div>
  );
}

/* ---------- A CI pipeline ---------- */

const PIPELINE: DepNode[] = [
  { id: "install", label: "install", deps: [] },
  { id: "lint", label: "lint", deps: ["install"] },
  { id: "typecheck", label: "typecheck", deps: ["install"] },
  { id: "test", label: "unit tests", deps: ["install"] },
  { id: "build", label: "build", deps: ["typecheck"] },
  { id: "a11y", label: "a11y audit", deps: ["build"] },
  { id: "e2e", label: "e2e tests", deps: ["build"] },
  { id: "deploy", label: "deploy", deps: ["lint", "test", "a11y", "e2e"] },
];

export function PipelineDemo() {
  return (
    <div className="w-full min-w-0 max-w-4xl">
      <DependencyFlow nodes={PIPELINE} label="CI pipeline" defaultSelected="build" labels={{ buildOrder: "Run order", impact: (n) => `If it fails, ${n} later ${n === 1 ? "step is" : "steps are"} blocked` }} />
    </div>
  );
}
