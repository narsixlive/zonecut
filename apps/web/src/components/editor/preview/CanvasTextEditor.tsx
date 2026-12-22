import { useEffect, useLayoutEffect, useRef } from "react";
import type { TextClip } from "@openreel/core";
import { useProjectStore } from "../../../stores/project-store";

interface CanvasTextEditorProps {
  clip: TextClip;
  bounds: { centerX: number; centerY: number; width: number; height: number; displayScale: number };
  onClose: () => void;
}

/**
 * Writes a text straight on the picture. Every key updates the video; the whole edit is one undo
 * step. Escape puts the first text back, and so does leaving it empty (an empty text could no
 * longer be clicked). Enter makes a new line; a click elsewhere finishes.
 */
export function CanvasTextEditor({ clip, bounds, onClose }: CanvasTextEditorProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const initial = useRef(clip.text);

  useEffect(() => {
    const before = initial.current;
    const { id } = clip;
    useProjectStore.getState().beginHistoryGroup("Modifier le texte");
    field.current?.focus();
    field.current?.select();
    return () => {
      const store = useProjectStore.getState();
      if (!store.getTextClip(id)?.text.trim()) store.updateTextContent(id, before);
      store.endHistoryGroup();
    };
    // Once per opening: the parent keys this component on the clip id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // iOS keeps the focus when you touch something that takes none: a press outside closes too.
  useEffect(() => {
    const outside = (e: PointerEvent) => { if (e.target !== field.current) onClose(); };
    window.addEventListener("pointerdown", outside, true);
    return () => window.removeEventListener("pointerdown", outside, true);
  }, [onClose]);

  // As tall as the text: at 16 px a long title wraps on more lines than in the video.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [clip.text, bounds.width]);

  // 16 px at least: under that, iOS zooms the page into the field.
  const fontSize = Math.min(40, Math.max(16, clip.style.fontSize * clip.transform.scale.y * bounds.displayScale));
  return (
    <textarea
      ref={field}
      aria-label="Modifier le texte"
      value={clip.text}
      rows={1}
      onChange={(e) => useProjectStore.getState().updateTextContent(clip.id, e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onBlur={onClose}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key !== "Escape") return;
        useProjectStore.getState().updateTextContent(clip.id, initial.current);
        onClose();
      }}
      className="absolute z-30 resize-none overflow-hidden rounded-md border-2 border-cyan-500 bg-black/85 px-2 py-1 text-center font-semibold text-white outline-none"
      style={{
        left: bounds.centerX,
        top: bounds.centerY,
        transform: "translate(-50%, -50%)",
        width: Math.max(bounds.width + 32, 180),
        fontSize,
        lineHeight: 1.25,
      }}
    />
  );
}
