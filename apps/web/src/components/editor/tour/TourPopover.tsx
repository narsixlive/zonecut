import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { X } from "@/icons/lucide-compat";
import { TOUR_LABELS, type TourSide, type TourStep } from "./tour-steps";
import type { TourRect } from "./useTour";

const GAP = 16;
const EDGE = 12;
const MAX_WIDTH = 380;

const clamp = (value: number, max: number) => Math.max(EDGE, Math.min(value, max - EDGE));

/** Beside the target on the preferred side, else on any side with room, else on the emptier half. */
export function placeBubble(
  target: TourRect,
  bubble: { width: number; height: number },
  screen: { width: number; height: number },
  preferred: TourSide,
): { left: number; top: number } {
  const right = target.left + target.width;
  const bottom = target.top + target.height;
  const room: Record<TourSide, number> = {
    top: target.top - bubble.height,
    bottom: screen.height - bottom - bubble.height,
    left: target.left - bubble.width,
    right: screen.width - right - bubble.width,
  };
  const side = ([preferred, "bottom", "top", "right", "left"] as const).find((candidate) => room[candidate] >= GAP + EDGE);
  const centered = {
    left: clamp(target.left + target.width / 2 - bubble.width / 2, screen.width - bubble.width),
    top: clamp(target.top + target.height / 2 - bubble.height / 2, screen.height - bubble.height),
  };
  switch (side) {
    case "top": return { left: centered.left, top: target.top - GAP - bubble.height };
    case "bottom": return { left: centered.left, top: bottom + GAP };
    case "left": return { left: target.left - GAP - bubble.width, top: centered.top };
    case "right": return { left: right + GAP, top: centered.top };
    default: return {
      left: centered.left,
      top: room.top > room.bottom ? EDGE : Math.max(EDGE, screen.height - bubble.height - EDGE),
    };
  }
}

export const TourPopover: React.FC<{
  step: TourStep;
  target: TourRect;
  index: number;
  total: number;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
}> = ({ step, target, index, total, onNext, onPrevious, onClose }) => {
  const bubbleRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [height, setHeight] = useState(0);
  const id = useId();
  const screen = { width: window.innerWidth, height: window.innerHeight };
  const width = Math.min(MAX_WIDTH, screen.width - EDGE * 2);

  // The text decides the height: measure it before the browser paints.
  useLayoutEffect(() => {
    setHeight(bubbleRef.current?.offsetHeight ?? 0);
  }, [step, width, screen.height]);

  // Focus sits on « Suivant » (Enter goes on) and goes back where it was at the end.
  useEffect(() => {
    const before = document.activeElement;
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => { nextRef.current?.focus({ preventScroll: true }); }, [step]);

  // Capture phase: the editor's own shortcuts (S, Space, arrows…) stay off during the tour.
  const keys = useRef({ onNext, onPrevious, onClose });
  keys.current = { onNext, onPrevious, onClose };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "Escape") keys.current.onClose();
      else if (event.key === "ArrowRight") keys.current.onNext();
      else if (event.key === "ArrowLeft") keys.current.onPrevious();
      else if (event.key === "Tab") {
        const buttons = Array.from(bubbleRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? []);
        const current = buttons.indexOf(document.activeElement as HTMLElement);
        const target = current < 0 ? 0 : (current + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
        event.preventDefault();
        buttons[target]?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return (
    <div
      ref={bubbleRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      className="absolute overflow-y-auto rounded-xl border border-border-strong bg-bg-1 p-4 text-fg shadow-2xl"
      style={{ ...placeBubble(target, { width, height }, screen, step.side), width, maxHeight: screen.height - EDGE * 2 }}
    >
      <div className="flex items-center justify-between">
        <span className="text-[14px] font-medium text-fg-muted">{TOUR_LABELS.counter(index + 1, total)}</span>
        <button
          type="button"
          aria-label={TOUR_LABELS.close}
          title={TOUR_LABELS.close}
          onClick={onClose}
          className="-mr-2 -mt-2 grid h-11 w-11 place-items-center rounded-lg text-fg-2 hover:bg-hover hover:text-fg"
        >
          <X size={20} aria-hidden />
        </button>
      </div>
      <div aria-live="polite">
        <h2 id={`${id}-title`} className="m-0 text-[18px] font-bold leading-snug text-fg">{step.title}</h2>
        <p id={`${id}-text`} className="mb-0 mt-2 text-[16px] leading-relaxed text-fg-2">{step.text}</p>
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onPrevious}
          disabled={index === 0}
          className="h-11 rounded-lg px-3 text-[15px] font-medium text-fg-2 hover:bg-hover hover:text-fg disabled:invisible"
        >
          {TOUR_LABELS.back}
        </button>
        <button
          ref={nextRef}
          type="button"
          onClick={onNext}
          className="h-11 rounded-lg bg-accent px-5 text-[15px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {index === total - 1 ? TOUR_LABELS.done : TOUR_LABELS.next}
        </button>
      </div>
    </div>
  );
};
