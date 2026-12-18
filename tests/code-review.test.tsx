import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CodeReview, diffLines, mergeResult, toBlocks, wordDiff, type CodeReviewFile } from "@/components/ui/code-review";

/* ---------- Diff logic ---------- */

describe("diffLines and toBlocks", () => {
  const before = "a\nb\nc\nd";
  const after = "a\nB\nc\nd\ne";

  it("finds removed and added lines with their line numbers", () => {
    expect(diffLines(before, after)).toEqual([
      { type: "equal", text: "a", oldNo: 1, newNo: 1 },
      { type: "del", text: "b", oldNo: 2 },
      { type: "add", text: "B", newNo: 2 },
      { type: "equal", text: "c", oldNo: 3, newNo: 3 },
      { type: "equal", text: "d", oldNo: 4, newNo: 4 },
      { type: "add", text: "e", newNo: 5 },
    ]);
  });

  it("puts the removal first on ties, so an edited line is one change", () => {
    const blocks = toBlocks(diffLines("import { A } from 'x';", "import { A, B } from 'x';"));
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ kind: "change", change: { number: 1, del: [{ oldNo: 1 }], add: [{ newNo: 1 }] } });
  });

  it("groups lines into numbered changes between unchanged context", () => {
    const blocks = toBlocks(diffLines(before, after), "f-");
    expect(blocks.map((b) => (b.kind === "context" ? `ctx${b.lines.length}` : b.change.id))).toEqual(["ctx1", "f-1", "ctx2", "f-2"]);
  });

  it("handles line endings, empty files and identical files", () => {
    expect(diffLines("x\r\ny", "x\ny").every((o) => o.type === "equal")).toBe(true);
    expect(toBlocks(diffLines("", "new"))).toMatchObject([{ kind: "change" }]);
    expect(toBlocks(diffLines("same", "same"))).toMatchObject([{ kind: "context" }]);
  });
});

describe("diffLines on large files", () => {
  it("skips the shared start and end, and stays bounded on huge rewrites", () => {
    const lines = (n: number, tag: string) => Array.from({ length: n }, (_, i) => `${tag}${i}`).join("\n");
    // 20k shared lines around one edit: only the middle is compared, numbering stays right.
    const big = diffLines(lines(10000, "x") + "\nold\n" + lines(10000, "y"), lines(10000, "x") + "\nnew\n" + lines(10000, "y"));
    expect(big.filter((o) => o.type !== "equal")).toEqual([
      { type: "del", text: "old", oldNo: 10001 },
      { type: "add", text: "new", newNo: 10001 },
    ]);
    expect(big.at(-1)).toEqual({ type: "equal", text: "y9999", oldNo: 20001, newNo: 20001 });
    // A full 5k × 5k rewrite would need a 100 MB table: it falls back to one change, fast.
    const t = performance.now();
    const rewrite = diffLines(lines(5000, "a"), lines(5000, "b"));
    expect(rewrite.length).toBe(10000);
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

describe("mergeResult", () => {
  const blocks = toBlocks(diffLines("a\nb\nc", "a\nB\nc\nd"), "c");
  it("takes accepted changes, keeps rejected ones, and treats pending as new by default", () => {
    expect(mergeResult(blocks, { c1: "accepted", c2: "rejected" })).toBe("a\nB\nc");
    expect(mergeResult(blocks, { c1: "rejected" })).toBe("a\nb\nc\nd");
    expect(mergeResult(blocks, {}, "old")).toBe("a\nb\nc");
  });
});

describe("wordDiff", () => {
  it("marks only the words that changed", () => {
    const d = wordDiff("return subtotal > 50 ? 0 : 4.99;", "return subtotal >= 50 ? 0 : 4.99;");
    // ">" is kept and "=" is added: only the "=" is new.
    expect(d.old.filter((p) => p.changed).map((p) => p.text)).toEqual([]);
    expect(d.new.filter((p) => p.changed).map((p) => p.text)).toEqual(["="]);
    expect(wordDiff("let sum = 0;", "const sum = 0;").old.filter((p) => p.changed).map((p) => p.text)).toEqual(["let"]);
    expect(d.new.map((p) => p.text).join("")).toBe("return subtotal >= 50 ? 0 : 4.99;");
  });
});

/* ---------- Workspace ---------- */

const FILES: CodeReviewFile[] = [
  { path: "a.ts", oldText: "one\ntwo\nthree", newText: "one\n2\nthree\nfour" },
  { path: "b.md", oldText: "# Title", newText: "# New title" },
];

const setup = (extra: Partial<Parameters<typeof CodeReview>[0]> = {}) => {
  const onSubmit = vi.fn();
  render(<CodeReview files={FILES} defaultView="split" onSubmit={onSubmit} {...extra} />);
  return { onSubmit };
};

describe("<CodeReview />", () => {
  it("shows removed, added and changed lines with hidden labels", () => {
    setup();
    const table = screen.getByRole("table");
    expect(within(table).getAllByText(/^changed:/).length).toBe(2);
    expect(within(table).getByText(/^added:/)).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-label")).toBe("0 of 3 changes reviewed");
  });

  it("accepts and rejects changes, tracks progress and shows the merged file", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Accept change 1 of 2 in a.ts" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject change 2 of 2 in a.ts" }));
    expect(screen.getByRole("button", { name: "Accept change 1 of 2 in a.ts" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("progressbar").getAttribute("aria-label")).toBe("2 of 3 changes reviewed");
    expect(screen.getByRole("status").textContent).toBe("Change 2 rejected. 2 of 3 reviewed.");
    fireEvent.click(screen.getByRole("button", { name: "Result" }));
    expect(screen.getByLabelText("a.ts after the review").textContent).toBe("one\n2\nthree");
  });

  it("only approves when every change is decided and every comment resolved", () => {
    const { onSubmit } = setup({
      defaultComments: [{ id: "x", lineKey: "1:new:1", author: "Maya", body: "Why?" }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getAllByText(/3 changes still undecided and 1 unresolved comment/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /^Accept change 1 of 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Accept change 2 of 2/ }));
    fireEvent.click(screen.getByRole("button", { name: /^b\.md/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Accept change 1 of 1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ status: "approved", merged: [{ path: "a.ts", text: "one\n2\nthree\nfour" }, { path: "b.md", text: "# New title" }] }),
    );
    expect(screen.getAllByText("Approved").length).toBeGreaterThan(0);
  });

  it("never folds away a line that carries a comment, and calls onDecisionsChange once per click", () => {
    const body = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
    const after = [...body];
    after[0] = "LINE 1";
    after[29] = "LINE 30";
    const onDecisionsChange = vi.fn();
    render(
      <CodeReview
        files={[{ path: "long.ts", oldText: body.join("\n"), newText: after.join("\n") }]}
        defaultComments={[{ id: "c", lineKey: "0:new:15", author: "Maya", body: "Rename this?" }]}
        onDecisionsChange={onDecisionsChange}
        defaultView="unified"
      />,
    );
    // Line 15 sits in the middle of 28 unchanged lines, which would otherwise fold.
    expect(screen.getByText("Rename this?")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /unchanged lines/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Accept change 1 of 2/ }));
    expect(onDecisionsChange).toHaveBeenCalledTimes(1);
  });

  it("adds an inline comment with Ctrl+Enter and resolves it", async () => {
    vi.useFakeTimers();
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Comment on new line 2" }));
    act(() => void vi.runAllTimers());
    const box = screen.getByRole("textbox");
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: "Spell it out?" } });
    fireEvent.keyDown(box, { key: "Enter", ctrlKey: true });
    expect(screen.getByText("Spell it out?")).toBeTruthy();
    expect(screen.getAllByText(/1 unresolved comment/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Resolve" }));
    expect(screen.queryAllByText(/unresolved comment/)).toHaveLength(0);
    vi.useRealTimers();
  });

  it("works from the keyboard: j/k, a, r, u, ] and ?", () => {
    vi.useFakeTimers();
    setup();
    const root = screen.getByRole("table").closest(".\\@container") as HTMLElement;
    const key = (k: string) => {
      fireEvent.keyDown(root, { key: k });
      act(() => void vi.runAllTimers());
    };
    key("j");
    key("a");
    expect(screen.getByRole("button", { name: "Accept change 1 of 2 in a.ts" }).getAttribute("aria-pressed")).toBe("true");
    key("j");
    key("r");
    expect(screen.getByRole("button", { name: "Reject change 2 of 2 in a.ts" }).getAttribute("aria-pressed")).toBe("true");
    key("u");
    expect(screen.getByRole("button", { name: "Reject change 2 of 2 in a.ts" }).getAttribute("aria-pressed")).toBe("false");
    key("]");
    expect(screen.getByRole("button", { name: /^b\.md/ }).getAttribute("aria-current")).toBe("true");
    key("?");
    expect(screen.getByText("Keyboard shortcuts", { selector: "p" })).toBeTruthy();
    // Shortcuts never fire while typing.
    fireEvent.click(screen.getByRole("button", { name: "Comment on new line 1" }));
    act(() => void vi.runAllTimers());
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "a" });
    expect(screen.getByRole("button", { name: /^Accept change 1 of 1/ }).getAttribute("aria-pressed")).toBe("false");
    vi.useRealTimers();
  });
});
