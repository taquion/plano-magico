export interface ScanSector {
  index: number; // 0..7 (every 45 degrees)
  angleDeg: number;
  label: string;
  kind: "pared" | "esquina";
  captured: boolean;
  sharpness: number;
  dataUrl?: string;
}

export interface LiveFrameMetrics {
  sharpness: number; // Higher = crisper focus
  motionDelta: number; // Higher = panning too fast
  panDeltaDeg: number; // Estimated horizontal camera pan via optical flow (fallback when no gyro)
  cornerColumnNorm: number | null; // 0..1 horizontal position of strongest vertical corner edge
  cornerStrength: number; // 0..1
  floorVisible: boolean;
  ceilingVisible: boolean;
  isDark: boolean;
}

export function createInitialScanSectors(): ScanSector[] {
  return [
    { index: 0, angleDeg: 0, label: "Pared Norte", kind: "pared", captured: false, sharpness: 0 },
    { index: 1, angleDeg: 45, label: "Esquina NE", kind: "esquina", captured: false, sharpness: 0 },
    { index: 2, angleDeg: 90, label: "Pared Este", kind: "pared", captured: false, sharpness: 0 },
    { index: 3, angleDeg: 135, label: "Esquina SE", kind: "esquina", captured: false, sharpness: 0 },
    { index: 4, angleDeg: 180, label: "Pared Sur", kind: "pared", captured: false, sharpness: 0 },
    { index: 5, angleDeg: 225, label: "Esquina SO", kind: "esquina", captured: false, sharpness: 0 },
    { index: 6, angleDeg: 270, label: "Pared Oeste", kind: "pared", captured: false, sharpness: 0 },
    { index: 7, angleDeg: 315, label: "Esquina NO", kind: "esquina", captured: false, sharpness: 0 },
  ];
}

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function sectorIndexFromHeading(headingDeg: number): number {
  const norm = normalizeDeg(headingDeg);
  return Math.floor(((norm + 22.5) % 360) / 45);
}

/**
 * Computes shortest angular direction ("left" | "right" | "here") to the nearest missing sector.
 */
export function findNextMissingSector(
  sectors: ScanSector[],
  currentHeadingDeg: number
): { sector: ScanSector; turn: "left" | "right" | "here"; deltaDeg: number } | null {
  const missing = sectors.filter((s) => !s.captured);
  if (missing.length === 0) return null;

  const cur = normalizeDeg(currentHeadingDeg);
  let best = missing[0];
  let bestSigned = 180;

  for (const s of missing) {
    let diff = s.angleDeg - cur;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    if (Math.abs(diff) < Math.abs(bestSigned)) {
      bestSigned = diff;
      best = s;
    }
  }

  const turn =
    Math.abs(bestSigned) <= 18 ? "here" : bestSigned > 0 ? "right" : "left";
  return { sector: best, turn, deltaDeg: Math.round(Math.abs(bestSigned)) };
}

/**
 * Real-time lightweight computer vision analyzer run on a 120x90 grayscale buffer:
 * - Laplacian focus sharpness score
 * - Motion blur detection
 * - 1D horizontal shift optical flow (enables 360° tracking even on laptops without gyro!)
 * - Vertical architectural corner / rincón line detector
 * - Floor & ceiling band visibility checks
 */
export function analyzeLiveCameraFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  prevGray: Float32Array | null
): { metrics: LiveFrameMetrics; gray: Float32Array } {
  const data = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);

  let lumSum = 0;
  let floorEdge = 0;
  let ceilEdge = 0;

  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const g = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    gray[i] = g;
    lumSum += g;
  }

  // Laplacian sharpness & vertical column edge accumulator for corner (rincón) detection
  let lapSum = 0;
  let lapCount = 0;
  const colEdges = new Float32Array(w);
  const yWallStart = Math.floor(h * 0.2);
  const yWallEnd = Math.floor(h * 0.78);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap = Math.abs(
        4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - w] - gray[idx + w]
      );
      lapSum += lap;
      lapCount++;

      const gx = Math.abs(gray[idx + 1] - gray[idx - 1]);
      if (y >= yWallStart && y <= yWallEnd) {
        colEdges[x] += gx;
      } else if (y > yWallEnd) {
        floorEdge += lap;
      } else {
        ceilEdge += lap;
      }
    }
  }

  // Find strongest vertical corner column inside the central 70% of frame
  let maxCol = 0;
  let maxColVal = 0;
  let avgColVal = 0;
  const xMin = Math.floor(w * 0.15);
  const xMax = Math.floor(w * 0.85);
  for (let x = xMin; x < xMax; x++) {
    avgColVal += colEdges[x];
    if (colEdges[x] > maxColVal) {
      maxColVal = colEdges[x];
      maxCol = x;
    }
  }
  avgColVal /= Math.max(1, xMax - xMin);
  const cornerRatio = avgColVal > 1 ? maxColVal / avgColVal : 0;
  const cornerStrength = Math.min(1, Math.max(0, (cornerRatio - 1.35) / 1.4));
  const cornerColumnNorm = cornerStrength > 0.25 ? maxCol / w : null;

  // Frame motion + 1D horizontal optical flow pan estimation (fallback when no gyroscope)
  let motionDelta = 0;
  let panDeltaDeg = 0;

  if (prevGray && prevGray.length === gray.length) {
    let diffSum = 0;
    const midY0 = Math.floor(h * 0.28);
    const midY1 = Math.floor(h * 0.72);

    // 1D horizontal strip profiles for fast robust pan shift matching
    const curProf = new Float32Array(w);
    const prevProf = new Float32Array(w);
    let cnt = 0;
    for (let y = midY0; y < midY1; y += 2) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        curProf[x] += gray[idx];
        prevProf[x] += prevGray[idx];
        diffSum += Math.abs(gray[idx] - prevGray[idx]);
        cnt++;
      }
    }
    motionDelta = diffSum / Math.max(1, cnt);

    // Search horizontal shift [-10..+10] pixels minimizing SAD
    let bestShift = 0;
    let bestErr = Infinity;
    const margin = 12;
    for (let shift = -10; shift <= 10; shift++) {
      let err = 0;
      for (let x = margin; x < w - margin; x++) {
        err += Math.abs(curProf[x] - prevProf[x + shift]);
      }
      if (err < bestErr) {
        bestErr = err;
        bestShift = shift;
      }
    }
    // Assume ~60° horizontal FOV across width w -> degrees per pixel ≈ 60 / w
    if (Math.abs(bestShift) >= 1 && motionDelta > 3.2) {
      panDeltaDeg = (bestShift / w) * 62;
    }
  }

  const avgLum = lumSum / Math.max(1, w * h);
  const sharpness = lapSum / Math.max(1, lapCount);
  const floorPixels = Math.max(1, (h - yWallEnd) * w);
  const ceilPixels = Math.max(1, yWallStart * w);

  return {
    gray,
    metrics: {
      sharpness,
      motionDelta,
      panDeltaDeg,
      cornerColumnNorm,
      cornerStrength,
      floorVisible: floorEdge / floorPixels > 2.4,
      ceilingVisible: ceilEdge / ceilPixels > 1.8,
      isDark: avgLum < 52,
    },
  };
}
