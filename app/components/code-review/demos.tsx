"use client";

import { useState } from "react";
import { CodeReview, type CodeReviewFile, type ReviewSummary } from "@/components/ui/code-review";

/* A small, made-up pull request: a coupon field for a shopping cart. */
const FILES: CodeReviewFile[] = [
  {
    path: "src/cart/total.ts",
    oldText: `import type { CartItem } from "./types";

export function subtotal(items: CartItem[]): number {
  let sum = 0;
  for (const item of items) {
    sum += item.price * item.qty;
  }
  return sum;
}

export function shipping(subtotal: number): number {
  return subtotal > 50 ? 0 : 4.99;
}

export function total(items: CartItem[]): number {
  const sub = subtotal(items);
  return sub + shipping(sub);
}`,
    newText: `import type { CartItem, Coupon } from "./types";

export function subtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

export function shipping(subtotal: number): number {
  return subtotal >= 50 ? 0 : 4.99;
}

export function discount(subtotal: number, coupon?: Coupon): number {
  if (!coupon) return 0;
  const off = coupon.kind === "percent" ? subtotal * (coupon.value / 100) : coupon.value;
  return Math.min(off, subtotal);
}

export function total(items: CartItem[], coupon?: Coupon): number {
  const sub = subtotal(items);
  return sub - discount(sub, coupon) + shipping(sub);
}`,
  },
  {
    path: "src/cart/CouponField.tsx",
    oldText: `export function CouponField() {
  return null;
}`,
    newText: `import { useState } from "react";

export function CouponField({ onApply }: { onApply: (code: string) => void }) {
  const [code, setCode] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onApply(code.trim().toUpperCase()); }}>
      <label htmlFor="coupon">Coupon code</label>
      <input id="coupon" value={code} onChange={(e) => setCode(e.target.value)} />
      <button type="submit">Apply</button>
    </form>
  );
}`,
  },
  {
    path: "README.md",
    oldText: `# Shop

Run \`npm run dev\` and open the cart.

Free shipping over $50.`,
    newText: `# Shop

Run \`npm run dev\` and open the cart.

Free shipping from $50.
Coupons: percent (SAVE10) or fixed amount (FIVEOFF).`,
  },
];

export function PullRequestDemo() {
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  return (
    <div className="flex w-full min-w-0 max-w-5xl flex-col gap-3">
      <CodeReview
        title="Add a coupon field to the cart"
        author="Jamie"
        currentUser="You"
        reviewers={[
          { name: "Maya", status: "changes-requested" },
          { name: "Leo", status: "approved" },
        ]}
        files={FILES}
        defaultComments={[
          {
            id: "maya-1",
            lineKey: "0:new:8",
            author: "Maya",
            body: "This changes free shipping from “over $50” to “from $50”. Is that agreed with the team?",
          },
        ]}
        onSubmit={setSummary}
      />
      <p className="font-mono text-xs text-zinc-600 dark:text-zinc-400" aria-live="polite">
        {summary
          ? `onSubmit: ${summary.status}, ${Object.values(summary.decisions).filter((d) => d === "accepted").length} accepted, ${
              Object.values(summary.decisions).filter((d) => d === "rejected").length
            } rejected, ${summary.comments.length} comments, merged ${summary.merged.length} files`
          : "Accept or reject every change and resolve Maya's comment, then Approve (or Request changes)."}
      </p>
    </div>
  );
}

/* ---------- One file, one column ---------- */

const CONFIG: CodeReviewFile[] = [
  {
    path: "netlify.toml",
    oldText: `[build]
  command = "npm run build"
  publish = ".next"

[build.environment]
  NODE_VERSION = "20"`,
    newText: `[build]
  command = "npm run build"
  publish = ".next"

[build.environment]
  NODE_VERSION = "22"
  NEXT_TELEMETRY_DISABLED = "1"`,
  },
];

export function SingleFileDemo() {
  return (
    <div className="w-full min-w-0 max-w-3xl">
      <CodeReview files={CONFIG} defaultView="unified" title="Bump Node to 22" author="Sam" />
    </div>
  );
}
