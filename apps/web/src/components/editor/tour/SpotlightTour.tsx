import React from "react";
import { TourPopover } from "./TourPopover";
import { tourSteps, type TourStep } from "./tour-steps";
import { stopTour, useTour } from "./useTour";

const RING_PADDING = 6;
/** The ring stays on screen around full-width blocks. */
const SCREEN_EDGE = 5;

export const SpotlightTour: React.FC<{
  phone: boolean;
  openPanel?: (panel: NonNullable<TourStep["panel"]>) => void;
}> = ({ phone, openPanel }) => {
  const { view, next, previous } = useTour(tourSteps(phone), openPanel);
  if (!view) return null;

  const left = Math.max(SCREEN_EDGE, view.rect.left - RING_PADDING);
  const top = Math.max(SCREEN_EDGE, view.rect.top - RING_PADDING);
  const ring = {
    left,
    top,
    width: Math.min(window.innerWidth - SCREEN_EDGE, view.rect.left + view.rect.width + RING_PADDING) - left,
    height: Math.min(window.innerHeight - SCREEN_EDGE, view.rect.top + view.rect.height + RING_PADDING) - top,
  };

  return (
    // The full-screen layer takes every click, so nothing in the editor changes behind the bubble.
    <div className="fixed inset-0 z-[100] overflow-hidden" onMouseDown={(event) => event.preventDefault()}>
      <div
        data-testid="tour-ring"
        aria-hidden
        className="absolute rounded-xl transition-all duration-200 motion-reduce:transition-none"
        style={{
          ...ring,
          boxShadow: "0 0 0 3px var(--accent), 0 0 30px 8px var(--accent-glow), 0 0 0 9999px rgb(0 0 0 / 0.78)",
        }}
      />
      <TourPopover
        step={view.step}
        target={ring}
        index={view.index}
        total={view.total}
        onNext={next}
        onPrevious={previous}
        onClose={stopTour}
      />
    </div>
  );
};
