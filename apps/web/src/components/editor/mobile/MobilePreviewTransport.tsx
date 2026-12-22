import { Pause, Loader2 } from "@/icons/lucide-compat";
import { useProjectStore } from "../../../stores/project-store";
import { useTimelineStore } from "../../../stores/timeline-store";
import { MobileEditorIcon } from "./MobileEditorIcon";

// Adapted from OpenReel upstream (components/editor/mobile/MobilePreviewTransport.tsx, 38c7e26c):
// French labels, reads the stores itself, no preview-options popover / fullscreen.
const shortTime = (value: number) =>
  `${Math.floor(Math.max(0, value) / 60)}:${String(Math.floor(Math.max(0, value)) % 60).padStart(2, "0")}`;

export function MobilePreviewTransport() {
  const position = useTimelineStore((state) => Math.floor(state.playheadPosition));
  const playing = useTimelineStore((state) => state.playbackState === "playing");
  const lockedReason = useTimelineStore((state) => state.playbackLockedReason);
  const duration = useProjectStore((state) => state.project.timeline.duration);
  const canUndo = useProjectStore((state) => state.canUndo());
  const canRedo = useProjectStore((state) => state.canRedo());
  return (
    <div className="mobile-preview-transport">
      <div className="mobile-preview-time" aria-label="Position de lecture">
        {shortTime(position)} <span>/ {shortTime(duration)}</span>
      </div>
      <button type="button" className="mobile-preview-play" disabled={Boolean(lockedReason) || duration <= 0}
        aria-label={lockedReason ?? (playing ? "Pause" : "Lecture")}
        onClick={() => useTimelineStore.getState().togglePlayback()}>
        {lockedReason ? <Loader2 size={18} className="animate-spin" aria-hidden /> : playing
          ? <Pause size={18} fill="currentColor" aria-hidden /> : <MobileEditorIcon name="play" size={18} />}
      </button>
      <div className="mobile-preview-actions">
        <button type="button" aria-label="Annuler" disabled={!canUndo} onClick={() => void useProjectStore.getState().undo()}>
          <MobileEditorIcon name="undo" size={20} />
        </button>
        <button type="button" aria-label="Rétablir" disabled={!canRedo} onClick={() => void useProjectStore.getState().redo()}>
          <MobileEditorIcon name="redo" size={20} />
        </button>
      </div>
    </div>
  );
}
