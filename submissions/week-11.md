# Week 11 submissions

Post each block as its own message in lofidb. Links come from lib/site.ts; run `node build.js` again if you change them.

## Post 1

````text
Week: 11
Type: table
Component: Code Review Workspace
Live: lofistack-sayan.netlify.app/components/code-review
Repo: github.com/sayan30082000/LofiStack-90-day-challenge/blob/main/components/ui/code-review.tsx
Prompt:
Build the "Code Review Workspace" component (#73, Type: table) for my LofiStack component gallery.
Route: /components/code-review

What it does:
- Side-by-side comparison: old code on the left, new on the right, with line numbers; below a 48rem container it switches to one column (removed lines above added ones), and a Split / Unified / Result toggle overrides it. Long unchanged stretches fold behind “Show N unchanged lines”, keeping contextLines (3) around each change. Several files with a file list showing each file's reviewed count and open comments.
- Highlights: exported pure diffLines(oldText, newText) (longest common subsequence, with old and new line numbers) and toBlocks(ops) (unchanged context and numbered changes). Removed lines are red, added green, and a removed + added pair is a changed line whose differing words are marked (exported pure wordDiff). Every line also starts with a hidden “removed:”, “added:” or “changed:” so colour isn't the only signal.
- Accept / reject individual changes: each change has a header “Change 2 of 5 (−1 +2)” with Accept and Reject toggles; rejected lines fade. Exported pure mergeResult(blocks, decisions, pending) builds the file after the review, shown in the Result view and returned on submit.
- Inline comments: a + button by every line number (shown on hover and keyboard focus) opens a comment box under that line (Ctrl+Enter posts, Escape cancels); threads show author and body with Resolve / Reopen; unresolved comments are counted per file and overall.
- Review status and approval: a status pill (In review, Changes requested, Approved), reviewers with their status (yours added and kept current), a progress bar “3 of 5 changes reviewed · 1 unresolved comment”. Approve works only when every change is decided and every comment resolved; pressing it early explains what's left. Request changes is always available. onSubmit gets { status, decisions, comments, merged }.
- Keyboard shortcuts while focus is in the review (never while typing): j / k next and previous change, a accept, r reject, u undo, c comment on the change, ] / [ next and previous file, v split or unified, ? toggles a shortcut list (also behind a keyboard button).

Props (export an interface named CodeReviewProps):
files: { path, oldText, newText }[], title?, author?, currentUser, reviewers?: { name, status }[], defaultComments?: { id, lineKey, author, body, resolved? }[], onSubmit?(summary), onDecisionsChange?(decisions), defaultView: 'auto' | 'split' | 'unified' | 'result', contextLines, labels, className

Accessibility:
A real table with caption and column headers; hidden line-kind prefixes; Accept / Reject are aria-pressed toggles named with the change and file; comment buttons named “Comment on new line 8”; decisions, comments and status announced in a status region; Approve stays focusable and explains why it can't approve yet; 40px targets for main actions; the diff scroll area is a focusable labelled region; reduced motion removes the smooth scroll.

Demo page shows:
1) A pull request “Add a coupon field to the cart” by Jamie with three files (cart totals, a CouponField component, the README), reviewers Maya (changes requested) and Leo (approved), and one unresolved comment from Maya; a line under it shows what onSubmit returns. 2) A one-file config change in the unified view.

Project context: this goes into my existing LofiStack gallery (Next.js App Router + TypeScript + Tailwind CSS v4, lucide-react icons, cn() helper in lib/utils.ts, shared <ComponentPage> layout in components/gallery/ComponentPage.tsx, registry in lib/registry.ts).

Deliver:
1. components/ui/code-review.tsx (split into a folder components/ui/code-review/ if it needs helpers or data). Export the component and its props interface. Add "use client" only where needed.
2. app/components/code-review/page.tsx: demo page using <ComponentPage> with the live previews below, a usage code snippet and a props table.
3. The new entry for lib/registry.ts (slug "code-review", type "table").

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
Week: 11
Type: chart
Component: Dependency Flow Visualizer
Live: lofistack-sayan.netlify.app/components/dependency-flow
Repo: github.com/sayan30082000/LofiStack-90-day-challenge/blob/main/components/ui/dependency-flow.tsx
Prompt:
Build the "Dependency Flow Visualizer" component (#74, Type: chart) for my LofiStack component gallery.
Route: /components/dependency-flow

What it does:
- Layered layout: exported pure layoutLayers(nodes) puts each node one layer after its deepest dependency (layer 0 has none), sets aside edges that close a cycle, and orders each layer with barycenter sweeps to reduce crossing lines. Dependencies on the left, what uses them on the right; The graph fits its container instead of overflowing: it narrows the gaps, then the boxes (smaller labels on phones), and orientation="auto" switches to top to bottom when the layers no longer fit side by side. Lines are curved with arrowheads; cycle-closing lines loop outside the layers in red.
- Trace and impact: selecting a node highlights everything it depends on (blue) and everything that depends on it (amber), directly or not (exported pure reach(nodes, id, "deps" | "dependents")), with dashes flowing along the highlighted lines, each path in its own colour (every direct dependency and dependent of the selection starts a path; nodes further along take the colour of the first path that reaches them, and the details panel shows a matching colour dot beside each direct neighbour); other nodes dim with lighter colours (labels stay readable). A Depends on / Both / Used by switch narrows the trace. A panel shows “Changing it affects 7 nodes”, the direct dependencies and dependents and how many more are indirect. Exported pure dependencyPath(nodes, from, to) finds the shortest chain.
- Cycles: exported pure findCycles(nodes) (Tarjan's strongly connected components) spells each loop out (“auth → api-client → utils → auth”) in a red notice with a Show button that highlights it.
- Build order: the layers become stages (“Stage 2: ui, api-client, analytics (can run in parallel)”), labels configurable for pipelines (“Run order”).
- Search box (Enter selects the first match), a Graph / List toggle (a table of node, depends on, used by, stage), group tags with custom colours, and keyboard navigation that follows the lines.

Props (export an interface named DependencyFlowProps):
nodes: { id, label?, group?, deps?, description? }[], label, defaultSelected?, onSelect?(id), orientation: 'auto' | 'horizontal' | 'vertical', showBuildOrder, animateFlow, groupClassName?: Record<string, string>, labels, className

Accessibility:
Nodes are real buttons (aria-pressed) described by their dependencies and dependents; arrow keys move along the lines and across layers, Escape clears; the selection panel is a polite live region; cycles are text, not just colour; the List view is a table with the same facts; flowing dashes stop with reduced motion; dimmed nodes keep AA text.

Demo page shows:
1) A monorepo (web, docs, admin apps on ui, api-client, auth, analytics, utils, tokens, types) with utils selected (affects 7) and a switch that makes utils import from auth to create a cycle. 2) A CI pipeline (install, lint, typecheck, tests, build, a11y, e2e, deploy) with its run order and what a failed build blocks.

Project context: this goes into my existing LofiStack gallery (Next.js App Router + TypeScript + Tailwind CSS v4, lucide-react icons, cn() helper in lib/utils.ts, shared <ComponentPage> layout in components/gallery/ComponentPage.tsx, registry in lib/registry.ts).

Deliver:
1. components/ui/dependency-flow.tsx (split into a folder components/ui/dependency-flow/ if it needs helpers or data). Export the component and its props interface. Add "use client" only where needed.
2. app/components/dependency-flow/page.tsx: demo page using <ComponentPage> with the live previews below, a usage code snippet and a props table.
3. The new entry for lib/registry.ts (slug "dependency-flow", type "chart").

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
