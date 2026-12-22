import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOBILE_MAIN_TOOLS } from "../mobile/mobile-tools";
import { SpotlightTour } from "./SpotlightTour";
import { placeBubble } from "./TourPopover";
import { DESKTOP_TOUR_STEPS, PHONE_TOUR_STEPS } from "./tour-steps";
import { startTour, stopTour } from "./useTour";

const EDITOR_DIR = join(process.cwd(), "src/components/editor");
const editorSource = (readdirSync(EDITOR_DIR, { recursive: true }) as string[])
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.|[\\/]tour[\\/]|^tour[\\/]|Full\.tsx$/.test(file))
  .map((file) => readFileSync(join(EDITOR_DIR, file), "utf8"))
  .join("\n");

const allSteps = [...DESKTOP_TOUR_STEPS, ...PHONE_TOUR_STEPS];
const names = (steps: typeof DESKTOP_TOUR_STEPS) => [...new Set(steps.flatMap((step) => step.targets))];

/** jsdom has no layout: give every target a size, except the hidden ones. */
function mountTargets(targets: readonly string[], hidden: readonly string[] = []) {
  for (const name of targets) {
    const element = document.createElement("div");
    element.dataset.tour = name;
    const size = hidden.includes(name) ? 0 : 50;
    element.getBoundingClientRect = () => new DOMRect(100, 100, size, size);
    document.body.append(element);
  }
}

function walk(): string[] {
  const titles: string[] = [];
  while (screen.queryByRole("dialog")) {
    titles.push(screen.getByRole("heading").textContent ?? "");
    fireEvent.click(screen.queryByRole("button", { name: "Suivant" }) ?? screen.getByRole("button", { name: "C’est bon" }));
  }
  return titles;
}

afterEach(() => {
  act(() => stopTour());
  cleanup();
  document.body.innerHTML = "";
});

describe("tour copy matches the editor", () => {
  it.each(allSteps.map((step) => [step.id, step] as const))("%s: targets exist in the source", (_id, step) => {
    for (const name of step.targets) {
      const tool = MOBILE_MAIN_TOOLS.some((item) => name === `mobile-${item.id}`);
      expect(editorSource, name).toContain(tool ? "data-tour={`mobile-${tool.id}`}" : `data-tour="${name}"`);
    }
  });

  it.each(allSteps.map((step) => [step.id, step] as const))("%s: quoted labels are shown by the editor", (_id, step) => {
    for (const [, label] of step.text.matchAll(/« (.+?) »/g)) expect(editorSource).toContain(label);
  });
});

describe("SpotlightTour", () => {
  it("never starts by itself", () => {
    mountTargets(names(DESKTOP_TOUR_STEPS));
    render(<SpotlightTour phone={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["desktop", false, DESKTOP_TOUR_STEPS],
    ["phone", true, PHONE_TOUR_STEPS],
  ] as const)("runs the whole %s list, and again on a second click", (_name, phone, steps) => {
    mountTargets(names(allSteps));
    render(<SpotlightTour phone={phone} />);
    for (let run = 0; run < 2; run++) {
      act(() => startTour());
      expect(screen.getByText(`Étape 1 sur ${steps.length}`)).toBeInTheDocument();
      expect(walk()).toEqual(steps.map((step) => step.title));
    }
  });

  it("skips hidden targets and leaves them out of the counter", () => {
    mountTargets(names(DESKTOP_TOUR_STEPS), ["inspector", "import", "assets"]);
    render(<SpotlightTour phone={false} />);
    act(() => startTour());
    expect(screen.getByText(`Étape 1 sur ${DESKTOP_TOUR_STEPS.length - 2}`)).toBeInTheDocument();
    expect(walk()).toEqual(DESKTOP_TOUR_STEPS.filter((step) => !["import", "settings"].includes(step.id)).map((step) => step.title));
  });

  it("moves on when the current target disappears", () => {
    vi.useFakeTimers();
    try {
      mountTargets(names(DESKTOP_TOUR_STEPS));
      render(<SpotlightTour phone={false} />);
      act(() => startTour());
      document.querySelectorAll('[data-tour="import"], [data-tour="assets"]').forEach((element) => element.remove());
      act(() => { vi.advanceTimersByTime(150); });
      expect(screen.getByRole("heading")).toHaveTextContent(DESKTOP_TOUR_STEPS[1].title);
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens the closed panel a step needs on one-panel layouts", () => {
    mountTargets(names(DESKTOP_TOUR_STEPS), ["import", "assets"]);
    const panel = document.createElement("div");
    panel.className = "editor-panel";
    panel.hidden = true;
    panel.append(document.querySelector('[data-tour="import"]')!);
    document.body.append(panel);
    const openPanel = vi.fn();
    render(<SpotlightTour phone={false} openPanel={openPanel} />);
    act(() => startTour());
    expect(openPanel).toHaveBeenCalledWith("media");
  });

  it("goes back, closes with Escape or the cross, and keeps editor shortcuts off", () => {
    mountTargets(names(DESKTOP_TOUR_STEPS));
    const editorShortcut = vi.fn();
    window.addEventListener("keydown", editorShortcut);
    render(<SpotlightTour phone={false} />);
    act(() => startTour());
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    fireEvent.click(screen.getByRole("button", { name: "Retour" }));
    expect(screen.getByRole("heading")).toHaveTextContent(DESKTOP_TOUR_STEPS[0].title);
    fireEvent.keyDown(document.body, { key: "s" });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(editorShortcut).not.toHaveBeenCalled();
    window.removeEventListener("keydown", editorShortcut);
    act(() => startTour());
    fireEvent.click(screen.getByRole("button", { name: "Fermer le tutoriel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("placeBubble", () => {
  const phone = { width: 360, height: 640 };
  const bubble = { width: 336, height: 260 };
  it("stays on a 360 px screen, above the tool dock and below the header", () => {
    expect(placeBubble({ left: 5, top: 570, width: 70, height: 65 }, bubble, phone, "top")).toEqual({ left: 12, top: 294 });
    expect(placeBubble({ left: 250, top: 5, width: 105, height: 50 }, bubble, phone, "bottom")).toEqual({ left: 12, top: 71 });
  });
  it("falls back to another side when the preferred one is full", () => {
    expect(placeBubble({ left: 0, top: 0, width: 300, height: 60 }, bubble, { width: 1400, height: 800 }, "left").top).toBe(76);
  });
});
