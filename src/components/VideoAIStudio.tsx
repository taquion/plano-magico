"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AISettings,
  FloorPlanProject,
  LightingPreset,
} from "@/types/plan";
import { FLOOR_MATERIALS, RENDER_STYLES } from "@/lib/templates";
import { formatArea, formatLength, makeId } from "@/lib/units";
import {
  drawStylizedVideoFrame,
  ExtractedKeyframe,
  extractVideoKeyframes,
  generateDemoWalkthroughVideo,
  reconstructPlanLocallyFromVideo,
  VideoPlanReconstruction,
  VideoRenderPreset,
} from "@/lib/videoStudio";
import {
  CheckCircle2,
  Download,
  Film,
  Layers,
  Loader2,
  Mic,
  Pause,
  Play,
  Sparkles,
  Square,
  Upload,
  Video,
  Wand2,
} from "lucide-react";

interface VideoAIStudioProps {
  project: FloorPlanProject;
  aiSettings: AISettings;
  initialSubMode?: "video-to-plan" | "video-to-render";
  onApplyReconstructedPlan: (rec: VideoPlanReconstruction, replaceCurrent: boolean) => void;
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

export function VideoAIStudio({
  project,
  aiSettings,
  initialSubMode = "video-to-plan",
  onApplyReconstructedPlan,
  onOpenVoiceAI,
  onToast,
}: VideoAIStudioProps) {
  const [subMode, setSubMode] = useState<"video-to-plan" | "video-to-render">(initialSubMode);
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

  // Video -> Plan state
  const [keyframes, setKeyframes] = useState<ExtractedKeyframe[]>([]);
  const [refMeters, setRefMeters] = useState<string>("4.20");
  const [spaceHint, setSpaceHint] = useState<"auto" | "single_room" | "apartment">("auto");
  const [reconstruction, setReconstruction] = useState<VideoPlanReconstruction | null>(null);

  // Video -> Render state
  const [renderPreset, setRenderPreset] = useState<VideoRenderPreset>("moderno_calido");
  const [lighting, setLighting] = useState<LightingPreset>("manana");
  const [splitPct, setSplitPct] = useState<number>(48);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExportingVideo, setIsExportingVideo] = useState(false);
  const [renderedDownloadUrl, setRenderedDownloadUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const renderCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Cleanup camera stream on unmount
  useEffect(() => {
    return () => {
      if (liveStreamRef.current) {
        liveStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    };
  }, []);

  // Real-time Video -> Render animation loop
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

  const loadVideoSource = async (url: string, label: string) => {
    setVideoUrl(url);
    setVideoName(label);
    setReconstruction(null);
    setRenderedDownloadUrl(null);
    setBusy(true);
    setProgress(10);
    try {
      const { frames } = await extractVideoKeyframes(url, 6, (p) => setProgress(p));
      setKeyframes(frames);
      onToast(`Video "${label}" cargado (${frames.length} fotogramas clave listos).`);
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

  const handleLoadDemoVideo = async () => {
    setBusy(true);
    setProgress(25);
    try {
      const demoUrl = await generateDemoWalkthroughVideo();
      await loadVideoSource(demoUrl, "Recorrido Demo (Sala · Cocina · Recámara)");
    } catch {
      onToast("Tu navegador no permite generar el video demo; sube un video .mp4/.mov.");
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
        loadVideoSource(url, `Grabación en vivo (${new Date().toLocaleTimeString("es-MX")})`);
      };
      liveRecorderRef.current = rec;
      rec.start();
      recordTimerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      onToast("No se pudo abrir la cámara para video. Usa 'Subir Video' desde tu teléfono o computadora.");
    }
  };

  const stopLiveRecording = () => {
    if (liveRecorderRef.current && liveRecorderRef.current.state !== "inactive") {
      liveRecorderRef.current.stop();
    }
  };

  // Run Video -> Plan Reconstruction (Gemini Vision if key present, else free CV analyzer)
  const runVideoToPlan = async () => {
    if (keyframes.length === 0) {
      onToast("Primero sube un video, graba un recorrido o carga el Video Demo.");
      return;
    }
    setBusy(true);
    try {
      const refNum = parseFloat(refMeters.replace(",", "."));
      const validRef = Number.isFinite(refNum) && refNum > 1 ? refNum : undefined;

      // 1. Try cloud Gemini Vision if configured
      if (aiSettings.provider !== "local") {
        try {
          const res = await fetch("/api/ai/video-to-plan", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              frames: keyframes.map((k) => k.dataUrl),
              referenceLengthMeters: validRef,
              provider: aiSettings.provider,
              geminiApiKey: aiSettings.geminiApiKey,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.mode === "gemini" && Array.isArray(data.rooms) && data.rooms.length > 0) {
              const cloudRec: VideoPlanReconstruction = {
                engine: "gemini",
                summary: data.summary,
                rooms: data.rooms.map((r: Record<string, unknown>, idx: number) => ({
                  id: makeId("groom"),
                  name: String(r.name || `Espacio ${idx + 1}`),
                  x: Number(r.x || 0),
                  y: Number(r.y || 0),
                  width: Math.max(1.2, Number(r.width || 4)),
                  height: Math.max(1.2, Number(r.height || 3.5)),
                  wallThickness: 0.16,
                  ceilingHeight: 2.65,
                  floorMaterial: (r.floorMaterial as FloorPlanProject["rooms"][number]["floorMaterial"]) || "wood",
                  wallColor: String(r.wallColor || "#F7F4EE"),
                })),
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
                  color: "#D4C5B2",
                })),
                photos: keyframes.slice(0, 4).map((k, idx) => ({
                  id: makeId("vph"),
                  title: `Video (${k.timeSec}s) #${idx + 1}`,
                  dataUrl: k.dataUrl,
                  createdAt: new Date().toISOString(),
                  notes: "Fotograma extraído de Video → Plano.",
                  annotations: [],
                })),
              };
              setReconstruction(cloudRec);
              onToast("Plano arquitectónico reconstruido con Gemini Vision.");
              return;
            }
          }
        } catch {
          // Graceful fallback to local CV analyzer
        }
      }

      // 2. Built-in Free Local CV Reconstruction
      const localRec = reconstructPlanLocallyFromVideo(keyframes, {
        referenceLengthMeters: validRef,
        spaceHint,
        projectLabel: videoName,
      });
      setReconstruction(localRec);
      onToast("Plano arquitectónico reconstruido desde tu video.");
    } finally {
      setBusy(false);
    }
  };

  // Export Rendered Video (.webm) via Canvas captureStream + MediaRecorder
  const exportRenderedVideo = async () => {
    const vid = sourceVideoRef.current;
    const canvas = renderCanvasRef.current;
    if (!vid || !canvas || !videoUrl) {
      onToast("Primero carga o graba un video.");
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
      onToast("Video renderizado listo para descargar y compartir.");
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
            <h2 className="section-heading">Estudio de Video AI — Video → Plano y Video → Render</h2>
            <p className="section-desc">
              Graba o sube un recorrido en video de tu casa o habitación para convertirlo en un plano CAD editable + 3D, o transformarlo en un video renderizado.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <div className="mode-tabs">
              <button
                type="button"
                className={`mode-tab ${subMode === "video-to-plan" ? "active" : ""}`}
                onClick={() => setSubMode("video-to-plan")}
              >
                <Layers size={14} />
                Video → Plano CAD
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

        {/* Source Video Bar */}
        <div className="panel-card" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              capture="environment"
              style={{ display: "none" }}
              onChange={handleUploadVideo}
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy || isRecordingLive}
            >
              <Upload size={15} />
              Subir Video (.mp4 / .mov)
            </button>
            {isRecordingLive ? (
              <button type="button" className="btn btn-warm" onClick={stopLiveRecording}>
                <Square size={14} />
                Detener Grabación ({recordSeconds}s)
              </button>
            ) : (
              <button type="button" className="btn" onClick={startLiveRecording} disabled={busy}>
                <Video size={15} />
                Grabar Recorrido en Vivo
              </button>
            )}
            <button type="button" className="btn btn-soft" onClick={handleLoadDemoVideo} disabled={busy || isRecordingLive}>
              <Film size={15} />
              Probar con Video Demo
            </button>
          </div>
          {videoName && (
            <span className="ai-badge">
              <CheckCircle2 size={12} />
              {videoName}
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
              Grabando recorrido ({recordSeconds}s)... Camina lento enfocando las paredes y el piso, luego presiona Detener.
            </div>
          </div>
        )}

        {/* ==================== MODE 1: VIDEO -> PLANO ==================== */}
        {subMode === "video-to-plan" && (
          <div className="studio-grid">
            <div className="panel-card">
              <h3 className="panel-card-title">
                <Layers size={16} />
                Configuración de Escaneo de Video
              </h3>

              <div className="field">
                <label>Tipo de recorrido</label>
                <select
                  className="input"
                  value={spaceHint}
                  onChange={(e) => setSpaceHint(e.target.value as typeof spaceHint)}
                >
                  <option value="auto">Detección automática de habitaciones</option>
                  <option value="single_room">Una sola habitación / espacio</option>
                  <option value="apartment">Departamento completo (varios espacios)</option>
                </select>
              </div>

              <div className="field">
                <label>Medida de referencia (pared principal en metros)</label>
                <input
                  className="input input-mono"
                  value={refMeters}
                  onChange={(e) => setRefMeters(e.target.value)}
                  placeholder="Ej. 4.20"
                />
                <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                  Ayuda a calibrar a escala real el plano reconstruido (puedes ajustarlo después en CAD 2D).
                </span>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                style={{ height: 42 }}
                disabled={busy || keyframes.length === 0}
                onClick={runVideoToPlan}
              >
                {busy ? <Loader2 size={15} /> : <Sparkles size={15} />}
                {busy
                  ? `Analizando video (${progress}%)...`
                  : "Reconstruir Plano Arquitectónico"}
              </button>

              {reconstruction && (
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
                    ✓ Plano Listo ({reconstruction.engine === "gemini" ? "Gemini Vision" : "Motor Gratuito"})
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--ink-primary)" }}>{reconstruction.summary}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onApplyReconstructedPlan(reconstruction, true)}
                    >
                      Abrir como Plano CAD 2D + Motor 3D
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onApplyReconstructedPlan(reconstruction, false)}
                    >
                      Agregar al Plano Actual
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="panel-card">
              <h3 className="panel-card-title">Fotogramas Clave y Espacios Detectados</h3>

              {keyframes.length > 0 ? (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 10 }}>
                    {keyframes.map((kf, idx) => (
                      <div
                        key={kf.id}
                        style={{
                          border: "1px solid var(--border-subtle)",
                          borderRadius: 10,
                          overflow: "hidden",
                          background: "var(--bg-subtle)",
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={kf.dataUrl}
                          alt={`Frame ${idx + 1}`}
                          style={{ width: "100%", aspectRatio: "16/10", objectFit: "cover", display: "block" }}
                        />
                        <div style={{ padding: "6px 8px", fontSize: 11.5, display: "flex", justifyContent: "space-between" }}>
                          <strong>{kf.timeSec}s</strong>
                          <span style={{ color: "var(--ink-secondary)" }}>
                            {FLOOR_MATERIALS[kf.dominantFloor].label.split(" ")[0]}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {reconstruction && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-muted)", marginBottom: 6 }}>
                        ESPACIOS RECONSTRUIDOS ({reconstruction.rooms.length})
                      </div>
                      <div className="room-summary-list">
                        {reconstruction.rooms.map((r) => (
                          <div key={r.id} className="room-summary-row">
                            <div>
                              <div className="room-summary-name">{r.name}</div>
                              <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                                Piso: {FLOOR_MATERIALS[r.floorMaterial].label} · {formatLength(r.width, project.unit)} × {formatLength(r.height, project.unit)}
                              </div>
                            </div>
                            <div className="room-summary-meta">{formatArea(r.width * r.height, project.unit)}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div style={{ padding: 44, textAlign: "center", color: "var(--ink-muted)" }}>
                  <p style={{ marginTop: 0 }}>
                    Sube un video grabado con tu celular caminando por la casa, o presiona <strong>&quot;Probar con Video Demo&quot;</strong> para ver cómo PlanoMágico extrae los fotogramas y construye el plano CAD + 3D.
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
                <h3 className="panel-card-title">Vista Previa en Vivo (Antes / Después)</h3>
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
                  Sube un video o presiona <strong>&quot;Probar con Video Demo&quot;</strong> arriba para ver el render en tiempo real con divisor Antes / Después.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
