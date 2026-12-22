export type WhisperModelKey = "accurate" | "fast";

export interface WhisperModelDefinition {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly downloadSize: string;
  readonly description: string;
}

export const WHISPER_MODELS: Record<WhisperModelKey, WhisperModelDefinition> = {
  // ZoneScene ships one model: whisper-small q4 ≈ faster-whisper large-v3 on French speech
  // (docs/ZONESCENE.md). Large V3 Turbo (760 MB, WebGPU) was too heavy for most laptops.
  accurate: {
    id: "onnx-community/whisper-small",
    label: "Whisper Small",
    shortLabel: "Sous-titres automatiques",
    downloadSize: "Environ 300 Mo",
    description: "Sous-titres en local, sur votre ordinateur",
  },
  // Phones: ~4x lighter, so the model and the video fit in a mobile tab's memory.
  fast: {
    id: "onnx-community/whisper-tiny",
    label: "Whisper Tiny",
    shortLabel: "Sous-titres automatiques (léger)",
    downloadSize: "Environ 100 Mo",
    description: "Plus léger, pour téléphone : un peu moins précis",
  },
};

export const DEFAULT_WHISPER_MODEL: WhisperModelKey = "accurate";

/** Phones default to the light model (tab memory); desktops keep the accurate one. */
export function defaultWhisperModel(phone: boolean): WhisperModelKey {
  return phone ? "fast" : DEFAULT_WHISPER_MODEL;
}

/** Where the model files are fetched from (scripts/build-studio.mjs): the host's storage or /studio/models/. */
export const WHISPER_MODELS_BASE_URL =
  import.meta.env.VITE_STUDIO_MODELS_URL || `${import.meta.env.BASE_URL}models/`;

export function isWhisperModelKey(value: unknown): value is WhisperModelKey {
  return value === "accurate" || value === "fast";
}
