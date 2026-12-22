import { describe, expect, it, vi } from "vitest";
import type { MediaItem, Project } from "@openreel/core";
import { getLinkedAudioIds, getPlayheadEditTargetIds } from "./timeline-item-actions";
import { firstVideoSizeAction, importMediaFiles } from "./first-video-placement";

const clip = (id: string, trackId: string, startTime: number, duration: number) =>
  ({ id, trackId, mediaId: id, startTime, duration, inPoint: 0, outPoint: duration });

function project(tracks: unknown[], settings = { width: 1080, height: 1920 }): Project {
  return { timeline: { tracks }, settings, mediaLibrary: { items: [] }, textClips: [] } as unknown as Project;
}

describe("cut at the playhead without a selection (CapCut)", () => {
  const p = project([
    { id: "v", type: "video", locked: false, clips: [clip("a", "v", 0, 4), clip("b", "v", 4, 4)] },
  ]);

  it("targets the clip under the playhead when nothing is selected", () => {
    expect(getPlayheadEditTargetIds(p, [], 5)).toEqual(["b"]);
  });

  it("keeps a splittable selection", () => {
    expect(getPlayheadEditTargetIds(p, ["a"], 2)).toEqual(["a"]);
  });

  it("does nothing when the selection is not under the playhead", () => {
    expect(getPlayheadEditTargetIds(p, ["a"], 6)).toEqual([]);
  });

  it("returns nothing on a clip edge, in a gap or on a locked track", () => {
    expect(getPlayheadEditTargetIds(p, [], 4)).toEqual([]);
    expect(getPlayheadEditTargetIds(p, [], 9)).toEqual([]);
    const locked = project([{ id: "v", type: "video", locked: true, clips: [clip("a", "v", 0, 4)] }]);
    expect(getPlayheadEditTargetIds(locked, [], 2)).toEqual([]);
  });
});

describe("separated audio follows only its own video", () => {
  // Two camera angles with the same span; A's audio was separated (« Séparer l'audio »).
  const angles = project([
    { id: "v1", type: "video", locked: false, clips: [{ ...clip("a", "v1", 0, 4), mediaId: "camA" }] },
    { id: "v2", type: "video", locked: false, clips: [{ ...clip("b", "v2", 0, 4), mediaId: "camB" }] },
    { id: "a1", type: "audio", locked: false, clips: [{ ...clip("sa", "a1", 0, 4), mediaId: "wavA",
      metadata: { separatedFromClipId: "a", separatedFromMediaId: "camA" } }] },
  ]);

  it("pairs the audio with its video", () => {
    expect(getLinkedAudioIds(angles, ["a"])).toEqual(["sa"]);
    expect(getPlayheadEditTargetIds(angles, ["a"], 2)).toEqual(["a", "sa"]);
  });

  it("never takes another angle's audio", () => {
    expect(getLinkedAudioIds(angles, ["b"])).toEqual([]);
    expect(getPlayheadEditTargetIds(angles, ["b"], 2)).toEqual(["b"]);
  });

  it("keeps pairing split pieces through the source media and in/out points", () => {
    // After a split at 2 s: both pieces keep the metadata, the second ones get new ids.
    const split = project([
      { id: "v1", type: "video", locked: false, clips: [
        { ...clip("a", "v1", 0, 2), mediaId: "camA", outPoint: 2 },
        { ...clip("a2", "v1", 2, 2), mediaId: "camA", inPoint: 2, outPoint: 4 },
      ] },
      { id: "v2", type: "video", locked: false, clips: [{ ...clip("b", "v2", 2, 2), mediaId: "camB" }] },
      { id: "a1", type: "audio", locked: false, clips: [
        { ...clip("sa", "a1", 0, 2), mediaId: "wavA", outPoint: 2, metadata: { separatedFromClipId: "a", separatedFromMediaId: "camA" } },
        { ...clip("sa2", "a1", 2, 2), mediaId: "wavA", inPoint: 2, outPoint: 4, metadata: { separatedFromClipId: "a", separatedFromMediaId: "camA" } },
      ] },
    ]);
    expect(getLinkedAudioIds(split, ["a2"])).toEqual(["sa2"]);
    expect(getLinkedAudioIds(split, ["b"])).toEqual([]);
  });
});

describe("first video in an empty project", () => {
  const video = (width: number, height: number) =>
    ({ id: "m", type: "video", metadata: { width, height } }) as unknown as MediaItem;

  it("keeps the project's orientation when the first video is the other way", () => {
    expect(firstVideoSizeAction(project([], { width: 1080, height: 1920 }), video(1920, 1080))).toBeNull();
    expect(firstVideoSizeAction(project([], { width: 1920, height: 1080 }), video(2160, 3840))).toBeNull();
    expect(firstVideoSizeAction(project([], { width: 1080, height: 1080 }), video(1080, 1920))).toBeNull();
  });

  it("adopts the aspect of a video with the same orientation, short edge 1080", () => {
    // 4:5 portrait project + 9:16 4K phone clip → 1080×1920.
    expect(firstVideoSizeAction(project([], { width: 1080, height: 1350 }), video(2160, 3840))?.params)
      .toEqual({ width: 1080, height: 1920 });
    // Upscaled: a 720p 4:3 clip in a 16:9 project still exports at 1080p.
    expect(firstVideoSizeAction(project([], { width: 1920, height: 1080 }), video(960, 720))?.params)
      .toEqual({ width: 1440, height: 1080 });
  });

  it("changes nothing when the aspect already matches", () => {
    expect(firstVideoSizeAction(project([], { width: 1080, height: 1920 }), video(720, 1280))).toBeNull();
    expect(firstVideoSizeAction(project([], { width: 1080, height: 1920 }), video(721, 1281))).toBeNull();
  });

  it("keeps even dimensions", () => {
    expect(firstVideoSizeAction(project([], { width: 1080, height: 1350 }), video(721, 1441))?.params)
      .toEqual({ width: 1080, height: 2158 });
  });

  it("changes nothing once the timeline has a clip", () => {
    const busy = project([{ id: "v", type: "video", clips: [clip("a", "v", 0, 4)] }]);
    expect(firstVideoSizeAction(busy, video(1920, 1080))).toBeNull();
  });

  it("puts only the first imported video on an empty timeline", async () => {
    const state = {
      project: { ...project([]), mediaLibrary: { items: [] as MediaItem[] } },
      importMedia: vi.fn(async (file: File) => {
        const item = { id: file.name, type: "video", metadata: { width: 720, height: 1280 } } as unknown as MediaItem;
        state.project.mediaLibrary.items.push(item);
        return { success: true, actionId: item.id };
      }),
      addClipToNewTrack: vi.fn(async (mediaId: string) => {
        (state.project.timeline.tracks as unknown[]).push({ id: "v", type: "video", clips: [clip(mediaId, "v", 0, 4)] });
        return { success: true };
      }),
    };
    const files = [new File([""], "one.mp4"), new File([""], "two.mp4")];
    const result = await importMediaFiles(() => state as never, files);
    expect(result).toEqual({ importedIds: ["one.mp4", "two.mp4"], placedMediaId: "one.mp4" });
    expect(state.addClipToNewTrack).toHaveBeenCalledTimes(1);
    expect(state.addClipToNewTrack).toHaveBeenCalledWith("one.mp4", 0);
  });
});
