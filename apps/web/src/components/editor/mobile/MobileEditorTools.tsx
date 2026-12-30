import { useRef, useState } from "react";
import { getTimelineItemRanges, deleteTimelineItem, duplicateTimelineItem } from "../../../utils/timeline-item-actions";
import { importMediaFiles } from "../../../utils/first-video-placement";
import { useProjectStore } from "../../../stores/project-store";
import { useUIStore } from "../../../stores/ui-store";
import { useTimelineStore } from "../../../stores/timeline-store";
import { toast } from "../../../stores/notification-store";
import { usePlayheadEdit } from "../PlayheadCutButton";
import { MobileEditorIcon } from "./MobileEditorIcon";
import { MOBILE_CLIP_TOOLS, MOBILE_MAIN_TOOLS, type MobileToolId } from "./mobile-tools";

// Adapted from OpenReel upstream (components/editor/mobile/MobileEditorTools.tsx +
// MobileToolDock.tsx, 38c7e26c): French, studio scope only, no tool search sheet / AI /
// replace-source dialog; edits go through this fork's timeline helpers.
export const MOBILE_ADD_INPUT_ID = "mobile-add-media";
export type PhonePanel = "timeline" | "media" | "inspector";

/** Phone files picked after the first video: append to the main video track (CapCut « + »). */
async function appendToTimeline(mediaIds: readonly string[]) {
  for (const mediaId of mediaIds) {
    const store = useProjectStore.getState();
    const media = store.project.mediaLibrary.items.find((item) => item.id === mediaId);
    if (!media) continue;
    if (media.type === "audio") {
      await store.addClipToNewTrack(mediaId, 0);
      continue;
    }
    const main = store.project.timeline.tracks.find((track) => track.type === "video" && !track.locked);
    const end = main ? Math.max(0, ...main.clips.map((clip) => clip.startTime + clip.duration)) : 0;
    await store.placeMediaClip(mediaId, main?.id, end);
  }
}

export function MobileEditorTools({ hidden, onPanel, onCaptions }: {
  /** A panel is open: its own bar leads back, the dock gives it the room. */
  hidden?: boolean;
  onPanel: (panel: PhonePanel) => void;
  onCaptions: () => void;
}) {
  const selection = useUIStore((state) => state.selectedItems);
  const exporting = useUIStore((state) => state.exportState.isExporting);
  const project = useProjectStore((state) => state.project);
  const playheadEdit = usePlayheadEdit();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const ids = selection
    .filter((item) => item.type === "clip" || item.type === "text-clip" || item.type === "shape-clip")
    .map((item) => item.id);
  const ranges = getTimelineItemRanges(project);
  const locked = new Set(project.timeline.tracks.filter((track) => track.locked).map((track) => track.id));
  const editableIds = ids.filter((id) => ranges.some((item) => item.id === id && !locked.has(item.trackId)));
  const selected = ranges.find((item) => item.id === ids[0]);
  const mediaName = project.mediaLibrary.items.find((item) =>
    item.id === project.timeline.tracks.flatMap((track) => track.clips).find((clip) => clip.id === selected?.id)?.mediaId)?.name;
  const title = ids.length > 1 ? `${ids.length} clips sélectionnés` : selected
    ? (mediaName ?? project.textClips?.find((item) => item.id === selected.id)?.text ?? "Clip")
    : undefined;
  const hasMedia = project.timeline.tracks.some((track) => track.clips.length > 0);

  const disabled = (id: MobileToolId): boolean => {
    if (busy || exporting) return id !== "media" && id !== "inspector";
    switch (id) {
      case "split": case "trimStart": case "trimEnd": return !playheadEdit.canEdit;
      case "delete": case "duplicate": return editableIds.length === 0;
      case "inspector": return ids.length === 0;
      case "captions": return !hasMedia;
      default: return false;
    }
  };

  const run = async (label: string, operation: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    useTimelineStore.getState().pause();
    const store = useProjectStore.getState();
    store.beginHistoryGroup(label);
    try {
      await operation();
    } catch (error) {
      toast.error(`${label} : échec`, error instanceof Error ? error.message : "Réessaie.");
    } finally {
      store.endHistoryGroup();
      busyRef.current = false;
      setBusy(false);
    }
  };

  const onTool = (id: MobileToolId) => {
    if (disabled(id)) return;
    switch (id) {
      case "add": fileInput.current?.click(); return;
      case "split": case "trimStart": case "trimEnd": void playheadEdit.run(id); return;
      case "captions": onCaptions(); return;
      case "media": onPanel("media"); return;
      case "inspector": onPanel("inspector"); return;
      case "delete":
        void run("Supprimer", async () => {
          // A video clip closes its gap (CapCut): a hole would be black seconds in the export. Not when
          // a title, a caption or a sound comes later: they would lose their place.
          for (const itemId of editableIds) {
            const current = useProjectStore.getState();
            const { timeline } = current.project;
            const clip = timeline.tracks.filter((track) => track.type === "video")
              .flatMap((track) => track.clips).find((item) => item.id === itemId);
            const othersFollow = clip && (
              getTimelineItemRanges(current.project).some((item) =>
                item.startTime >= clip.startTime && item.id !== itemId && !(item.kind === "media" && item.trackId === clip.trackId)) ||
              timeline.subtitles.some((subtitle) => subtitle.startTime >= clip.startTime));
            if (clip && !othersFollow) await current.rippleDeleteClip(itemId);
            else await deleteTimelineItem(current, itemId);
          }
          useUIStore.getState().clearSelection();
        });
        return;
      case "duplicate":
        void run("Dupliquer", async () => {
          for (const itemId of editableIds) await duplicateTimelineItem(useProjectStore.getState(), itemId);
        });
    }
  };

  const importFiles = async (files: File[]) => {
    if (!files.length || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const { importedIds, placedMediaId } = await importMediaFiles(useProjectStore.getState, files);
      await appendToTimeline(importedIds.filter((mediaId) => mediaId !== placedMediaId));
      if (!importedIds.length) toast.error("Import impossible", "Ce fichier n’a pas pu être lu par le navigateur.");
    } catch (error) {
      toast.error("Import impossible", error instanceof Error ? error.message : "Réessaie.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const tools = title ? MOBILE_CLIP_TOOLS : MOBILE_MAIN_TOOLS;
  return (
    <div className="mobile-tool-dock" hidden={hidden}>
      {title && (
        <div className="mobile-clip-heading">
          <button type="button" aria-label="Retour aux outils" onClick={() => useUIStore.getState().clearSelection()}>
            <MobileEditorIcon name="back" />
          </button>
          <span>{title}</span>
          <button type="button" className="mobile-clip-done" onClick={() => { useUIStore.getState().clearSelection(); onPanel("timeline"); }}>
            OK
          </button>
        </div>
      )}
      <nav aria-label={title ? "Outils du clip" : "Outils"} className="mobile-tool-row">
        {tools.map((tool) => (
          <button key={tool.id} data-tour={`mobile-${tool.id}`} type="button" disabled={disabled(tool.id)} onClick={() => onTool(tool.id)}
            className={`mobile-tool-button ${tool.primary ? "is-primary" : ""} ${tool.danger ? "is-danger" : ""}`}>
            <MobileEditorIcon name={tool.icon} />
            <span>{tool.id === "add" && busy ? "Import…" : tool.label}</span>
          </button>
        ))}
      </nav>
      <input ref={fileInput} id={MOBILE_ADD_INPUT_ID} type="file" accept="video/*,audio/*,image/*" multiple hidden aria-label="Ajouter des médias"
        onChange={(event) => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; void importFiles(files); }} />
    </div>
  );
}
