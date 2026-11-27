"use client";

import React, { useRef, useState } from "react";
import {
  AISettings,
  DrawingStyle,
  FloorPlanProject,
  LightingPreset,
  RenderStyle,
  StudioGeneration,
} from "@/types/plan";
import { DRAWING_STYLES, RENDER_STYLES } from "@/lib/templates";
import {
  extractWallsFromFloorplanImage,
  photoToArchitecturalDrawing,
  stylizeToArchitecturalRender,
} from "@/lib/imageStudio";
import { makeId } from "@/lib/units";
import { assetUrl } from "@/lib/assets";
import {
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  PenTool,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";

interface VisualAIStudioProps {
  project: FloorPlanProject;
  aiSettings: AISettings;
  initialMode?: "photo-to-drawing" | "drawing-to-render";
  initialSourceUrl?: string | null;
  initialDrawingStyle?: DrawingStyle;
  initialRenderStyle?: RenderStyle;
  initialLighting?: LightingPreset;
  initialPrompt?: string;
  onCaptureCurrentPlan2D: () => string | null;
  onCaptureCurrent3D: () => string | null;
  onImportExtractedWalls: (walls: FloorPlanProject["walls"], underlayUrl: string) => void;
  onSaveGeneration: (gen: StudioGeneration) => void;
  onOpenVoiceAI: () => void;
  onToast: (msg: string) => void;
}

export function VisualAIStudio({
  project,
  aiSettings,
  initialMode = "photo-to-drawing",
  initialSourceUrl,
  initialDrawingStyle = "cad_tecnico",
  initialRenderStyle = "moderno_calido",
  initialLighting = "manana",
  initialPrompt = "",
  onCaptureCurrentPlan2D,
  onCaptureCurrent3D,
  onImportExtractedWalls,
  onSaveGeneration,
  onOpenVoiceAI,
  onToast,
}: VisualAIStudioProps) {
  const [mode, setMode] = useState<"photo-to-drawing" | "drawing-to-render">(initialMode);
  const [sourceUrl, setSourceUrl] = useState<string>(
    initialSourceUrl || project.photos[0]?.dataUrl || assetUrl("/samples/living-room.jpg")
  );
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [drawingStyle, setDrawingStyle] = useState<DrawingStyle>(initialDrawingStyle);
  const [renderStyle, setRenderStyle] = useState<RenderStyle>(initialRenderStyle);
  const [lighting, setLighting] = useState<LightingPreset>(initialLighting);
  const [prompt, setPrompt] = useState<string>(initialPrompt);
  const [detailLevel, setDetailLevel] = useState<number>(1.2);
  const [busy, setBusy] = useState(false);
  const [engineUsed, setEngineUsed] = useState<"local" | "gemini" | "openai">("local");
  const [splitPct, setSplitPct] = useState<number>(52);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSourceUrl(String(reader.result || ""));
      setResultUrl(null);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const runTransform = async () => {
    setBusy(true);
    try {
      let outUrl: string | null = null;
      let engine: "local" | "gemini" | "openai" = "local";

      // Convert relative URL (/samples/...) to dataUrl if cloud AI is enabled
      let cloudSource = sourceUrl;
      if (aiSettings.provider !== "local" && sourceUrl.startsWith("/")) {
        const resImg = await fetch(sourceUrl);
        const blob = await resImg.blob();
        cloudSource = await new Promise<string>((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ""));
          fr.readAsDataURL(blob);
        });
      }

      // 1. Try Vercel AI cloud route if API key is configured
      if (aiSettings.provider !== "local") {
        try {
          const res = await fetch("/api/ai/transform", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode,
              sourceDataUrl: cloudSource,
              style: mode === "photo-to-drawing" ? drawingStyle : renderStyle,
              lighting,
              prompt,
              provider: aiSettings.provider,
              geminiApiKey: aiSettings.geminiApiKey,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.resultDataUrl) {
              outUrl = data.resultDataUrl;
              engine = data.mode === "gemini" ? "gemini" : "openai";
            }
          }
        } catch {
          // Graceful fallback to built-in free local engine
        }
      }

      // 2. Built-in 100% Free Architectural CV & Render Studio fallback
      if (!outUrl) {
        if (mode === "photo-to-drawing") {
          outUrl = await photoToArchitecturalDrawing(sourceUrl, drawingStyle, {
            detail: detailLevel,
            projectTitle: project.name.toUpperCase().slice(0, 22),
          });
        } else {
          outUrl = await stylizeToArchitecturalRender(sourceUrl || null, project, renderStyle, lighting);
        }
        engine = "local";
      }

      setResultUrl(outUrl);
      setEngineUsed(engine);
      onSaveGeneration({
        id: makeId("gen"),
        mode,
        sourceDataUrl: sourceUrl,
        resultDataUrl: outUrl,
        style: mode === "photo-to-drawing" ? drawingStyle : renderStyle,
        lighting: mode === "drawing-to-render" ? lighting : undefined,
        prompt,
        engine,
        createdAt: new Date().toISOString(),
      });
      onToast(
        mode === "photo-to-drawing"
          ? "Dibujo arquitectónico generado con éxito."
          : "Render arquitectónico generado con éxito."
      );
    } catch {
      onToast("No se pudo procesar la imagen. Intenta con otro archivo.");
    } finally {
      setBusy(false);
    }
  };

  const handleExtractWalls = async () => {
    setBusy(true);
    try {
      const walls = await extractWallsFromFloorplanImage(sourceUrl, 10);
      if (walls.length === 0) {
        onToast("No se detectaron muros definidos; la imagen se cargará como plantilla para calcar.");
      }
      onImportExtractedWalls(walls, sourceUrl);
    } finally {
      setBusy(false);
    }
  };

  const downloadResult = () => {
    if (!resultUrl) return;
    const a = document.createElement("a");
    a.href = resultUrl;
    a.download =
      mode === "photo-to-drawing"
        ? `PlanoMagico_Dibujo_${drawingStyle}.png`
        : `PlanoMagico_Render_${renderStyle}.png`;
    a.click();
  };

  const sampleButtons = [
    { label: "Planta Baja (MagicPlan)", url: assetUrl("/samples/planta-baja-mama.jpg") },
    { label: "Foto Sala Ejemplo", url: assetUrl("/samples/living-room.jpg") },
    { label: "Foto Recámara Ejemplo", url: assetUrl("/samples/bedroom.jpg") },
    { label: "Boceto Cocina CAD", url: assetUrl("/samples/kitchen-sketch.jpg") },
  ];

  return (
    <div className="scroll-workspace">
      <div className="studio-container">
        <div className="section-header">
          <div>
            <h2 className="section-heading">Estudio AI Visual — Foto ↔ Dibujo ↔ Render</h2>
            <p className="section-desc">
              Convierte fotografías reales en dibujos arquitectónicos CAD, extrae muros editables, o transforma tus planos y bocetos en renders ambientados.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <div className="mode-tabs">
              <button
                type="button"
                className={`mode-tab ${mode === "photo-to-drawing" ? "active" : ""}`}
                onClick={() => {
                  setMode("photo-to-drawing");
                  setResultUrl(null);
                }}
              >
                <PenTool size={14} />
                Foto → Dibujo
              </button>
              <button
                type="button"
                className={`mode-tab ${mode === "drawing-to-render" ? "active" : ""}`}
                onClick={() => {
                  setMode("drawing-to-render");
                  setResultUrl(null);
                }}
              >
                <Wand2 size={14} />
                Dibujo / Plano → Render
              </button>
            </div>
            <button type="button" className="btn btn-primary" onClick={onOpenVoiceAI}>
              <Sparkles size={14} />
              <Mic size={14} />
              Pedir por Voz
            </button>
          </div>
        </div>

        <div className="studio-grid">
          {/* Controls Column */}
          <div className="panel-card">
            <h3 className="panel-card-title">
              <ImageIcon size={16} />
              1. Imagen de Entrada
            </h3>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: "none" }}
              onChange={handleUpload}
            />

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <button
                type="button"
                className="btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                Subir Foto o Boceto desde Dispositivo
              </button>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => {
                    const snap = onCaptureCurrentPlan2D();
                    if (snap) {
                      setSourceUrl(snap);
                      setResultUrl(null);
                      setMode("drawing-to-render");
                      onToast("Plano 2D actual capturado como entrada.");
                    } else {
                      onToast("Abre la pestaña Plano 2D primero o usa un ejemplo.");
                    }
                  }}
                >
                  Usar Plano 2D
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-soft"
                  onClick={() => {
                    const snap = onCaptureCurrent3D();
                    if (snap) {
                      setSourceUrl(snap);
                      setResultUrl(null);
                      setMode("drawing-to-render");
                      onToast("Vista del Motor 3D capturada como entrada.");
                    } else {
                      onToast("Abre el Motor 3D y presiona 'Renderizar Vista'.");
                    }
                  }}
                >
                  Usar Motor 3D
                </button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-muted)", marginBottom: 6 }}>
                EJEMPLOS LISTOS PARA PROBAR
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                {sampleButtons.map((s) => (
                  <button
                    key={s.url}
                    type="button"
                    className="ai-chip"
                    onClick={() => {
                      setSourceUrl(s.url);
                      setResultUrl(null);
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <h3 className="panel-card-title" style={{ marginTop: 4 }}>
              <Sparkles size={16} />
              2. Estilo y Acabados
            </h3>

            {mode === "photo-to-drawing" ? (
              <>
                <div className="style-option-list">
                  {(Object.keys(DRAWING_STYLES) as DrawingStyle[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={`style-option ${drawingStyle === key ? "active" : ""}`}
                      onClick={() => setDrawingStyle(key)}
                    >
                      <span className="style-option-name">{DRAWING_STYLES[key].label}</span>
                      <span className="style-option-desc">{DRAWING_STYLES[key].description}</span>
                    </button>
                  ))}
                </div>
                <div className="field">
                  <label>Detalle de líneas ({detailLevel.toFixed(1)}x)</label>
                  <input
                    type="range"
                    min={0.6}
                    max={2.0}
                    step={0.1}
                    value={detailLevel}
                    onChange={(e) => setDetailLevel(parseFloat(e.target.value))}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="style-option-list">
                  {(Object.keys(RENDER_STYLES) as RenderStyle[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={`style-option ${renderStyle === key ? "active" : ""}`}
                      onClick={() => setRenderStyle(key)}
                    >
                      <span className="style-option-name">{RENDER_STYLES[key].label}</span>
                      <span className="style-option-desc">{RENDER_STYLES[key].description}</span>
                    </button>
                  ))}
                </div>
                <div className="field">
                  <label>Iluminación</label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                    {(
                      [
                        ["manana", "Mañana"],
                        ["atardecer", "Atardecer"],
                        ["noche", "Noche"],
                      ] as const
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        className={`btn btn-sm ${lighting === k ? "btn-primary" : ""}`}
                        onClick={() => setLighting(k)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div className="field">
              <label>Instrucciones extra para la IA (opcional)</label>
              <textarea
                className="textarea"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ej. Pisos de madera de encino, paredes crema, luz cálida natural..."
              />
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ height: 42 }}
              disabled={busy}
              onClick={runTransform}
            >
              {busy ? <Loader2 size={16} /> : <Sparkles size={16} />}
              {busy
                ? "Procesando con IA..."
                : mode === "photo-to-drawing"
                ? "Transformar Foto a Dibujo"
                : "Generar Render Arquitectónico"}
            </button>

            <button
              type="button"
              className="btn btn-soft"
              disabled={busy}
              onClick={handleExtractWalls}
            >
              <Layers size={15} />
              Extraer Muros Editables al Plano 2D
            </button>
          </div>

          {/* Interactive Before / After Preview Stage */}
          <div className="panel-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h3 className="panel-card-title">
                Resultado y Comparador Antes / Después
              </h3>
              {resultUrl && (
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="ai-badge">
                    {engineUsed === "local" ? "Motor Gratuito Integrado" : `IA Nube (${engineUsed})`}
                  </span>
                  <button type="button" className="btn btn-sm btn-primary" onClick={downloadResult}>
                    <Download size={14} />
                    Descargar PNG
                  </button>
                </div>
              )}
            </div>

            <div
              className="compare-stage"
              onPointerMove={(e) => {
                if (e.buttons !== 1 || !resultUrl) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = ((e.clientX - rect.left) / rect.width) * 100;
                setSplitPct(Math.max(4, Math.min(96, pct)));
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={sourceUrl} alt="Imagen original" />
              {resultUrl && (
                <>
                  <div
                    className="compare-after-clip"
                    style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={resultUrl} alt="Resultado generado" />
                  </div>
                  <div className="compare-divider" style={{ left: `${splitPct}%` }}>
                    <div className="compare-handle">↔</div>
                  </div>
                  <span className="compare-badge left">Original</span>
                  <span className="compare-badge right">
                    {mode === "photo-to-drawing" ? "Dibujo Arquitectónico" : "Render Generado"}
                  </span>
                </>
              )}
              {!resultUrl && <span className="compare-badge left">Imagen de Entrada</span>}
            </div>

            {resultUrl && (
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ fontSize: 12, color: "var(--ink-secondary)", fontWeight: 600 }}>
                  Desliza para comparar:
                </span>
                <input
                  type="range"
                  min={2}
                  max={98}
                  value={splitPct}
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  style={{ flex: 1 }}
                />
              </div>
            )}

            {project.generations.length > 0 && (
              <div style={{ marginTop: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-muted)", marginBottom: 8 }}>
                  HISTORIAL DE GENERACIONES ({project.generations.length})
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
                  {project.generations.slice(0, 6).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setSourceUrl(g.sourceDataUrl);
                        setResultUrl(g.resultDataUrl);
                        setMode(g.mode);
                      }}
                      style={{
                        border: "1px solid var(--border-subtle)",
                        borderRadius: 10,
                        overflow: "hidden",
                        padding: 0,
                        background: "var(--bg-subtle)",
                        textAlign: "left",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={g.resultDataUrl}
                        alt={g.style}
                        style={{ width: "100%", aspectRatio: "4/3", objectFit: "cover", display: "block" }}
                      />
                      <div style={{ padding: "5px 8px", fontSize: 11, fontWeight: 600 }}>
                        {g.mode === "photo-to-drawing" ? "Dibujo" : "Render"} · {g.style}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
