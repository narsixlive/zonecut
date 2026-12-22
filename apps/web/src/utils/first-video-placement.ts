import { v4 as uuidv4 } from "uuid";
import type { Action, MediaItem, Project } from "@openreel/core";
import type { ProjectState } from "../stores/project-store";
import { getTimelineItemRanges } from "./timeline-item-actions";

const SHORT_EDGE = 1080;

export function isTimelineEmpty(project: Project): boolean {
  return getTimelineItemRanges(project).length === 0;
}

const orientation = (width: number, height: number) =>
  width === height ? "square" : width > height ? "landscape" : "portrait";

/**
 * Empty project + first video: the project keeps the orientation the user picked (a reel stays
 * portrait) and adopts the video's exact aspect only when both orientations match — e.g. a 4:5
 * portrait project and a 9:16 phone clip. The short edge becomes 1080 (upscaled when smaller, so
 * a « 1080p » export is 1080p); H.264 needs even dimensions. Another orientation changes nothing:
 * the clip is fitted into the frame. Returns the settings action to run after placing the clip,
 * or null when nothing changes.
 */
export function firstVideoSizeAction(project: Project, media: MediaItem | undefined): Action | null {
  const { width, height } = media?.metadata ?? {};
  if (media?.type !== "video" || !width || !height || !isTimelineEmpty(project)) return null;
  const current = project.settings;
  if (orientation(width, height) !== orientation(current.width, current.height)) return null;
  const scale = SHORT_EDGE / Math.min(width, height);
  const size = {
    width: Math.max(2, Math.round((width * scale) / 2) * 2),
    height: Math.max(2, Math.round((height * scale) / 2) * 2),
  };
  // Same aspect (within 1 %, odd source sizes): keep the project as it is.
  if (Math.abs(width / height - current.width / current.height) < 0.01 * (current.width / current.height)) return null;
  return { type: "project/updateSettings", id: uuidv4(), timestamp: Date.now(), params: size };
}

/**
 * Import files into the project; when its timeline is empty, the first imported video goes on
 * the timeline at 0 (the project may adopt its aspect in the same step, see `firstVideoSizeAction`).
 */
export async function importMediaFiles(
  getStore: () => Pick<ProjectState, "project" | "importMedia" | "addClipToNewTrack">,
  files: readonly File[],
  onProgress?: (file: File, index: number) => void,
): Promise<{ importedIds: string[]; placedMediaId: string | null }> {
  const importedIds: string[] = [];
  let placedMediaId: string | null = null;
  for (let index = 0; index < files.length; index++) {
    onProgress?.(files[index], index);
    const result = await getStore().importMedia(files[index]);
    if (!result.success || !result.actionId) continue;
    const store = getStore();
    const media = store.project.mediaLibrary.items.find((item) => item.id === result.actionId);
    if (!media) continue;
    importedIds.push(media.id);
    if (!placedMediaId && media.type === "video" && isTimelineEmpty(store.project)) {
      if ((await store.addClipToNewTrack(media.id, 0)).success) placedMediaId = media.id;
    }
  }
  return { importedIds, placedMediaId };
}
