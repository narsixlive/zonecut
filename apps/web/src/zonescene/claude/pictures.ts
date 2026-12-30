export interface Picture { label: string; image: ImageBitmap | OffscreenCanvas | HTMLCanvasElement }

const SHEET_MAX = 1568; // Claude shrinks anything larger
const LABEL = 22;

/** Several still pictures on one sheet, the time under each: one image for Claude to read. */
export async function drawSheet(pictures: Picture[], columns?: number): Promise<{ jpeg: string; labels: string[] }> {
  const { width, height } = pictures[0]!.image;
  const cols = columns ?? Math.min(pictures.length, width >= height ? 3 : pictures.length > 8 ? 6 : 4);
  const rows = Math.ceil(pictures.length / cols);
  const scale = Math.min(1, SHEET_MAX / (cols * width), (SHEET_MAX - rows * LABEL) / (rows * height));
  const w = Math.max(1, Math.floor(width * scale)), h = Math.max(1, Math.floor(height * scale));
  const canvas = new OffscreenCanvas(cols * w, rows * (h + LABEL));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = "bold 16px sans-serif";
  pictures.forEach((p, i) => {
    const x = (i % cols) * w, y = Math.floor(i / cols) * (h + LABEL);
    const fit = Math.min(w / p.image.width, h / p.image.height);
    ctx.drawImage(p.image, x + (w - p.image.width * fit) / 2, y + (h - p.image.height * fit) / 2, p.image.width * fit, p.image.height * fit);
    ctx.fillStyle = "#000";
    ctx.fillText(p.label, x + 4, y + h + 17, w - 8);
    if (p.image instanceof ImageBitmap) p.image.close();
  });
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 })).arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { jpeg: btoa(binary), labels: pictures.map((p) => p.label) };
}

export async function decodeFrames(blob: Blob, times: number[]): Promise<Picture[]> {
  const { Input, ALL_FORMATS, BlobSource, CanvasSink } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error("This browser cannot read this video's pictures.");
    const sink = new CanvasSink(track, track.displayWidth > 720 ? { width: 720 } : {});
    const pictures: Picture[] = [];
    let i = 0;
    for await (const frame of sink.canvasesAtTimestamps(times)) {
      const at = times[i++]!;
      if (frame) pictures.push({ label: `${Math.round(at * 100) / 100} s`, image: await createImageBitmap(frame.canvas) });
    }
    if (pictures.length === 0) throw new Error("No picture at these times.");
    return pictures;
  } finally {
    input.dispose();
  }
}
