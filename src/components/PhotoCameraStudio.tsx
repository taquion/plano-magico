"use client";

import React, { useEffect, useRef, useState } from "react";
import { FloorPlanProject, PhotoAnnotation, ProjectPhoto } from "@/types/plan";
import { makeId } from "@/lib/units";
import {
  Camera,
  Download,
  Layers,
  Plus,
  Ruler,
  Sparkles,
  Trash2,
  Upload,
  VideoOff,
} from "lucide-react";

interface PhotoCameraStudioProps {
  project: FloorPlanProject;
  onUpdateProject: (updater: (prev: FloorPlanProject) => FloorPlanProject) => void;
  onUsePhotoAsUnderlay: (photo: ProjectPhoto) => void;
  onSendPhotoToDrawingAI: (dataUrl: string) => void;
  onToast: (msg: string) => void;
}

export function PhotoCameraStudio({
  project,
  onUpdateProject,
  onUsePhotoAsUnderlay,
  onSendPhotoToDrawingAI,
  onToast,
}: PhotoCameraStudioProps) {
  const [selectedPhotoId, setSelectedPhotoId] = useState<string>(project.photos[0]?.id || "");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [measureLabel, setMeasureLabel] = useState("2.40 m");
  const [measureColor, setMeasureColor] = useState("#C26A47");
  const [drawingLine, setDrawingLine] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const annotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPhoto =
    project.photos.find((p) => p.id === selectedPhotoId) || project.photos[0] || null;

  // Cleanup camera stream on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError(
        "No se pudo abrir la cámara en vivo (puedes usar el botón 'Subir / Tomar Foto' desde tu teléfono o computadora)."
      );
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(video, 0, 0);
    const dataUrl = c.toDataURL("image/jpeg", 0.9);
    const newPhoto: ProjectPhoto = {
      id: makeId("photo"),
      title: `Fotografía ${project.photos.length + 1}`,
      roomId: project.rooms[0]?.id,
      dataUrl,
      createdAt: new Date().toISOString(),
      notes: "Capturada desde la cámara de PlanoMágico.",
      annotations: [],
    };
    onUpdateProject((prev) => ({ ...prev, photos: [newPhoto, ...prev.photos] }));
    setSelectedPhotoId(newPhoto.id);
    stopCamera();
    onToast("Fotografía capturada y guardada en tu proyecto.");
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const newPhoto: ProjectPhoto = {
        id: makeId("photo"),
        title: file.name.replace(/\.[^.]+$/, ""),
        roomId: project.rooms[0]?.id,
        dataUrl,
        createdAt: new Date().toISOString(),
        notes: "",
        annotations: [],
      };
      onUpdateProject((prev) => ({ ...prev, photos: [newPhoto, ...prev.photos] }));
      setSelectedPhotoId(newPhoto.id);
      onToast("Imagen agregada a la galería de fotos.");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // Render annotated photo on canvas
  useEffect(() => {
    const canvas = annotCanvasRef.current;
    if (!canvas || !selectedPhoto || cameraActive) return;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      canvas.width = 960;
      canvas.height = 720;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#1B1A18";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const ox = (canvas.width - dw) / 2;
      const oy = (canvas.height - dh) / 2;
      ctx.drawImage(img, ox, oy, dw, dh);

      const drawArrow = (ann: { x1: number; y1: number; x2: number; y2: number; label: string; color: string }) => {
        const ax = ann.x1 * canvas.width;
        const ay = ann.y1 * canvas.height;
        const bx = ann.x2 * canvas.width;
        const by = ann.y2 * canvas.height;

        ctx.strokeStyle = ann.color;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        for (const [px, py] of [
          [ax, ay],
          [bx, by],
        ]) {
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.arc(px, py, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = ann.color;
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }

        if (ann.label) {
          const mx = (ax + bx) / 2;
          const my = (ay + by) / 2;
          ctx.font = "700 15px monospace";
          const tw = ctx.measureText(ann.label).width + 18;
          ctx.fillStyle = ann.color;
          ctx.beginPath();
          ctx.roundRect(mx - tw / 2, my - 14, tw, 28, 7);
          ctx.fill();
          ctx.fillStyle = "#FFFFFF";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(ann.label, mx, my);
        }
      };

      for (const ann of selectedPhoto.annotations) {
        drawArrow(ann);
      }
      if (drawingLine) {
        drawArrow({ ...drawingLine, label: measureLabel, color: measureColor });
      }
    };
    img.src = selectedPhoto.dataUrl;
  }, [cameraActive, drawingLine, measureColor, measureLabel, selectedPhoto]);

  const getNormPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = annotCanvasRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!selectedPhoto) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormPoint(e);
    setDrawingLine({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingLine) return;
    const pt = getNormPoint(e);
    setDrawingLine((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
  };

  const handlePointerUp = () => {
    if (!drawingLine || !selectedPhoto) return;
    const dist = Math.hypot(drawingLine.x2 - drawingLine.x1, drawingLine.y2 - drawingLine.y1);
    if (dist > 0.03) {
      const ann: PhotoAnnotation = {
        id: makeId("ann"),
        ...drawingLine,
        label: measureLabel || "1.00 m",
        color: measureColor,
      };
      onUpdateProject((prev) => ({
        ...prev,
        photos: prev.photos.map((p) =>
          p.id === selectedPhoto.id ? { ...p, annotations: [...p.annotations, ann] } : p
        ),
      }));
    }
    setDrawingLine(null);
  };

  const downloadAnnotated = () => {
    const canvas = annotCanvasRef.current;
    if (!canvas || !selectedPhoto) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedPhoto.title.replace(/\s+/g, "_")}_acotada.png`;
    a.click();
  };

  return (
    <div className="scroll-workspace">
      <div className="studio-container">
        <div className="section-header">
          <div>
            <h2 className="section-heading">Fotografía, Cámara y Cotas sobre Imagen</h2>
            <p className="section-desc">
              Toma fotografías en vivo o sube imágenes de tus espacios, anota medidas exactas encima y conviértelas en planos o dibujos.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              style={{ display: "none" }}
              onChange={handleFileUpload}
            />
            <button
              type="button"
              className="btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              Subir / Tomar Foto
            </button>
            {cameraActive ? (
              <button type="button" className="btn btn-danger-soft" onClick={stopCamera}>
                <VideoOff size={15} />
                Cerrar Cámara
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={startCamera}>
                <Camera size={15} />
                Abrir Cámara en Vivo
              </button>
            )}
          </div>
        </div>

        {cameraError && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              background: "var(--accent-warm-soft)",
              color: "var(--accent-warm-hover)",
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {cameraError}
          </div>
        )}

        <div className="studio-grid">
          {/* Left column: Photo controls & Annotations */}
          <div className="panel-card">
            <h3 className="panel-card-title">
              <Ruler size={16} />
              Anotar Medidas en la Foto
            </h3>
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-secondary)" }}>
              Escribe la medida real y arrastra directamente sobre la fotografía para colocar una cota visual.
            </p>

            <div className="field">
              <label>Texto de medida / etiqueta</label>
              <input
                className="input input-mono"
                value={measureLabel}
                onChange={(e) => setMeasureLabel(e.target.value)}
                placeholder="Ej. 3.20 m · Altura 2.60 m"
              />
            </div>

            <div className="field">
              <label>Color de cota</label>
              <div style={{ display: "flex", gap: 8 }}>
                {["#C26A47", "#1B5A68", "#2B6B4F", "#1D1C1A"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setMeasureColor(c)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 7,
                      background: c,
                      border: measureColor === c ? "2.5px solid #1D1C1A" : "1px solid var(--border-strong)",
                    }}
                  />
                ))}
              </div>
            </div>

            {selectedPhoto && (
              <>
                <div className="field">
                  <label>Título de fotografía</label>
                  <input
                    className="input"
                    value={selectedPhoto.title}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        photos: prev.photos.map((p) =>
                          p.id === selectedPhoto.id ? { ...p, title: e.target.value } : p
                        ),
                      }))
                    }
                  />
                </div>

                <div className="field">
                  <label>Espacio asociado</label>
                  <select
                    className="input"
                    value={selectedPhoto.roomId || ""}
                    onChange={(e) =>
                      onUpdateProject((prev) => ({
                        ...prev,
                        photos: prev.photos.map((p) =>
                          p.id === selectedPhoto.id ? { ...p, roomId: e.target.value || undefined } : p
                        ),
                      }))
                    }
                  >
                    <option value="">Sin espacio asignado</option>
                    {project.rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 7, marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onSendPhotoToDrawingAI(selectedPhoto.dataUrl)}
                  >
                    <Sparkles size={15} />
                    Convertir Foto → Dibujo AI
                  </button>
                  <button
                    type="button"
                    className="btn btn-soft"
                    onClick={() => onUsePhotoAsUnderlay(selectedPhoto)}
                  >
                    <Layers size={15} />
                    Calcar y Medir en Plano 2D
                  </button>
                  <div style={{ display: "flex", gap: 7 }}>
                    <button type="button" className="btn btn-sm" style={{ flex: 1 }} onClick={downloadAnnotated}>
                      <Download size={14} />
                      Guardar Acotada
                    </button>
                    {selectedPhoto.annotations.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger-soft"
                        onClick={() =>
                          onUpdateProject((prev) => ({
                            ...prev,
                            photos: prev.photos.map((p) =>
                              p.id === selectedPhoto.id
                                ? { ...p, annotations: p.annotations.slice(0, -1) }
                                : p
                            ),
                          }))
                        }
                      >
                        Quitar última cota
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right column: Active Camera / Annotated Photo Canvas */}
          <div className="panel-card">
            {cameraActive ? (
              <>
                <div className="annotator-canvas-box">
                  <video ref={videoRef} playsInline muted autoPlay />
                </div>
                <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
                  <button type="button" className="btn btn-warm" onClick={captureFromCamera}>
                    <Camera size={16} />
                    Tomar Fotografía Ahora
                  </button>
                </div>
              </>
            ) : selectedPhoto ? (
              <>
                <div className="annotator-canvas-box">
                  <canvas
                    ref={annotCanvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    style={{ cursor: "crosshair" }}
                  />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5, color: "var(--ink-secondary)" }}>
                  <span>Arrastra sobre la foto para trazar una línea de medida ({selectedPhoto.annotations.length} cotas)</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger-soft"
                    onClick={() => {
                      onUpdateProject((prev) => ({
                        ...prev,
                        photos: prev.photos.filter((p) => p.id !== selectedPhoto.id),
                      }));
                      setSelectedPhotoId("");
                    }}
                  >
                    <Trash2 size={13} />
                    Eliminar Foto
                  </button>
                </div>
              </>
            ) : (
              <div style={{ padding: 48, textAlign: "center", color: "var(--ink-muted)" }}>
                <p>No hay fotografías todavía. Toma una foto o sube una imagen de tu espacio.</p>
                <button type="button" className="btn btn-primary" onClick={() => fileInputRef.current?.click()}>
                  <Plus size={15} />
                  Agregar Primera Fotografía
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Gallery strip */}
        <div>
          <h3 style={{ margin: "4px 0 10px", fontSize: 15, fontWeight: 700 }}>
            Galería del Proyecto ({project.photos.length})
          </h3>
          <div className="photo-grid">
            {project.photos.map((ph) => (
              <div
                key={ph.id}
                className={`photo-card ${selectedPhoto?.id === ph.id ? "selected" : ""}`}
                onClick={() => {
                  stopCamera();
                  setSelectedPhotoId(ph.id);
                }}
                style={{ cursor: "pointer" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ph.dataUrl} alt={ph.title} className="photo-thumb" />
                <div className="photo-card-body">
                  <div className="photo-card-title">{ph.title}</div>
                  <div className="photo-card-sub">
                    {ph.annotations.length} cotas ·{" "}
                    {project.rooms.find((r) => r.id === ph.roomId)?.name || "General"}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
