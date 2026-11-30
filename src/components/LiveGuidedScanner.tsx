"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  analyzeLiveCameraFrame,
  createInitialScanSectors,
  findNextMissingSector,
  normalizeDeg,
  ScanSector,
  sectorIndexFromHeading,
} from "@/lib/liveScanVision";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Compass,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";

interface LiveGuidedScannerProps {
  onCompleteScan: (result: {
    videoUrl: string;
    videoLabel: string;
    capturedSectors: ScanSector[];
  }) => void;
  onCancel: () => void;
  onToast: (msg: string) => void;
}

export function LiveGuidedScanner({
  onCompleteScan,
  onCancel,
  onToast,
}: LiveGuidedScannerProps) {
  const [sectors, setSectors] = useState<ScanSector[]>(() => createInitialScanSectors());
  const [headingDeg, setHeadingDeg] = useState<number>(0);
  const [hasGyro, setHasGyro] = useState<boolean>(false);
  const [cueText, setCueText] = useState<string>("Gira lentamente 360° enfocando paredes y esquinas");
  const [cueStatus, setCueStatus] = useState<"ok" | "warn" | "good">("ok");
  const [cornerX, setCornerX] = useState<number | null>(null);
  const [recordSec, setRecordSec] = useState<number>(0);
  const [voiceGuide, setVoiceGuide] = useState<boolean>(true);
  const [flashMsg, setFlashMsg] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const sectorsRef = useRef<ScanSector[]>(sectors);
  const headingRef = useRef<number>(0);
  const gyroBaseRef = useRef<number | null>(null);
  const hasGyroRef = useRef<boolean>(false);
  const prevGrayRef = useRef<Float32Array | null>(null);
  const lastCaptureAtRef = useRef<number>(0);
  const lastSpokenRef = useRef<number>(0);

  useEffect(() => {
    sectorsRef.current = sectors;
  }, [sectors]);

  const speakCue = useCallback(
    (msg: string) => {
      if (!voiceGuide || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const now = Date.now();
      if (now - lastSpokenRef.current < 3200) return;
      lastSpokenRef.current = now;
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(msg);
        u.lang = "es-MX";
        u.rate = 1.08;
        window.speechSynthesis.speak(u);
      } catch {
        // ignore TTS errors
      }
    },
    [voiceGuide]
  );

  // Start live camera + gyro + MediaRecorder on mount
  useEffect(() => {
    let active = true;
    let timerId: ReturnType<typeof setInterval> | null = null;
    let analysisId: ReturnType<typeof setInterval> | null = null;

    const onOrientation = (ev: DeviceOrientationEvent) => {
      if (typeof ev.alpha === "number" && Number.isFinite(ev.alpha)) {
        if (gyroBaseRef.current === null) {
          gyroBaseRef.current = ev.alpha;
        }
        hasGyroRef.current = true;
        setHasGyro(true);
        const rel = normalizeDeg(gyroBaseRef.current - ev.alpha);
        headingRef.current = rel;
        setHeadingDeg(Math.round(rel));
      }
    };

    const start = async () => {
      try {
        // Request iOS Safari DeviceOrientation permission if available
        const DevOrient = window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<string>;
        };
        if (DevOrient?.requestPermission) {
          try {
            await DevOrient.requestPermission();
          } catch {
            // fallback to optical flow
          }
        }
        window.addEventListener("deviceorientation", onOrientation);

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "environment",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);

        // Start full video recording concurrently
        chunksRef.current = [];
        const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
          ? "video/webm;codecs=vp9"
          : "video/webm";
        const rec = new MediaRecorder(stream, { mimeType });
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorderRef.current = rec;
        rec.start();

        timerId = setInterval(() => setRecordSec((s) => s + 1), 1000);

        // Lightweight CV analysis loop (~8 fps on 120x90 canvas)
        const workCanvas = document.createElement("canvas");
        workCanvas.width = 120;
        workCanvas.height = 90;
        const wctx = workCanvas.getContext("2d", { willReadFrequently: true })!;

        const snapCanvas = document.createElement("canvas");
        snapCanvas.width = 720;
        snapCanvas.height = 480;
        const sctx = snapCanvas.getContext("2d")!;

        analysisId = setInterval(() => {
          const vid = videoRef.current;
          if (!vid || vid.readyState < 2 || !vid.videoWidth) return;

          wctx.drawImage(vid, 0, 0, 120, 90);
          const { metrics, gray } = analyzeLiveCameraFrame(wctx, 120, 90, prevGrayRef.current);
          prevGrayRef.current = gray;

          setCornerX(metrics.cornerColumnNorm);

          // Update heading via optical flow when device has no gyroscope
          if (!hasGyroRef.current && Math.abs(metrics.panDeltaDeg) > 0.1) {
            const nextH = normalizeDeg(headingRef.current + metrics.panDeltaDeg);
            headingRef.current = nextH;
            setHeadingDeg(Math.round(nextH));
          }

          const curIdx = sectorIndexFromHeading(headingRef.current);
          const currentSectors = sectorsRef.current;
          const curSector = currentSectors[curIdx];

          // Real-time visual cues priority
          if (metrics.isDark) {
            setCueStatus("warn");
            setCueText("Poca luz: enciende una lámpara o abre cortinas para captar materiales");
          } else if (metrics.motionDelta > 26) {
            setCueStatus("warn");
            setCueText("Muy rápido — gira más despacio para evitar fotos borrosas");
          } else if (!metrics.floorVisible) {
            setCueStatus("warn");
            setCueText("Inclina un poco hacia abajo para ver el piso y zoclo");
          } else if (curSector && !curSector.captured && metrics.sharpness >= 6 && Date.now() - lastCaptureAtRef.current > 850) {
            // Auto-capture sharp frame for this missing wall or corner!
            sctx.drawImage(vid, 0, 0, snapCanvas.width, snapCanvas.height);
            const dataUrl = snapCanvas.toDataURL("image/jpeg", 0.86);
            lastCaptureAtRef.current = Date.now();

            const nextList = currentSectors.map((s) =>
              s.index === curIdx
                ? { ...s, captured: true, sharpness: metrics.sharpness, dataUrl }
                : s
            );
            sectorsRef.current = nextList;
            setSectors(nextList);
            setFlashMsg(`✓ ${curSector.label} capturada`);
            setTimeout(() => setFlashMsg(null), 1300);

            const remaining = nextList.filter((s) => !s.captured);
            if (remaining.length === 0) {
              setCueStatus("good");
              setCueText("¡Escaneo 360° completo! Presiona Finalizar para construir el mapa y acabados.");
              speakCue("Escaneo completo. Ya puedes finalizar para crear tu mapa.");
            } else {
              const nxt = findNextMissingSector(nextList, headingRef.current);
              if (nxt) {
                setCueStatus("good");
                const dirWord = nxt.turn === "left" ? "izquierda" : "derecha";
                setCueText(
                  `✓ ${curSector.label} lista · Gira a la ${dirWord} hacia ${nxt.sector.label} (faltan ${remaining.length})`
                );
                if (remaining.length % 2 === 0 || remaining.length === 1) {
                  speakCue(`Listo. Gira a la ${dirWord} para captar ${nxt.sector.label}`);
                }
              }
            }
          } else {
            const nxt = findNextMissingSector(currentSectors, headingRef.current);
            if (!nxt) {
              setCueStatus("good");
              setCueText("¡Todas las paredes y esquinas cubiertas (100%)! Presiona Finalizar.");
            } else if (nxt.turn === "here") {
              setCueStatus("ok");
              setCueText(`Mantén firme 1 segundo para capturar ${nxt.sector.label}...`);
            } else {
              setCueStatus("ok");
              setCueText(
                `Falta ${nxt.sector.label} · Gira a la ${nxt.turn === "left" ? "izquierda ←" : "derecha →"} (~${nxt.deltaDeg}°)`
              );
            }
          }
        }, 140);
      } catch {
        onToast("No se pudo abrir la cámara en vivo. Puedes subir un video ya grabado (.mp4/.mov).");
        onCancel();
      }
    };

    start();

    return () => {
      active = false;
      window.removeEventListener("deviceorientation", onOrientation);
      if (timerId) clearInterval(timerId);
      if (analysisId) clearInterval(analysisId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [onCancel, onToast, speakCue]);

  // Manual capture button for current sector (useful on desktops or if user wants instant snap)
  const manualCaptureCurrent = () => {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = 720;
    c.height = 480;
    c.getContext("2d")!.drawImage(vid, 0, 0, 720, 480);
    const dataUrl = c.toDataURL("image/jpeg", 0.88);

    const cur = sectorsRef.current;
    const nextMissing = cur.find((s) => !s.captured) || cur[sectorIndexFromHeading(headingRef.current)];
    if (!nextMissing) return;

    const updated = cur.map((s) =>
      s.index === nextMissing.index ? { ...s, captured: true, sharpness: 15, dataUrl } : s
    );
    sectorsRef.current = updated;
    setSectors(updated);
    // Advance simulated heading slightly if desktop without gyro
    if (!hasGyroRef.current) {
      const nxt = normalizeDeg(nextMissing.angleDeg + 45);
      headingRef.current = nxt;
      setHeadingDeg(Math.round(nxt));
    }
    setFlashMsg(`✓ ${nextMissing.label} capturada`);
    setTimeout(() => setFlashMsg(null), 1100);
  };

  const finishScan = () => {
    const captured = sectorsRef.current.filter((s) => s.captured && s.dataUrl);
    const rec = recorderRef.current;
    const finalize = (videoUrl: string) => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      onCompleteScan({
        videoUrl,
        videoLabel: `Escaneo Guiado 360° (${captured.length}/8 zonas)`,
        capturedSectors: captured,
      });
    };

    if (rec && rec.state !== "inactive") {
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "video/webm" });
        finalize(URL.createObjectURL(blob));
      };
      rec.stop();
    } else {
      const blob = new Blob(chunksRef.current, { type: "video/webm" });
      finalize(URL.createObjectURL(blob));
    }
  };

  const capturedCount = sectors.filter((s) => s.captured).length;
  const coveragePct = Math.round((capturedCount / sectors.length) * 100);
  const nextTarget = findNextMissingSector(sectors, headingDeg);

  return (
    <div className="panel-card" style={{ gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Compass size={17} color="var(--accent-primary)" />
          <strong>Escáner Guiado en Vivo (360° · Paredes y Rincones)</strong>
          <span className="ai-badge">
            {hasGyro ? "Giroscopio activo" : "Flujo óptico visual"} · {coveragePct}%
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={() => setVoiceGuide((v) => !v)}
            title={voiceGuide ? "Silenciar guía de voz" : "Activar guía hablada"}
          >
            {voiceGuide ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
          <button type="button" className="btn btn-sm" onClick={manualCaptureCurrent} disabled={!cameraReady}>
            <Camera size={14} />
            Capturar Esquina Ahora
          </button>
          <button type="button" className="btn btn-sm btn-warm" onClick={finishScan}>
            <Square size={13} />
            Finalizar ({recordSec}s)
          </button>
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </div>

      {/* Live AR HUD Camera Viewport */}
      <div
        className="annotator-canvas-box"
        style={{ position: "relative", aspectRatio: "16 / 9", background: "#141312" }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />

        {/* Real-Time Detected Vertical Architectural Corner / Rincón Line */}
        {cornerX !== null && (
          <div
            style={{
              position: "absolute",
              top: "14%",
              bottom: "18%",
              left: `${cornerX * 100}%`,
              width: 2,
              background: "rgba(92, 224, 152, 0.85)",
              boxShadow: "0 0 10px rgba(92, 224, 152, 0.7)",
              pointerEvents: "none",
            }}
          >
            <span
              style={{
                position: "absolute",
                top: -20,
                left: -34,
                padding: "2px 6px",
                borderRadius: 4,
                background: "rgba(24, 23, 21, 0.78)",
                color: "#7BF0B0",
                fontSize: 10,
                fontWeight: 700,
                whiteSpace: "nowrap",
              }}
            >
              Rincón detectado
            </span>
          </div>
        )}

        {/* Horizon & Floor Framing Guides */}
        <div
          style={{
            position: "absolute",
            inset: "16% 12%",
            border: "1.5px dashed rgba(255,255,255,0.35)",
            borderRadius: 12,
            pointerEvents: "none",
          }}
        />

        {/* Directional Arrow to Missing Wall / Corner */}
        {nextTarget && nextTarget.turn !== "here" && (
          <div
            style={{
              position: "absolute",
              top: "50%",
              transform: "translateY(-50%)",
              ...(nextTarget.turn === "left" ? { left: 16 } : { right: 16 }),
              padding: "10px 14px",
              borderRadius: 12,
              background: "rgba(194, 106, 71, 0.92)",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontWeight: 700,
              fontSize: 13,
              boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
              pointerEvents: "none",
            }}
          >
            {nextTarget.turn === "left" && <ArrowLeft size={18} />}
            <span>{nextTarget.sector.label}</span>
            {nextTarget.turn === "right" && <ArrowRight size={18} />}
          </div>
        )}

        {/* 360° Top-Down Radar Ring (Green = Captured, Terracotta = Missing!) */}
        <div
          style={{
            position: "absolute",
            top: 12,
            right: 12,
            width: 112,
            height: 112,
            borderRadius: "50%",
            background: "rgba(20, 19, 17, 0.78)",
            border: "1px solid rgba(255,255,255,0.22)",
            display: "grid",
            placeItems: "center",
            pointerEvents: "none",
          }}
        >
          <svg viewBox="-60 -60 120 120" width="108" height="108">
            {sectors.map((s) => {
              const a0 = ((s.angleDeg - 21 - 90) * Math.PI) / 180;
              const a1 = ((s.angleDeg + 21 - 90) * Math.PI) / 180;
              const r = 44;
              const x0 = Math.cos(a0) * r;
              const y0 = Math.sin(a0) * r;
              const x1 = Math.cos(a1) * r;
              const y1 = Math.sin(a1) * r;
              return (
                <path
                  key={s.index}
                  d={`M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`}
                  fill="none"
                  stroke={s.captured ? "#58C88A" : s.kind === "esquina" ? "#E27D57" : "rgba(255,255,255,0.34)"}
                  strokeWidth={s.captured ? 8 : 6}
                  strokeLinecap="round"
                />
              );
            })}
            {/* Current Heading Pointer */}
            <g transform={`rotate(${headingDeg})`}>
              <polygon points="0,-32 6,-12 0,-16 -6,-12" fill="#FFFFFF" />
            </g>
            <text x="0" y="6" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="700" fontFamily="monospace">
              {coveragePct}%
            </text>
          </svg>
        </div>

        {/* Capture Flash Confirmation */}
        {flashMsg && (
          <div
            style={{
              position: "absolute",
              top: 14,
              left: 14,
              padding: "7px 12px",
              borderRadius: 99,
              background: "#2E7D54",
              color: "#FFFFFF",
              fontSize: 12.5,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <CheckCircle2 size={14} />
            {flashMsg}
          </div>
        )}

        {/* Bottom Real-Time Visual Cue Banner */}
        <div
          style={{
            position: "absolute",
            bottom: 12,
            left: 14,
            right: 14,
            padding: "9px 14px",
            borderRadius: 10,
            background:
              cueStatus === "warn"
                ? "rgba(184, 68, 58, 0.9)"
                : cueStatus === "good"
                ? "rgba(46, 125, 84, 0.9)"
                : "rgba(20, 19, 17, 0.85)",
            color: "#FFFFFF",
            fontSize: 13,
            fontWeight: 600,
            textAlign: "center",
            pointerEvents: "none",
          }}
        >
          {cueText}
        </div>
      </div>

      {/* 8-Sector Wall & Corner Checklist Pills */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {sectors.map((s) => (
          <span
            key={s.index}
            style={{
              padding: "4px 9px",
              borderRadius: 99,
              fontSize: 11.5,
              fontWeight: 600,
              background: s.captured ? "var(--accent-sage-soft)" : "var(--bg-subtle)",
              color: s.captured ? "var(--accent-sage)" : "var(--ink-secondary)",
              border: `1px solid ${s.captured ? "rgba(74,120,92,0.3)" : "var(--border-subtle)"}`,
            }}
          >
            {s.captured ? "✓ " : "○ "}
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
