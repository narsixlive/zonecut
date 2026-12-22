import type { MobileEditorIconName } from "./MobileEditorIcon";

// Adapted from OpenReel upstream (components/editor/mobile/mobile-tools.ts, 38c7e26c): the
// studio scope only (no AI, music library, voice-over, recipes, search sheet), French labels.
export type MobileToolId =
  | "add" | "split" | "trimStart" | "trimEnd" | "delete" | "duplicate"
  | "captions" | "media" | "inspector";

export interface MobileTool {
  id: MobileToolId;
  label: string;
  icon: MobileEditorIconName;
  primary?: boolean;
  danger?: boolean;
}

/** Nothing selected: « Couper » still works on the clip under the playhead (CapCut). */
export const MOBILE_MAIN_TOOLS: readonly MobileTool[] = [
  { id: "add", label: "Ajouter", icon: "tmpl" },
  { id: "split", label: "Couper", icon: "split", primary: true },
  { id: "captions", label: "Sous-titres", icon: "captions" },
  { id: "media", label: "Médias", icon: "audio" },
  { id: "inspector", label: "Réglages", icon: "adjust" },
];

export const MOBILE_CLIP_TOOLS: readonly MobileTool[] = [
  { id: "split", label: "Couper", icon: "split", primary: true },
  { id: "trimStart", label: "Début ici", icon: "trim" },
  { id: "trimEnd", label: "Fin ici", icon: "trim" },
  { id: "delete", label: "Supprimer", icon: "del", danger: true },
  { id: "duplicate", label: "Dupliquer", icon: "dup" },
  { id: "captions", label: "Sous-titres", icon: "captions" },
  { id: "inspector", label: "Réglages", icon: "adjust" },
];
