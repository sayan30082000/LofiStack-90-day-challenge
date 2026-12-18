Week: 11

COMPONENT 1: Code Review Workspace
Type: table
Live: https://lofistack-sayan.netlify.app/components/code-review
Repo: https://github.com/sayan30082000/LofiStack-90-day-challenge/blob/main/components/ui/code-review.tsx
Pros: Side-by-side or unified diff with the changed words highlighted. Accept/reject each change, see the merged result, comment on any line. Approve only unlocks when every change is decided and every comment resolved. Keyboard: j/k, a, r, c, ?.
Cons: Line diff only (no syntax-aware moves). Huge rewrites fall back to one big change.

COMPONENT 2: Dependency Flow Visualizer
Type: chart
Live: https://lofistack-sayan.netlify.app/components/dependency-flow
Repo: https://github.com/sayan30082000/LofiStack-90-day-challenge/blob/main/components/ui/dependency-flow.tsx
Pros: Pick a package to see what it depends on and everything a change would break ("affects 7 nodes"), each path flowing in its own colour. Finds cycles and spells them out, shows the build order stage by stage, plus search, arrow keys and a table view.
Cons: Built for tens of nodes, not thousands. Positions are automatic, no dragging.

Prompt: The full final prompt for each component is on its live page, under "Build prompt" (link + #prompt).

AGENT LOG
Task: Code review of this week's components before release, then fix the findings
Agent: Claude Code (/code-review)
Workflow: Reviewed the diff line by line and traced callers, listing each bug with how to trigger it, then fixed the important ones with tests and reran lint, types, tests and the a11y audit.
Result: 4 real bugs: the wrong view button marked pressed on phones, a callback firing twice, a comment hidden in folded lines that blocked Approve forever, and a diff table that needed ~400 MB for 10k-line files. All fixed; 324 tests pass.
