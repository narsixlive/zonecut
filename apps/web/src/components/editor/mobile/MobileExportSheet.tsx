import { useEffect, useState } from "react";
import { checkBrowserExportCapability, type VideoExportSettings } from "@openreel/core";
import { useProjectStore } from "../../../stores/project-store";
import { canStreamDownloadToDisk } from "../../../services/export-runner";
import { MobileSheet } from "./MobileSheet";

// Adapted from OpenReel upstream (components/editor/mobile/MobileExportSheet.tsx, 38c7e26c):
// French, MP4 H.264 + AAC only (what phones encode), 720p / 1080p, saved as a download;
// no queue, no share targets, no advanced dialog, no native-encoder fallback.

/** Keep the project's aspect ratio and round to the even dimensions H.264 needs. */
export function mobileExportResolution(width: number, height: number, shortEdge: number) {
  const scale = Math.min(1, shortEdge / Math.min(width, height));
  return { width: Math.max(2, Math.round((width * scale) / 2) * 2), height: Math.max(2, Math.round((height * scale) / 2) * 2) };
}

export function mobileExportSettings(width: number, height: number, frameRate: number, shortEdge: 720 | 1080): VideoExportSettings {
  return {
    format: "mp4",
    codec: "h264",
    ...mobileExportResolution(width, height, shortEdge),
    frameRate,
    bitrate: shortEdge === 1080 ? 12000 : 6000,
    bitrateMode: "vbr",
    encodeMode: "balanced",
    quality: 85,
    keyframeInterval: Math.max(1, Math.round(frameRate * 2)),
    audioSettings: { format: "aac", sampleRate: 48000, bitDepth: 16, bitrate: 192, channels: 2 },
  };
}

/** Without disk streaming the download is built in memory, capped at 128 MiB: stay under it. */
const MEMORY_EXPORT_MB = 120;

const estimatedMegabytes = (settings: VideoExportSettings, seconds: number) =>
  ((settings.bitrate + settings.audioSettings.bitrate) * seconds) / 8 / 1000;

export function MobileExportSheet({ open, onOpenChange, onExport, hasAudio }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExport: (settings: VideoExportSettings) => void;
  hasAudio: boolean;
}) {
  const project = useProjectStore((state) => state.project);
  const { width, height, frameRate } = project.settings;
  const [shortEdge, setShortEdge] = useState<720 | 1080>(1080);
  const settings = mobileExportSettings(width, height, frameRate, shortEdge);
  const [check, setCheck] = useState<"checking" | "ok" | "unsupported">("checking");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setCheck("checking");
    checkBrowserExportCapability(mobileExportSettings(width, height, frameRate, shortEdge), undefined, hasAudio)
      .then((capability) => { if (active) setCheck(capability.supported ? "ok" : "unsupported"); })
      .catch(() => { if (active) setCheck("ok"); });
    return () => { active = false; };
  }, [open, width, height, frameRate, shortEdge, hasAudio]);

  const seconds = Math.max(0, project.timeline.duration || 0);
  const megabytes = estimatedMegabytes(settings, seconds);
  const [streams] = useState(canStreamDownloadToDisk);
  const tooHeavy = !streams && megabytes > MEMORY_EXPORT_MB;

  // Opening the sheet: preselect 720p when 1080p would not fit in memory.
  useEffect(() => {
    if (open && !streams && estimatedMegabytes(mobileExportSettings(width, height, frameRate, 1080), seconds) > MEMORY_EXPORT_MB) {
      setShortEdge(720);
    }
    // Only on open: the user may still pick 1080p afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <MobileSheet open={open} onOpenChange={onOpenChange} title="Exporter">
      <p className="mobile-sheet-note" style={{ marginTop: 0, marginBottom: 16 }}>
        {Math.floor(seconds / 60)}:{String(Math.floor(seconds % 60)).padStart(2, "0")} · {settings.width}×{settings.height} · MP4 · environ {Math.max(1, Math.round(megabytes))} Mo
      </p>
      <div className="mobile-sheet-field">
        <span>Qualité</span>
        <div className="mobile-segmented" role="group" aria-label="Qualité">
          {([720, 1080] as const).map((value) => (
            <button key={value} type="button" aria-pressed={shortEdge === value} onClick={() => setShortEdge(value)}>
              {value}p
            </button>
          ))}
        </div>
      </div>
      {tooHeavy && (
        <p role="status" className="mobile-sheet-error">
          Vidéo trop lourde pour ce téléphone{shortEdge === 1080 ? " : choisis 720p ou raccourcis la vidéo." : " : raccourcis la vidéo."}
        </p>
      )}
      <button type="button" className="mobile-sheet-primary" disabled={check !== "ok" || seconds <= 0 || tooHeavy}
        onClick={() => onExport(settings)}>
        {check === "checking" ? "Vérification…" : "Enregistrer la vidéo"}
      </button>
      {check === "unsupported" && (
        <p role="alert" className="mobile-sheet-error">
          Ce navigateur ne sait pas encoder cette vidéo{shortEdge === 1080 ? " en 1080p : essaie 720p" : ""}. Sinon, utilise Chrome ou Safari à jour.
        </p>
      )}
      <p className="mobile-sheet-note">
        La vidéo est fabriquée sur ton téléphone puis téléchargée. Garde l’écran allumé et reste sur cette page pendant l’export.
      </p>
    </MobileSheet>
  );
}
