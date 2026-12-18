import { act, render } from "@testing-library/react";
import axe from "axe-core";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import * as activityHeatmap from "@/app/components/activity-heatmap/demos";
import * as audioAnnotator from "@/app/components/audio-annotator/demos";
import * as rangeSlider from "@/app/components/range-slider/demos";
import * as animatedTabs from "@/app/components/animated-tabs/demos";
import * as codeReview from "@/app/components/code-review/demos";
import * as commandPalette from "@/app/components/command-palette/demos";
import * as breadcrumbs from "@/app/components/breadcrumbs/demos";
import * as banglaInput from "@/app/components/bangla-phonetic-input/demos";
import * as confirmDialog from "@/app/components/confirm-dialog/demos";
import * as dependencyFlow from "@/app/components/dependency-flow/demos";
import * as dataTable from "@/app/components/data-table/demos";
import * as donutChart from "@/app/components/donut-chart/demos";
import * as multiStepForm from "@/app/components/multi-step-form/demos";
import * as newsletterSignup from "@/app/components/newsletter-signup/demos";
import * as logoMarquee from "@/app/components/logo-marquee/demos";
import * as fileDropzone from "@/app/components/file-dropzone/demos";
import * as otpInput from "@/app/components/otp-input/demos";
import * as pricingCards from "@/app/components/pricing-cards/demos";
import * as skeleton from "@/app/components/skeleton/demos";
import * as toastDemos from "@/app/components/toast/demos";
import * as ticketCard from "@/app/components/ticket-card/demos";
import * as tiltCard from "@/app/components/tilt-card/demos";
import * as treeView from "@/app/components/tree-view/demos";
import * as typingIndicator from "@/app/components/typing-indicator/demos";

/*
  Structural accessibility check for every released demo: names, roles, ARIA attributes,
  labels, list and landmark structure. jsdom has no layout or colours, so contrast and
  focus-visibility are covered by the browser audit instead (npm run a11y).
*/
const PAGES: Record<string, Record<string, unknown>> = {
  "tree-view": treeView,
  "typing-indicator": typingIndicator,
  "bangla-phonetic-input": banglaInput,
  "ticket-card": ticketCard,
  "animated-tabs": animatedTabs,
  skeleton,
  "pricing-cards": pricingCards,
  "confirm-dialog": confirmDialog,
  "otp-input": otpInput,
  "activity-heatmap": activityHeatmap,
  "file-dropzone": fileDropzone,
  "tilt-card": tiltCard,
  "command-palette": commandPalette,
  "logo-marquee": logoMarquee,
  "multi-step-form": multiStepForm,
  "donut-chart": donutChart,
  "newsletter-signup": newsletterSignup,
  "data-table": dataTable,
  toast: toastDemos,
  breadcrumbs,
  "code-review": codeReview,
  "dependency-flow": dependencyFlow,
  "audio-annotator": audioAnnotator,
  "range-slider": rangeSlider,
};

const demos = Object.entries(PAGES).flatMap(([page, mod]) =>
  Object.entries(mod)
    .filter(([name, value]) => name.endsWith("Demo") && typeof value === "function")
    .map(([name, value]) => [`${page} › ${name}`, value as ComponentType] as const),
);

describe("axe: released demos have no structural violations", () => {
  it.each(demos)("%s", async (_, Demo) => {
    const { container } = render(<Demo />);
    // Let effects and the first animation frame settle.
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    const result = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: {
        "color-contrast": { enabled: false },
        // A demo renders a fragment, not a whole page.
        region: { enabled: false },
      },
    });
    const summary = result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    expect(summary).toEqual([]);
    // axe in jsdom is slow on big demos (code-review renders both layouts); 5s is too tight under full-suite load.
  }, 20_000);
});
