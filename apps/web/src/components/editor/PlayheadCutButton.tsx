import React, { useRef, useState } from "react";
import { Scissors } from "@/icons/lucide-compat";
import { useProjectStore } from "../../stores/project-store";
import { useTimelineStore } from "../../stores/timeline-store";
import { useUIStore } from "../../stores/ui-store";
import { toast } from "../../stores/notification-store";
import {
  editTimelineAtPlayhead,
  getPlayheadEditTargetIds,
  type PlayheadEdit,
} from "../../utils/timeline-item-actions";

/** Split / trim at the playhead on the selection, or on the clip under the playhead (CapCut). */
export function usePlayheadEdit() {
  const project = useProjectStore((state) => state.project);
  const selectedItems = useUIStore((state) => state.selectedItems);
  const blocked = useUIStore((state) => state.exportState.isExporting);
  const selectedIds = selectedItems
    .filter((item) => item.type === "clip" || item.type === "text-clip" || item.type === "shape-clip")
    .map((item) => item.id);
  const selectionKey = selectedIds.join("|");
  // Boolean selector: playback ticks re-render only when the answer changes.
  const available = useTimelineStore((state) => !state.playbackLockedReason &&
    getPlayheadEditTargetIds(project, selectionKey ? selectionKey.split("|") : [], state.playheadPosition).length > 0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const run = async (operation: PlayheadEdit) => {
    if (busyRef.current || useUIStore.getState().exportState.isExporting) return;
    const timeline = useTimelineStore.getState();
    if (timeline.playbackLockedReason) return;
    const store = useProjectStore.getState();
    const time = timeline.playheadPosition;
    const selected = useUIStore.getState().getSelectedClipIds();
    const ids = getPlayheadEditTargetIds(store.project, selected, time);
    if (!ids.length) {
      if (selected.length) toast.info("Rien à couper ici", "Place la tête de lecture sur le clip sélectionné.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    timeline.pause();
    try {
      if (!(await editTimelineAtPlayhead(store, ids, time, operation))) {
        toast.error("Modification impossible", "Place la tête de lecture à l’intérieur d’un clip.");
      }
    } catch (error) {
      toast.error("Modification impossible", error instanceof Error ? error.message : "Réessaie.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return { canEdit: available && !blocked && !busy, run };
}

export const PlayheadCutButton: React.FC<{ className?: string }> = ({ className }) => {
  const { canEdit, run } = usePlayheadEdit();
  return (
    <button
      type="button"
      data-tour="cut"
      onClick={() => void run("split")}
      disabled={!canEdit}
      title="Couper le clip à la tête de lecture (S)"
      className={className ?? "flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"}
    >
      <Scissors size={16} aria-hidden />
      Couper
    </button>
  );
};
