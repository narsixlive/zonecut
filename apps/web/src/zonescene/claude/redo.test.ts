import { ActionExecutor, ActionHistory } from "@openreel/core";
import type { Action, Project } from "@openreel/core";
import { expect, it } from "vitest";
import { createEmptyProject } from "../../stores/project/project-helpers";

it("a sped-up cut made by Claude comes back the same after undo then redo", async () => {
  const project = createEmptyProject("t", { width: 1080, height: 1920, frameRate: 30 }) as Project;
  const media = { id: "m", name: "m.mp4", type: "video", fileHandle: null, blob: null, thumbnailUrl: null, waveformData: null, metadata: { duration: 12, width: 1080, height: 1920, frameRate: 30, codec: "", sampleRate: 48000, channels: 2, fileSize: 1 } };
  (project.mediaLibrary.items as unknown[]).push(media);
  const history = new ActionHistory();
  const executor = new ActionExecutor(history);
  const run = async (type: string, params: Record<string, unknown>) => {
    const r = await executor.execute({ type, id: crypto.randomUUID(), timestamp: Date.now(), params } as Action, project);
    expect(r.error?.message).toBeUndefined();
  };
  const clips = () => project.timeline.tracks.flatMap((t) => t.clips.map(({ id, startTime, duration, inPoint, outPoint, speed }) => ({ id, startTime, duration, inPoint, outPoint, speed })));
  await run("track/add", { trackType: "video", trackId: "main" });
  await run("clip/add", { trackId: "main", mediaId: "m", startTime: 0, clipId: "a", inPoint: 2, outPoint: 10, duration: 8 });
  await run("clip/setSpeed", { clipId: "a", speed: 2 });
  const before = clips();
  history.beginGroup("cut");
  await run("clip/split", { clipId: "a", time: 1.5, newClipId: "b" });
  await run("clip/restoreTiming", { clipId: "a", startTime: 0, duration: 1.5, inPoint: 2, outPoint: 5 });
  await run("clip/restoreTiming", { clipId: "b", startTime: 1.5, duration: 2.5, inPoint: 5, outPoint: 10 });
  history.endGroup();
  const after = clips();
  expect(after).toHaveLength(2);
  await executor.undo(project);
  expect(clips()).toEqual(before);
  await executor.redo(project);
  expect(clips()).toEqual(after);
});
