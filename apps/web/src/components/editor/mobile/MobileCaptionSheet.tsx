import { useProjectStore } from "../../../stores/project-store";
import { useTimelineStore } from "../../../stores/timeline-store";
import { useUIStore } from "../../../stores/ui-store";
import { AutoCaptionPanel } from "../inspector/AutoCaptionPanel";
import { MobileSheet } from "./MobileSheet";

// Replaces OpenReel upstream's MobileCaptionSheet (38c7e26c), which needs upstream's
// useAutoCaptions controls: this sheet hosts the studio's own AutoCaptionPanel (local Whisper,
// French, explicit model download — whisper-tiny by default on phones).

/** The clip to caption: the selected audio/video clip, else the one under the playhead, else the first. */
export function captionSourceClipId(): string | null {
  const { project } = useProjectStore.getState();
  const media = new Map(project.mediaLibrary.items.map((item) => [item.id, item]));
  const clips = project.timeline.tracks.flatMap((track) => track.clips)
    .filter((clip) => ["video", "audio"].includes(media.get(clip.mediaId)?.type ?? ""));
  const selected = new Set(useUIStore.getState().getSelectedClipIds());
  const time = useTimelineStore.getState().playheadPosition;
  return (clips.find((clip) => selected.has(clip.id)) ??
    clips.find((clip) => time >= clip.startTime && time < clip.startTime + clip.duration) ??
    clips[0])?.id ?? null;
}

export function MobileCaptionSheet({ open, onOpenChange, clipId }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clipId: string | null;
}) {
  return (
    <MobileSheet open={open} onOpenChange={onOpenChange} title="Sous-titres">
      {clipId ? <AutoCaptionPanel clipId={clipId} /> : (
        <p className="mobile-sheet-note">Ajoute d’abord une vidéo avec du son.</p>
      )}
    </MobileSheet>
  );
}
