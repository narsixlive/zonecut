import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { measurePauses, segmentsOnTimeline, spokenWords, voiceVolume } from "./sound";
import { HANDLERS } from "./tools";

const RATE = 16_000;
/** Seconds of tone (loud) or background noise (quiet), one after the other. */
const sound = (...parts: [number, number][]) =>
  Float32Array.from(parts.flatMap(([seconds, gain]) => Array.from({ length: Math.round(seconds * RATE) }, (_, i) => gain * Math.sin(i / 3))));

describe("Claude in the studio", () => {
  it("describes to Claude exactly the tools the studio runs", () => {
    const file = JSON.parse(readFileSync(join(__dirname, "../../../public/agent-tools.json"), "utf8")) as { instructions: string; tools: { name: string; inputSchema: { type: string } }[] };
    expect(file.tools.map((t) => t.name).sort()).toEqual(Object.keys(HANDLERS).sort());
    expect(file.tools.every((t) => t.inputSchema.type === "object")).toBe(true);
  });

  it("finds the pauses of a noisy recording without being given a level", () => {
    const { speech } = measurePauses(sound([0.5, 0.004], [1, 0.3], [0.6, 0.004], [1, 0.2], [0.1, 0.004], [0.5, 0.3], [0.5, 0.004]), RATE);
    expect(speech.map((s) => [s.start.toFixed(1), s.end.toFixed(1)])).toEqual([["0.5", "1.5"], ["2.1", "3.7"]]); // a 0.1 s hole is not a pause
  });

  it("raises a quiet voice, lowers a loud one, whatever the pauses", () => {
    expect(voiceVolume([sound([1, 0.1], [3, 0.001])], RATE)).toBeCloseTo(1.93, 1); // -23 dB of voice → -17.3
    expect(voiceVolume([sound([1, 0.8])], RATE)).toBeLessThan(0.3);
    expect(voiceVolume([sound([1, 0.001])], RATE)).toBe(4);
    expect(voiceVolume([new Float32Array(RATE)], RATE)).toBeNull();
  });

  it("keeps the words, drops the noises Whisper describes", () => {
    for (const noise of ["*Bruit de porte*", "[Musique]", "...", "(Bip)", "Sous-titres réalisés par la communauté d'Amara.org"]) expect(spokenWords(noise)).toBe("");
    expect(spokenWords("Et chaque jour, [Musique] une astuce !")).toBe("Et chaque jour, une astuce !");
  });

  it("lays the clips' sound out at their timeline place, speed included", () => {
    const samples = Float32Array.from({ length: 40 }, (_, i) => i);
    const out = segmentsOnTimeline([{ samples, start: 0, duration: 1, from: 2, speed: 1 }, { samples, start: 1, duration: 1, from: 0, speed: 2 }], 10);
    expect([...out]).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 0, 2, 4, 6, 8, 10, 12, 14, 16, 18]);
  });
});
