import { useSyncExternalStore } from "react";
import { isMobileBrowser } from "../components/MobileBlocker";

// Ported from OpenReel upstream (apps/web/src/hooks/usePhoneEditor.ts, 38c7e26c).
// Narrow (portrait phone) or short (landscape phone) touch-only screen. Tablets are at least
// 768 px on both edges, so they match neither branch.
export const PHONE_EDITOR_QUERY =
  "(hover: none) and (pointer: coarse) and (max-width: 600px), (hover: none) and (pointer: coarse) and (max-height: 500px)";

/**
 * Phone layout: a phone-sized touch-only screen in a mobile browser, portrait or landscape. A
 * resized desktop window or a touch laptop keeps the desktop layout, and so do tablets.
 */
export function isPhoneEditor(win: Pick<Window, "matchMedia" | "navigator"> & { openreel?: { platform?: string } } = window): boolean {
  return win.matchMedia(PHONE_EDITOR_QUERY).matches &&
    win.openreel?.platform !== "desktop" &&
    isMobileBrowser(win.navigator);
}

const subscribe = (change: () => void) => {
  const query = window.matchMedia(PHONE_EDITOR_QUERY);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};

export function usePhoneEditor(): boolean {
  return useSyncExternalStore(subscribe, () => isPhoneEditor(), () => false);
}
