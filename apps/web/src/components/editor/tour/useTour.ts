import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { TourStep } from "./tour-steps";

/** `stepId` null = the first step. The tour only ever starts from a click on « Tutoriel ». */
let tour: { active: boolean; stepId: string | null } = { active: false, stepId: null };
const listeners = new Set<() => void>();

function setTour(next: typeof tour) {
  tour = next;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const startTour = () => setTour({ active: true, stepId: null });
export const stopTour = () => setTour({ active: false, stepId: null });

export interface TourRect { left: number; top: number; width: number; height: number }

const targetElements = (step: TourStep) =>
  step.targets.flatMap((name) => Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)));

/** Where the step points right now, or null when none of its targets is on screen. */
export function visibleTargetRect(step: TourStep): TourRect | null {
  for (const element of targetElements(step)) {
    const { left, top, width, height } = element.getBoundingClientRect();
    if (width > 0 && height > 0 && left < window.innerWidth && top < window.innerHeight && left + width > 0 && top + height > 0) {
      return { left, top, width, height };
    }
  }
  return null;
}

/** The target sits in a closed panel (one panel at a time on small screens) the tour can open. */
const inClosedPanel = (step: TourStep) =>
  Boolean(step.panel) && targetElements(step).some((element) => element.closest(".editor-panel[hidden]"));

type OpenPanel = (panel: NonNullable<TourStep["panel"]>) => void;

export const reachableSteps = (steps: readonly TourStep[], canOpenPanel: boolean) =>
  steps.filter((step) => visibleTargetRect(step) || (canOpenPanel && inClosedPanel(step)));

interface TourView { step: TourStep; rect: TourRect; index: number; total: number; previousId?: string; nextId?: string }

const sameView = (a: TourView | null, b: TourView) =>
  a !== null && a.step === b.step && a.index === b.index && a.total === b.total &&
  a.previousId === b.previousId && a.nextId === b.nextId &&
  a.rect.left === b.rect.left && a.rect.top === b.rect.top && a.rect.width === b.rect.width && a.rect.height === b.rect.height;

/**
 * Follows the current step on screen. A step whose target is not there is skipped, including when
 * it disappears midway (resize, rotation). `openPanel` is given on one-panel-at-a-time layouts.
 */
export function useTour(steps: readonly TourStep[], openPanel?: OpenPanel) {
  const { active, stepId } = useSyncExternalStore(subscribe, () => tour);
  const [view, setView] = useState<TourView | null>(null);

  const sync = useCallback(() => {
    const reachable = reachableSteps(steps, Boolean(openPanel));
    const from = steps.findIndex((step) => step.id === stepId);
    const step = reachable.find((candidate) => steps.indexOf(candidate) >= from) ?? reachable.at(-1);
    if (!step) { setView(null); return; }
    const rect = visibleTargetRect(step);
    // Closed panel: open it, the next tick finds the target. The previous step stays up meanwhile.
    if (!rect) { if (step.panel) openPanel?.(step.panel); return; }
    const index = reachable.indexOf(step);
    const next = { step, rect, index, total: reachable.length, previousId: reachable[index - 1]?.id, nextId: reachable[index + 1]?.id };
    setView((current) => (sameView(current, next) ? current : next));
  }, [steps, stepId, openPanel]);

  useEffect(() => {
    if (!active) { setView(null); return; }
    sync();
    const interval = setInterval(sync, 100);
    window.addEventListener("resize", sync);
    return () => {
      clearInterval(interval);
      window.removeEventListener("resize", sync);
    };
  }, [active, sync]);

  // Leaving the editor closes the tour: it must not reappear on the next project.
  useEffect(() => stopTour, []);

  const next = () => (view?.nextId ? setTour({ active: true, stepId: view.nextId }) : stopTour());
  const previous = () => { if (view?.previousId) setTour({ active: true, stepId: view.previousId }); };

  return { view: active ? view : null, next, previous };
}
