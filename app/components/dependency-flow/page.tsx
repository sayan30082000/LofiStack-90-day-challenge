import type { Metadata } from "next";
import { ComponentPage } from "@/components/gallery/ComponentPage";
import { MonorepoDemo, PipelineDemo } from "./demos";

export const metadata: Metadata = {
  title: "Dependency Flow Visualizer",
  description:
    "An interactive dependency graph: a layered layout with flowing lines, trace what a package depends on and what depends on it (the impact of a change), spot dependency cycles, and read the build order stage by stage.",
};

const monorepoCode = `
const nodes: DepNode[] = [
  { id: "web", group: "app", deps: ["ui", "api-client", "auth", "analytics"] },
  { id: "ui", group: "package", deps: ["utils", "tokens"] },
  { id: "utils", group: "package", deps: ["types"] },
  { id: "types", group: "package", deps: [] },
  // …
];

<DependencyFlow
  nodes={nodes}
  label="Monorepo packages"
  defaultSelected="utils"       // "Changing it affects 7 nodes"
  groupClassName={{ app: "bg-violet-100 text-violet-800", package: "bg-sky-100 text-sky-800" }}
/>`;

const pipelineCode = `
<DependencyFlow
  nodes={[
    { id: "install", deps: [] },
    { id: "lint", deps: ["install"] },
    { id: "typecheck", deps: ["install"] },
    { id: "build", deps: ["typecheck"] },
    { id: "deploy", deps: ["lint", "build"] },
  ]}
  label="CI pipeline"
  labels={{ buildOrder: "Run order", impact: (n) => \`If it fails, \${n} later steps are blocked\` }}
/>

// The graph logic is exported and pure:
layoutLayers(nodes)            // layers (= build stages), with cycle edges set aside
findCycles(nodes)              // [["auth", "api-client", "utils", "auth"]]
reach(nodes, "utils", "dependents")   // everything a change to utils affects
dependencyPath(nodes, "web", "types") // ["web", "api-client", "types"]`;

const usage = `
import { DependencyFlow } from "@/components/ui/dependency-flow";

export function Packages() {
  return <DependencyFlow nodes={[{ id: "app", deps: ["lib"] }, { id: "lib" }]} />;
}`;

export default function Page() {
  return (
    <ComponentPage
      slug="dependency-flow"
      examples={[
        {
          title: "Trace a change through a monorepo",
          description:
            "Packages sit in layers: dependencies on the left, what uses them on the right (top to bottom on narrow screens). Select utils: it depends on types (blue) and changing it affects 7 packages and apps (amber), with dashes flowing along the lines: each path has its own colour, matching the dots in the details. Switch between Depends on / Used by, search for a node, or use the arrow keys to follow the lines. Tick the box to create a cycle: it's listed in red and Show highlights it.",
          preview: <MonorepoDemo />,
          code: monorepoCode,
          minHeight: 620,
          center: false,
        },
        {
          title: "A CI pipeline and its run order",
          description:
            "The same graph for pipeline steps: the run order shows which steps can run in parallel, and selecting build shows what a failure would block. The List view gives the same information as a table.",
          preview: <PipelineDemo />,
          code: pipelineCode,
          minHeight: 520,
          center: false,
        },
      ]}
      usage={usage}
      props={[
        { name: "nodes", type: "DepNode[]", description: "Nodes with the ids they depend on: { id, label?, group?, deps?, description? }. Unknown ids and self-references are ignored." },
        { name: "label", type: "string", default: '"Dependencies"', description: "Accessible name of the graph and list." },
        { name: "defaultSelected", type: "string", description: "Node selected at first." },
        { name: "onSelect", type: "(id: string | null) => void", description: "Called when the selection changes." },
        { name: "orientation", type: '"auto" | "horizontal" | "vertical"', default: '"auto"', description: "auto lays layers left to right when they fit side by side, else top to bottom. The graph narrows its gaps and boxes to fit before it scrolls." },
        { name: "showBuildOrder", type: "boolean", default: "true", description: "Stages that can run in parallel, from layoutLayers." },
        { name: "animateFlow", type: "boolean", default: "true", description: "Moving dashes along highlighted lines. Off with reduced motion." },
        { name: "groupClassName", type: "Record<string, string>", description: "Colour classes for each group's tag." },
        { name: "labels", type: "Partial<DependencyFlowLabels>", description: "Every visible string, e.g. impact: (n) => …" },
        { name: "className", type: "string", description: "Classes for the root." },
      ]}
      types={[
        {
          name: "Exported helpers (pure)",
          props: [
            { name: "layoutLayers(nodes)", type: "{ layers, layerOf, backEdges }", description: "A node sits one layer after its deepest dependency; cycle-closing edges are set aside; layers are ordered to reduce crossing lines." },
            { name: "findCycles(nodes)", type: "string[][]", description: "Each dependency cycle as a loop, e.g. [a, b, c, a] (Tarjan's strongly connected components)." },
            { name: "reach(nodes, id, \"deps\" | \"dependents\")", type: "Set<string>", description: "Everything id depends on, or everything that depends on it, directly or not." },
            { name: "dependencyPath(nodes, from, to)", type: "string[] | null", description: "The shortest chain of dependencies between two nodes." },
          ],
        },
      ]}
      accessibility={[
        "Every node is a real button (aria-pressed when selected) whose description lists what it depends on and what uses it, so the graph makes sense without seeing the lines.",
        "Arrow keys follow the lines: along the layers to a dependency or a dependent, and across a layer to its neighbours; Escape clears the selection. Enter in the search box selects the first match.",
        "Selecting a node updates a polite live region with its impact and its direct and indirect dependencies. Highlighting uses colour, outline and text, and dimmed nodes keep readable labels (no opacity on text).",
        "The List view is a table with the same facts (node, depends on, used by, stage) for anyone who prefers rows to a diagram.",
        "Cycles are announced as text (“auth → api-client → utils → auth”), not just drawn in red. Flowing dashes stop with prefers-reduced-motion.",
      ]}
    />
  );
}
