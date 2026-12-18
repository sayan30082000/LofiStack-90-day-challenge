import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DependencyFlow, dependencyPath, findCycles, layoutLayers, reach, type DepNode } from "@/components/ui/dependency-flow";

const NODES: DepNode[] = [
  { id: "web", deps: ["ui", "api"] },
  { id: "ui", deps: ["utils"] },
  { id: "api", deps: ["types", "utils"] },
  { id: "utils", deps: ["types"] },
  { id: "types", deps: [] },
];

describe("layoutLayers", () => {
  it("puts each node one layer after its deepest dependency", () => {
    const { layers, layerOf } = layoutLayers(NODES);
    expect(layerOf).toEqual({ types: 0, utils: 1, ui: 2, api: 2, web: 3 });
    expect(layers.map((l) => [...l].sort())).toEqual([["types"], ["utils"], ["api", "ui"], ["web"]]);
  });
  it("sets cycle edges aside instead of looping forever, and ignores unknown or self deps", () => {
    const { layers, backEdges } = layoutLayers([
      { id: "a", deps: ["b", "missing", "a"] },
      { id: "b", deps: ["c"] },
      { id: "c", deps: ["a"] },
    ]);
    expect(backEdges.size).toBe(1);
    expect(layers.flat().sort()).toEqual(["a", "b", "c"]);
  });
});

describe("findCycles", () => {
  it("spells each cycle out as a loop", () => {
    expect(findCycles(NODES)).toEqual([]);
    const cycles = findCycles([
      { id: "auth", deps: ["api"] },
      { id: "api", deps: ["utils"] },
      { id: "utils", deps: ["auth", "types"] },
      { id: "types" },
    ]);
    expect(cycles).toEqual([["auth", "api", "utils", "auth"]]);
  });
});

describe("reach and dependencyPath", () => {
  it("finds direct and indirect dependencies and dependents", () => {
    expect([...reach(NODES, "utils", "dependents")].sort()).toEqual(["api", "ui", "web"]);
    expect([...reach(NODES, "web", "deps")].sort()).toEqual(["api", "types", "ui", "utils"]);
    expect(reach(NODES, "types", "deps").size).toBe(0);
  });
  it("finds the shortest chain", () => {
    expect(dependencyPath(NODES, "web", "types")).toEqual(["web", "api", "types"]);
    expect(dependencyPath(NODES, "types", "web")).toBeNull();
  });
});

describe("<DependencyFlow />", () => {
  it("selects a node and shows its impact", () => {
    const onSelect = vi.fn();
    render(<DependencyFlow nodes={NODES} onSelect={onSelect} orientation="horizontal" />);
    fireEvent.click(screen.getByRole("button", { name: "utils" }));
    expect(onSelect).toHaveBeenCalledWith("utils");
    expect(screen.getByRole("button", { name: "utils" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Changing it affects 3 nodes")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText(/Changing it affects/)).toBeNull();
  });

  it("describes every node by its dependencies and dependents", () => {
    render(<DependencyFlow nodes={NODES} orientation="horizontal" />);
    const api = screen.getByRole("button", { name: "api" });
    expect(document.getElementById(api.getAttribute("aria-describedby")!)!.textContent).toBe("Depends on: types, utils. Used by: web.");
  });

  it("follows the lines with the arrow keys", () => {
    render(<DependencyFlow nodes={NODES} orientation="horizontal" />);
    screen.getByRole("button", { name: "utils" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement?.textContent).toBe("types");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement?.textContent).toBe("utils");
  });

  it("lists cycles, shows the build order, and has a list view", () => {
    render(<DependencyFlow nodes={[...NODES, { id: "loop", deps: ["loop2"] }, { id: "loop2", deps: ["loop"] }]} orientation="horizontal" />);
    expect(screen.getByText("1 dependency cycle")).toBeTruthy();
    expect(screen.getByText("Build order")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByRole("rowheader", { name: "api" }).closest("tr")!.textContent).toContain("types, utils");
  });

  it("gives each traced path its own colour, matching the dots in the details", () => {
    const { container } = render(<DependencyFlow nodes={NODES} defaultSelected="utils" orientation="horizontal" animateFlow />);
    const colourOf = (cls: string | null) => cls?.match(/stroke-(\w+)-\d+/)?.[1];
    const lit = [...container.querySelectorAll("svg path.lofi-dependency-flow-run")].map((p) => colourOf(p.getAttribute("class")));
    // utils is used by ui and api (two paths) and depends on types (a third): three colours.
    expect(new Set(lit).size).toBe(3);
    const dots = [...container.querySelectorAll("dd span[aria-hidden]")].map((d) => d.className.match(/bg-(\w+)-\d+/)?.[1]);
    expect(new Set(dots).size).toBe(3);
    expect(new Set(lit)).toEqual(new Set(dots));
  });

  it("selects the first search match on Enter", () => {
    render(<DependencyFlow nodes={NODES} orientation="horizontal" />);
    const box = screen.getByRole("searchbox", { name: "Find a node" });
    fireEvent.change(box, { target: { value: "uti" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(screen.getByRole("button", { name: "utils" }).getAttribute("aria-pressed")).toBe("true");
  });
});
