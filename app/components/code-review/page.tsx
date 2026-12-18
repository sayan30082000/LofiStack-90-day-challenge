import type { Metadata } from "next";
import { ComponentPage } from "@/components/gallery/ComponentPage";
import { PullRequestDemo, SingleFileDemo } from "./demos";

export const metadata: Metadata = {
  title: "Code Review Workspace",
  description:
    "Review a change like a pull request: side-by-side or unified diff with word-level highlights, accept or reject each change, inline comment threads, approval tracking and keyboard shortcuts.",
};

const prCode = `
const files: CodeReviewFile[] = [
  { path: "src/cart/total.ts", oldText: before, newText: after },
  { path: "src/cart/CouponField.tsx", oldText: "...", newText: "..." },
  { path: "README.md", oldText: "...", newText: "..." },
];

<CodeReview
  title="Add a coupon field to the cart"
  author="Jamie"
  files={files}
  reviewers={[
    { name: "Maya", status: "changes-requested" },
    { name: "Leo", status: "approved" },
  ]}
  defaultComments={[
    { id: "maya-1", lineKey: "0:new:8", author: "Maya", body: "Is free shipping from $50 agreed?" },
  ]}
  // Approve is allowed once every change is decided and every comment resolved.
  onSubmit={({ status, decisions, comments, merged }) => save(status, merged)}
/>`;

const singleCode = `
<CodeReview
  files={[{ path: "netlify.toml", oldText, newText }]}
  defaultView="unified"   // "auto" (default): split when there is room, else unified
  title="Bump Node to 22"
  author="Sam"
/>

// The diff logic is exported and pure:
const ops = diffLines(oldText, newText);       // equal / del / add lines with numbers
const blocks = toBlocks(ops);                   // context runs and changes
wordDiff("subtotal > 50", "subtotal >= 50");    // which words changed in a line
mergeResult(blocks, { c1: "accepted", c2: "rejected" });   // the file after review`;

const usage = `
import { CodeReview } from "@/components/ui/code-review";

export function Review({ before, after }: { before: string; after: string }) {
  return <CodeReview files={[{ path: "app.ts", oldText: before, newText: after }]} />;
}`;

export default function Page() {
  return (
    <ComponentPage
      slug="code-review"
      examples={[
        {
          title: "A pull request with three files",
          description:
            "Old and new side by side (one column on narrow screens) with removed, added and changed lines; changed lines highlight the exact words. Accept or reject each change, comment on any line with the + by its number, and resolve Maya's comment. Approve unlocks when every change is decided and every comment resolved. Click into the review and press ? for shortcuts: j/k move between changes, a accepts, r rejects, c comments.",
          preview: <PullRequestDemo />,
          code: prCode,
          minHeight: 640,
          center: false,
        },
        {
          title: "One file, one column",
          description: "defaultView=\"unified\" puts removed lines above added ones. The Result view shows the file as it will be after your decisions.",
          preview: <SingleFileDemo />,
          code: singleCode,
          minHeight: 360,
        },
      ]}
      usage={usage}
      props={[
        { name: "files", type: "CodeReviewFile[]", description: "Files to review: { path, oldText, newText }. Each is diffed by lines (diffLines) and grouped into changes (toBlocks)." },
        { name: "title / author", type: "ReactNode / string", description: "What is being reviewed and who wrote it." },
        { name: "currentUser", type: "string", default: '"You"', description: "Name on new comments and on your own reviewer status." },
        { name: "reviewers", type: "{ name, status }[]", default: "[]", description: "Other reviewers: pending, in-review, changes-requested or approved. Your own entry is added and kept up to date." },
        { name: "defaultComments", type: "ReviewComment[]", default: "[]", description: "Comments already on the change: { id, lineKey: \"fileIndex:old|new:line\", author, body, resolved? }." },
        { name: "onSubmit", type: "(summary: ReviewSummary) => void", description: "Approve or Request changes: { status, decisions, comments, merged: { path, text }[] }. Approve needs every change decided and no unresolved comment." },
        { name: "onDecisionsChange", type: "(decisions) => void", description: "Every accept, reject or undo, keyed by change id." },
        { name: "defaultView", type: '"auto" | "split" | "unified" | "result"', default: '"auto"', description: "auto is side by side from a 48rem container, else one column. result shows the merged file." },
        { name: "contextLines", type: "number", default: "3", description: "Unchanged lines kept around each change; longer stretches fold behind “Show N unchanged lines”." },
        { name: "labels", type: "Partial<CodeReviewLabels>", description: "Every visible and announced string." },
        { name: "className", type: "string", description: "Classes for the root card." },
      ]}
      types={[
        {
          name: "Exported helpers (pure)",
          props: [
            { name: "diffLines(oldText, newText)", type: "DiffOp[]", description: "Line diff by longest common subsequence, with old and new line numbers." },
            { name: "toBlocks(ops, idPrefix?)", type: "DiffBlock[]", description: "Unchanged context runs and changes (removed lines then added lines), numbered." },
            { name: "wordDiff(oldLine, newLine)", type: "{ old: WordPart[], new: WordPart[] }", description: "Which words of a changed line differ, for the highlights." },
            { name: "mergeResult(blocks, decisions, pending?)", type: "string", description: "The file after the review: accepted changes take the new lines, rejected keep the old; undecided follow pending (\"new\" by default)." },
          ],
        },
      ]}
      accessibility={[
        "The diff is a real table with a caption and column headers (old line, old code, new line, new code); every removed, added or changed line starts with a hidden “removed:”, “added:” or “changed:”, so colour is never the only signal.",
        "Each change has a header with “Change 2 of 5” and Accept / Reject toggle buttons (aria-pressed) named with the change and file. Decisions, comments and review status are announced in a status region.",
        "Every line number has a 40px-reachable “Comment on new line 8” button that appears on hover and on keyboard focus. The comment box posts with Ctrl+Enter and closes with Escape.",
        "Approve stays focusable when it isn't allowed yet; pressing it says why (“2 changes still undecided and 1 unresolved comment”) instead of doing nothing.",
        "Shortcuts only work while focus is inside the review and never while typing: j/k, a, r, u, c, [ and ], v, and ? to list them. Everything they do also has a visible button.",
        "Long lines wrap; below 48rem the layout switches to one column. The diff scroll area is focusable and labelled.",
      ]}
    />
  );
}
