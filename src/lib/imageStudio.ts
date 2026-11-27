import { DrawingStyle, FloorPlanProject, LightingPreset, RenderStyle, Wall } from "@/types/plan";
import { FLOOR_MATERIALS, RENDER_STYLES } from "@/lib/templates";
import { makeId } from "@/lib/units";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

/**
 * Converts a photograph (or room snapshot) into a high-contrast architectural drawing
 * using client-side Sobel edge detection + architectural drafting styles (100% free & instant).
 */
export async function photoToArchitecturalDrawing(
  sourceUrl: string,
  style: DrawingStyle,
  options: { detail?: number; contrast?: number; projectTitle?: string } = {}
): Promise<string> {
  const img = await loadImage(sourceUrl);
  const maxDim = 1100;
  const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(320, Math.round(img.width * ratio));
  const h = Math.max(240, Math.round(img.height * ratio));

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sctx = srcCanvas.getContext("2d")!;
  sctx.drawImage(img, 0, 0, w, h);

  const srcData = sctx.getImageData(0, 0, w, h);
  const d = srcData.data;

  // Grayscale buffer
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    gray[i] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
  }

  // Light 3x3 box blur to suppress sensor noise while keeping architectural edges sharp
  const smooth = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      smooth[idx] =
        (gray[idx - w - 1] +
          gray[idx - w] * 2 +
          gray[idx - w + 1] +
          gray[idx - 1] * 2 +
          gray[idx] * 4 +
          gray[idx + 1] * 2 +
          gray[idx + w - 1] +
          gray[idx + w] * 2 +
          gray[idx + w + 1]) /
        16;
    }
  }

  const outCanvas = document.createElement("canvas");
  outCanvas.width = w;
  outCanvas.height = h;
  const octx = outCanvas.getContext("2d")!;
  const outImg = octx.createImageData(w, h);
  const od = outImg.data;

  const detail = options.detail ?? 1.15;
  const contrast = options.contrast ?? 1.25;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -smooth[idx - w - 1] +
        smooth[idx - w + 1] -
        2 * smooth[idx - 1] +
        2 * smooth[idx + 1] -
        smooth[idx + w - 1] +
        smooth[idx + w + 1];
      const gy =
        -smooth[idx - w - 1] -
        2 * smooth[idx - w] -
        smooth[idx - w + 1] +
        smooth[idx + w - 1] +
        2 * smooth[idx + w] +
        smooth[idx + w + 1];

      const mag = Math.min(255, Math.hypot(gx, gy) * 0.68 * detail);
      const edgeNorm = Math.min(1, Math.pow(mag / 160, contrast));
      const p = idx * 4;

      if (style === "plano_azul") {
        // Classic cyanotype blueprint
        const bgR = 16;
        const bgG = 56;
        const bgB = 94;
        const line = edgeNorm > 0.16 ? Math.min(1, edgeNorm * 1.45) : 0;
        od[p] = Math.round(bgR + (238 - bgR) * line);
        od[p + 1] = Math.round(bgG + (247 - bgG) * line);
        od[p + 2] = Math.round(bgB + (255 - bgB) * line);
        od[p + 3] = 255;
      } else if (style === "tinta_arquitectonica") {
        // Warm sepia ink + subtle hatching in shadows
        const lum = smooth[idx] / 255;
        const hatch = lum < 0.38 && (x + y) % 5 === 0 ? 0.25 : 0;
        const ink = Math.min(1, (edgeNorm > 0.14 ? edgeNorm * 1.35 : 0) + hatch);
        od[p] = Math.round(248 - ink * 204);
        od[p + 1] = Math.round(242 - ink * 208);
        od[p + 2] = Math.round(230 - ink * 204);
        od[p + 3] = 255;
      } else if (style === "acuarela_suave") {
        // Soft desaturated watercolor wash + fine ink linework
        const ink = edgeNorm > 0.22 ? Math.min(0.85, edgeNorm * 1.2) : 0;
        const r = Math.min(255, d[p] * 0.72 + 72);
        const g = Math.min(255, d[p + 1] * 0.72 + 70);
        const b = Math.min(255, d[p + 2] * 0.72 + 66);
        od[p] = Math.round(r * (1 - ink) + 34 * ink);
        od[p + 1] = Math.round(g * (1 - ink) + 31 * ink);
        od[p + 2] = Math.round(b * (1 - ink) + 28 * ink);
        od[p + 3] = 255;
      } else if (style === "boceto_lapiz") {
        // Graphite pencil sketch on cotton paper
        const grain = ((x * 37 + y * 17) % 13) - 6;
        const tone = Math.max(0, Math.min(255, 249 - edgeNorm * 215 - (1 - smooth[idx] / 255) * 32 + grain));
        od[p] = tone;
        od[p + 1] = Math.max(0, tone - 2);
        od[p + 2] = Math.max(0, tone - 5);
        od[p + 3] = 255;
      } else {
        // cad_tecnico — crisp black CAD lines on clean architectural paper
        const ink = edgeNorm > 0.17 ? Math.min(1, Math.pow(edgeNorm * 1.45, 1.15)) : 0;
        od[p] = Math.round(252 - ink * 232);
        od[p + 1] = Math.round(250 - ink * 230);
        od[p + 2] = Math.round(245 - ink * 226);
        od[p + 3] = 255;
      }
    }
  }

  octx.putImageData(outImg, 0, 0);

  // Add subtle architectural framing & title stamp on CAD / Blueprint styles
  if (style === "cad_tecnico" || style === "plano_azul") {
    const stroke = style === "plano_azul" ? "rgba(230,245,255,0.68)" : "rgba(30,29,27,0.72)";
    octx.strokeStyle = stroke;
    octx.lineWidth = 2;
    octx.strokeRect(14, 14, w - 28, h - 28);
    octx.lineWidth = 1;
    octx.strokeRect(19, 19, w - 38, h - 38);

    // Subtle corner ticks
    octx.fillStyle = style === "plano_azul" ? "rgba(16,56,94,0.88)" : "rgba(252,250,245,0.92)";
    octx.fillRect(w - 255, h - 54, 234, 34);
    octx.strokeRect(w - 255, h - 54, 234, 34);
    octx.fillStyle = stroke;
    octx.font = "600 11px monospace";
    octx.fillText(`PLANOMAGICO · ${options.projectTitle || "DIBUJO CAD"}`, w - 246, h - 33);
  }

  return outCanvas.toDataURL("image/png");
}

/**
 * Enhances a 3D snapshot or architectural sketch into a styled architectural render
 * locally (lighting atmosphere, warm/cool color grading, bloom, material richness) when
 * no external cloud image-gen API key is configured.
 */
export async function stylizeToArchitecturalRender(
  sourceDataUrl: string | null,
  project: FloorPlanProject,
  style: RenderStyle,
  lighting: LightingPreset
): Promise<string> {
  const w = 1200;
  const h = 840;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const preset = RENDER_STYLES[style];

  // Background atmosphere
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  if (lighting === "noche") {
    bg.addColorStop(0, "#171D27");
    bg.addColorStop(1, "#2A313D");
  } else if (lighting === "atardecer") {
    bg.addColorStop(0, "#F3D3B8");
    bg.addColorStop(1, "#D8A583");
  } else {
    bg.addColorStop(0, preset.palette.bgTop);
    bg.addColorStop(1, preset.palette.bgBottom);
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (sourceDataUrl) {
    const img = await loadImage(sourceDataUrl);
    const scale = Math.min((w - 60) / img.width, (h - 60) / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    const dx = (w - dw) / 2;
    const dy = (h - dh) / 2;

    // Color-grade & shadow presentation
    ctx.save();
    ctx.shadowColor = "rgba(20, 18, 16, 0.25)";
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    if (lighting === "atardecer") {
      ctx.filter = "contrast(1.08) saturate(1.18) sepia(0.16) brightness(1.02)";
    } else if (lighting === "noche") {
      ctx.filter = "contrast(1.14) saturate(1.05) brightness(0.84)";
    } else if (style === "mexicano_contemporaneo") {
      ctx.filter = "contrast(1.07) saturate(1.2) sepia(0.12)";
    } else if (style === "minimalista") {
      ctx.filter = "contrast(1.05) saturate(0.82) brightness(1.05)";
    } else if (style === "industrial") {
      ctx.filter = "contrast(1.16) saturate(0.75)";
    } else {
      ctx.filter = "contrast(1.06) saturate(1.12) brightness(1.03)";
    }
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();

    // Sunbeam / studio lighting overlay
    const sun = ctx.createRadialGradient(
      lighting === "atardecer" ? w * 0.82 : w * 0.2,
      h * 0.14,
      30,
      w * 0.5,
      h * 0.45,
      w * 0.78
    );
    if (lighting === "noche") {
      sun.addColorStop(0, "rgba(255, 200, 128, 0.24)");
      sun.addColorStop(1, "rgba(15, 20, 32, 0.22)");
    } else if (lighting === "atardecer") {
      sun.addColorStop(0, "rgba(255, 178, 108, 0.3)");
      sun.addColorStop(1, "rgba(120, 62, 34, 0.06)");
    } else {
      sun.addColorStop(0, "rgba(255, 250, 236, 0.28)");
      sun.addColorStop(1, "rgba(255, 255, 255, 0)");
    }
    ctx.fillStyle = sun;
    ctx.fillRect(dx, dy, dw, dh);
  } else {
    // Fallback isometric studio render directly from FloorPlanProject
    ctx.save();
    ctx.translate(w * 0.5, h * 0.26);
    const s = 34;
    const iso = (x: number, y: number, z: number) => ({
      px: (x - y) * s * 0.866,
      py: (x + y) * s * 0.5 - z * s,
    });

    for (const r of project.rooms) {
      const mat = FLOOR_MATERIALS[r.floorMaterial];
      const p1 = iso(r.x, r.y, 0);
      const p2 = iso(r.x + r.width, r.y, 0);
      const p3 = iso(r.x + r.width, r.y + r.height, 0);
      const p4 = iso(r.x, r.y + r.height, 0);
      ctx.beginPath();
      ctx.moveTo(p1.px, p1.py);
      ctx.lineTo(p2.px, p2.py);
      ctx.lineTo(p3.px, p3.py);
      ctx.lineTo(p4.px, p4.py);
      ctx.closePath();
      ctx.fillStyle = mat.fill;
      ctx.fill();
      ctx.strokeStyle = "rgba(40,36,32,0.3)";
      ctx.stroke();

      // Back walls extruded
      const wh = r.ceilingHeight || 2.7;
      const t1 = iso(r.x, r.y, wh);
      const t2 = iso(r.x + r.width, r.y, wh);
      const t4 = iso(r.x, r.y + r.height, wh);

      ctx.beginPath();
      ctx.moveTo(p1.px, p1.py);
      ctx.lineTo(p2.px, p2.py);
      ctx.lineTo(t2.px, t2.py);
      ctx.lineTo(t1.px, t1.py);
      ctx.closePath();
      ctx.fillStyle = preset.palette.wallLit;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(p1.px, p1.py);
      ctx.lineTo(p4.px, p4.py);
      ctx.lineTo(t4.px, t4.py);
      ctx.lineTo(t1.px, t1.py);
      ctx.closePath();
      ctx.fillStyle = preset.palette.wallShade;
      ctx.fill();
    }
    ctx.restore();
  }

  // Subtle architectural studio caption pill at bottom-left
  ctx.fillStyle = "rgba(24, 22, 20, 0.72)";
  ctx.fillRect(24, h - 54, 390, 32);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "600 12px sans-serif";
  ctx.fillText(
    `Render · ${preset.label} · ${lighting === "manana" ? "Luz de Mañana" : lighting === "atardecer" ? "Atardecer" : "Iluminación Nocturna"}`,
    36,
    h - 34
  );

  return canvas.toDataURL("image/png");
}

/**
 * Extracts dominant orthogonal architectural wall lines from an uploaded floorplan sketch/photo
 * and returns editable Wall entities in real-world meters.
 */
export async function extractWallsFromFloorplanImage(
  sourceUrl: string,
  targetWidthMeters = 10
): Promise<Wall[]> {
  const img = await loadImage(sourceUrl);
  const gridW = 140;
  const gridH = Math.max(80, Math.round((img.height / img.width) * gridW));

  const c = document.createElement("canvas");
  c.width = gridW;
  c.height = gridH;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, gridW, gridH);
  const data = ctx.getImageData(0, 0, gridW, gridH).data;

  // Binary dark-ink mask
  const dark = new Uint8Array(gridW * gridH);
  for (let i = 0; i < gridW * gridH; i++) {
    const p = i * 4;
    const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    dark[i] = lum < 118 ? 1 : 0;
  }

  const mPerPx = targetWidthMeters / gridW;
  const walls: Wall[] = [];

  // Scan horizontal wall runs (sampled every 3 rows to avoid duplicates)
  for (let y = 4; y < gridH - 4; y += 3) {
    let runStart = -1;
    for (let x = 0; x < gridW; x++) {
      const hit = dark[y * gridW + x] || dark[(y + 1) * gridW + x];
      if (hit && runStart === -1) runStart = x;
      if ((!hit || x === gridW - 1) && runStart !== -1) {
        const lenPx = x - runStart;
        if (lenPx >= 14) {
          walls.push({
            id: makeId("wall"),
            x1: Number((runStart * mPerPx).toFixed(2)),
            y1: Number((y * mPerPx).toFixed(2)),
            x2: Number((x * mPerPx).toFixed(2)),
            y2: Number((y * mPerPx).toFixed(2)),
            thickness: 0.16,
            height: 2.7,
            kind: "interior",
          });
        }
        runStart = -1;
      }
    }
  }

  // Scan vertical wall runs
  for (let x = 4; x < gridW - 4; x += 3) {
    let runStart = -1;
    for (let y = 0; y < gridH; y++) {
      const hit = dark[y * gridW + x] || dark[y * gridW + x + 1];
      if (hit && runStart === -1) runStart = y;
      if ((!hit || y === gridH - 1) && runStart !== -1) {
        const lenPx = y - runStart;
        if (lenPx >= 14) {
          walls.push({
            id: makeId("wall"),
            x1: Number((x * mPerPx).toFixed(2)),
            y1: Number((runStart * mPerPx).toFixed(2)),
            x2: Number((x * mPerPx).toFixed(2)),
            y2: Number((y * mPerPx).toFixed(2)),
            thickness: 0.16,
            height: 2.7,
            kind: "interior",
          });
        }
        runStart = -1;
      }
    }
  }

  // Cap at 48 cleanest longest walls so the resulting CAD plan is super clean and editable
  return walls
    .sort((a, b) => Math.hypot(b.x2 - b.x1, b.y2 - b.y1) - Math.hypot(a.x2 - a.x1, a.y2 - a.y1))
    .slice(0, 48);
}
