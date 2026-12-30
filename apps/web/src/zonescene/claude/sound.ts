export interface Span { start: number; end: number }

const WINDOW_S = 0.02;

/** Stretches of sound separated by pauses. Without a threshold it is set from the recording itself. */
export function measurePauses(samples: Float32Array, rate: number, options: { minPause?: number; thresholdDb?: number } = {}): { speech: Span[]; thresholdDb: number } {
  const size = Math.round(rate * WINDOW_S);
  const levels: number[] = [];
  for (let i = 0; i < samples.length; i += size) {
    let sum = 0;
    const end = Math.min(samples.length, i + size);
    for (let j = i; j < end; j++) sum += samples[j]! * samples[j]!;
    levels.push(10 * Math.log10(sum / (end - i) + 1e-10));
  }
  const sorted = [...levels].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? -100;
  // 20 dB under the voice, measured on real phone takes (2026-12-30): lower, a creaking chair or a
  // breath counts as speech. Above the room's noise, but never so high that a steady sound is all pause.
  const thresholdDb = options.thresholdDb ?? Math.max(-75, Math.min(at(0.95) - 6, Math.max(at(0.1) + 6, at(0.95) - 20)));
  const minPause = options.minPause ?? 0.25;
  const speech: Span[] = [];
  levels.forEach((level, i) => {
    if (level < thresholdDb) return;
    const start = i * WINDOW_S, end = Math.min(samples.length / rate, start + WINDOW_S);
    const last = speech[speech.length - 1];
    if (last && start - last.end < minPause) last.end = end;
    else speech.push({ start, end });
  });
  // A click or a breath of a few hundredths is not speech.
  return { speech: speech.filter((s) => s.end - s.start >= 0.06), thresholdDb };
}

export interface Piece { samples: Float32Array; start: number; duration: number; from: number; speed: number }

/** The clips' sound laid out as on the timeline (mono, same rate). */
export function segmentsOnTimeline(pieces: Piece[], rate: number): Float32Array {
  const out = new Float32Array(Math.ceil(Math.max(0, ...pieces.map((p) => p.start + p.duration)) * rate));
  for (const p of pieces) {
    const first = Math.round(p.start * rate);
    const count = Math.min(out.length - first, Math.round(p.duration * rate));
    for (let i = 0; i < count; i++) out[first + i]! += p.samples[Math.floor(p.from * rate + i * p.speed)] ?? 0;
  }
  return out;
}

/** Clip volume that brings a voice to about -15 LUFS, where the networks play it; phone takes come in
 * near -27. Power of the speech alone (pauses left out): for two identical channels, LUFS is about
 * that + 2.3. The export's limiter holds the peaks. 4 = the editor's ceiling. */
export function voiceVolume(parts: Float32Array[], rate: number): number | null {
  let sum = 0, count = 0;
  for (const samples of parts)
    for (const s of measurePauses(samples, rate).speech)
      for (let i = Math.floor(s.start * rate); i < Math.min(samples.length, s.end * rate); i++) { sum += samples[i]! ** 2; count++; }
  if (count === 0 || sum === 0) return null;
  const db = -17.3 - 10 * Math.log10(sum / count);
  return Math.round(Math.min(4, 10 ** (db / 20)) * 100) / 100;
}

/** What was said, without what Whisper adds on noise: « *Bruit de porte* », « [Musique] », « ... », made-up credits. */
export function spokenWords(text: string): string {
  const words = text.replace(/\*[^*]*\*|\[[^\]]*\]|\([^)]*\)|♪/g, " ").replace(/\s+/g, " ").trim();
  if (!/[\p{L}\p{N}]/u.test(words) || /sous-titr(es|age).*(par|amara)|amara\.org|merci d'avoir regard/i.test(words)) return "";
  return words;
}
