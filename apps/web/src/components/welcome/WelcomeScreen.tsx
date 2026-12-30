import { useState, useCallback, useEffect, lazy, Suspense } from "react";
import {
  Clock,
  Layers,
  ArrowRight,
  Smartphone,
  Monitor,
  Square,
  FolderOpen,
} from "@/icons/lucide-compat";
import { ToolcraftSwitchControl } from "@openreel/ui";
import { ToolcraftButton as Button } from "@openreel/ui";
import { ToolcraftClickableCard as ClickableCard } from "@openreel/ui";
import { ToolcraftText as Text } from "@openreel/ui";
import { useProjectStore } from "../../stores/project-store";
import { useUIStore } from "../../stores/ui-store";
import { SOCIAL_MEDIA_PRESETS, type SocialMediaCategory } from "@openreel/core";
import { useRouter } from "../../hooks/use-router";
import { useEditorPreload } from "../../hooks/useEditorPreload";
import { useAnalytics, AnalyticsEvents } from "../../hooks/useAnalytics";
import {
  STUDIO_BACK_LABEL,
  STUDIO_BACK_URL,
  STUDIO_FULL,
  STUDIO_TEMPLATES_ENABLED,
} from "../../zonescene/studio-scope";

const TemplateGallery = lazy(() =>
  import("./TemplateGallery").then((module) => ({ default: module.TemplateGallery })),
);
const RecentProjects = lazy(() =>
  import("./RecentProjects").then((module) => ({ default: module.RecentProjects })),
);

const LoadingView = () => <div role="status" className="p-6 text-center text-text-secondary">Chargement…</div>;

interface FormatOption {
  id: string;
  preset: SocialMediaCategory;
  label: string;
  description: string;
  dimensions: string;
  icon: React.ElementType;
  gradient: string;
}

const FORMAT_OPTIONS: FormatOption[] = [
  {
    id: "vertical",
    preset: "tiktok",
    label: "Verticale",
    description: "Reels, TikTok, Shorts",
    dimensions: "1080 × 1920",
    icon: Smartphone,
    gradient: "from-emerald-500/20 to-teal-500/20",
  },
  {
    id: "horizontal",
    preset: "youtube-video",
    label: "Paysage",
    description: "YouTube",
    dimensions: "1920 × 1080",
    icon: Monitor,
    gradient: "from-blue-500/20 to-cyan-500/20",
  },
  {
    id: "square",
    preset: "instagram-post",
    label: "Carrée",
    description: "Instagram, Facebook",
    dimensions: "1080 × 1080",
    icon: Square,
    gradient: "from-orange-500/20 to-rose-500/20",
  },
];

type ViewMode = "home" | "templates" | "recent";

interface WelcomeScreenProps {
  initialTab?: "templates" | "recent";
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ initialTab }) => {
  const setSkipWelcomeScreen = useUIStore(
    (state) => state.setSkipWelcomeScreen,
  );
  const skipWelcomeScreen = useUIStore((state) => state.skipWelcomeScreen);
  const createNewProject = useProjectStore((state) => state.createNewProject);
  const { navigate } = useRouter();
  const { track } = useAnalytics();

  const [viewMode, setViewMode] = useState<ViewMode>(initialTab ?? "home");
  const [hoveredFormat, setHoveredFormat] = useState<string | null>(null);

  useEditorPreload(true);

  const handleCreateProject = useCallback(
    (option: FormatOption) => {
      const preset = SOCIAL_MEDIA_PRESETS[option.preset];
      createNewProject("Nouveau projet", {
        width: preset.width,
        height: preset.height,
        frameRate: preset.frameRate,
      });
      track(AnalyticsEvents.PROJECT_CREATED, {
        preset: option.preset,
        width: preset.width,
        height: preset.height,
        frameRate: preset.frameRate ?? 30,
        source: "quick_start",
      });
      navigate("editor");
    },
    [createNewProject, navigate, track],
  );

  const handleTemplateApplied = useCallback(() => {
    navigate("editor");
  }, [navigate]);

  const handleProjectSelected = useCallback(() => {
    navigate("editor");
  }, [navigate]);

  useEffect(() => {
    if (skipWelcomeScreen) {
      navigate("editor");
    }
  }, [skipWelcomeScreen, navigate]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (viewMode !== "home") {
          setViewMode("home");
        } else {
          navigate("editor");
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate, viewMode]);

  if (viewMode === "templates") {
    return (
      <div className="fixed inset-0 z-50 bg-background flex flex-col">
        <header className="flex items-center justify-between px-6 py-4 border-b border-border">
          <Button
            label="Retour"
            variant="ghost"
            size="sm"
            icon={<ArrowRight className="rotate-180" size={16} aria-hidden />}
            onClick={() => setViewMode("home")}
          />
          <Text type="label" color="primary" weight="medium" className="text-sm text-text-primary">Modèles</Text>
          <div className="w-16" />
        </header>
        <div className="flex-1 overflow-y-auto p-6">
          <Suspense fallback={<LoadingView />}>
            <TemplateGallery onTemplateApplied={handleTemplateApplied} />
          </Suspense>
        </div>
      </div>
    );
  }

  if (viewMode === "recent") {
    return (
      <div className="fixed inset-0 z-50 bg-background flex flex-col">
        <header className="flex items-center justify-between px-6 py-4 border-b border-border">
          <Button
            label="Retour"
            variant="ghost"
            size="sm"
            icon={<ArrowRight className="rotate-180" size={16} aria-hidden />}
            onClick={() => setViewMode("home")}
          />
          <Text type="label" color="primary" weight="medium" className="text-sm text-text-primary">
            Projets récents
          </Text>
          <div className="w-16" />
        </header>
        <div className="flex-1 overflow-y-auto p-6">
          <Suspense fallback={<LoadingView />}>
            <RecentProjects onProjectSelected={handleProjectSelected} />
          </Suspense>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-background overflow-y-auto [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(76,127,255,0.14),transparent_60%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,rgba(4,5,7,0.6),transparent_50%)]" />

      <a
        href={STUDIO_BACK_URL}
        className="absolute left-6 top-6 z-10 rounded-md px-3 py-1.5 text-xs [@media(pointer:coarse)]:left-3 [@media(pointer:coarse)]:top-3 [@media(pointer:coarse)]:py-3.5 [@media(pointer:coarse)]:text-sm text-text-muted hover:text-text-primary"
      >
        {STUDIO_BACK_LABEL}
      </a>

      <div className="relative min-h-full flex flex-col items-center justify-center px-6 pt-16 [@media(max-height:500px)]:pt-4 [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:h-full [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:pt-0">
        <div className="w-full max-w-3xl">
          <div className="flex flex-col items-center text-center mb-8 sm:mb-12 [@media(max-height:500px)]:mb-4">
            <div className="flex items-center gap-3 mb-6 [@media(max-height:500px)]:hidden">
              <Text type="body" color="primary" weight="semibold" className="text-xl text-text-primary tracking-tight">
                Studio
              </Text>
            </div>

            <Text type="body" color="primary" weight="bold" className="text-4xl sm:text-5xl text-text-primary tracking-tight mb-3">
              De l'idée à l'export.
            </Text>
            <Text type="supporting" color="secondary" className="text-xl text-text-secondary mb-4 sm:mb-8 [@media(max-height:500px)]:hidden">
              Dans ton navigateur.
            </Text>
            <Text type="supporting" color="secondary" className="text-base text-text-muted max-w-md [@media(max-height:500px)]:hidden">
              Choisis un format et lance-toi. Tu peux changer ça à tout moment.
            </Text>
          </div>

          <div className={`grid ${STUDIO_FULL ? "grid-cols-3" : "grid-cols-2"} gap-4 mb-10 [@media(max-height:500px)]:mb-4`}>
            {/* ZoneScene studio: 9:16 and 16:9 (owner, 2026-11-20); square stays full-build only. */}
            {FORMAT_OPTIONS.filter(
              (option) => STUDIO_FULL || option.id === "vertical" || option.id === "horizontal",
            ).map((option) => {
              const Icon = option.icon;
              const isHovered = hoveredFormat === option.id;

              return (
                <ClickableCard
                  key={option.id}
                  label={`Créer un projet ${option.label}`}
                  onClick={() => handleCreateProject(option)}
                  onMouseEnter={() => setHoveredFormat(option.id)}
                  onMouseLeave={() => setHoveredFormat(null)}
                  padding={6}
                  variant="muted"
                  className={`
                    group relative flex flex-col items-center p-6 rounded-2xl
                    bg-background-secondary border border-border
                    hover:border-primary/40 hover:bg-background-tertiary
                    transition-all duration-200
                    ${isHovered ? "scale-[1.02] shadow-lg shadow-primary/5" : ""}
                  `}
                >
                  <div
                    className={`
                    absolute inset-0 rounded-2xl bg-gradient-to-br ${option.gradient}
                    opacity-0 group-hover:opacity-100 transition-opacity duration-300
                  `}
                  />

                  <div className="relative z-10 flex flex-col items-center">
                    <div
                      className={`
                      w-16 h-16 mb-4 rounded-xl flex items-center justify-center
                      bg-background-tertiary group-hover:bg-primary/10
                      transition-colors duration-200
                    `}
                    >
                      <Icon
                        size={28}
                        className="text-text-muted group-hover:text-primary transition-colors"
                      />
                    </div>

                    <Text type="body" color="primary" weight="semibold" className="text-lg text-text-primary mb-1">
                      {option.label}
                    </Text>
                    <Text type="supporting" color="secondary" className="text-sm text-text-muted mb-3">
                      {option.description}
                    </Text>
                    <span className="text-xs font-mono text-text-muted/70 bg-background-tertiary px-2 py-1 rounded">
                      {option.dimensions}
                    </span>
                  </div>

                  <div
                    className={`
                    absolute bottom-4 left-1/2 -translate-x-1/2
                    flex items-center gap-1 text-sm font-medium text-primary
                    opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0
                    transition-all duration-200
                  `}
                  >
                    Commencer
                    <ArrowRight size={14} />
                  </div>
                </ClickableCard>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {STUDIO_TEMPLATES_ENABLED && (
              <Button
                label="Parcourir les modèles"
                variant="secondary"
                icon={<Layers size={16} aria-hidden />}
                onClick={() => setViewMode("templates")}
                className="rounded-xl [@media(pointer:coarse)]:min-h-11"
              />
            )}
            <Button
              label="Projets récents"
              variant="secondary"
              icon={<Clock size={16} aria-hidden />}
              onClick={() => setViewMode("recent")}
              className="rounded-xl [@media(pointer:coarse)]:min-h-11"
            />
            <Button
              label="Ouvrir l'éditeur"
              variant="secondary"
              icon={<FolderOpen size={16} aria-hidden />}
              onClick={() => navigate("editor")}
              className="rounded-xl [@media(pointer:coarse)]:min-h-11"
            />
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:absolute [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:bottom-6 [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:left-1/2 [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:mt-0 [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:-translate-x-1/2 [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:flex-nowrap [@media(min-width:640px)_and_(min-height:700px),(min-width:640px)_and_(pointer:fine)]:pb-0">
          <div className="flex items-center gap-2">
            <ToolcraftSwitchControl
              label="Ignorer au démarrage"
              checked={skipWelcomeScreen}
              onCheckedChange={setSkipWelcomeScreen}
            />
          </div>

          <span className="text-text-muted/30 max-sm:hidden [@media(pointer:coarse)]:hidden">·</span>

          <Text type="supporting" color="secondary" className="text-xs text-text-muted/60 max-sm:hidden whitespace-nowrap [@media(pointer:coarse)]:hidden">
            Appuie sur{" "}
            <kbd className="px-1.5 py-0.5 bg-background-tertiary border border-border rounded text-text-muted font-mono text-[10px]">
              Échap
            </kbd>{" "}
            pour ignorer
          </Text>

          <span className="text-text-muted/30 max-sm:hidden">·</span>

          {/* GDPR: no media leaves the machine, but the legal pages stay one click away. */}
          <a href="/mentions-legales" className="whitespace-nowrap text-xs text-text-muted/60 hover:text-text-primary [@media(pointer:coarse)]:py-3.5">
            Mentions légales
          </a>
          <a href="/confidentialite" className="whitespace-nowrap text-xs text-text-muted/60 hover:text-text-primary [@media(pointer:coarse)]:py-3.5">
            Confidentialité
          </a>
          {/* GPL: /studio/ffmpeg/ serves @ffmpeg/core 0.12.6 (GPL build); its source lives here. */}
          <a
            href="https://github.com/narsixlive/ffmpeg-wasm-source"
            target="_blank"
            rel="noopener noreferrer"
            title="Ce studio utilise FFmpeg (licence GPL) — code source"
            className="whitespace-nowrap text-xs text-text-muted/60 hover:text-text-primary [@media(pointer:coarse)]:py-3.5"
          >
            Licences
          </a>
        </div>
      </div>
    </div>
  );
};

export default WelcomeScreen;
