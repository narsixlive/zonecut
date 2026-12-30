import "./ai-workspace.css";
import React, { useEffect, useState, useRef, useCallback } from "react";
import { ToolcraftText as Text, ToolcraftButton as Button } from "@openreel/ui";

import { Toolbar } from "./Toolbar";
import { EditorActionRail as StudioRail } from "./EditorActionRail";
import { EditorActionRail as FullRail } from "./EditorActionRailFull";
import { AssetsPanel } from "./AssetsPanel";
import { Preview } from "./Preview";
import { InspectorPanel } from "./InspectorPanel";
import { Timeline } from "./Timeline";
import { KeyframeEditorPanel } from "./KeyframeEditorPanel";
import { AudioMixer } from "../audio-mixer";
import { KeyboardShortcutsOverlay } from "./KeyboardShortcutsOverlay";
import { PanelErrorBoundary } from "../ErrorBoundary";
import { SpotlightTour, MoGraphTour } from "./tour";
import { getTimelineItemRanges } from "../../utils/timeline-item-actions";
import { useProjectStore } from "../../stores/project-store";
import { useUIStore } from "../../stores/ui-store";
import { useKeyboardShortcuts } from "../../hooks/useKeyboardShortcuts";
import { useEditorInitialization } from "../../hooks/useEditorInitialization";
import { useCompactEditor, useShortScreen, useSplitEditor } from "../../hooks/useCompactEditor";
import { usePhoneEditor } from "../../hooks/usePhoneEditor";
import { MobilePreviewTransport } from "./mobile/MobilePreviewTransport";
import { MOBILE_ADD_INPUT_ID, MobileEditorTools } from "./mobile/MobileEditorTools";
import { MobileCaptionSheet, captionSourceClipId } from "./mobile/MobileCaptionSheet";
import "./editor-responsive.css";
import "./mobile/mobile-editor.css";

import { STUDIO_AI_CHAT_ENABLED, STUDIO_FULL } from "../../zonescene/studio-scope";

const EditorActionRail = STUDIO_FULL ? FullRail : StudioRail;

const ChatPanel = React.lazy(() =>
  import("./chat/ChatPanel").then((module) => ({ default: module.ChatPanel })),
);

// Timeline area (bottom band) is sized as a vh fraction so the
// top workspace (media | stage | inspector) gets the rest. The grid
// from the mockup is `1fr var(--tl-height)` rows — by default
// timeline is 58vh which leaves the top row with ~38–42vh of stage.
const DEFAULT_TIMELINE_VH = 42;
const MIN_TIMELINE_VH = 22;
const MAX_TIMELINE_VH = 70;
// Compact mode: timeline takes most of the height, leaving a small preview.
const COMPACT_TIMELINE_VH = 80;

const DEFAULT_MEDIA_W = 460;
const MIN_MEDIA_W = 320;
const MAX_MEDIA_W = 640;

const DEFAULT_INSPECTOR_W = 360;
const MIN_INSPECTOR_W = 280;
const MAX_INSPECTOR_W = 560;

const DEFAULT_CHAT_W = 380;
const MIN_CHAT_W = 320;
const MAX_CHAT_W = 560;

const MIN_STAGE_W = 380;
const RESIZE_HANDLE = 10;

type ResizeTarget = "timeline" | "media" | "inspector" | "chat";

const clamp = (value: number, min: number, max: number): number => {
  return Math.min(Math.max(value, min), Math.max(min, max));
};

/**
 * Auto-save initialization hook
 */
const useAutoSave = () => {
  const initializeAutoSave = useProjectStore((state) => state.initializeAutoSave);

  useEffect(() => {
    initializeAutoSave().catch(console.error);
  }, [initializeAutoSave]);
};

/**
 * Main Editor Interface — v2 cinematic layout.
 *
 * Grid (per mockup):
 *
 *   ┌─────────────── topbar ───────────────┐
 *   │                                      │
 *   │  media │   stage   │   inspector     │  ← top row (auto-fit)
 *   │   460  │   1fr     │      360        │
 *   ├──────────────────────────────────────┤
 *   │             timeline                 │  ← `tl-height` (vh)
 *   └──────────────────────────────────────┘
 *
 * Column widths and timeline height are user-resizable via the
 * dividers between panels. Values are persisted to CSS custom
 * properties on the root grid so panels can pick them up.
 */
export const EditorInterface: React.FC = () => {
  const compact = useCompactEditor();
  // Phone (portrait, touch, mobile browser): CapCut layout — preview, transport, timeline, tool dock.
  const phone = usePhoneEditor();
  // Phone held sideways: preview on the left, timeline or panel on the right.
  const short = useShortScreen();
  const sideways = short && phone;
  // Tablet: side panel + preview on top, the timeline always there under them.
  const split = useSplitEditor() && !phone && !short;
  const [captionClipId, setCaptionClipId] = useState<string | null | undefined>(undefined);
  const [compactPanel, setCompactPanel] = useState<"timeline" | "media" | "inspector" | "chat">("timeline");
  const [sidePanel, setSidePanel] = useState<"media" | "inspector" | "chat">("media");
  const shows = (panel: "timeline" | "media" | "inspector" | "chat") =>
    !compact || (split ? panel === "timeline" || panel === sidePanel : panel === compactPanel);
  const [hasOpenedChat, setHasOpenedChat] = useState(false);
  const { initialized, initializing, initError, initStatus, retry } =
    useEditorInitialization();

  const { showShortcutsOverlay, setShowShortcutsOverlay } =
    useKeyboardShortcuts();
  useAutoSave();

  const keyframeEditorOpen = useUIStore((state) => state.keyframeEditorOpen);
  const setKeyframeEditorOpen = useUIStore((state) => state.setKeyframeEditorOpen);
  const selectedItems = useUIStore((state) => state.selectedItems);
  const panels = useUIStore((state) => state.panels);
  const setPanelVisible = useUIStore((state) => state.setPanelVisible);
  const timelineMaximized = useUIStore((state) => state.timelineMaximized);
  const tracks = useProjectStore((state) => state.project.timeline.tracks);
  const emptyProject = useProjectStore((state) => getTimelineItemRanges(state.project).length === 0);
  const updateClipKeyframes = useProjectStore((state) => state.updateClipKeyframes);

  const [selectedKeyframeIds, setSelectedKeyframeIds] = React.useState<string[]>([]);
  const [copiedKeyframes, setCopiedKeyframes] = React.useState<
    import("@openreel/core").Keyframe[]
  >([]);

  const selectedClip = React.useMemo(() => {
    const selectedIds = selectedItems.filter((item) => item.type === "clip").map((item) => item.id);
    if (selectedIds.length === 0) return null;
    const clipId = selectedIds[0];
    for (const track of tracks) {
      const clip = track.clips.find((c) => c.id === clipId);
      if (clip) return clip;
    }
    return null;
  }, [selectedItems, tracks]);

  const handleUpdateKeyframe = React.useCallback(
    (
      keyframeId: string,
      updates: Partial<import("@openreel/core").Keyframe>,
    ) => {
      if (!selectedClip?.keyframes) return;
      const keyframes = selectedClip.keyframes.map((kf) =>
        kf.id === keyframeId ? { ...kf, ...updates } : kf,
      );
      updateClipKeyframes(selectedClip.id, keyframes);
    },
    [selectedClip, updateClipKeyframes],
  );

  const handleDeleteKeyframe = React.useCallback(
    (keyframeId: string) => {
      if (!selectedClip?.keyframes) return;
      const keyframes = selectedClip.keyframes.filter(
        (kf) => kf.id !== keyframeId,
      );
      updateClipKeyframes(selectedClip.id, keyframes);
      setSelectedKeyframeIds((prev) => prev.filter((id) => id !== keyframeId));
    },
    [selectedClip, updateClipKeyframes],
  );

  const handleCopyKeyframes = React.useCallback(
    (keyframeIds: string[]) => {
      if (!selectedClip?.keyframes) return;
      const toCopy = selectedClip.keyframes.filter((kf) =>
        keyframeIds.includes(kf.id),
      );
      setCopiedKeyframes(toCopy);
    },
    [selectedClip],
  );

  const handlePasteKeyframes = React.useCallback(
    (clipId: string, time: number) => {
      const targetClip = tracks
        .flatMap((t) => t.clips)
        .find((c) => c.id === clipId);
      if (!targetClip) return;
      const newKeyframes = copiedKeyframes.map((kf) => ({
        ...kf,
        id: `kf-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        time: kf.time + time,
      }));
      updateClipKeyframes(clipId, [
        ...(targetClip.keyframes || []),
        ...newKeyframes,
      ]);
    },
    [copiedKeyframes, tracks, updateClipKeyframes],
  );

  const handleSelectKeyframe = React.useCallback(
    (keyframeId: string, addToSelection: boolean) => {
      if (addToSelection) {
        setSelectedKeyframeIds((prev) =>
          prev.includes(keyframeId)
            ? prev.filter((id) => id !== keyframeId)
            : [...prev, keyframeId],
        );
      } else {
        setSelectedKeyframeIds([keyframeId]);
      }
    },
    [],
  );

  // ── Layout state (resizable columns and timeline band) ──────────
  const rootRef = useRef<HTMLDivElement>(null);
  const resizeRef = useRef<ResizeTarget | null>(null);
  const [mediaWidth, setMediaWidth] = useState(() => window.innerWidth < 1600 ? MIN_MEDIA_W : DEFAULT_MEDIA_W);
  const [inspectorWidth, setInspectorWidth] = useState(() => window.innerWidth < 1600 ? MIN_INSPECTOR_W : DEFAULT_INSPECTOR_W);
  const [chatWidth, setChatWidth] = useState(DEFAULT_CHAT_W);
  const [timelineVh, setTimelineVh] = useState(DEFAULT_TIMELINE_VH);

  const chatVisible = STUDIO_AI_CHAT_ENABLED && (panels.agentChat?.visible ?? false);
  useEffect(() => {
    if (chatVisible) {
      setHasOpenedChat(true);
      if (compact) { setCompactPanel("chat"); setSidePanel("chat"); }
    }
  }, [chatVisible, compact]);
  // Stable: the tour calls it from an effect, a new function per render would loop.
  const openCompactPanel = useCallback((panel: typeof compactPanel) => {
    setCompactPanel(panel);
    if (panel !== "timeline") setSidePanel(panel);
    setPanelVisible("agentChat", panel === "chat");
    if (panel === "chat") setHasOpenedChat(true);
  }, [setPanelVisible]);
  // Tablet: touching a clip or a text brings its settings beside the preview. On a new selection
  // only: a resize must not take the user's tab. (A media thumbnail is « selected » too, but it is
  // not on the timeline.)
  const seenSelection = useRef(selectedItems);
  useEffect(() => {
    if (seenSelection.current === selectedItems) return;
    seenSelection.current = selectedItems;
    const id = selectedItems[0]?.id;
    if (split && id && getTimelineItemRanges(useProjectStore.getState().project).some((item) => item.id === id)) {
      openCompactPanel("inspector");
    }
  }, [split, selectedItems, openCompactPanel]);

  const mediaRef = useRef(mediaWidth);
  const inspectorRef = useRef(inspectorWidth);
  const chatRef = useRef(chatWidth);
  useEffect(() => {
    mediaRef.current = mediaWidth;
  }, [mediaWidth]);
  useEffect(() => {
    inspectorRef.current = inspectorWidth;
  }, [inspectorWidth]);
  useEffect(() => {
    chatRef.current = chatWidth;
  }, [chatWidth]);

  const beginResize = useCallback(
    (target: ResizeTarget) => (e: React.MouseEvent) => {
      e.preventDefault();
      resizeRef.current = target;
      document.body.style.cursor =
        target === "timeline" ? "row-resize" : "col-resize";
      document.body.style.userSelect = "none";
    },
    [],
  );

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const root = rootRef.current;
      const target = resizeRef.current;
      if (!root || !target) return;
      const rect = root.getBoundingClientRect();
      const chatOpen =
        useUIStore.getState().panels.agentChat?.visible ?? false;
      const chatOffset = chatOpen ? chatRef.current + RESIZE_HANDLE : 0;

      if (target === "media") {
        const maxByStage =
          rect.width - (chatOpen ? 0 : inspectorRef.current) - chatOffset - MIN_STAGE_W;
        setMediaWidth(
          clamp(e.clientX - rect.left, MIN_MEDIA_W, Math.min(MAX_MEDIA_W, maxByStage)),
        );
        return;
      }
      if (target === "inspector") {
        const maxByStage =
          rect.width - mediaRef.current - chatOffset - MIN_STAGE_W;
        setInspectorWidth(
          clamp(
            rect.right - chatOffset - e.clientX,
            MIN_INSPECTOR_W,
            Math.min(MAX_INSPECTOR_W, maxByStage),
          ),
        );
        return;
      }
      if (target === "chat") {
        const maxByStage =
          rect.width -
          mediaRef.current -
          2 * RESIZE_HANDLE -
          MIN_STAGE_W;
        setChatWidth(
          clamp(
            rect.right - e.clientX,
            MIN_CHAT_W,
            Math.min(MAX_CHAT_W, maxByStage),
          ),
        );
        return;
      }
      // timeline: vh based on the distance from bottom of the viewport
      const vh = ((window.innerHeight - e.clientY) / window.innerHeight) * 100;
      setTimelineVh(clamp(vh, MIN_TIMELINE_VH, MAX_TIMELINE_VH));
    };

    const onUp = () => {
      resizeRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  // Reflect resized panel sizes back into CSS variables so child styles
  // (timeline header padding, etc.) can react.
  useEffect(() => {
    const r = rootRef.current;
    if (!r) return;
    const tlVh = timelineMaximized ? COMPACT_TIMELINE_VH : timelineVh;
    r.style.setProperty("--media-w", `${mediaWidth}px`);
    r.style.setProperty("--inspector-w", `${inspectorWidth}px`);
    r.style.setProperty("--chat-w", `${chatWidth}px`);
    r.style.setProperty("--tl-height", `${tlVh}vh`);
  }, [mediaWidth, inspectorWidth, chatWidth, timelineVh, timelineMaximized]);

  if (initializing || !initialized) {
    return (
      <div className="w-full h-full bg-bg flex items-center justify-center">
        <div className="text-center">
          {initError ? (
            <div role="alert" className="max-w-md space-y-4 px-6">
              <Text type="body" weight="bold">The editor couldn't start</Text>
              <Text type="supporting" className="text-status-error text-xs">{initError}</Text>
              <Button label="Try again" onClick={retry} variant="primary" />
            </div>
          ) : (
            <div role="status">
              <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <Text type="supporting" color="primary" className="text-fg-2 text-sm">Initializing editor…</Text>
              <Text type="supporting" color="secondary" className="text-fg-muted text-xs mt-2">{initStatus}</Text>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Render ───────────────────────────────────────────────────────
  // Grid template uses inline CSS for the resizable columns. The CSS
  // variables `--media-w`, `--inspector-w`, `--tl-height` are kept in
  // sync via the effect above so other components can use them too.
  const effectiveTimelineVh = timelineMaximized
    ? COMPACT_TIMELINE_VH
    : timelineVh;
  const phoneArea = compactPanel === "chat" ? "timeline" : compactPanel;
  const gridStyle: React.CSSProperties = sideways
    ? {
        gridTemplateColumns: "minmax(0, 36%) minmax(0, 1fr)",
        gridTemplateRows: "minmax(0, 1fr) 48px",
        gridTemplateAreas: `'stage ${phoneArea}' 'transport ${phoneArea}'`,
      }
    : phone
    ? {
        gridTemplateColumns: "minmax(0, 1fr)",
        // The tool dock leaves with the timeline: a panel gets its room.
        gridTemplateRows: `minmax(90px, ${compactPanel === "timeline" ? "44%" : "34%"}) 52px minmax(0, 1fr)`,
        gridTemplateAreas: `'stage' 'transport' '${phoneArea}'`,
      }
    : split
    ? {
        gridTemplateColumns: "minmax(280px, 40%) minmax(0, 1fr)",
        gridTemplateRows: "48px minmax(0, 1fr) minmax(200px, 38%)",
        gridTemplateAreas: `'tabs stage' '${sidePanel} stage' 'timeline timeline'`,
      }
    : compact
    ? { gridTemplateColumns: "minmax(0, 1fr)", gridTemplateRows: "minmax(220px, 48%) minmax(0, 1fr)", gridTemplateAreas: `'stage' '${compactPanel}'` }
    : chatVisible
    ? {
        gridTemplateColumns: `${mediaWidth}px ${RESIZE_HANDLE}px minmax(0, 1fr) ${RESIZE_HANDLE}px ${chatWidth}px`,
        gridTemplateRows: `1fr ${RESIZE_HANDLE}px ${effectiveTimelineVh}vh`,
        gridTemplateAreas:
          "'media mh stage ch chat' 'th th th th th' 'timeline timeline timeline timeline timeline'",
      }
    : {
        gridTemplateColumns: `${mediaWidth}px ${RESIZE_HANDLE}px 1fr ${RESIZE_HANDLE}px ${inspectorWidth}px`,
        gridTemplateRows: `1fr ${RESIZE_HANDLE}px ${effectiveTimelineVh}vh`,
        gridTemplateAreas:
          "'media mh stage ih inspector' 'th th th th th' 'timeline timeline timeline timeline timeline'",
      };

  const workspaceTabs = (
    <nav aria-label="Espace de travail" className="editor-workspace-tabs" style={split ? { gridArea: "tabs" } : undefined}>
      {([
        ...(split ? [] : [["timeline", "Timeline"]] as const), ["media", "Médias"], ["inspector", "Réglages"],
        ...(STUDIO_AI_CHAT_ENABLED ? [["chat", "IA"]] as const : []),
      ] as const).map(([panel, label]) => (
        <button key={panel} type="button" aria-controls={`editor-panel-${panel}`} aria-pressed={shows(panel)}
          onClick={() => openCompactPanel(panel)} className={shows(panel) ? "text-accent bg-accent/10" : "text-fg-muted"}>
          {label}
        </button>
      ))}
    </nav>
  );

  return (
    <div
      ref={rootRef}
      className={`editor-shell w-full h-full bg-bg text-fg overflow-hidden font-sans select-none relative z-20 flex flex-col ${compact ? "editor-compact" : ""} ${phone ? "editor-phone" : ""} ${split ? "editor-split" : ""}`}
    >
      <Toolbar />
      {phone && compactPanel !== "timeline" && (
        <div className="mobile-clip-heading" style={{ borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
          <button type="button" onClick={() => setCompactPanel("timeline")}>← Timeline</button>
          <span>{compactPanel === "media" ? "Médias" : "Réglages du clip"}</span>
          <span style={{ width: 44, flex: "none" }} />
        </div>
      )}

      <div className="editor-body flex-1 min-h-0 flex">
        <div className="editor-rail" hidden={phone || (!split && !shows("media"))}><EditorActionRail /></div>
        <div
          className={`editor-workspace flex-1 min-w-0 min-h-0 grid gap-0 bg-bg p-2.5 ${chatVisible && !compact ? "ai-workspace-grid" : ""}`}
          style={gridStyle}
        >
        {split && workspaceTabs}
        <div
          id="editor-panel-media"
          hidden={!shows("media")}
          className="editor-panel bg-bg-1 min-w-0 min-h-0 overflow-hidden rounded-xl border border-border shadow-sm"
          style={{ gridArea: "media" }}
        >
          <PanelErrorBoundary name="Media">
            <AssetsPanel />
          </PanelErrorBoundary>
        </div>

        <div
          hidden={compact}
          className="editor-resizer grid place-items-center cursor-col-resize group/h"
          style={{ gridArea: "mh" }}
          onMouseDown={beginResize("media")}
          role="separator"
          aria-label="Resize media panel"
          aria-orientation="vertical"
          aria-valuenow={mediaWidth}
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setMediaWidth((w) => clamp(w + (e.key === "ArrowRight" ? 20 : -20), MIN_MEDIA_W, MAX_MEDIA_W)); } }}
        >
          <span className="h-10 w-1 rounded-full bg-transparent group-hover/h:bg-accent/40 transition-colors" />
        </div>

        <div
          className="editor-stage bg-stage-bg min-w-0 min-h-0 overflow-hidden rounded-xl border border-border shadow-sm"
          style={{ gridArea: "stage" }}
        >
          <PanelErrorBoundary name="Stage">
            <Preview />
          </PanelErrorBoundary>
        </div>

        {phone && <div style={{ gridArea: "transport" }}><MobilePreviewTransport /></div>}

        {!chatVisible && <><div
          hidden={compact}
          className="editor-resizer grid place-items-center cursor-col-resize group/h"
          style={{ gridArea: "ih" }}
          onMouseDown={beginResize("inspector")}
        >
          <span className="h-10 w-1 rounded-full bg-transparent group-hover/h:bg-accent/40 transition-colors" />
        </div>

        <div
          id="editor-panel-inspector"
          hidden={!shows("inspector")}
          className="editor-panel bg-bg-1 min-w-0 min-h-0 overflow-hidden rounded-xl border border-border shadow-sm"
          style={{ gridArea: "inspector" }}
        >
          <PanelErrorBoundary name="Inspector">
            <InspectorPanel />
          </PanelErrorBoundary>
        </div></>}

        {(chatVisible || hasOpenedChat) && (
          <>
            <div
              hidden={compact || !chatVisible}
              className="ai-chat-resizer editor-resizer grid place-items-center cursor-col-resize group/h"
              style={{ gridArea: "ch" }}
              onMouseDown={beginResize("chat")}
              role="separator"
              aria-label="Resize chat panel"
              aria-orientation="vertical"
              aria-valuenow={chatWidth}
              tabIndex={0}
              onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setChatWidth((w) => clamp(w + (e.key === "ArrowLeft" ? 20 : -20), MIN_CHAT_W, MAX_CHAT_W)); } }}
            >
              <span className="h-10 w-1 rounded-full bg-transparent group-hover/h:bg-accent/40 transition-colors" />
            </div>

            <div
              id="editor-panel-chat"
              hidden={!chatVisible || !shows("chat")}
              className="editor-panel bg-bg-1 min-w-0 min-h-0 overflow-hidden rounded-xl border border-border shadow-sm"
              style={{ gridArea: "chat" }}
            >
              <PanelErrorBoundary name="AI Editor">
                <React.Suspense
                  fallback={
                    <div className="grid h-full place-items-center text-xs text-fg-muted">
                      Loading AI Editor…
                    </div>
                  }
                >
                  <ChatPanel
                    onClose={() => { setPanelVisible("agentChat", false); if (compact) { setCompactPanel("timeline"); setSidePanel("media"); } }}
                  />
                </React.Suspense>
              </PanelErrorBoundary>
            </div>
          </>
        )}

        <div
          hidden={compact}
          className="editor-resizer grid place-items-center cursor-row-resize group/h"
          style={{ gridArea: "th" }}
          onMouseDown={beginResize("timeline")}
        >
          <span className="w-10 h-1 rounded-full bg-transparent group-hover/h:bg-accent/40 transition-colors" />
        </div>

        <div
          id="editor-panel-timeline"
          hidden={!shows("timeline")}
          className="editor-panel bg-tl-bg relative min-w-0 min-h-0 overflow-hidden flex flex-col rounded-xl border border-border shadow-sm"
          style={{ gridArea: "timeline" }}
        >
          {panels.audioMixer?.visible && (
            <div className="shrink-0 border-b border-border">
              <PanelErrorBoundary name="Audio Mixer">
                <AudioMixer
                  visible
                  onClose={() => setPanelVisible("audioMixer", false)}
                />
              </PanelErrorBoundary>
            </div>
          )}

          {compact && !phone && !split && selectedItems.length > 0 && (
            <button type="button" onClick={() => openCompactPanel("inspector")} className="shrink-0 text-xs text-accent bg-accent/10">
              Régler le clip sélectionné · coupe, sous-titres, son et effets
            </button>
          )}
          {/* Opens the tool dock's own file input: one import path. */}
          {phone && emptyProject && (
            <button type="button" className="mobile-first-video" onClick={() => document.getElementById(MOBILE_ADD_INPUT_ID)?.click()}>
              <span aria-hidden>+</span>
              Ajoute ta vidéo
            </button>
          )}
          <div className="flex-1 min-h-0 flex">
            <div className="flex-1 min-w-0 min-h-0">
              <PanelErrorBoundary name="Timeline">
                <Timeline />
              </PanelErrorBoundary>
            </div>

            {keyframeEditorOpen && (
              <div className="shrink-0 min-w-0 border-l border-border">
                <PanelErrorBoundary name="Keyframe Editor">
                  <KeyframeEditorPanel
                    clip={selectedClip}
                    onClose={() => setKeyframeEditorOpen(false)}
                    onUpdateKeyframe={handleUpdateKeyframe}
                    onDeleteKeyframe={handleDeleteKeyframe}
                    onCopyKeyframes={handleCopyKeyframes}
                    onPasteKeyframes={handlePasteKeyframes}
                    selectedKeyframeIds={selectedKeyframeIds}
                    onSelectKeyframe={handleSelectKeyframe}
                    copiedKeyframes={copiedKeyframes}
                  />
                </PanelErrorBoundary>
              </div>
            )}
          </div>
        </div>
      </div>
      </div>

      {phone && (
        <>
          <MobileEditorTools hidden={compactPanel !== "timeline"} onPanel={openCompactPanel} onCaptions={() => setCaptionClipId(captionSourceClipId())} />
          <MobileCaptionSheet open={captionClipId !== undefined} clipId={captionClipId ?? null}
            onOpenChange={(open) => { if (!open) setCaptionClipId(undefined); }} />
        </>
      )}
      {compact && !phone && !split && workspaceTabs}

      <KeyboardShortcutsOverlay
        isOpen={showShortcutsOverlay}
        onClose={() => setShowShortcutsOverlay(false)}
      />

      {/* Started by « Tutoriel » only. One-panel layouts let it open the panel it talks about. */}
      <SpotlightTour phone={phone} openPanel={compact ? openCompactPanel : undefined} />
      {/* Its only entry point is the full build's rail menu. */}
      {STUDIO_FULL && !phone && <MoGraphTour />}
    </div>
  );
};

export default EditorInterface;
