import { fireEvent, render, screen } from "@testing-library/react";
import type { TextClip } from "@openreel/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  text: "Nouveau titre",
  beginHistoryGroup: vi.fn(),
  endHistoryGroup: vi.fn(),
  updateTextContent: vi.fn(),
  getTextClip: vi.fn(),
}));
vi.mock("../../../stores/project-store", () => ({ useProjectStore: { getState: () => store } }));

import { CanvasTextEditor } from "./CanvasTextEditor";

const clip = {
  id: "t1", text: "Nouveau titre", style: { fontSize: 72 }, transform: { scale: { x: 1, y: 1 } },
} as unknown as TextClip;
const bounds = { centerX: 50, centerY: 50, width: 90, height: 20, displayScale: 0.13 };

describe("CanvasTextEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.text = "Nouveau titre";
    store.updateTextContent.mockImplementation((_id: string, text: string) => { store.text = text; });
    store.getTextClip.mockImplementation(() => ({ text: store.text }));
  });

  it("writes in the video as you type, in one undo step", () => {
    const { unmount } = render(<CanvasTextEditor clip={clip} bounds={bounds} onClose={vi.fn()} />);
    const field = screen.getByLabelText("Modifier le texte");
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Vendredi" } });
    expect(store.updateTextContent).toHaveBeenCalledWith("t1", "Vendredi");
    unmount();
    expect(store.text).toBe("Vendredi");
    expect(store.beginHistoryGroup).toHaveBeenCalledTimes(1);
    expect(store.endHistoryGroup).toHaveBeenCalledTimes(1);
  });

  it("puts the first text back on Escape, and when left empty", () => {
    const onClose = vi.fn();
    const { unmount } = render(<CanvasTextEditor clip={clip} bounds={bounds} onClose={onClose} />);
    const field = screen.getByLabelText("Modifier le texte");
    fireEvent.change(field, { target: { value: "Oups" } });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(store.text).toBe("Nouveau titre");
    expect(onClose).toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "" } });
    unmount();
    expect(store.text).toBe("Nouveau titre");
  });
});
