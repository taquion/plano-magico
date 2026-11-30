"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AISettings,
  FloorPlanProject,
  LightingPreset,
  Room,
} from "@/types/plan";
import { FLOOR_MATERIALS, RENDER_STYLES } from "@/lib/templates";
import { formatArea, formatLength, makeId } from "@/lib/units";
import {
  drawStylizedVideoFrame,
  extractVideoKeyframes,
  generateDemoWalkthroughVideo,
  VideoRenderPreset,
} from "@/lib/videoStudio";
import {
  analyzeImageMaterials,
  applyMaterialAnalysisToRoom,
  buildMapAndMaterialsFromMedia,
  CEILING_FINISHES,
  computeMaterialQuantities,
  MediaSourceItem,
  TRIM_MATERIALS,
  UnifiedMapResult,
  WALL_FINISHES,
} from "@/lib/materialAnalyzer";
import { assetUrl } from "@/lib/assets";
import {
  CheckCircle2,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Palette,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Wand2,
} from "lucide-react";

interface VideoAIStudioProps {
  project: FloorPlanProject;
  aiSettings: AISettings;
  initialSubMode?: "media-to-map" | "video-to-render";
  onApplyUnifiedMap: (result: UnifiedMapResult, mode: "replace" | "append" | "materials_only") => void;
  onOpenVoiceAI: () => void;
  onToast: (msg: string) => void;
}

const VIDEO_RENDER_LABELS: Record<VideoRenderPreset, { label: string; desc: string }> = {
  moderno_calido: {
    label: RENDER_STYLES.moderno_calido.label,
    desc: RENDER_STYLES.moderno_calido.description,
  },
  mexicano_contemporaneo: {
    label: RENDER_STYLES.mexicano_contemporaneo.label,
    desc: RENDER_STYLES.mexicano_contemporaneo.description,
  },
  minimalista: {
    label: RENDER_STYLES.minimalista.label,
    desc: RENDER_STYLES.minimalista.description,
  },
  clasico: {
    label: RENDER_STYLES.clasico.label,
    desc: RENDER_STYLES.clasico.description,
  },
  industrial: {
    label: RENDER_STYLES.industrial.label,
    desc: RENDER_STYLES.industrial.description,
  },
  japandi: {
    label: RENDER_STYLES.japandi.label,
    desc: RENDER_STYLES.japandi.description,
  },
  cad_animado: {
    label: "Dibujo CAD Animado",
    desc: "Transforma todo el recorrido de video en líneas técnicas arquitectónicas en vivo.",
  },
  blueprint_animado: {
    label: "Plano Azul (Blueprint) en Video",
    desc: "Estilo cianotipo arquitectónico en movimiento fotograma por fotograma.",
  },
};

const ROOM_NAME_SUGGESTIONS = ["Sala", "Recámara", "Cocina", "Comedor", "Baño", "Estudio", "Terraza"];

export function VideoAIStudio({
  project,
  aiSettings,
  initialSubMode = "media-to-map",
  onApplyUnifiedMap,
  onOpenVoiceAI,
  onToast,
}: VideoAIStudioProps) {
  const [subMode, setSubMode] = useState<"media-to-map" | "video-to-render">(initialSubMode);
  const [mediaItems, setMediaItems] = useState<MediaSourceItem[]>([]);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  // Live camera video recording state
  const [isRecordingLive, setIsRecordingLive] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const liveStreamRef = useRef<MediaStream | null>(null);
  const liveRecorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Map + Materials state
  const [refMeters, setRefMeters] = useState<string>("4.20");
  const [mapResult, setMapResult] = useState<UnifiedMapResult | null>(null);

  // Video -> Render state
  const [renderPreset, setRenderPreset] = useState<VideoRenderPreset>("moderno_calido");
  const [lighting, setLighting] = useState<LightingPreset>("manana");
  const [splitPct, setSplitPct] = useState<number>(48);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [renderedDownloadUrl, setRenderedDownloadUrl] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const renderCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    return () => {
      if (liveStreamRef.current) {
        liveStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    };
  }, []);

  // Real-time Video -> Render canvas loop
  useEffect(() => {
    if (subMode !== "video-to-render" || !videoUrl) return;
    let rafId = 0;
    const loop = () => {
      rafId = requestAnimationFrame(loop);
      const vid = sourceVideoRef.current;
      const canvas = renderCanvasRef.current;
      if (vid && canvas && vid.readyState >= 2) {
        drawStylizedVideoFrame(vid, canvas, renderPreset, lighting, splitPct);
      }
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [lighting, renderPreset, splitPct, subMode, videoUrl]);

  // Add multiple photos and immediately run per-surface material analysis on each!
  const addPhotoSources = async (entries: Array<{ title: string; roomLabel: string; dataUrl: string }>) => {
    setBusy(true);
    setMapResult(null);
    try {
      const created: MediaSourceItem[] = [];
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const analysis = await analyzeImageMaterials(entry.dataUrl, entry.title);
        created.push({
          id: makeId("med"),
          kind: "photo",
          title: entry.title,
          roomLabel: entry.roomLabel,
          dataUrl: entry.dataUrl,
          analysis,
        });
        setProgress(Math.round(((i + 1) / entries.length) * 100));
      }
      setMediaItems((prev) => [...prev, ...created]);
      onToast(`${created.length} fotografía(s) analizadas con detección de acabados.`);
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const entries: Array<{ title: string; roomLabel: string; dataUrl: string }> = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const dataUrl = await new Promise<string>((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result || ""));
        fr.readAsDataURL(f);
      });
      const fallbackRoom = ROOM_NAME_SUGGESTIONS[(mediaItems.length + i) % ROOM_NAME_SUGGESTIONS.length];
      entries.push({
        title: f.name.replace(/\.[^.]+$/, ""),
        roomLabel: fallbackRoom,
        dataUrl,
      });
    }
    e.target.value = "";
    await addPhotoSources(entries);
  };

  const loadVideoSource = async (url: string, label: string) => {
    setVideoUrl(url);
    setVideoName(label);
    setMapResult(null);
    setRenderedDownloadUrl(null);
    setBusy(true);
    setProgress(10);
    try {
      const { frames } = await extractVideoKeyframes(url, 4, (p) => setProgress(Math.round(p * 0.5)));
      const videoRoomNames = ["Sala", "Cocina", "Recámara", "Baño"];
      const created: MediaSourceItem[] = [];
      for (let i = 0; i < frames.length; i++) {
        const kf = frames[i];
        const analysis = await analyzeImageMaterials(kf.dataUrl, `${label} (${kf.timeSec}s)`);
        created.push({
          id: kf.id,
          kind: "video_frame",
          title: `Video ${kf.timeSec}s`,
          roomLabel: videoRoomNames[i % videoRoomNames.length],
          dataUrl: kf.dataUrl,
          timeSec: kf.timeSec,
          analysis,
        });
        setProgress(50 + Math.round(((i + 1) / frames.length) * 50));
      }
      setMediaItems((prev) => [...prev, ...created]);
      onToast(`Video "${label}": ${created.length} fotogramas analizados con sus materiales.`);
    } catch {
      onToast("No se pudieron extraer los fotogramas del video.");
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };

  const handleUploadVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadVideoSource(url, file.name);
    e.target.value = "";
  };

  const handleLoadSampleMix = async () => {
    await addPhotoSources([
      { title: "Foto Sala Contemporánea", roomLabel: "Sala", dataUrl: assetUrl("/samples/living-room.jpg") },
      { title: "Foto Recámara Principal", roomLabel: "Recámara", dataUrl: assetUrl("/samples/bedroom.jpg") },
    ]);
  };

  const handleLoadDemoVideo = async () => {
    setBusy(true);
    setProgress(20);
    try {
      const demoUrl = await generateDemoWalkthroughVideo();
      await loadVideoSource(demoUrl, "Recorrido Demo");
    } catch {
      onToast("No se pudo generar el video demo en este navegador; sube un video o fotos.");
      setBusy(false);
    }
  };

  const startLiveRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      liveStreamRef.current = stream;
      setIsRecordingLive(true);
      setRecordSeconds(0);
      setTimeout(() => {
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          liveVideoRef.current.play().catch(() => {});
        }
      }, 60);

      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: "video/webm" });
        const url = URL.createObjectURL(blob);
        stream.getTracks().forEach((t) => t.stop());
        liveStreamRef.current = null;
        setIsRecordingLive(false);
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        loadVideoSource(url, `Grabación en vivo`);
      };
      liveRecorderRef.current = rec;
      rec.start();
      recordTimerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      onToast("No se pudo abrir la cámara. Usa 'Subir Fotos' o 'Subir Video'.");
    }
  };

  const stopLiveRecording = () => {
    if (liveRecorderRef.current && liveRecorderRef.current.state !== "inactive") {
      liveRecorderRef.current.stop();
    }
  };

  // Build Unified Map + Real Materials from all collected Photos & Video Frames!
  const runUnifiedMapAndMaterials = async () => {
    if (mediaItems.length === 0) {
      onToast("Agrega al menos una foto o un video primero (o usa el botón de Ejemplos).");
      return;
    }
    setBusy(true);
    try {
      const refNum = parseFloat(refMeters.replace(",", "."));
      const validRef = Number.isFinite(refNum) && refNum > 1 ? refNum : 4.2;

      // 1. Try cloud Gemini Multimodal Vision if API key is configured
      if (aiSettings.provider !== "local") {
        try {
          // Ensure all items have base64 dataUrl for cloud API
          const prepared = await Promise.all(
            mediaItems.slice(0, 8).map(async (it) => {
              if (it.dataUrl.startsWith("data:image/")) return { roomLabel: it.roomLabel, dataUrl: it.dataUrl };
              const resp = await fetch(it.dataUrl);
              const blob = await resp.blob();
              const dUrl = await new Promise<string>((resolve) => {
                const fr = new FileReader();
                fr.onload = () => resolve(String(fr.result || ""));
                fr.readAsDataURL(blob);
              });
              return { roomLabel: it.roomLabel, dataUrl: dUrl };
            })
          );

          const res = await fetch("/api/ai/map-and-materials", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              items: prepared,
              referenceMeters: validRef,
              provider: aiSettings.provider,
              geminiApiKey: aiSettings.geminiApiKey,
            }),
          });

          if (res.ok) {
            const data = await res.json();
            if (data.mode === "gemini" && Array.isArray(data.rooms) && data.rooms.length > 0) {
              const rooms: Room[] = data.rooms.map((r: Record<string, unknown>, idx: number) => {
                const floorMat = (r.floorMaterial as Room["floorMaterial"]) || "wood";
                const wallFin = (r.wallFinish as NonNullable<Room["wallFinish"]>) || "yeso_liso";
                const ceilFin = (r.ceilingFinish as NonNullable<Room["ceilingFinish"]>) || "yeso_blanco";
                const trimMat = (r.trimMaterial as NonNullable<Room["trimMaterial"]>) || "madera_natural";
                const analysis = {
                  floorMaterial: floorMat,
                  floorTint: String(r.floorTint || FLOOR_MATERIALS[floorMat].fill),
                  floorFinishLabel: String(r.floorFinishLabel || FLOOR_MATERIALS[floorMat].label),
                  wallColor: String(r.wallColor || "#F7F4EE"),
                  wallFinish: wallFin,
                  wallFinishLabel: WALL_FINISHES[wallFin].label,
                  ceilingColor: String(r.ceilingColor || "#FBF9F5"),
                  ceilingFinish: ceilFin,
                  ceilingFinishLabel: CEILING_FINISHES[ceilFin].label,
                  trimColor: String(r.trimColor || TRIM_MATERIALS[trimMat].defaultHex),
                  trimMaterial: trimMat,
                  trimLabel: TRIM_MATERIALS[trimMat].label,
                  accentColor: String(r.accentColor || "#C26A47"),
                  palette: [
                    String(r.wallColor || "#F7F4EE"),
                    String(r.floorTint || FLOOR_MATERIALS[floorMat].fill),
                    String(r.accentColor || "#C26A47"),
                    String(r.trimColor || TRIM_MATERIALS[trimMat].defaultHex),
                  ],
                  confidence: 0.94,
                  sourceTitle: "Gemini Vision",
                };
                return applyMaterialAnalysisToRoom(
                  {
                    id: makeId("groom"),
                    name: String(r.name || `Espacio ${idx + 1}`),
                    x: Number(r.x || 0),
                    y: Number(r.y || 0),
                    width: Math.max(1.2, Number(r.width || 4)),
                    height: Math.max(1.2, Number(r.height || 3.5)),
                    wallThickness: 0.16,
                    ceilingHeight: 2.65,
                    floorMaterial: floorMat,
                    wallColor: analysis.wallColor,
                  },
                  analysis
                );
              });

              const tmpProj: FloorPlanProject = { ...project, rooms };
              const cloudResult: UnifiedMapResult = {
                rooms,
                openings: (data.openings || []).map((o: Record<string, unknown>) => ({
                  id: makeId("gop"),
                  type: (o.type as FloorPlanProject["openings"][number]["type"]) || "door",
                  x: Number(o.x || 0),
                  y: Number(o.y || 0),
                  width: Number(o.width || 0.9),
                  rotation: Number(o.rotation || 0),
                })),
                furniture: (data.furniture || []).map((f: Record<string, unknown>) => ({
                  id: makeId("gfurn"),
                  kind: (f.kind as FloorPlanProject["furniture"][number]["kind"]) || "sofa",
                  label: String(f.label || "Mueble"),
                  x: Number(f.x || 1),
                  y: Number(f.y || 1),
                  width: Number(f.width || 1.2),
                  depth: Number(f.depth || 0.8),
                  rotation: Number(f.rotation || 0),
                  color: String(f.color || "#D4C5B2"),
                })),
                photos: mediaItems.slice(0, 6).map((m) => ({
                  id: makeId("gph"),
                  title: m.title,
                  dataUrl: m.dataUrl,
                  createdAt: new Date().toISOString(),
                  notes: "Captura usada para mapa y análisis de materiales.",
                  annotations: [],
                })),
                summary: data.summary,
                engine: "gemini",
                quantities: computeMaterialQuantities(tmpProj),
              };
              setMapResult(cloudResult);
              onToast("Mapa arquitectónico y acabados generados con Gemini Vision.");
              return;
            }
          }
        } catch {
          // Graceful fallback to built-in free Material & Map Analyzer
        }
      }

      // 2. Built-in Free Local Material Analyzer + Multi-Media Map Builder
      const localResult = await buildMapAndMaterialsFromMedia(mediaItems, {
        referenceMeters: validRef,
      });
      setMapResult(localResult);
      onToast("Mapa y análisis de acabados listos para aplicar al Plano 2D y Motor 3D.");
    } finally {
      setBusy(false);
    }
  };

  // Export Rendered Video (.webm)
  const exportRenderedVideo = async () => {
    const vid = sourceVideoRef.current;
    const canvas = renderCanvasRef.current;
    if (!vid || !canvas || !videoUrl) {
      onToast("Primero carga, graba o genera un video.");
      return;
    }

    setIsExportingVideo(true);
    setProgress(5);
    setRenderedDownloadUrl(null);

    try {
      const expCanvas = document.createElement("canvas");
      expCanvas.width = 960;
      expCanvas.height = Math.round(((vid.videoHeight || 480) / (vid.videoWidth || 640)) * 960);

      const stream = expCanvas.captureStream(24);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const finished = new Promise<string>((resolve) => {
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: "video/webm" });
          resolve(URL.createObjectURL(blob));
        };
      });

      vid.pause();
      vid.currentTime = 0;
      vid.loop = false;
      recorder.start();
      await vid.play();

      const duration = vid.duration || 4;
      await new Promise<void>((resolve) => {
        const step = () => {
          drawStylizedVideoFrame(vid, expCanvas, renderPreset, lighting, 0);
          setProgress(Math.min(99, Math.round((vid.currentTime / duration) * 100)));
          if (vid.ended || vid.paused) {
            resolve();
            return;
          }
          requestAnimationFrame(step);
        };
        vid.onended = () => resolve();
        requestAnimationFrame(step);
      });

      recorder.stop();
      const outUrl = await finished;
      setRenderedDownloadUrl(outUrl);
      vid.loop = true;
      onToast("Video renderizado listo para descargar.");
    } catch {
      onToast("No se pudo exportar el video en este navegador.");
    } finally {
      setIsExportingVideo(false);
      setProgress(0);
    }
  };

  return (
    <div className="scroll-workspace">
      <div className="studio-container">
        <div className="section-header">
          <div>
            <h2 className="section-heading">Fotos y Videos → Mapa Arquitectónico y Análisis de Materiales</h2>
            <p className="section-desc">
              Combina fotografías y videos de recorrido para construir el mapa 2D/3D completo y detectar automáticamente los acabados reales (piso, muros, plafón y carpintería) aplicándolos a cada espacio.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <div className="mode-tabs">
              <button
                type="button"
                className={`mode-tab ${subMode === "media-to-map" ? "active" : ""}`}
                onClick={() => setSubMode("media-to-map")}
              >
                <Layers size={14} />
                Fotos + Video → Mapa y Acabados
              </button>
              <button
                type="button"
                className={`mode-tab ${subMode === "video-to-render" ? "active" : ""}`}
                onClick={() => setSubMode("video-to-render")}
              >
                <Wand2 size={14} />
                Video → Render
              </button>
            </div>
            <button type="button" className="btn btn-primary" onClick={onOpenVoiceAI}>
              <Sparkles size={14} />
              <Mic size={14} />
              Voz IA
            </button>
          </div>
        </div>

        {/* Unified Multi-Media Capture Bar (Photos + Videos together!) */}
        <div
          className="panel-card"
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: "none" }}
              onChange={handleUploadPhotos}
            />
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              capture="environment"
              style={{ display: "none" }}
              onChange={handleUploadVideo}
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => photoInputRef.current?.click()}
              disabled={busy || isRecordingLive}
            >
              <ImageIcon size={15} />
              Agregar Fotos (varias)
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => videoInputRef.current?.click()}
              disabled={busy || isRecordingLive}
            >
              <Upload size={15} />
              Agregar Video
            </button>
            {isRecordingLive ? (
              <button type="button" className="btn btn-warm" onClick={stopLiveRecording}>
                <Square size={14} />
                Detener ({recordSeconds}s)
              </button>
            ) : (
              <button type="button" className="btn" onClick={startLiveRecording} disabled={busy}>
                <Video size={15} />
                Grabar Video en Vivo
              </button>
            )}
            <button
              type="button"
              className="btn btn-soft"
              onClick={handleLoadSampleMix}
              disabled={busy || isRecordingLive}
            >
              <Plus size={14} />
              Probar con Fotos Ejemplo
            </button>
            <button
              type="button"
              className="btn btn-soft"
              onClick={handleLoadDemoVideo}
              disabled={busy || isRecordingLive}
            >
              <Film size={14} />
              Probar con Video Demo
            </button>
          </div>
          {mediaItems.length > 0 && (
            <span className="ai-badge">
              <CheckCircle2 size={12} />
              {mediaItems.length} captura(s) listas
            </span>
          )}
        </div>

        {/* Live Recording Preview */}
        {isRecordingLive && (
          <div className="panel-card">
            <div className="annotator-canvas-box">
              <video ref={liveVideoRef} playsInline muted autoPlay />
            </div>
            <div style={{ textAlign: "center", fontSize: 13, color: "var(--accent-warm-hover)", fontWeight: 600 }}>
              Grabando recorrido ({recordSeconds}s)... Enfoca piso, muros y techo lentamente y luego presiona Detener.
            </div>
          </div>
        )}

        {/* ==================== MODE 1: FOTOS + VIDEO -> MAPA Y ACABADOS ==================== */}
        {subMode === "media-to-map" && (
          <div className="studio-grid">
            {/* Left controls & result action card */}
            <div className="panel-card">
              <h3 className="panel-card-title">
                <Palette size={16} />
                Construcción de Mapa y Acabados
              </h3>

              <div className="field">
                <label>Medida de referencia (pared principal en metros)</label>
                <input
                  className="input input-mono"
                  value={refMeters}
                  onChange={(e) => setRefMeters(e.target.value)}
                  placeholder="Ej. 4.20"
                />
                <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                  Todas las fotos y fotogramas del mismo espacio se fusionan y sus acabados reales se aplican al 2D, 3D y PDF.
                </span>
              </div>

              {project.photos.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() =>
                    addPhotoSources(
                      project.photos.map((p, idx) => ({
                        title: p.title,
                        roomLabel:
                          project.rooms.find((r) => r.id === p.roomId)?.name ||
                          ROOM_NAME_SUGGESTIONS[idx % ROOM_NAME_SUGGESTIONS.length],
                        dataUrl: p.dataUrl,
                      }))
                    )
                  }
                >
                  <ImageIcon size={14} />
                  Importar Fotos del Proyecto ({project.photos.length})
                </button>
              )}

              <button
                type="button"
                className="btn btn-primary"
                style={{ height: 42 }}
                disabled={busy || mediaItems.length === 0}
                onClick={runUnifiedMapAndMaterials}
              >
                {busy ? <Loader2 size={15} /> : <Sparkles size={15} />}
                {busy
                  ? `Analizando materiales (${progress}%)...`
                  : "Generar Mapa + Aplicar Materiales"}
              </button>

              {mapResult && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: "var(--accent-sage-soft)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 13, color: "var(--accent-sage)" }}>
                    ✓ Mapa y Materiales Listos ({mapResult.engine === "gemini" ? "Gemini Vision" : "Motor Gratuito"})
                  </div>
                  <div style={{ fontSize: 12.2, color: "var(--ink-primary)" }}>{mapResult.summary}</div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onApplyUnifiedMap(mapResult, "replace")}
                    >
                      Abrir Mapa Nuevo en CAD 2D + Motor 3D
                    </button>
                    <button
                      type="button"
                      className="btn btn-warm btn-sm"
                      onClick={() => onApplyUnifiedMap(mapResult, "materials_only")}
                    >
                      Aplicar Acabados Detectados al Plano Actual
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onApplyUnifiedMap(mapResult, "append")}
                    >
                      Anexar Espacios al Plano Actual
                    </button>
                  </div>
                </div>
              )}

              {mediaItems.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger-soft"
                  onClick={() => {
                    setMediaItems([]);
                    setMapResult(null);
                  }}
                >
                  <Trash2 size={13} />
                  Limpiar Capturas
                </button>
              )}
            </div>

            {/* Right stage: Per-Capture Material Cards + Reconstructed Map Schedule */}
            <div className="panel-card">
              <h3 className="panel-card-title">
                Análisis de Materiales por Foto / Video ({mediaItems.length})
              </h3>

              {mediaItems.length > 0 ? (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(235px, 1fr))",
                      gap: 12,
                    }}
                  >
                    {mediaItems.map((item) => {
                      const a = item.analysis;
                      return (
                        <div
                          key={item.id}
                          style={{
                            border: "1px solid var(--border-subtle)",
                            borderRadius: 12,
                            overflow: "hidden",
                            background: "var(--bg-subtle)",
                            display: "flex",
                            flexDirection: "column",
                          }}
                        >
                          <div style={{ position: "relative" }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.dataUrl}
                              alt={item.title}
                              style={{ width: "100%", aspectRatio: "16/10", objectFit: "cover", display: "block" }}
                            />
                            <span
                              style={{
                                position: "absolute",
                                top: 7,
                                left: 7,
                                padding: "2px 7px",
                                borderRadius: 99,
                                background: "rgba(24,23,21,0.78)",
                                color: "#fff",
                                fontSize: 10.5,
                                fontWeight: 600,
                              }}
                            >
                              {item.kind === "video_frame" ? `🎥 ${item.timeSec}s` : "📷 Foto"}
                            </span>
                            <button
                              type="button"
                              onClick={() => setMediaItems((prev) => prev.filter((x) => x.id !== item.id))}
                              style={{
                                position: "absolute",
                                top: 7,
                                right: 7,
                                width: 24,
                                height: 24,
                                borderRadius: 99,
                                border: "none",
                                background: "rgba(24,23,21,0.72)",
                                color: "#fff",
                                display: "grid",
                                placeItems: "center",
                              }}
                              title="Quitar"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>

                          <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 7 }}>
                            <div className="field">
                              <label style={{ fontSize: 11 }}>Espacio en el mapa</label>
                              <input
                                className="input"
                                style={{ height: 29, fontSize: 12.5, fontWeight: 600 }}
                                value={item.roomLabel}
                                onChange={(e) =>
                                  setMediaItems((prev) =>
                                    prev.map((x) =>
                                      x.id === item.id ? { ...x, roomLabel: e.target.value } : x
                                    )
                                  )
                                }
                              />
                            </div>

                            {a && (
                              <>
                                {/* Real extracted color palette strip */}
                                <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                                  {a.palette.map((hex, i) => (
                                    <span
                                      key={i}
                                      title={hex}
                                      style={{
                                        flex: 1,
                                        height: 12,
                                        borderRadius: 4,
                                        background: hex,
                                        border: "1px solid rgba(0,0,0,0.12)",
                                      }}
                                    />
                                  ))}
                                </div>
                                <div style={{ fontSize: 11.5, color: "var(--ink-secondary)", lineHeight: 1.45 }}>
                                  <div>
                                    <strong>Piso:</strong> {a.floorFinishLabel}
                                  </div>
                                  <div>
                                    <strong>Muro:</strong> {a.wallFinishLabel}{" "}
                                    <span
                                      style={{
                                        display: "inline-block",
                                        width: 9,
                                        height: 9,
                                        borderRadius: 2,
                                        background: a.wallColor,
                                        border: "1px solid rgba(0,0,0,0.2)",
                                        verticalAlign: "middle",
                                      }}
                                    />
                                  </div>
                                  <div>
                                    <strong>Plafón:</strong> {a.ceilingFinishLabel}
                                  </div>
                                  <div>
                                    <strong>Carpintería:</strong> {a.trimLabel}
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Unified Material Schedule & Map Summary */}
                  {mapResult && (
                    <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-muted)" }}>
                        CUADRO DE ACABADOS Y CUANTIFICACIÓN DEL MAPA
                      </div>
                      <div className="room-summary-list">
                        {mapResult.rooms.map((r) => (
                          <div key={r.id} className="room-summary-row" style={{ alignItems: "flex-start" }}>
                            <div>
                              <div className="room-summary-name">
                                {r.name}{" "}
                                <span style={{ fontWeight: 500, color: "var(--ink-muted)", fontSize: 11.5 }}>
                                  ({formatLength(r.width, project.unit)} × {formatLength(r.height, project.unit)})
                                </span>
                              </div>
                              <div style={{ fontSize: 11.5, color: "var(--ink-secondary)", marginTop: 2 }}>
                                Piso: <strong>{r.materialAnalysis?.floorFinishLabel || FLOOR_MATERIALS[r.floorMaterial].label}</strong> · Muro:{" "}
                                <strong>{WALL_FINISHES[r.wallFinish || "yeso_liso"].label}</strong> · Techo:{" "}
                                <strong>{CEILING_FINISHES[r.ceilingFinish || "yeso_blanco"].label}</strong> · Marcos:{" "}
                                <strong>{TRIM_MATERIALS[r.trimMaterial || "madera_natural"].label}</strong>
                              </div>
                            </div>
                            <div className="room-summary-meta">{formatArea(r.width * r.height, project.unit)}</div>
                          </div>
                        ))}
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(3, 1fr)",
                          gap: 8,
                          padding: 10,
                          borderRadius: 10,
                          background: "var(--bg-subtle)",
                          border: "1px solid var(--border-subtle)",
                          fontFamily: "var(--font-mono-stack)",
                          fontSize: 12,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>PISO TOTAL</div>
                          <strong>{mapResult.quantities.totalFloorM2.toFixed(1)} m²</strong>
                        </div>
                        <div>
                          <div style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>MUROS NETOS</div>
                          <strong>{mapResult.quantities.totalWallM2.toFixed(1)} m²</strong>
                        </div>
                        <div>
                          <div style={{ fontSize: 10.5, color: "var(--ink-muted)" }}>PLAFÓN / TECHO</div>
                          <strong>{mapResult.quantities.totalCeilingM2.toFixed(1)} m²</strong>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div style={{ padding: 44, textAlign: "center", color: "var(--ink-muted)" }}>
                  <p style={{ marginTop: 0 }}>
                    Sube <strong>varias fotos de tus habitaciones</strong>, agrega un <strong>video de recorrido</strong>, o toca <strong>&quot;Probar con Fotos Ejemplo&quot;</strong> / <strong>&quot;Probar con Video Demo&quot;</strong> para ver cómo se construye el mapa con el análisis real de materiales aplicado a cada acabado.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== MODE 2: VIDEO -> RENDER ==================== */}
        {subMode === "video-to-render" && (
          <div className="studio-grid">
            <div className="panel-card">
              <h3 className="panel-card-title">
                <Wand2 size={16} />
                Estilo de Render en Video
              </h3>

              <div className="style-option-list">
                {(Object.keys(VIDEO_RENDER_LABELS) as VideoRenderPreset[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`style-option ${renderPreset === key ? "active" : ""}`}
                    onClick={() => setRenderPreset(key)}
                  >
                    <span className="style-option-name">{VIDEO_RENDER_LABELS[key].label}</span>
                    <span className="style-option-desc">{VIDEO_RENDER_LABELS[key].desc}</span>
                  </button>
                ))}
              </div>

              <div className="field">
                <label>Iluminación del Render</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                  {(
                    [
                      ["manana", "Mañana"],
                      ["atardecer", "Atardecer"],
                      ["noche", "Noche"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`btn btn-sm ${lighting === k ? "btn-primary" : ""}`}
                      onClick={() => setLighting(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                style={{ height: 42 }}
                disabled={!videoUrl || isExportingVideo}
                onClick={exportRenderedVideo}
              >
                {isExportingVideo ? <Loader2 size={15} /> : <Film size={15} />}
                {isExportingVideo
                  ? `Renderizando video (${progress}%)...`
                  : "Renderizar y Generar Video (.webm)"}
              </button>

              {renderedDownloadUrl && (
                <a
                  href={renderedDownloadUrl}
                  download={`PlanoMagico_Video_Render_${renderPreset}.webm`}
                  className="btn btn-warm"
                  style={{ textDecoration: "none" }}
                >
                  <Download size={15} />
                  Descargar Video Renderizado
                </a>
              )}
            </div>

            <div className="panel-card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <h3 className="panel-card-title">
                  Vista Previa en Vivo ({videoName || "Sin video"})
                </h3>
                {videoUrl && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      const v = sourceVideoRef.current;
                      if (!v) return;
                      if (v.paused) {
                        v.play();
                        setIsPlaying(true);
                      } else {
                        v.pause();
                        setIsPlaying(false);
                      }
                    }}
                  >
                    {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                    {isPlaying ? "Pausar" : "Reproducir"}
                  </button>
                )}
              </div>

              {videoUrl ? (
                <>
                  <video
                    ref={sourceVideoRef}
                    src={videoUrl}
                    loop
                    muted
                    playsInline
                    onLoadedData={() => {
                      const v = sourceVideoRef.current;
                      if (v) {
                        v.play().then(() => setIsPlaying(true)).catch(() => {});
                      }
                    }}
                    style={{ display: "none" }}
                  />
                  <div className="annotator-canvas-box" style={{ position: "relative" }}>
                    <canvas
                      ref={renderCanvasRef}
                      width={960}
                      height={640}
                      style={{ width: "100%", height: "100%", objectFit: "contain" }}
                    />
                    <span className="compare-badge left">Video Original</span>
                    <span className="compare-badge right">
                      {VIDEO_RENDER_LABELS[renderPreset].label}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-secondary)" }}>
                      Divisor Antes / Render:
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={splitPct}
                      onChange={(e) => setSplitPct(Number(e.target.value))}
                      style={{ flex: 1 }}
                    />
                  </div>
                </>
              ) : (
                <div style={{ padding: 48, textAlign: "center", color: "var(--ink-muted)" }}>
                  Agrega un video arriba o toca <strong>&quot;Probar con Video Demo&quot;</strong> para renderizarlo en vivo.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
