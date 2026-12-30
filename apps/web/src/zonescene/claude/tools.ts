// What the band's own Claude can do in the open studio (public/agent-tools.json describes it to
// Claude; connection.ts receives the calls). Everything runs in this tab: only texts and small
// still pictures go back. Changes go through the editor's own undoable actions, one undo step a call.

import {
  getBeatDetectionEngine,
  getExportEngine,
  getSpeedEngine,
  splitCaptionIntoSingleLineCues,
  type Clip,
  type MediaItem,
  type TextClip,
  type TextStyle,
  type Track,
} from "@openreel/core";
import { executeTool } from "@openreel/agent";
import { mobileExportSettings } from "../../components/editor/mobile/MobileExportSheet";
import { getLiveEditorHost, runExclusive } from "../../services/agent/host-singleton";
import { createDownloadWritable, exportFilename } from "../../services/export-runner";
import { ensureFontFamily, ensureProjectFonts } from "../../services/project-fonts";
import { useProjectStore } from "../../stores/project-store";
import { useUIStore } from "../../stores/ui-store";
import { audioBufferToWhisperSamples, WHISPER_SAMPLE_RATE } from "../../utils/whisper-audio";
import { loadAudioBuffer } from "../../utils/load-audio-buffer";
import { decodeFrames, drawSheet, type Picture } from "./pictures";
import { measurePauses, segmentsOnTimeline, spokenWords, voiceVolume } from "./sound";

export type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
type Args = Record<string, unknown>;
type Handler = (args: Args) => Promise<unknown>;

const FORMATS: Record<string, [number, number]> = { "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080], "4:5": [1080, 1350] };
const CAPTION = "whisper";
const DEFAULT_FONT = "Bricolage Grotesque";

const store = () => useProjectStore.getState();
const round = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);
const need = <T,>(v: T | undefined | null, message: string): T => {
  if (v === undefined || v === null) throw new Error(message);
  return v;
};
const check = (r: { success: boolean; error?: { message?: string } }) => {
  if (!r.success) throw new Error(r.error?.message ?? "The editor refused this change.");
};

const isCaption = (t: TextClip) => typeof t.metadata?.captionSource === "string";
const media = (id: unknown): MediaItem => need(store().getMediaItem(String(id)), `No media with id ${String(id)}. Read get_project.`);
const clipOf = (id: unknown): Clip => need(store().getClip(String(id)), `No clip with id ${String(id)}. Read get_project.`);
const texts = () => store().project.textClips ?? [];
const tracks = () => store().project.timeline.tracks;
const videoLike = (c: Clip) => ["video", "image"].includes(store().getMediaItem(c.mediaId)?.type ?? "");

/** Tracks add_clip makes for a picture over the video: never the main one, even left alone. */
const OVER = "Par-dessus";
/** The lowest track that holds pictures: the one everything else sits on. */
const mainTrack = (): Track | undefined => [...tracks()].reverse().find((t) => t.name !== OVER && t.clips.some(videoLike));

/** The picture's speed lives in the video engine, beside the clip's own number (the inspector keeps
 * both): without this a sped-up clip is cut short but plays at normal speed, preview and export. */
function syncSpeed(): void {
  const engine = getSpeedEngine();
  for (const c of tracks().flatMap((t) => t.clips))
    if (!c.speedKeyframes?.length && engine.getClipSpeed(c.id) !== (c.speed ?? 1)) engine.setClipSpeed(c.id, c.speed ?? 1, c.outPoint - c.inPoint);
}

/** What a long listening was based on: if the person moved on meanwhile, its result fits nothing. */
const layout = () =>
  JSON.stringify([
    store().project.id,
    tracks().map((t) => [t.muted, t.role, t.clips.map((c) => [c.id, c.startTime, c.duration, c.inPoint, c.speed ?? 1, c.volume])]),
    // Captions corrected by hand in the meantime must not be replaced.
    texts().filter(isCaption).map((t) => [t.id, t.text, t.startTime, t.duration, t.transform.position, t.style]),
  ]);
const checkLayout = (before: string) => {
  if (layout() !== before) throw new Error("The timeline changed while the sound was being listened to: nothing was written. Read get_project, then start again.");
};

async function blobOf(m: MediaItem): Promise<Blob> {
  return need(m.blob ?? (await m.fileHandle?.getFile()), `« ${m.name} » is missing: ask the person to add the file again.`);
}

// ─── Sound ──────────────────────────────────────────────────────────────────
// Mono 16 kHz is enough to find pauses and to transcribe, and 10 minutes weigh 38 MB.
const monoCache = new WeakMap<Blob, Promise<Float32Array>>();
async function monoOf(m: MediaItem): Promise<Float32Array> {
  const blob = await blobOf(m);
  let job = monoCache.get(blob);
  if (!job) {
    job = (async () => {
      const context = new AudioContext();
      try {
        const buffer = await loadAudioBuffer(context, blob);
        return audioBufferToWhisperSamples(need(buffer, `« ${m.name} » has no readable sound.`));
      } finally {
        void context.close();
      }
    })();
    monoCache.set(blob, job);
    job.catch(() => monoCache.delete(blob));
  }
  return job;
}

let whisper: Worker | null = null;
interface Said { start: number; end: number; text: string }
async function whisperOnce(samples: Float32Array, language: string): Promise<Said[]> {
  whisper ??= new Worker(new URL("../../workers/whisper-worker.ts", import.meta.url), { type: "module" });
  const worker = whisper;
  const requestId = crypto.randomUUID();
  const duration = samples.length / WHISPER_SAMPLE_RATE;
  return new Promise((resolve, reject) => {
    const crash = () => {
      worker.terminate();
      if (whisper === worker) whisper = null;
      reject(new Error("The transcription module stopped: try again."));
    };
    const listen = (event: MessageEvent<Record<string, unknown>>) => {
      const d = event.data;
      if (d.requestId !== requestId || (d.type !== "result" && d.type !== "error")) return;
      worker.removeEventListener("message", listen);
      worker.removeEventListener("error", crash);
      if (d.type === "error") return reject(new Error(String(d.message ?? "Transcription failed.")));
      const chunks = (d.chunks ?? []) as { text: string; timestamp: [number | null, number | null] }[];
      resolve(
        chunks
          .map((c) => ({ start: c.timestamp[0] ?? 0, end: Math.min(duration, c.timestamp[1] ?? duration), text: c.text.trim() }))
          .filter((c) => c.text && c.end > c.start),
      );
    };
    worker.addEventListener("message", listen);
    worker.addEventListener("error", crash);
    worker.postMessage({ requestId, type: "transcribe", audio: samples, language, model: "accurate" }, [samples.buffer]);
  });
}

/** Whisper alone gives one loose block (« 0 - 10.9 s » for words that start at 5.6 s) and invents
 * credits on silence. Heard stretch by stretch, between the measured pauses, the times are right. */
async function hear(samples: Float32Array, language: string): Promise<Said[]> {
  const total = samples.length / WHISPER_SAMPLE_RATE;
  const said: Said[] = [];
  for (const s of measurePauses(samples, WHISPER_SAMPLE_RATE, { minPause: 0.45 }).speech) {
    if (s.end - s.start < 0.3) continue;
    const from = Math.max(0, s.start - 0.1), to = Math.min(total, s.end + 0.1);
    for (const w of await whisperOnce(part(samples, from, to), language)) {
      const text = spokenWords(w.text);
      if (text) said.push({ start: Math.max(s.start, from + w.start), end: Math.min(s.end, from + w.end), text });
    }
  }
  return said.filter((w) => w.end > w.start);
}

function range(m: MediaItem, a: Args): { from: number; to: number } {
  const from = Math.max(0, num(a.from) ?? 0);
  const to = Math.min(m.metadata.duration || Infinity, num(a.to) ?? Infinity);
  if (!(to > from)) throw new Error("to must come after from, inside the file.");
  return { from, to };
}
const part = (samples: Float32Array, from: number, to: number) => samples.slice(Math.floor(from * WHISPER_SAMPLE_RATE), Number.isFinite(to) ? Math.ceil(to * WHISPER_SAMPLE_RATE) : undefined);

// ─── Changes ────────────────────────────────────────────────────────────────
/** One change at a time, one undo step a call. */
const change = (label: string, run: Handler): Handler => (args) =>
  runExclusive(async () => {
    if (!store().hasOpenProject) throw new Error("No project is open. Use create_project.");
    if (useUIStore.getState().exportState.isExporting) throw new Error("An export is running: wait for it to finish.");
    store().beginHistoryGroup(label);
    try {
      return await run(args);
    } finally {
      syncSpeed();
      store().endHistoryGroup();
    }
  });

/** A tool the editor already has, run as is. */
const builtIn = (name: string, label: string) =>
  change(label, async (args) => {
    const result = await executeTool(name, args, getLiveEditorHost());
    if (!result.ok) throw new Error(result.error?.message ?? result.summary);
    return "Done.";
  });

async function action(type: string, params: Args) {
  check(await store().executeAction({ type, id: crypto.randomUUID(), timestamp: Date.now(), params } as Parameters<ReturnType<typeof store>["executeAction"]>[0]));
}

/** Adds a passage at `at` and returns its clip. One action, with the clip's own id: undone then
 * redone (Ctrl+Z, Ctrl+Y), it comes back the same. */
async function placeClip(trackId: string, m: MediaItem, at: number, from: number, to: number, volume?: number): Promise<Clip> {
  const clipId = crypto.randomUUID();
  await action("clip/add", { trackId, mediaId: m.id, startTime: at, clipId, inPoint: from, outPoint: to, duration: to - from, ...(volume !== undefined ? { volume } : {}) });
  return clipOf(clipId);
}

async function newTrack(type: "video" | "audio", position: number, options: { role?: Track["role"]; name?: string } = {}): Promise<string> {
  const trackId = `track-${crypto.randomUUID()}`;
  check(await store().addTrack(type, position, { trackId, mode: "standard", ...options }));
  return trackId;
}

function removeCaptions(): number {
  const old = texts().filter(isCaption);
  for (const t of old) store().deleteTextClip(t.id);
  return old.length;
}

const scaleToFrame = (size: number) => {
  const { width, height } = store().project.settings;
  return Math.round((size * Math.min(width, height)) / 1080);
};
function textStyle(a: Args): Partial<TextStyle> {
  const size = num(a.size);
  return {
    ...(str(a.font) ? { fontFamily: str(a.font) } : {}),
    ...(size ? { fontSize: scaleToFrame(size) } : {}),
    ...(str(a.color) ? { color: str(a.color) } : {}),
    ...(str(a.background) ? { backgroundColor: a.background === "none" ? undefined : str(a.background) } : {}),
  };
}

function moveCaptions(y: number): void {
  for (const t of texts().filter(isCaption)) store().updateTextTransform(t.id, { position: { x: 0.5, y } });
}

const describeText = (t: TextClip) => ({ id: t.id, text: t.text, start: round(t.startTime), end: round(t.startTime + t.duration) });

// ─── Tools ──────────────────────────────────────────────────────────────────
export const HANDLERS: Record<string, Handler> = {
  get_project: async () => {
    if (!store().hasOpenProject) return "No project is open. If they were working on one, ask them to reopen it on the studio's welcome page; otherwise use create_project.";
    const p = store().project;
    const main = mainTrack();
    return {
      name: p.name,
      size: `${p.settings.width}x${p.settings.height}`,
      fps: p.settings.frameRate,
      duration: round(p.timeline.duration),
      media: p.mediaLibrary.items.map((m) => ({
        id: m.id, name: m.name, type: m.type, duration: round(m.metadata.duration), size: `${m.metadata.width}x${m.metadata.height}`,
        ...(m.type === "video" && m.metadata.hasAudio === false ? { sound: false } : {}),
        ...(m.blob || m.fileHandle ? {} : { missing: "ask the person to add this file again" }),
      })),
      tracks: tracks()
        .filter((t) => t.clips.length > 0)
        .map((t) => ({
          name: t === main ? "main" : (t.role === "music" ? "sound" : t.name),
          ...(t.locked ? { locked: true } : {}),
          ...(t.muted ? { muted: true } : {}),
          ...(t.hidden ? { hidden: true } : {}),
          clips: t.clips.map((c) => ({
            id: c.id, mediaId: c.mediaId, start: round(c.startTime), end: round(c.startTime + c.duration), from: round(c.inPoint), to: round(c.outPoint),
            ...((c.speed ?? 1) !== 1 ? { speed: c.speed } : {}),
            ...(c.volume !== 1 ? { volume: c.volume } : {}),
          })),
        })),
      texts: texts().filter((t) => !isCaption(t)).map((t) => ({ ...describeText(t), x: round(t.transform.position.x), y: round(t.transform.position.y) })),
      captions: texts().filter(isCaption).sort((a, b) => a.startTime - b.startTime).map(describeText),
    };
  },

  create_project: (a) =>
    runExclusive(async () => {
      const [width, height] = need(FORMATS[str(a.format) ?? "9:16"], "Unknown format.");
      if (useUIStore.getState().exportState.isExporting) throw new Error("An export is running: wait for it to finish.");
      // The automatic save runs 2 s behind: the last touch of the project being closed is kept too.
      if (store().hasOpenProject) await store().forceSave();
      store().createNewProject(str(a.name) ?? "Nouvelle vidéo", { width, height, frameRate: num(a.fps) ?? 30 });
      window.location.hash = "#/editor";
      return `Project open, ${width}x${height}. Ask the person to drop their files in the studio.`;
    }),

  look_at_media: async (a) => {
    const m = media(a.mediaId);
    const blob = await blobOf(m);
    if (m.type === "audio") throw new Error("This is a sound file: use transcribe or find_beats.");
    if (m.type === "image") {
      const bitmap = await createImageBitmap(blob);
      return drawSheet([{ label: m.name, image: bitmap }], 1);
    }
    const { from, to } = range(m, a);
    const count = Math.min(12, Math.max(1, Math.round(num(a.count) ?? 8)));
    const times = Array.from({ length: count }, (_, i) => from + ((to - from) * (i + 0.5)) / count);
    return drawSheet(await decodeFrames(blob, times));
  },

  look_at_timeline: async (a) => {
    const p = store().getFullProject();
    const times = (Array.isArray(a.times) ? a.times : []).map(num).filter((t): t is number => t !== undefined).slice(0, 12);
    if (times.length === 0) throw new Error("times is empty.");
    const end = p.timeline.duration;
    const engine = getExportEngine();
    await engine.initialize();
    await ensureProjectFonts(p);
    const half = { width: Math.round(p.settings.width / 2), height: Math.round(p.settings.height / 2) };
    const pictures: Picture[] = [];
    for (const t of times) {
      const at = Math.min(Math.max(0, t), Math.max(0, end - 0.04));
      const frame = await engine.exportFrame(p, at, { format: "jpg", quality: 85, ...(times.length > 2 ? half : {}) });
      if (!frame.success || !frame.blob) throw new Error(frame.error?.message ?? "This picture could not be drawn.");
      pictures.push({ label: `${round(at)} s`, image: await createImageBitmap(frame.blob) });
    }
    return drawSheet(pictures);
  },

  transcribe: async (a) => {
    const m = media(a.mediaId);
    const { from, to } = range(m, a);
    const said = await hear(part(await monoOf(m), from, to), str(a.language) ?? "fr");
    if (said.length === 0) return "No speech heard.";
    return said.map((s) => `[${round(from + s.start)} - ${round(from + s.end)}] ${s.text}`).join("\n");
  },

  find_pauses: async (a) => {
    const m = media(a.mediaId);
    const { from, to } = range(m, a);
    const { speech, thresholdDb } = measurePauses(part(await monoOf(m), from, to), WHISPER_SAMPLE_RATE, { minPause: num(a.minPause), thresholdDb: num(a.thresholdDb) });
    return { thresholdDb: round(thresholdDb), sound: speech.map((s) => [round(from + s.start), round(from + s.end)]), note: "Each pair is a stretch of sound; the pauses are between them." };
  },

  find_beats: async (a) => {
    const m = media(a.mediaId);
    const { from, to } = range(m, a);
    const context = new AudioContext();
    try {
      const buffer = need(await loadAudioBuffer(context, await blobOf(m)), "No readable sound.");
      const r = await getBeatDetectionEngine().analyzeAudioBuffer(buffer);
      if (r.confidence === 0) return "No steady beat found.";
      return { bpm: round(r.bpm), confidence: round(r.confidence), beats: r.beats.map((b) => round(b.time)).filter((t) => t >= from && t <= to).slice(0, 600) };
    } finally {
      void context.close();
    }
  },

  build_timeline: change("Claude : montage", async (a) => {
    const segments = (Array.isArray(a.segments) ? a.segments : []).map((raw, i) => {
      const s = raw as Args;
      const m = media(s.mediaId);
      if (m.type === "audio") throw new Error(`Segment ${i + 1} is a sound file: use add_clip.`);
      const from = Math.max(0, num(s.from) ?? 0);
      const to = m.type === "image" ? need(num(s.to), "to is missing.") : Math.min(m.metadata.duration, need(num(s.to), "to is missing."));
      if (to - from < 0.04) throw new Error(`Segment ${i + 1}: to must come after from, inside the file (${round(m.metadata.duration)} s).`);
      return { m, from, to };
    });
    if (segments.length === 0) throw new Error("segments is empty.");
    let track = mainTrack();
    if (track?.locked) throw new Error("The main track is locked: ask the person to unlock it.");
    let captions = 0;
    if (a.replace !== false) {
      captions = removeCaptions();
      for (const c of track?.clips ?? []) check(await store().removeClip(c.id));
    }
    // An emptied track may be removed by the editor: look it up again.
    track = track && store().getTrack(track.id);
    const trackId = track?.id ?? (await newTrack("video", tracks().length));
    let at = Math.max(0, ...(store().getTrack(trackId)?.clips ?? []).map((c) => c.startTime + c.duration));
    const placed: { id: string; start: number; end: number }[] = [];
    for (const s of segments) {
      const clip = await placeClip(trackId, s.m, at, s.from, s.to);
      placed.push({ id: clip.id, start: round(at), end: round(at + clip.duration) });
      at = clip.startTime + clip.duration;
    }
    return { duration: round(at), clips: placed, ...(captions ? { note: "The old captions no longer fit and were removed: run add_captions." } : {}) };
  }),

  add_clip: change("Claude : ajout", async (a) => {
    const m = media(a.mediaId);
    const from = Math.max(0, num(a.from) ?? 0);
    const to = m.type === "image" ? (num(a.to) ?? 3) : Math.min(m.metadata.duration, num(a.to) ?? Infinity);
    if (to - from < 0.04) throw new Error("to must come after from, inside the file.");
    const sound = m.type === "audio";
    // Pictures go just above the main track, so texts and captions stay on top.
    const main = mainTrack();
    const position = sound || !main ? tracks().length : tracks().findIndex((t) => t.id === main.id);
    const trackId = await newTrack(sound ? "audio" : "video", position, sound ? { role: "music", name: "Musique" } : { name: OVER });
    const clip = await placeClip(trackId, m, Math.max(0, need(num(a.at), "at is missing.")), from, to, num(a.volume));
    return { id: clip.id, start: round(clip.startTime), end: round(clip.startTime + clip.duration) };
  }),

  edit_clip: change("Claude : réglage du clip", async (a) => {
    const clip = clipOf(a.clipId);
    const id = clip.id;
    const from = num(a.from), to = num(a.to), speed = num(a.speed);
    if (from !== undefined || to !== undefined) {
      const inPoint = from ?? clip.inPoint, outPoint = to ?? clip.outPoint, now = clip.speed ?? 1;
      if (now === 1) check(await store().trimClip(id, inPoint, outPoint));
      else {
        // A plain trim forgets the speed, on the way in and when undone: all four times are set at once.
        if (!(inPoint >= 0 && outPoint > inPoint && outPoint <= (media(clip.mediaId).metadata.duration || Infinity))) throw new Error("to must come after from, inside the file.");
        await action("clip/restoreTiming", { clipId: id, startTime: clip.startTime, duration: (outPoint - inPoint) / now, inPoint, outPoint });
      }
    }
    if (speed !== undefined) await action("clip/setSpeed", { clipId: id, speed });
    if (num(a.at) !== undefined) check(await store().moveClip(id, Math.max(0, num(a.at)!)));
    if (num(a.volume) !== undefined) await action("audio/setVolume", { clipId: id, volume: num(a.volume) });
    if (num(a.fadeIn) !== undefined || num(a.fadeOut) !== undefined)
      await action("audio/setFade", { clipId: id, fadeIn: num(a.fadeIn) ?? clip.fade?.fadeIn ?? 0, fadeOut: num(a.fadeOut) ?? clip.fade?.fadeOut ?? 0 });
    const t = clip.transform;
    const transform = {
      ...(num(a.x) !== undefined || num(a.y) !== undefined ? { position: { x: num(a.x) ?? t.position.x, y: num(a.y) ?? t.position.y } } : {}),
      ...(num(a.scale) !== undefined ? { scale: { x: num(a.scale)!, y: num(a.scale)! } } : {}),
      ...(num(a.rotation) !== undefined ? { rotation: num(a.rotation) } : {}),
      ...(num(a.opacity) !== undefined ? { opacity: num(a.opacity) } : {}),
      ...(a.fit === "cover" || a.fit === "contain" ? { fitMode: a.fit } : {}),
    };
    if (Object.keys(transform).length > 0) await action("transform/update", { clipId: id, transform });
    const now = clipOf(id);
    const next = store().getTrack(now.trackId)?.clips.filter((c) => c.id !== id && c.startTime >= now.startTime - 0.001).sort((x, y) => x.startTime - y.startTime)[0];
    const gap = next ? round(next.startTime - now.startTime - now.duration) : 0;
    return {
      start: round(now.startTime), end: round(now.startTime + now.duration),
      ...(gap > 0.02 ? { warning: `There is now a ${gap} s hole before the next clip: rebuild with build_timeline or move it.` } : gap < -0.02 ? { warning: `It now overlaps the next clip by ${-gap} s.` } : {}),
    };
  }),

  level_voice: async () => {
    // One volume per file, so two passages of the same take keep the same level across a cut.
    const before = layout();
    const uses = new Map<string, Clip[]>();
    for (const c of mainTrack()?.clips ?? []) {
      const m = store().getMediaItem(c.mediaId);
      if (m && m.type !== "image" && m.metadata.hasAudio !== false && c.volume > 0) uses.set(m.id, [...(uses.get(m.id) ?? []), c]);
    }
    const volumes: { clips: Clip[]; volume: number; name: string }[] = [];
    for (const [id, clips] of uses) {
      const samples = await monoOf(media(id));
      const volume = voiceVolume(clips.map((c) => part(samples, c.inPoint, c.outPoint)), WHISPER_SAMPLE_RATE);
      if (volume !== null) volumes.push({ clips, volume, name: media(id).name });
    }
    if (volumes.length === 0) throw new Error("No sound on the main track.");
    return change("Claude : niveau de la voix", async () => {
      checkLayout(before);
      for (const v of volumes) for (const c of v.clips) await action("audio/setVolume", { clipId: c.id, volume: v.volume });
      return volumes.map((v) => ({ file: v.name, volume: v.volume }));
    })({});
  },

  remove_clip: change("Claude : suppression", async (a) => {
    const { id } = clipOf(a.clipId);
    check(a.closeGap === false ? await store().removeClip(id) : await store().rippleDeleteClip(id));
    return "Removed.";
  }),

  split_clip: change("Claude : coupe", async (a) => {
    const clip = clipOf(a.clipId);
    const time = need(num(a.time), "time is missing.");
    const speed = clip.speed ?? 1;
    if (time <= clip.startTime || time >= clip.startTime + clip.duration) throw new Error(`time must fall inside the clip (${round(clip.startTime)} to ${round(clip.startTime + clip.duration)} s).`);
    if (clip.reversed || clip.speedKeyframes?.length) throw new Error("This clip plays backwards or with a changing speed: split it before that, or ask the person.");
    const second = crypto.randomUUID();
    await action("clip/split", { clipId: clip.id, time, newClipId: second });
    if (speed !== 1) {
      // The editor counts timeline seconds as source seconds here: at 2x, half the pictures were lost.
      const source = clip.inPoint + (time - clip.startTime) * speed;
      await action("clip/restoreTiming", { clipId: clip.id, startTime: clip.startTime, duration: time - clip.startTime, inPoint: clip.inPoint, outPoint: source });
      await action("clip/restoreTiming", { clipId: second, startTime: time, duration: clip.startTime + clip.duration - time, inPoint: source, outPoint: clip.outPoint });
    }
    return { first: clip.id, second };
  }),
  add_transition: builtIn("add_transition", "Claude : transition"),
  set_clip_keyframes: builtIn("set_clip_keyframes", "Claude : animation"),

  add_captions: async (a) => {
    if (!store().hasOpenProject) throw new Error("No project is open.");
    const before = layout();
    // Everything heard in the video except music: laid out as on the timeline, then heard in one go,
    // so a sentence cut in two still reads as one and the times are already the timeline's.
    const spoken = tracks()
      .filter((t) => !t.muted && t.role !== "music")
      .flatMap((t) => t.clips)
      .filter((c) => {
        const m = store().getMediaItem(c.mediaId);
        return c.volume > 0 && m && m.type !== "image" && m.metadata.hasAudio !== false;
      });
    if (spoken.length === 0) throw new Error("Nothing on the timeline has sound.");
    const pieces = [];
    for (const c of spoken) pieces.push({ samples: await monoOf(media(c.mediaId)), start: c.startTime, duration: c.duration, from: c.inPoint, speed: c.speed ?? 1 });
    const said = await hear(segmentsOnTimeline(pieces, WHISPER_SAMPLE_RATE), str(a.language) ?? "fr");
    if (said.length === 0) return "No speech heard on the timeline.";
    const style = (typeof a.style === "object" && a.style ? a.style : {}) as Args;
    const look = {
      fontFamily: str(style.font) ?? DEFAULT_FONT,
      fontSize: scaleToFrame(num(style.size) ?? 64),
      color: str(style.color) ?? "#ffffff",
      backgroundColor: style.background === "none" ? "" : (str(style.background) ?? "rgba(0, 0, 0, 0.6)"),
      position: (["top", "center"].includes(String(style.position)) ? style.position : "bottom") as "top" | "center" | "bottom",
    };
    const maxWords = Math.min(12, Math.max(1, Math.round(num(a.maxWords) ?? 3)));
    await ensureFontFamily(look.fontFamily, "bold");
    return change("Claude : sous-titres", async () => {
      checkLayout(before);
      removeCaptions();
      for (const s of said)
        for (const cue of splitCaptionIntoSingleLineCues(s.text, s.start, s.end, maxWords))
          await store().addSubtitle({ id: crypto.randomUUID(), text: cue.text, startTime: cue.startTime, endTime: cue.endTime, style: look }, { captionSource: CAPTION, captionMaxWordsPerLine: maxWords });
      if (num(a.y) !== undefined) moveCaptions(num(a.y)!);
      return { captions: texts().filter(isCaption).sort((x, y) => x.startTime - y.startTime).map(describeText), note: "Read them: correct names, spelling and misheard words with edit_captions." };
    })({});
  },

  edit_captions: change("Claude : sous-titres", async (a) => {
    const changes = (Array.isArray(a.changes) ? a.changes : []) as Args[];
    const remove = (Array.isArray(a.remove) ? a.remove : []).map(String);
    const missing = [...changes.map((c) => String(c.id)), ...remove].filter((id) => !store().getTextClip(id));
    if (missing.length) throw new Error(`Unknown captions: ${missing.join(", ")}. Read get_project.`);
    for (const c of changes) store().updateTextContent(String(c.id), String(c.text));
    for (const id of remove) store().deleteTextClip(id);
    if (num(a.y) !== undefined) moveCaptions(num(a.y)!);
    return `${changes.length} corrected, ${remove.length} removed.`;
  }),

  add_text: async (a) => {
    // Before the change opens: a hand edit made while a font loads must keep its own undo step.
    await ensureFontFamily(str(a.font) ?? DEFAULT_FONT, "bold");
    return change("Claude : texte", async () => {
    const start = Math.max(0, need(num(a.start), "start is missing."));
    const duration = need(num(a.end), "end is missing.") - start;
    if (duration < 0.1) throw new Error("end must come after start.");
    const font = str(a.font) ?? DEFAULT_FONT;
    // A track that only holds texts, free at that time; else a new one on top.
    const free = tracks().find((t) => {
      const own = texts().filter((x) => x.trackId === t.id);
      return !t.locked && !t.hidden && t.role !== "captions" && t.clips.length === 0 && own.length > 0 && own.every((x) => x.startTime + x.duration <= start || x.startTime >= start + duration);
    });
    const host = getLiveEditorHost();
    const { id } = await host.createTextOverlay({
      text: need(str(a.text), "text is missing."), startSec: start, durationSec: duration,
      style: { fontWeight: "bold", ...textStyle({ size: 90, ...a, font }) } as Record<string, unknown>,
      ...(str(a.animation) ? { animation: str(a.animation) } : {}),
      trackId: free?.id ?? (await newTrack("video", 0)),
    });
    store().updateTextTransform(id, { position: { x: num(a.x) ?? 0.5, y: num(a.y) ?? 0.3 } });
    return { id };
    })(a);
  },

  edit_text: async (a) => {
    if (str(a.font)) await ensureFontFamily(str(a.font)!, "bold");
    return change("Claude : texte", async () => {
    const t = need(store().getTextClip(String(a.id)), `No text with id ${String(a.id)}. Read get_project.`);
    if (str(a.text)) store().updateTextContent(t.id, str(a.text)!);
    const style = textStyle(a);
    if (Object.keys(style).length) store().updateTextStyle(t.id, style);
    if (num(a.x) !== undefined || num(a.y) !== undefined) store().updateTextTransform(t.id, { position: { x: num(a.x) ?? t.transform.position.x, y: num(a.y) ?? t.transform.position.y } });
    return "Done.";
    })(a);
  },

  remove_text: change("Claude : texte", async (a) => {
    if (!store().deleteTextClip(String(a.id))) throw new Error(`No text with id ${String(a.id)}. Read get_project.`);
    return "Removed.";
  }),

  undo: () =>
    runExclusive(async () => {
      check(await store().undo());
      syncSpeed();
      return "Last change taken back, whoever made it. Read get_project.";
    }),

  export_video: async (a) => {
    const p = store().getFullProject();
    const ui = useUIStore.getState();
    if (!(p.timeline.duration > 0)) throw new Error("The timeline is empty.");
    if (ui.exportState.isExporting) throw new Error("An export is already running.");
    const name = exportFilename(str(a.filename)?.replace(/\.mp4$/i, "") ?? p.name, "mp4");
    const settings = mobileExportSettings(p.settings.width, p.settings.height, p.settings.frameRate, a.quality === "720p" ? 720 : 1080);
    let file: FileSystemWritableFileStream | undefined;
    try {
      ui.setExportState({ isExporting: true, progress: 0, phase: "Claude exporte la vidéo…" });
      file = await createDownloadWritable(name, "video/mp4", { delivery: "download" });
      const engine = getExportEngine();
      await engine.initialize();
      await ensureProjectFonts(p);
      const run = engine.exportVideo(p, settings, file);
      let step = await run.next();
      while (!step.done) {
        ui.setExportState({ isExporting: true, progress: step.value.progress * 100, phase: "Claude exporte la vidéo…" });
        step = await run.next();
      }
      if (!step.value.success) throw new Error(step.value.error?.message ?? "The export failed.");
      return { file: name, folder: "Downloads", duration: round(p.timeline.duration), size: `${settings.width}x${settings.height}` };
    } catch (e) {
      await file?.abort().catch(() => undefined);
      throw e;
    } finally {
      ui.setExportState({ isExporting: false, progress: 0, phase: "" });
    }
  },
};

/** One call from Claude → what goes back to it. Never throws. */
export async function runTool(name: string, args: Args): Promise<{ content: Content[]; isError?: boolean }> {
  try {
    const out = await need(HANDLERS[name], `Unknown tool ${name}: the studio page is out of date, ask the person to reload it.`)(args);
    if (typeof out === "object" && out !== null && "jpeg" in out) {
      const sheet = out as { jpeg: string; labels: string[] };
      return { content: [{ type: "image", data: sheet.jpeg, mimeType: "image/jpeg" }, { type: "text", text: `Left to right, top to bottom: ${sheet.labels.join(", ")}` }] };
    }
    return { content: [{ type: "text", text: typeof out === "string" ? out : JSON.stringify(out) }] };
  } catch (e) {
    return { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true };
  }
}
