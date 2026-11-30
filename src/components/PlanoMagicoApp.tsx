"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AIMessage,
  AISettings,
  CameraMode3D,
  CanvasTool,
  DrawingStyle,
  ExportFormat,
  FloorPlanProject,
  FurnitureKind,
  LightingPreset,
  OpeningType,
  PlanAction,
  ProjectPhoto,
  RenderStyle,
  SelectionTarget,
  StudioGeneration,
  Unit,
  WorkspaceTab,
} from "@/types/plan";
import { createDefaultApartmentProject, PROJECT_TEMPLATES } from "@/lib/templates";
import { computeProjectMetrics, formatArea, formatLength, makeId } from "@/lib/units";
import { applyPlanActions, parseLocalSpanishCommand } from "@/lib/aiCommandEngine";
import {
  generateArchitecturalOBJ,
  generateArchitecturalSVG,
  generateAutoCADDXF,
  openPrintableArchitecturalPDF,
  triggerDataUrlDownload,
  triggerFileDownload,
} from "@/lib/cadExport";
import { useVoiceCommands } from "@/lib/voiceHook";
import { Canvas2DHandle, FloorPlanCanvas2D } from "@/components/FloorPlanCanvas2D";
import { GameEngine3D, GameEngine3DHandle } from "@/components/GameEngine3D";
import { PhotoCameraStudio } from "@/components/PhotoCameraStudio";
import { VisualAIStudio } from "@/components/VisualAIStudio";
import { VideoAIStudio } from "@/components/VideoAIStudio";
import { EngineeringStudio } from "@/components/EngineeringStudio";
import { AICommandSidebar } from "@/components/AICommandSidebar";
import { PropertiesPanel } from "@/components/PropertiesPanel";
import { ExportModal, ProjectsModal, SettingsModal } from "@/components/StudioModals";
import {
  Armchair,
  Box,
  Camera,
  ChevronDown,
  Compass,
  DoorOpen,
  Download,
  Film,
  FolderOpen,
  Hand,
  Layers,
  Mic,
  MousePointer2,
  PanelRight,
  PenLine,
  Redo2,
  Ruler,
  Scaling,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Undo2,
  Wand2,
} from "lucide-react";

const STORAGE_PROJECT_KEY = "planomagico_project_v2";
const STORAGE_SETTINGS_KEY = "planomagico_settings_v2";

const DEFAULT_SETTINGS: AISettings = {
  provider: "auto",
  geminiApiKey: "",
  openaiApiKey: "",
  snapMeters: 0.1,
  showDimensions: true,
  showFurnitureLabels: true,
};

export function PlanoMagicoApp() {
  const [project, setProject] = useState<FloorPlanProject>(() => createDefaultApartmentProject());
  const [history, setHistory] = useState<FloorPlanProject[]>([]);
  const [future, setFuture] = useState<FloorPlanProject[]>([]);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("plan2d");
  const [sidebarTab, setSidebarTab] = useState<"ai" | "props">("ai");
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);

  // 2D CAD state
  const [tool, setTool] = useState<CanvasTool>("select");
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [selectedFurnitureKind, setSelectedFurnitureKind] = useState<FurnitureKind>("sofa");
  const [selectedOpeningType, setSelectedOpeningType] = useState<OpeningType>("door");

  // 3D Game Engine state
  const [cameraMode3D, setCameraMode3D] = useState<CameraMode3D>("orbit");
  const [lighting3D, setLighting3D] = useState<LightingPreset>("manana");
  const [focusRoom3D, setFocusRoom3D] = useState<string | null>(null);

  // Visual AI Studio handoff state
  const [studioMode, setStudioMode] = useState<"photo-to-drawing" | "drawing-to-render">("photo-to-drawing");
  const [studioSourceUrl, setStudioSourceUrl] = useState<string | null>(null);
  const [studioDrawingStyle, setStudioDrawingStyle] = useState<DrawingStyle>("cad_tecnico");
  const [studioRenderStyle, setStudioRenderStyle] = useState<RenderStyle>("moderno_calido");
  const [studioLighting, setStudioLighting] = useState<LightingPreset>("manana");
  const [studioPrompt, setStudioPrompt] = useState<string>("");

  // Settings & Modals
  const [settings, setSettings] = useState<AISettings>(DEFAULT_SETTINGS);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // AI Conversation State
  const [isAIProcessing, setIsAIProcessing] = useState(false);
  const [messages, setMessages] = useState<AIMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        '¡Hola! Soy tu estudio arquitectónico con IA y voz nativa. Puedes tocar el micrófono y hablarme o escribirme lo que quieras cambiar.\n\nPrueba diciendo: "Agrega un estudio de 3.5 por 3 metros", "Empieza el tour 3D" o "Exporta en AutoCAD DXF".',
      timestamp: "2026-01-01T00:00:00.000Z",
    },
  ]);

  const canvas2DRef = useRef<Canvas2DHandle | null>(null);
  const engine3DRef = useRef<GameEngine3DHandle | null>(null);
  const underlayUploadRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  // Hydrate saved project & settings from localStorage
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const savedProj = localStorage.getItem(STORAGE_PROJECT_KEY);
        if (savedProj) {
          const parsed = JSON.parse(savedProj);
          if (parsed && Array.isArray(parsed.rooms)) {
            setProject(parsed);
          }
        }
        const savedSettings = localStorage.getItem(STORAGE_SETTINGS_KEY);
        if (savedSettings) {
          setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(savedSettings) });
        }
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist project
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROJECT_KEY, JSON.stringify(project));
    } catch {
      // ignore quota errors
    }
  }, [project]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  const updateProject = useCallback(
    (updater: (prev: FloorPlanProject) => FloorPlanProject, recordHistory = true) => {
      setProject((prev) => {
        const next = updater(prev);
        if (recordHistory) {
          setHistory((h) => [...h.slice(-29), prev]);
          setFuture([]);
        }
        return { ...next, updatedAt: new Date().toISOString() };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setFuture((f) => [project, ...f.slice(0, 29)]);
      setProject(previous);
      showToast("Cambio deshecho.");
      return h.slice(0, -1);
    });
  }, [project, showToast]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setHistory((h) => [...h.slice(-29), project]);
      setProject(next);
      showToast("Cambio rehecho.");
      return f.slice(1);
    });
  }, [project, showToast]);

  // Export handler (AutoCAD DXF, Vector SVG, 3D OBJ, PDF Sheet, PNG, JSON)
  const handleExport = useCallback(
    (format: ExportFormat) => {
      const safeName = project.name.replace(/[^a-zA-Z0-9_-]+/g, "_") || "PlanoMagico";
      if (format === "dxf") {
        const dxf = generateAutoCADDXF(project);
        triggerFileDownload(`${safeName}.dxf`, dxf, "application/dxf");
        showToast("Plano AutoCAD (.dxf) descargado con capas arquitectónicas.");
      } else if (format === "svg") {
        const svg = generateArchitecturalSVG(project);
        triggerFileDownload(`${safeName}.svg`, svg, "image/svg+xml");
        showToast("Plano vectorial (.svg) descargado.");
      } else if (format === "obj") {
        const obj = generateArchitecturalOBJ(project);
        triggerFileDownload(`${safeName}_3D.obj`, obj, "text/plain");
        showToast("Modelo 3D (.obj) descargado.");
      } else if (format === "pdf") {
        openPrintableArchitecturalPDF(project);
        showToast("Lámina arquitectónica lista para imprimir o guardar como PDF.");
      } else if (format === "png") {
        const snap =
          activeTab === "view3d"
            ? engine3DRef.current?.captureSnapshot()
            : canvas2DRef.current?.capturePng();
        if (snap) {
          triggerDataUrlDownload(`${safeName}.png`, snap);
          showToast("Imagen PNG descargada.");
        } else {
          const svg = generateArchitecturalSVG(project);
          triggerFileDownload(`${safeName}.svg`, svg, "image/svg+xml");
          showToast("Plano exportado en SVG.");
        }
      } else if (format === "json") {
        triggerFileDownload(`${safeName}.json`, JSON.stringify(project, null, 2), "application/json");
        showToast("Proyecto editable (.json) guardado.");
      }
    },
    [activeTab, project, showToast]
  );

  // Execute a Voice or Text AI Command across 2D CAD, 3D Game Engine, Photos, and Exports!
  const handleAICommandRef = useRef<(text: string) => void>(() => {});

  const voice = useVoiceCommands((spokenText) => {
    handleAICommandRef.current(spokenText);
  });

  const handleAICommand = useCallback(
    async (rawText: string) => {
      const prompt = rawText.trim();
      if (!prompt) return;

      const userMsg: AIMessage = {
        id: makeId("msg"),
        role: "user",
        content: prompt,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setSidebarTab("ai");
      setIsAIProcessing(true);

      try {
        let reply = "";
        let actions: PlanAction[] = [];
        let engine: "local" | "gemini" | "openai" = "local";

        // 1. Try cloud LLM if configured in Settings or Vercel env vars
        if (settings.provider !== "local") {
          try {
            const metrics = computeProjectMetrics(project);
            const summary = `Proyecto: ${project.name}, Unidades: ${project.unit}, Área total: ${formatArea(
              metrics.totalAreaM2,
              project.unit
            )}, Espacios: ${project.rooms
              .map((r) => `${r.name} (${r.width}x${r.height}m, piso ${r.floorMaterial})`)
              .join(", ")}`;

            const res = await fetch("/api/ai/command", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                prompt,
                projectSummary: summary,
                provider: settings.provider,
                geminiApiKey: settings.geminiApiKey,
                openaiApiKey: settings.openaiApiKey,
              }),
            });
            if (res.ok) {
              const data = await res.json();
              if (data.mode === "gemini" || data.mode === "openai") {
                reply = data.reply || "Listo, apliqué los cambios.";
                actions = Array.isArray(data.actions) ? data.actions : [];
                engine = data.mode;
              }
            }
          } catch {
            // Fall back cleanly to free local Spanish engine
          }
        }

        // 2. Built-in free Spanish Voice/Text Architectural Command Engine
        if (engine === "local") {
          const parsed = parseLocalSpanishCommand(prompt, project);
          reply = parsed.reply;
          actions = parsed.actions;
        }

        // Apply plan geometry/state mutations
        const summaries: string[] = [];
        const hasUndo = actions.some((a) => a.type === "undo");
        if (hasUndo) {
          handleUndo();
          summaries.push("↶ Deshacer");
        } else {
          const { nextProject, summaries: planSummaries } = applyPlanActions(project, actions);
          summaries.push(...planSummaries);
          if (planSummaries.length > 0) {
            setHistory((h) => [...h.slice(-29), project]);
            setFuture([]);
            setProject(nextProject);
          }
        }

        // Execute UI / 3D Engine / Studio / Export side-effect actions
        for (const a of actions) {
          if (a.type === "set_workspace_tab") {
            setActiveTab(a.tab);
            summaries.push(
              a.tab === "view3d"
                ? "🎮 Motor 3D"
                : a.tab === "studio"
                ? "✨ Estudio AI"
                : a.tab === "video"
                ? "🎥 Mapa y Video AI"
                : a.tab === "engineering"
                ? "⚙️ Ingeniería y Cargas"
                : a.tab === "photos"
                ? "📷 Fotos"
                : "📐 Plano 2D"
            );
          } else if (a.type === "set_3d_mode") {
            setCameraMode3D(a.mode);
            summaries.push(
              a.mode === "tour" ? "🎬 Tour 3D" : a.mode === "walk" ? "🚶 Modo Caminar" : "🧭 Órbita 3D"
            );
          } else if (a.type === "focus_room_3d") {
            setFocusRoom3D(a.targetRoomName);
            summaries.push(`📍 Cámara en ${a.targetRoomName}`);
          } else if (a.type === "set_3d_lighting") {
            setLighting3D(a.lighting);
            summaries.push(`☀️ Luz: ${a.lighting}`);
          } else if (a.type === "export_file") {
            handleExport(a.format);
            summaries.push(`⬇ Exportado .${a.format.toUpperCase()}`);
          } else if (a.type === "trigger_render") {
            const snap = engine3DRef.current?.captureSnapshot() || canvas2DRef.current?.capturePng();
            if (snap) setStudioSourceUrl(snap);
            setStudioMode("drawing-to-render");
            if (a.style) setStudioRenderStyle(a.style);
            if (a.lighting) setStudioLighting(a.lighting);
            if (a.prompt) setStudioPrompt(a.prompt);
            setActiveTab("studio");
            summaries.push("🎨 Listo para Render");
          } else if (a.type === "trigger_photo_to_drawing") {
            setStudioMode("photo-to-drawing");
            if (a.style) setStudioDrawingStyle(a.style);
            setActiveTab("studio");
            summaries.push("✏️ Foto → Dibujo");
          }
        }

        const assistantMsg: AIMessage = {
          id: makeId("msg"),
          role: "assistant",
          content: reply,
          actionsSummary: summaries.length > 0 ? summaries : undefined,
          engine,
          timestamp: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, assistantMsg]);
        voice.speak(reply);
      } finally {
        setIsAIProcessing(false);
      }
    },
    [handleExport, handleUndo, project, settings, voice]
  );

  useEffect(() => {
    handleAICommandRef.current = handleAICommand;
  }, [handleAICommand]);

  // Keyboard shortcuts (Ctrl+Z, Ctrl+Y, Delete selected)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selection && activeTab === "plan2d") {
        e.preventDefault();
        if (selection.kind === "room") {
          updateProject((p) => ({ ...p, rooms: p.rooms.filter((r) => r.id !== selection.id) }));
        } else if (selection.kind === "wall") {
          updateProject((p) => ({ ...p, walls: p.walls.filter((w) => w.id !== selection.id) }));
        } else if (selection.kind === "opening") {
          updateProject((p) => ({ ...p, openings: p.openings.filter((o) => o.id !== selection.id) }));
        } else if (selection.kind === "furniture") {
          updateProject((p) => ({ ...p, furniture: p.furniture.filter((f) => f.id !== selection.id) }));
        }
        setSelection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTab, handleRedo, handleUndo, selection, updateProject]);

  // Upload underlay image onto 2D CAD canvas
  const handleUnderlayFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const aspect = img.height / Math.max(1, img.width);
        const wMeters = 12;
        updateProject((prev) => ({
          ...prev,
          underlay: {
            id: makeId("underlay"),
            name: file.name,
            dataUrl,
            x: 0,
            y: 0,
            widthMeters: wMeters,
            heightMeters: Number((wMeters * aspect).toFixed(2)),
            opacity: 0.55,
            rotation: 0,
            visible: true,
            locked: false,
          },
        }));
        setSelection({ kind: "underlay" });
        setSidebarTab("props");
        setActiveTab("plan2d");
        showToast("Imagen cargada. Usa 'Calibrar' para ajustar la escala real 1:1.");
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const openVoiceAI = () => {
    setSidebarTab("ai");
    setSidebarOpenMobile(true);
    voice.toggleListening();
  };

  const aiEngineLabel =
    settings.provider === "local"
      ? "IA Integrada Gratuita"
      : settings.geminiApiKey
      ? "IA Gemini + Voz"
      : settings.openaiApiKey
      ? "IA OpenAI + Voz"
      : "IA Gratuita + Voz Nativa";

  // CAD tools with AI-Native badges
  const cadTools: Array<{ id: CanvasTool; label: string; icon: React.ReactNode; aiCapable?: boolean }> = [
    { id: "select", label: "Mover", icon: <MousePointer2 size={18} /> },
    { id: "pan", label: "Mano", icon: <Hand size={18} /> },
    { id: "room", label: "Cuarto", icon: <Square size={18} />, aiCapable: true },
    { id: "wall", label: "Muro", icon: <PenLine size={18} />, aiCapable: true },
    { id: "door", label: "Puerta", icon: <DoorOpen size={18} />, aiCapable: true },
    { id: "window", label: "Ventana", icon: <Layers size={18} />, aiCapable: true },
    { id: "furniture", label: "Muebles", icon: <Armchair size={18} />, aiCapable: true },
    { id: "measure", label: "Medir", icon: <Ruler size={18} /> },
    { id: "calibrate", label: "Escala", icon: <Scaling size={18} /> },
  ];

  return (
    <div className="app-shell">
      <input
        ref={underlayUploadRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={handleUnderlayFile}
      />

      {/* TOP ARCHITECTURAL HEADER */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <div className="brand-mark" title="PlanoMágico AI-Native CAD & 3D">
              <Compass size={19} />
            </div>
            <div className="brand-text">
              <h1 className="brand-title">PlanoMágico</h1>
              <span className="brand-sub">CAD · 3D · Voz IA</span>
            </div>
          </div>

          <button
            type="button"
            className="project-btn"
            onClick={() => setShowProjectsModal(true)}
            title="Cambiar proyecto o abrir plantilla"
          >
            <FolderOpen size={15} style={{ flexShrink: 0, color: "var(--accent-primary)" }} />
            <span className="project-name-truncate">{project.name}</span>
            <ChevronDown size={14} style={{ flexShrink: 0, color: "var(--ink-muted)" }} />
          </button>
        </div>

        <nav className="topbar-center" aria-label="Modos de trabajo">
          <div className="mode-tabs">
            <button
              type="button"
              className={`mode-tab ${activeTab === "plan2d" ? "active" : ""}`}
              onClick={() => setActiveTab("plan2d")}
            >
              <Ruler size={15} />
              <span>Plano CAD 2D</span>
            </button>
            <button
              type="button"
              className={`mode-tab ${activeTab === "view3d" ? "active" : ""}`}
              onClick={() => setActiveTab("view3d")}
            >
              <Box size={15} />
              <span>Motor 3D & Tour</span>
            </button>
            <button
              type="button"
              className={`mode-tab ${activeTab === "photos" ? "active" : ""}`}
              onClick={() => setActiveTab("photos")}
            >
              <Camera size={15} />
              <span>Fotos y Cámara</span>
            </button>
            <button
              type="button"
              className={`mode-tab ${activeTab === "studio" ? "active" : ""}`}
              onClick={() => setActiveTab("studio")}
            >
              <Wand2 size={15} />
              <span>Estudio AI</span>
            </button>
            <button
              type="button"
              className={`mode-tab ${activeTab === "video" ? "active" : ""}`}
              onClick={() => setActiveTab("video")}
            >
              <Film size={15} />
              <span>Mapa y Video AI</span>
            </button>
            <button
              type="button"
              className={`mode-tab ${activeTab === "engineering" ? "active" : ""}`}
              onClick={() => setActiveTab("engineering")}
            >
              <ShieldCheck size={15} />
              <span>Ingeniería</span>
            </button>
          </div>
        </nav>

        <div className="topbar-right">
          <div className="unit-switch" title="Cambiar unidades de medición">
            {(["m", "cm", "ft"] as Unit[]).map((u) => (
              <button
                key={u}
                type="button"
                className={`unit-pill ${project.unit === u ? "active" : ""}`}
                onClick={() => updateProject((p) => ({ ...p, unit: u }), false)}
              >
                {u}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-icon"
            disabled={history.length === 0}
            onClick={handleUndo}
            title="Deshacer (Ctrl+Z)"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="btn btn-icon"
            disabled={future.length === 0}
            onClick={handleRedo}
            title="Rehacer (Ctrl+Y)"
          >
            <Redo2 size={16} />
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowExportModal(true)}
            title="Exportar en AutoCAD DXF, SVG, 3D OBJ, PDF y PNG"
          >
            <Download size={15} />
            <span>Exportar CAD</span>
          </button>

          <button
            type="button"
            className="btn btn-icon"
            onClick={() => setShowSettingsModal(true)}
            title="Configuración de CAD, Voz e IA"
          >
            <Settings size={16} />
          </button>

          <button
            type="button"
            className="btn btn-icon"
            onClick={() => setSidebarOpenMobile((o) => !o)}
            title="Mostrar/ocultar panel lateral"
          >
            <PanelRight size={16} />
          </button>
        </div>
      </header>

      {/* MAIN STUDIO WORKSPACE */}
      <div className="workspace-body">
        {/* Left CAD & AI-Native Tool Rail (visible in 2D CAD view) */}
        {activeTab === "plan2d" && (
          <aside className="tool-rail" aria-label="Herramientas de dibujo arquitectónico">
            {/* AI-Native + Voice Master Trigger Button right on the tool rail */}
            <button
              type="button"
              className={`tool-btn ${voice.isListening ? "active" : ""}`}
              style={{
                background: voice.isListening ? "var(--accent-warm)" : "var(--accent-primary)",
                color: "#FFFFFF",
                borderColor: "transparent",
              }}
              onClick={openVoiceAI}
              title="Hablar o escribir instrucción a la IA para dibujar automáticamente"
            >
              {voice.isListening ? <Mic size={18} /> : <Sparkles size={18} />}
              <span>{voice.isListening ? "Voz..." : "IA Voz"}</span>
            </button>

            <div className="rail-divider" />

            {cadTools.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`tool-btn ${tool === item.id ? "active" : ""}`}
                onClick={() => setTool(item.id)}
                title={`${item.label}${item.aiCapable ? " (también controlable por voz IA)" : ""}`}
                style={{ position: "relative" }}
              >
                {item.aiCapable && (
                  <span
                    style={{
                      position: "absolute",
                      top: 3,
                      right: 4,
                      fontSize: 8.5,
                      fontWeight: 700,
                      color: "var(--accent-primary)",
                      opacity: 0.78,
                    }}
                    title="Compatible con comandos de IA"
                  >
                    ✦
                  </span>
                )}
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </aside>
        )}

        {/* Center Expansive Stage */}
        <main className="stage">
          {activeTab === "plan2d" && (
            <FloorPlanCanvas2D
              ref={canvas2DRef}
              project={project}
              tool={tool}
              setTool={setTool}
              selection={selection}
              setSelection={(sel) => {
                setSelection(sel);
                if (sel) setSidebarTab("props");
              }}
              snapMeters={settings.snapMeters}
              showDimensions={settings.showDimensions}
              showFurnitureLabels={settings.showFurnitureLabels}
              selectedFurnitureKind={selectedFurnitureKind}
              setSelectedFurnitureKind={setSelectedFurnitureKind}
              selectedOpeningType={selectedOpeningType}
              setSelectedOpeningType={setSelectedOpeningType}
              onUpdateProject={updateProject}
              onOpenVoiceAI={openVoiceAI}
              isVoiceListening={voice.isListening}
              onUploadUnderlay={() => underlayUploadRef.current?.click()}
              onToast={showToast}
            />
          )}

          {activeTab === "view3d" && (
            <GameEngine3D
              ref={engine3DRef}
              project={project}
              cameraMode={cameraMode3D}
              setCameraMode={setCameraMode3D}
              lighting={lighting3D}
              setLighting={setLighting3D}
              focusRoomName={focusRoom3D}
              onSendSnapshotToRender={(dataUrl) => {
                setStudioSourceUrl(dataUrl);
                setStudioMode("drawing-to-render");
                setStudioLighting(lighting3D);
                setActiveTab("studio");
                showToast("Vista 3D capturada y enviada al Estudio de Render AI.");
              }}
              onExportOBJ={() => handleExport("obj")}
              onOpenVoiceAI={openVoiceAI}
              isVoiceListening={voice.isListening}
            />
          )}

          {activeTab === "photos" && (
            <PhotoCameraStudio
              project={project}
              onUpdateProject={(fn) => updateProject(fn)}
              onUsePhotoAsUnderlay={(photo: ProjectPhoto) => {
                updateProject((prev) => ({
                  ...prev,
                  underlay: {
                    id: makeId("underlay"),
                    name: photo.title,
                    dataUrl: photo.dataUrl,
                    x: 0,
                    y: 0,
                    widthMeters: 10,
                    heightMeters: 7.5,
                    opacity: 0.55,
                    rotation: 0,
                    visible: true,
                    locked: false,
                  },
                }));
                setSelection({ kind: "underlay" });
                setTool("calibrate");
                setActiveTab("plan2d");
                showToast("Foto cargada como plantilla. Traza una medida real para calibrar 1:1.");
              }}
              onSendPhotoToDrawingAI={(dataUrl) => {
                setStudioSourceUrl(dataUrl);
                setStudioMode("photo-to-drawing");
                setActiveTab("studio");
                showToast("Foto lista en el Estudio AI para convertir a dibujo arquitectónico.");
              }}
              onToast={showToast}
            />
          )}

          {activeTab === "studio" && (
            <VisualAIStudio
              key={`${studioMode}-${studioSourceUrl ? studioSourceUrl.slice(0, 40) : "none"}-${studioDrawingStyle}-${studioRenderStyle}-${studioLighting}-${studioPrompt}`}
              project={project}
              aiSettings={settings}
              initialMode={studioMode}
              initialSourceUrl={studioSourceUrl}
              initialDrawingStyle={studioDrawingStyle}
              initialRenderStyle={studioRenderStyle}
              initialLighting={studioLighting}
              initialPrompt={studioPrompt}
              onCaptureCurrentPlan2D={() => canvas2DRef.current?.capturePng() || null}
              onCaptureCurrent3D={() => engine3DRef.current?.captureSnapshot() || null}
              onImportExtractedWalls={(walls, underlayUrl) => {
                updateProject((prev) => ({
                  ...prev,
                  walls: [...prev.walls, ...walls],
                  underlay: {
                    id: makeId("underlay"),
                    name: "Plano extraído con IA",
                    dataUrl: underlayUrl,
                    x: 0,
                    y: 0,
                    widthMeters: 10,
                    heightMeters: 7.5,
                    opacity: 0.35,
                    rotation: 0,
                    visible: true,
                    locked: true,
                  },
                }));
                setActiveTab("plan2d");
                showToast(
                  `Se extrajeron ${walls.length} muros editables al Plano 2D junto con la referencia.`
                );
              }}
              onSaveGeneration={(gen: StudioGeneration) =>
                updateProject((prev) => ({ ...prev, generations: [gen, ...prev.generations.slice(0, 14)] }), false)
              }
              onOpenVoiceAI={openVoiceAI}
              onToast={showToast}
            />
          )}

          {activeTab === "video" && (
            <VideoAIStudio
              project={project}
              aiSettings={settings}
              onApplyUnifiedMap={(res, mode) => {
                updateProject((prev) => {
                  if (mode === "materials_only") {
                    const updatedRooms = prev.rooms.map((room, idx) => {
                      const match =
                        res.rooms.find(
                          (mr) =>
                            mr.name.toLowerCase().includes(room.name.toLowerCase().split(" ")[0]) ||
                            room.name.toLowerCase().includes(mr.name.toLowerCase().split(" ")[0])
                        ) || res.rooms[idx % res.rooms.length];
                      if (!match) return room;
                      return {
                        ...room,
                        floorMaterial: match.floorMaterial,
                        floorTint: match.floorTint,
                        wallColor: match.wallColor,
                        wallFinish: match.wallFinish,
                        ceilingColor: match.ceilingColor,
                        ceilingFinish: match.ceilingFinish,
                        trimColor: match.trimColor,
                        trimMaterial: match.trimMaterial,
                        accentColor: match.accentColor,
                        materialAnalysis: match.materialAnalysis,
                      };
                    });
                    return {
                      ...prev,
                      rooms: updatedRooms,
                      photos: [...res.photos, ...prev.photos],
                    };
                  }
                  if (mode === "replace") {
                    return {
                      ...prev,
                      name: "Mapa desde Fotos y Video",
                      rooms: res.rooms,
                      walls: [],
                      openings: res.openings,
                      furniture: res.furniture,
                      measurements: [],
                      photos: [...res.photos, ...prev.photos],
                    };
                  }
                  const offsetY =
                    prev.rooms.length > 0
                      ? Math.max(...prev.rooms.map((r) => r.y + r.height)) + 0.5
                      : 0;
                  return {
                    ...prev,
                    rooms: [
                      ...prev.rooms,
                      ...res.rooms.map((r) => ({ ...r, y: Number((r.y + offsetY).toFixed(2)) })),
                    ],
                    openings: [
                      ...prev.openings,
                      ...res.openings.map((o) => ({ ...o, y: Number((o.y + offsetY).toFixed(2)) })),
                    ],
                    furniture: [
                      ...prev.furniture,
                      ...res.furniture.map((f) => ({ ...f, y: Number((f.y + offsetY).toFixed(2)) })),
                    ],
                    photos: [...res.photos, ...prev.photos],
                  };
                });
                setActiveTab(mode === "materials_only" ? "view3d" : "plan2d");
                showToast(
                  mode === "materials_only"
                    ? "Acabados reales aplicados a cada espacio del plano (míralos en el Motor 3D)."
                    : `Mapa y acabados cargados (${res.rooms.length} espacios listos en 2D y 3D).`
                );
              }}
              onOpenVoiceAI={openVoiceAI}
              onToast={showToast}
            />
          )}

          {activeTab === "engineering" && (
            <EngineeringStudio
              project={project}
              onOpenVoiceAI={openVoiceAI}
              onToast={showToast}
            />
          )}
        </main>

        {/* Right Contextual Sidebar: AI Voice Copilot & CAD Properties */}
        <aside className={`right-sidebar ${sidebarOpenMobile ? "" : "collapsed-mobile"}`}>
          <div className="sidebar-tabs">
            <button
              type="button"
              className={`sidebar-tab ${sidebarTab === "ai" ? "active" : ""}`}
              onClick={() => setSidebarTab("ai")}
            >
              <Sparkles size={14} />
              Asistente IA y Voz
            </button>
            <button
              type="button"
              className={`sidebar-tab ${sidebarTab === "props" ? "active" : ""}`}
              onClick={() => setSidebarTab("props")}
            >
              <SlidersHorizontal size={14} />
              Medidas y Prop.
            </button>
          </div>

          <div className="sidebar-content">
            {sidebarTab === "ai" ? (
              <AICommandSidebar
                messages={messages}
                isProcessing={isAIProcessing}
                isListening={voice.isListening}
                voiceSupported={voice.supported}
                interimTranscript={voice.interimTranscript}
                voiceError={voice.voiceError}
                speakReplies={voice.speakReplies}
                setSpeakReplies={voice.setSpeakReplies}
                aiEngineLabel={aiEngineLabel}
                canUndo={history.length > 0}
                onUndo={handleUndo}
                onSendCommand={handleAICommand}
                onToggleVoice={voice.toggleListening}
              />
            ) : (
              <PropertiesPanel
                project={project}
                selection={selection}
                setSelection={setSelection}
                onUpdateProject={(fn) => updateProject(fn)}
                onStartCalibrate={() => {
                  setActiveTab("plan2d");
                  setTool("calibrate");
                  showToast("Traza una línea sobre una medida conocida de tu imagen.");
                }}
              />
            )}
          </div>
        </aside>
      </div>

      {/* Modals */}
      {showProjectsModal && (
        <ProjectsModal
          project={project}
          onClose={() => setShowProjectsModal(false)}
          onRenameProject={(name) => updateProject((p) => ({ ...p, name }), false)}
          onLoadTemplate={(templateId) => {
            const tpl = PROJECT_TEMPLATES.find((t) => t.id === templateId) || PROJECT_TEMPLATES[0];
            setHistory((h) => [...h.slice(-29), project]);
            setProject(tpl.create());
            setSelection(null);
            showToast(`Plantilla "${tpl.name}" cargada.`);
          }}
          onImportJson={(imported) => {
            setHistory((h) => [...h.slice(-29), project]);
            setProject(imported);
            setSelection(null);
            showToast(`Proyecto "${imported.name}" importado con ${formatLength(computeProjectMetrics(imported).totalPerimeterM, imported.unit)} de perímetro.`);
          }}
        />
      )}

      {showExportModal && (
        <ExportModal onClose={() => setShowExportModal(false)} onExport={handleExport} />
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
