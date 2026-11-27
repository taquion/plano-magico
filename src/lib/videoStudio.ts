import {
  FloorMaterial,
  FurnitureItem,
  LightingPreset,
  Opening,
  ProjectPhoto,
  RenderStyle,
  Room,
} from "@/types/plan";
import { makeId } from "@/lib/units";
import { FURNITURE_CATALOG } from "@/lib/templates";

export interface ExtractedKeyframe {
  id: string;
  timeSec: number;
  dataUrl: string;
  width: number;
  height: number;
  brightness: number; // 0..1
  edgeScore: number; // 0..1
  dominantFloor: FloorMaterial;
  sceneDiff: number; // difference vs previous frame (detects moving into a new room)
}

export interface VideoPlanReconstruction {
  rooms: Room[];
  openings: Opening[];
  furniture: FurnitureItem[];
  photos: ProjectPhoto[];
  summary: string;
  engine: "local" | "gemini";
}

export type VideoRenderPreset = RenderStyle | "cad_animado" | "blueprint_animado";

function classifyFloorMaterial(r: number, g: number, b: number): FloorMaterial {
  const lum = (r + g + b) / 3;
  const warmth = r - b;
  if (g > r + 14 && g > b + 14) return "grass";
  if (warmth > 36 && r > 155 && g < 155) return "terracotta";
  if (warmth > 22 && lum > 105 && lum < 215) return "wood";
  if (lum >= 210 && Math.abs(r - b) < 18) return "marble";
  if (lum < 145 && Math.abs(r - b) < 16) return "concrete";
  return "tile";
}

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    const onSeeked = () => {
      video.removeEventListener("seeked", onSeeked);
      resolve();
    };
    video.addEventListener("seeked", onSeeked);
    video.currentTime = Math.max(0, Math.min(video.duration || 0, time));
  });
}

/**
 * Extracts crisp evenly-spaced keyframes from any uploaded or recorded video file
 * and computes visual spatial heuristics (floor tone, brightness, edge density, scene transitions).
 */
export async function extractVideoKeyframes(
  videoUrl: string,
  frameCount = 6,
  onProgress?: (pct: number) => void
): Promise<{ frames: ExtractedKeyframe[]; durationSec: number }> {
  const video = document.createElement("video");
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = "anonymous";

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("No se pudo leer el archivo de video."));
  });

  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4;
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const targetW = Math.min(720, vw);
  const targetH = Math.round((vh / vw) * targetW);

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d")!;

  const frames: ExtractedKeyframe[] = [];
  let prevSample: Float32Array | null = null;

  for (let i = 0; i < frameCount; i++) {
    const t = frameCount === 1 ? 0 : (duration * (i + 0.35)) / frameCount;
    await seekVideo(video, Math.min(duration - 0.05, t));
    ctx.drawImage(video, 0, 0, targetW, targetH);

    const imgData = ctx.getImageData(0, 0, targetW, targetH).data;

    // Sample floor band (bottom 25% of frame) + brightness + edge energy
    let rSum = 0,
      gSum = 0,
      bSum = 0,
      fCount = 0;
    let lumSum = 0,
      edgeSum = 0,
      totalSamples = 0;

    const sampleVec = new Float32Array(64);
    let sIdx = 0;

    for (let y = 2; y < targetH - 2; y += 6) {
      for (let x = 2; x < targetW - 2; x += 6) {
        const p = (y * targetW + x) * 4;
        const r = imgData[p];
        const g = imgData[p + 1];
        const b = imgData[p + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        lumSum += lum;

        const pr = (y * targetW + (x + 2)) * 4;
        const lumR = 0.299 * imgData[pr] + 0.587 * imgData[pr + 1] + 0.114 * imgData[pr + 2];
        edgeSum += Math.abs(lum - lumR);
        totalSamples++;

        if (y > targetH * 0.74) {
          rSum += r;
          gSum += g;
          bSum += b;
          fCount++;
        }

        if (sIdx < 64 && totalSamples % 28 === 0) {
          sampleVec[sIdx++] = lum / 255;
        }
      }
    }

    let sceneDiff = 0;
    if (prevSample) {
      let diffAcc = 0;
      for (let k = 0; k < 64; k++) diffAcc += Math.abs(sampleVec[k] - prevSample[k]);
      sceneDiff = Math.min(1, diffAcc / 16);
    }
    prevSample = sampleVec;

    const dominantFloor =
      fCount > 0 ? classifyFloorMaterial(rSum / fCount, gSum / fCount, bSum / fCount) : "wood";

    frames.push({
      id: makeId("kf"),
      timeSec: Number(t.toFixed(1)),
      dataUrl: canvas.toDataURL("image/jpeg", 0.86),
      width: targetW,
      height: targetH,
      brightness: Math.min(1, lumSum / Math.max(1, totalSamples * 255)),
      edgeScore: Math.min(1, edgeSum / Math.max(1, totalSamples * 42)),
      dominantFloor,
      sceneDiff,
    });

    onProgress?.(Math.round(((i + 1) / frameCount) * 100));
  }

  return { frames, durationSec: duration };
}

/**
 * Generates an architectural floor plan reconstruction from video keyframes locally (free fallback).
 * Uses scene transitions to segment distinct rooms, brightness to infer windows,
 * floor-band color for material classification, and optional user-calibrated reference width.
 */
export function reconstructPlanLocallyFromVideo(
  frames: ExtractedKeyframe[],
  options: {
    referenceLengthMeters?: number;
    spaceHint?: "auto" | "single_room" | "apartment";
    projectLabel?: string;
  } = {}
): VideoPlanReconstruction {
  const refWidth = Math.max(2.4, Math.min(14, options.referenceLengthMeters || 4.4));

  // Estimate number of distinct rooms from scene transitions across walkthrough
  const cutCount = frames.filter((f, idx) => idx > 0 && f.sceneDiff > 0.24).length;
  let roomCount =
    options.spaceHint === "single_room"
      ? 1
      : options.spaceHint === "apartment"
      ? Math.max(3, Math.min(4, cutCount + 2))
      : Math.max(1, Math.min(4, cutCount + 1));

  if (frames.length <= 2 && options.spaceHint === "auto") roomCount = 1;

  const defaultNames = [
    ["Espacio Principal"],
    ["Sala / Estancia", "Recámara"],
    ["Sala / Estancia", "Cocina / Comedor", "Recámara"],
    ["Sala", "Comedor / Cocina", "Recámara", "Baño"],
  ];
  const names = defaultNames[Math.min(3, roomCount - 1)];

  const rooms: Room[] = [];
  const openings: Opening[] = [];
  const furniture: FurnitureItem[] = [];
  const photos: ProjectPhoto[] = [];

  let cursorX = 0;
  let cursorY = 0;

  for (let i = 0; i < roomCount; i++) {
    const f = frames[Math.min(frames.length - 1, Math.floor((i * frames.length) / roomCount))] || frames[0];
    const name = names[i];
    const isBath = name === "Baño";
    const w = isBath ? Number(Math.max(2.0, refWidth * 0.55).toFixed(2)) : Number(refWidth.toFixed(2));
    const aspect = f ? Math.max(0.72, Math.min(1.18, 0.8 + f.edgeScore * 0.35)) : 0.85;
    const h = isBath ? Number(Math.max(2.2, w * 1.1).toFixed(2)) : Number((w * aspect).toFixed(2));

    const room: Room = {
      id: makeId("vroom"),
      name,
      x: Number(cursorX.toFixed(2)),
      y: Number(cursorY.toFixed(2)),
      width: w,
      height: h,
      wallThickness: isBath ? 0.14 : 0.16,
      ceilingHeight: 2.65,
      floorMaterial: isBath ? "marble" : f?.dominantFloor || "wood",
      wallColor: "#F7F4EE",
      notes: `Reconstruido desde recorrido de video (fotograma ${f ? f.timeSec + "s" : "0s"}).`,
    };
    rooms.push(room);

    // Infer window if frame brightness indicates daylight opening
    if (!f || f.brightness > 0.42) {
      openings.push({
        id: makeId("vop"),
        type: "window",
        x: Number((room.x + room.width * 0.5).toFixed(2)),
        y: room.y,
        width: Number(Math.min(2.0, room.width * 0.42).toFixed(2)),
        rotation: 0,
      });
    }

    // Connect adjacent rooms with door/arch
    if (i > 0) {
      const prev = rooms[i - 1];
      const sameRow = Math.abs(prev.y - room.y) < 0.05;
      openings.push({
        id: makeId("vop"),
        type: isBath ? "door" : "arch",
        x: sameRow ? room.x : Number((room.x + room.width * 0.45).toFixed(2)),
        y: sameRow ? Number((room.y + Math.min(prev.height, room.height) * 0.5).toFixed(2)) : room.y,
        width: isBath ? 0.85 : 1.4,
        rotation: sameRow ? 90 : 0,
      });
    } else {
      // Main entrance door on first room
      openings.push({
        id: makeId("vop"),
        type: "door",
        x: Number((room.x + room.width * 0.28).toFixed(2)),
        y: Number((room.y + room.height).toFixed(2)),
        width: 0.92,
        rotation: 0,
        flip: true,
      });
    }

    // Place representative scaled furniture per detected space
    const addFurn = (kind: FurnitureItem["kind"], rx: number, ry: number, rot = 0) => {
      const spec = FURNITURE_CATALOG.find((c) => c.kind === kind);
      if (!spec) return;
      furniture.push({
        id: makeId("vfurn"),
        kind: spec.kind,
        label: spec.label,
        x: Number((room.x + room.width * rx).toFixed(2)),
        y: Number((room.y + room.height * ry).toFixed(2)),
        width: Math.min(spec.width, room.width - 0.5),
        depth: Math.min(spec.depth, room.height - 0.5),
        rotation: rot,
        color: spec.color,
      });
    };

    if (name.includes("Sala") || name.includes("Principal")) {
      addFurn("sofa", 0.5, 0.34, 0);
      addFurn("coffee_table", 0.5, 0.64, 0);
      addFurn("plant", 0.16, 0.2, 0);
    } else if (name.includes("Cocina") || name.includes("Comedor")) {
      addFurn("dining_table", 0.35, 0.5, 0);
      addFurn("stove", 0.84, 0.32, 90);
      addFurn("fridge", 0.84, 0.72, 90);
    } else if (name.includes("Recámara")) {
      addFurn("bed_queen", 0.5, 0.48, 0);
      addFurn("wardrobe", 0.86, 0.5, 90);
    } else if (isBath) {
      addFurn("shower", 0.72, 0.28, 0);
      addFurn("toilet", 0.28, 0.76, 0);
      addFurn("vanity", 0.28, 0.35, 90);
    }

    // Attach keyframe as pinned project photo!
    if (f) {
      photos.push({
        id: makeId("vph"),
        title: `Video (${f.timeSec}s) — ${name}`,
        roomId: room.id,
        dataUrl: f.dataUrl,
        createdAt: new Date().toISOString(),
        notes: `Fotograma clave extraído automáticamente del video.`,
        pinX: Number((room.x + room.width * 0.5).toFixed(2)),
        pinY: Number((room.y + room.height * 0.5).toFixed(2)),
        annotations: [],
      });
    }

    // Advance layout grid (2 rooms per row cleanly aligned)
    if (i % 2 === 0) {
      cursorX += w;
    } else {
      cursorX = 0;
      cursorY += Math.max(rooms[i - 1].height, h);
    }
  }

  const totalArea = rooms.reduce((acc, r) => acc + r.width * r.height, 0);
  return {
    rooms,
    openings,
    furniture,
    photos,
    engine: "local",
    summary: `Se analizaron ${frames.length} fotogramas del video y se reconstruyeron ${rooms.length} espacio(s) editables con un área estimada de ${totalArea.toFixed(2)} m².`,
  };
}

/**
 * Draws a single stylized video frame (Architectural Render or Live Animated CAD/Blueprint)
 * onto an HTML5 Canvas with real-time split-screen before/after comparison.
 */
export function drawStylizedVideoFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  preset: VideoRenderPreset,
  lighting: LightingPreset,
  splitPercent: number // 0 = 100% rendered, 50 = split screen, 100 = original
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx || !video.videoWidth || !video.videoHeight) return;

  const w = canvas.width;
  const h = canvas.height;
  const splitX = Math.round((splitPercent / 100) * w);

  // 1. Draw rendered right side (or full canvas)
  ctx.save();
  if (preset === "cad_animado" || preset === "blueprint_animado") {
    // Fast real-time architectural edge shader on downscaled work buffer for smooth 30fps
    const scale = 0.5;
    const sw = Math.max(160, Math.round(w * scale));
    const sh = Math.max(120, Math.round(h * scale));
    const tmp = document.createElement("canvas");
    tmp.width = sw;
    tmp.height = sh;
    const tctx = tmp.getContext("2d")!;
    tctx.drawImage(video, 0, 0, sw, sh);
    const img = tctx.getImageData(0, 0, sw, sh);
    const d = img.data;
    const out = tctx.createImageData(sw, sh);
    const od = out.data;

    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        const idx = (y * sw + x) * 4;
        const idxR = idx + 4;
        const idxD = idx + sw * 4;
        const l0 = 0.3 * d[idx] + 0.59 * d[idx + 1] + 0.11 * d[idx + 2];
        const lR = 0.3 * d[idxR] + 0.59 * d[idxR + 1] + 0.11 * d[idxR + 2];
        const lD = 0.3 * d[idxD] + 0.59 * d[idxD + 1] + 0.11 * d[idxD + 2];
        const edge = Math.min(1, (Math.abs(l0 - lR) + Math.abs(l0 - lD)) / 42);
        const ink = edge > 0.18 ? Math.min(1, edge * 1.45) : 0;
        if (preset === "blueprint_animado") {
          od[idx] = Math.round(16 + 225 * ink);
          od[idx + 1] = Math.round(58 + 190 * ink);
          od[idx + 2] = Math.round(98 + 155 * ink);
          od[idx + 3] = 255;
        } else {
          od[idx] = Math.round(252 - 228 * ink);
          od[idx + 1] = Math.round(249 - 226 * ink);
          od[idx + 2] = Math.round(243 - 222 * ink);
          od[idx + 3] = 255;
        }
      }
    }
    tctx.putImageData(out, 0, 0);
    ctx.drawImage(tmp, 0, 0, w, h);
  } else {
    // Architectural Render Style + Lighting Color Grading Pass
    let filter = "contrast(1.08) saturate(1.16) brightness(1.03)";
    if (preset === "mexicano_contemporaneo") {
      filter = "contrast(1.10) saturate(1.24) sepia(0.18) brightness(1.02)";
    } else if (preset === "minimalista") {
      filter = "contrast(1.06) saturate(0.76) brightness(1.08)";
    } else if (preset === "clasico") {
      filter = "contrast(1.09) saturate(1.05) sepia(0.10) brightness(1.01)";
    } else if (preset === "industrial") {
      filter = "contrast(1.18) saturate(0.72) brightness(0.96)";
    } else if (preset === "japandi") {
      filter = "contrast(1.04) saturate(0.92) sepia(0.12) brightness(1.04)";
    }

    if (lighting === "atardecer") {
      filter += " sepia(0.22) saturate(1.25)";
    } else if (lighting === "noche") {
      filter += " brightness(0.76) contrast(1.18)";
    }

    ctx.filter = filter;
    ctx.drawImage(video, 0, 0, w, h);
    ctx.filter = "none";

    // Architectural studio sunlight / warm lamp bloom overlay
    const grad = ctx.createRadialGradient(
      lighting === "atardecer" ? w * 0.8 : w * 0.22,
      h * 0.16,
      20,
      w * 0.5,
      h * 0.5,
      w * 0.85
    );
    if (lighting === "noche") {
      grad.addColorStop(0, "rgba(255, 206, 134, 0.24)");
      grad.addColorStop(1, "rgba(12, 18, 30, 0.28)");
    } else if (lighting === "atardecer") {
      grad.addColorStop(0, "rgba(255, 174, 98, 0.30)");
      grad.addColorStop(1, "rgba(90, 44, 24, 0.08)");
    } else {
      grad.addColorStop(0, "rgba(255, 252, 240, 0.24)");
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();

  // 2. Draw original video on left side of split divider
  if (splitX > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, h);
    ctx.clip();
    ctx.drawImage(video, 0, 0, w, h);
    ctx.restore();

    if (splitX < w) {
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, h);
      ctx.stroke();
    }
  }
}

/**
 * Generates a synthetic architectural walkthrough demo video in-browser (WebM blob URL)
 * so Mom can test Video → Plano and Video → Render immediately in 1 click even without uploading a file!
 */
export async function generateDemoWalkthroughVideo(): Promise<string> {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 420;
  const ctx = c.getContext("2d")!;

  const stream = c.captureStream(24);
  const recorder = new MediaRecorder(stream, {
    mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : "video/webm",
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<string>((resolve) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: "video/webm" });
      resolve(URL.createObjectURL(blob));
    };
  });

  recorder.start();

  const totalFrames = 64;
  for (let f = 0; f < totalFrames; f++) {
    const p = f / totalFrames;
    // Simulate walking from Sala (wood) -> Cocina (tile) -> Recámara (warm wood)
    const scene = p < 0.36 ? 0 : p < 0.68 ? 1 : 2;
    const pan = (p * 3 - scene) * 90;

    // Ceiling & walls
    ctx.fillStyle = scene === 1 ? "#EAE6DF" : "#F3ECE1";
    ctx.fillRect(0, 0, 640, 265);
    // Floor
    ctx.fillStyle = scene === 1 ? "#DCD9D3" : "#C9A57C";
    ctx.fillRect(0, 265, 640, 155);

    // Perspective wall corner & architectural trim
    const cornerX = 320 - pan + 45;
    ctx.strokeStyle = "rgba(60, 52, 44, 0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cornerX, 0);
    ctx.lineTo(cornerX, 265);
    ctx.lineTo(0, 355);
    ctx.moveTo(cornerX, 265);
    ctx.lineTo(640, 355);
    ctx.stroke();

    // Daylight window on left wall
    ctx.fillStyle = "#F5FBFF";
    ctx.fillRect(70 - pan * 0.5, 64, 150, 145);
    ctx.strokeStyle = "#8C6846";
    ctx.lineWidth = 6;
    ctx.strokeRect(70 - pan * 0.5, 64, 150, 145);

    // Furniture silhouette per room
    if (scene === 0) {
      // Sofa
      ctx.fillStyle = "#C7B8A5";
      ctx.fillRect(350 - pan * 0.6, 195, 210, 95);
      ctx.fillStyle = "#9C7A54";
      ctx.fillRect(390 - pan * 0.6, 295, 130, 42);
    } else if (scene === 1) {
      // Kitchen cabinets & fridge
      ctx.fillStyle = "#7D8084";
      ctx.fillRect(340 - pan * 0.6, 170, 200, 110);
      ctx.fillStyle = "#CFD5DB";
      ctx.fillRect(545 - pan * 0.6, 95, 76, 185);
    } else {
      // Bed + headboard
      ctx.fillStyle = "#9C7552";
      ctx.fillRect(340 - pan * 0.6, 155, 210, 65);
      ctx.fillStyle = "#ECE4D9";
      ctx.fillRect(330 - pan * 0.6, 210, 230, 90);
    }

    ctx.fillStyle = "rgba(24,23,21,0.68)";
    ctx.fillRect(16, 16, 230, 28);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "600 13px sans-serif";
    ctx.fillText(
      scene === 0 ? "Recorrido Demo · Sala" : scene === 1 ? "Recorrido Demo · Cocina" : "Recorrido Demo · Recámara",
      26,
      35
    );

    await new Promise((r) => setTimeout(r, 42));
  }

  recorder.stop();
  return done;
}
