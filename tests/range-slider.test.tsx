import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RangeSlider, countInRange, densityScale, quantileOf, widenToItems } from "@/components/ui/range-slider";

// 0–100 in 4 buckets of 25: almost everything in the first bucket, nothing in the third.
const H = [70, 20, 0, 10];

describe("densityScale", () => {
  it("is even without data or in linear mode", () => {
    const lin = densityScale(H, 0, 100, "linear");
    expect(lin.toPos(25)).toBe(0.25);
    expect(lin.toValue(0.5)).toBe(50);
    expect(densityScale([0, 0], 0, 100).toPos(50)).toBe(0.5);
  });
  it("gives crowded stretches most of the track and round-trips values", () => {
    const d = densityScale(H, 0, 100);
    // 15% even + 85% of items: the first bucket holds 70% of items → 0.15·0.25 + 0.85·0.7.
    expect(d.toPos(25)).toBeCloseTo(0.0375 + 0.595, 6);
    expect(d.toPos(0)).toBe(0);
    expect(d.toPos(100)).toBe(1);
    for (const v of [0, 10, 25, 40, 60, 75, 99, 100]) expect(d.toValue(d.toPos(v))).toBeCloseTo(v, 6);
    // The empty bucket still gets a little room (the even share), so it can be picked.
    expect(d.toPos(75) - d.toPos(50)).toBeCloseTo(0.0375, 6);
  });
});

describe("counts, quantiles and widening", () => {
  it("counts items, edge buckets by overlap", () => {
    expect(countInRange(H, 0, 100, [0, 100])).toBe(100);
    expect(countInRange(H, 0, 100, [0, 12.5])).toBe(35);
    expect(countInRange(H, 0, 100, [50, 75])).toBe(0);
  });
  it("finds where a share of the items falls", () => {
    expect(quantileOf(H, 0, 100, 0.35)).toBe(12.5);
    expect(quantileOf(H, 0, 100, 0.8)).toBe(37.5);
    expect(quantileOf(H, 0, 100, 1)).toBe(100);
    expect(quantileOf([], 0, 100, 0.5)).toBe(50);
  });
  it("widens an empty range just enough to reach the nearest items", () => {
    // [55, 70] is inside the empty bucket; the 4th bucket (75–100) is 5 away, the 2nd (25–50) is 5 away below.
    expect(widenToItems(H, 0, 100, [60, 72])).toEqual([60, 81.25]);
    expect(widenToItems(H, 0, 100, [52, 70])).toEqual([43.75, 70]);
    expect(widenToItems([0, 0], 0, 100, [10, 20])).toBeNull();
  });
});

describe("<RangeSlider /> density features", () => {
  const setup = (props: Partial<Parameters<typeof RangeSlider>[0]> = {}) => {
    const onChange = vi.fn();
    const onChangeEnd = vi.fn();
    render(
      <RangeSlider
        label="Price"
        min={0}
        max={100}
        step={1}
        histogram={H}
        defaultValue={[10, 90]}
        onChange={onChange}
        onChangeEnd={onChangeEnd}
        showCount
        presets="quantiles"
        scaleToggle
        defaultScale="density"
        {...props}
      />,
    );
    return { onChange, onChangeEnd };
  };

  it("places the thumbs by density and switches to even spacing", () => {
    setup();
    const lo = screen.getByRole("slider", { name: "Minimum" });
    expect(parseFloat(lo.style.left)).toBeCloseTo(densityScale(H, 0, 100).toPos(10) * 100, 4);
    fireEvent.click(screen.getByRole("button", { name: "Even" }));
    expect(lo.style.left).toBe("10%");
    expect(screen.getByRole("button", { name: "Even" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("shows the count and announces it once per committed change", () => {
    const { onChangeEnd } = setup();
    // [10, 90]: 15/25 of the first bucket (42) + 20 + 0 + 15/25 of the last (6).
    expect(screen.getByText("68 of 100 items (68%)")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("slider", { name: "Maximum" }), { key: "End" });
    expect(onChangeEnd).toHaveBeenLastCalledWith([10, 100]);
    expect(screen.getAllByText("72 of 100 items (72%)")).toHaveLength(2); // visible line + live region
  });

  it("builds quantile presets from the data and applies them", () => {
    const { onChangeEnd } = setup();
    const chips = screen.getByRole("group", { name: "Quick ranges" });
    const middle = screen.getByRole("button", { name: /^Middle 50%/ });
    expect(chips.textContent).toContain("Lowest 25%0–9");
    fireEvent.click(middle);
    // 25% of items: 25/70 into the first bucket (8.9 → 9); 75%: a quarter into the second (31.25 → 31).
    expect(onChangeEnd).toHaveBeenLastCalledWith([9, 31]);
    expect(middle.getAttribute("aria-pressed")).toBe("true");
  });

  it("flags an empty range and widens it to the nearest items", () => {
    const { onChangeEnd } = setup({ defaultValue: [55, 70] });
    expect(screen.getByText("No items between 55 and 70.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Widen to the nearest items" }));
    // Items below (25–50) and above (75–100) are equally close: the lower ones win, rounded outwards to the step.
    expect(onChangeEnd).toHaveBeenLastCalledWith([43, 70]);
    expect(screen.queryByText("No items between 55 and 70.")).toBeNull();
  });

  it("still steps by value with the keyboard in density mode", () => {
    const { onChange } = setup();
    fireEvent.keyDown(screen.getByRole("slider", { name: "Minimum" }), { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith([11, 90]);
    fireEvent.keyDown(screen.getByRole("slider", { name: "Minimum" }), { key: "PageUp" });
    expect(onChange).toHaveBeenLastCalledWith([21, 90]);
  });
});
