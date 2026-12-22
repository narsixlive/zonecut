import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MobileBlocker, isMobileBrowser, supportsBrowserEditing } from "./MobileBlocker";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("studio device gate", () => {
  it("lets phones through (phone layout instead of a block screen)", () => {
    vi.stubGlobal("URL", class extends URL { static createObjectURL = vi.fn(); });
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1");
    expect(render(<MobileBlocker />).queryByRole("alert")).toBeNull();
  });
  it("lets a capable desktop browser through", () => {
    vi.stubGlobal("URL", class extends URL { static createObjectURL = vi.fn(); });
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0");
    expect(supportsBrowserEditing()).toBe(true);
    expect(render(<MobileBlocker />).queryByRole("alert")).toBeNull();
  });
  it("explains an actual missing canvas API", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const view = render(<MobileBlocker />);
    expect(supportsBrowserEditing()).toBe(false);
    expect(view.getByRole("alert")).toHaveTextContent("Votre navigateur doit être mis à jour");
  });
  it("recognises phones and iPads, not desktops", () => {
    expect(isMobileBrowser({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/141.0 Mobile Safari/537.36", maxTouchPoints: 5 })).toBe(true);
    expect(isMobileBrowser({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", maxTouchPoints: 5 })).toBe(true);
    expect(isMobileBrowser({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15", maxTouchPoints: 0 })).toBe(false);
    expect(isMobileBrowser({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0", maxTouchPoints: 10 })).toBe(false);
  });
});
