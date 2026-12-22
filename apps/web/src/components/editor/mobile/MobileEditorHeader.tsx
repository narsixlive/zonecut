import { useProjectStore } from "../../../stores/project-store";
import { STUDIO_BACK_LABEL, STUDIO_BACK_URL } from "../../../zonescene/studio-scope";
import { useUIStore } from "../../../stores/ui-store";
import { GraduationCap } from "@/icons/lucide-compat";
import { startTour, TOUR_LABELS } from "../tour";
import { MobileEditorIcon } from "./MobileEditorIcon";

// Adapted from OpenReel upstream (components/editor/mobile/MobileEditorHeader.tsx, 38c7e26c):
// French, no AI button, no project switcher / save status, back link = the host app.
export function MobileEditorHeader({ onExport, onCancel, onDismissError, exportState }: {
  onExport: () => void;
  onCancel: () => void;
  onDismissError: () => void;
  exportState: { isExporting: boolean; progress: number; error: string | null; complete: boolean };
}) {
  const project = useProjectStore((state) => state.project);
  const hasContent = (project.timeline?.duration ?? 0) > 0;
  return (
    <header className="mobile-editor-topbar">
      <a href={STUDIO_BACK_URL} className="mobile-editor-icon-button" aria-label={STUDIO_BACK_LABEL}>
        <MobileEditorIcon name="back" />
      </a>
      <div className="mobile-editor-title">
        <strong>{project.name}</strong>
        <span>{project.settings.width}×{project.settings.height} · {project.settings.frameRate} i/s</span>
      </div>
      {/* A selected clip swaps the tool dock: clear it so the tour finds « Ajouter » and « Médias ». */}
      <button type="button" className="mobile-editor-tutorial"
        onClick={() => { useUIStore.getState().clearSelection(); startTour(); }}>
        <GraduationCap size={20} aria-hidden />
        <span>{TOUR_LABELS.start}</span>
      </button>
      {exportState.isExporting ? (
        <button type="button" className="mobile-editor-export" onClick={onCancel} aria-label="Annuler l’export">
          {Math.round(exportState.progress)} % ✕
        </button>
      ) : exportState.error ? (
        <button type="button" className="mobile-editor-export" data-export-state="error" onClick={onDismissError}
          title={exportState.error}>
          Échec ✕
        </button>
      ) : (
        <button type="button" data-tour="mobile-export" className="mobile-editor-export" onClick={onExport} disabled={!hasContent || exportState.complete}>
          {exportState.complete ? "Enregistré" : "Exporter"}
        </button>
      )}
    </header>
  );
}
