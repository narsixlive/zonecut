import { useSyncExternalStore } from "react";

export const COMPACT_EDITOR_QUERY = "(max-width: 1100px), (pointer: coarse) and (max-width: 1366px)";

/** Compact, but wide enough (tablet) for a side panel, the preview and the timeline together. */
const SPLIT_MIN_WIDTH = 700;

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(COMPACT_EDITOR_QUERY);
  media.addEventListener("change", onChange);
  window.addEventListener("resize", onChange);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener("resize", onChange);
  };
}

export function useCompactEditor(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.innerWidth <= 1100 || window.matchMedia(COMPACT_EDITOR_QUERY).matches,
    () => false,
  );
}

export function useSplitEditor(): boolean {
  const compact = useCompactEditor();
  const wide = useSyncExternalStore(subscribe, () => window.innerWidth >= SPLIT_MIN_WIDTH, () => false);
  return compact && wide;
}

/** A phone held sideways: the preview goes beside the timeline, not above it. */
export function useShortScreen(): boolean {
  return useSyncExternalStore(subscribe, () => window.innerHeight <= 500, () => false);
}
