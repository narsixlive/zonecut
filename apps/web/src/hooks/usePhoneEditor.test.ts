import { describe, expect, it } from "vitest";
import { isPhoneEditor, PHONE_EDITOR_QUERY } from "./usePhoneEditor";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36";

/** A browser whose media query matches like a real one: (width or height) + hover + pointer. */
function device(userAgent: string, maxTouchPoints: number, screen: { width: number; height?: number; touchOnly: boolean }) {
  const height = screen.height ?? 800;
  return {
    navigator: { userAgent, maxTouchPoints } as Navigator,
    matchMedia: (query: string) => ({
      matches: query === PHONE_EDITOR_QUERY && (screen.width <= 600 || height <= 500) && screen.touchOnly,
    }) as MediaQueryList,
  };
}

describe("phone editor detection", () => {
  it("uses the phone layout on a portrait iPhone and Android phone", () => {
    expect(isPhoneEditor(device(IPHONE, 5, { width: 390, touchOnly: true }))).toBe(true);
    expect(isPhoneEditor(device(ANDROID, 5, { width: 412, touchOnly: true }))).toBe(true);
  });
  it("keeps the desktop layout on a touch laptop, even in a narrow window", () => {
    // Touch laptops report a fine pointer with hover (trackpad / mouse) and a desktop UA.
    expect(isPhoneEditor(device(WINDOWS, 10, { width: 500, touchOnly: false }))).toBe(false);
    expect(isPhoneEditor(device(WINDOWS, 10, { width: 500, touchOnly: true }))).toBe(false);
  });
  it("uses the phone layout on a phone in landscape", () => {
    expect(isPhoneEditor(device(IPHONE, 5, { width: 844, height: 390, touchOnly: true }))).toBe(true);
    expect(isPhoneEditor(device(ANDROID, 5, { width: 915, height: 412, touchOnly: true }))).toBe(true);
  });
  it("keeps the desktop layout on tablets, portrait or landscape", () => {
    expect(isPhoneEditor(device(IPAD, 5, { width: 820, height: 1180, touchOnly: true }))).toBe(false);
    expect(isPhoneEditor(device(IPAD, 5, { width: 1180, height: 820, touchOnly: true }))).toBe(false);
  });
  it("keeps the desktop layout on a short desktop window", () => {
    expect(isPhoneEditor(device(WINDOWS, 0, { width: 1280, height: 450, touchOnly: false }))).toBe(false);
  });
  it("never uses the phone layout inside the desktop app", () => {
    expect(isPhoneEditor({ ...device(ANDROID, 5, { width: 400, touchOnly: true }), openreel: { platform: "desktop" } })).toBe(false);
  });
});
