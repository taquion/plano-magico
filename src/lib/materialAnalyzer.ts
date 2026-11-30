import {
  CeilingFinish,
  FloorMaterial,
  FloorPlanProject,
  FurnitureItem,
  Opening,
  ProjectPhoto,
  Room,
  RoomMaterialAnalysis,
  TrimMaterial,
  WallFinish,
} from "@/types/plan";
import { FLOOR_MATERIALS, FURNITURE_CATALOG } from "@/lib/templates";
import { makeId } from "@/lib/units";

export const WALL_FINISHES: Record<
  WallFinish,
  { label: string; roughness: number; description: string }
> = {
  yeso_liso: {
    label: "Yeso / Pintura Mate",
    roughness: 0.86,
    description: "Aplanado fino liso en acabado arquitectónico mate.",
  },
  chukum_estuco: {
    label: "Estuco / Chukum",
    roughness: 0.94,
    description: "Aplanado mineral orgánico cálido con textura suave.",
  },
  azulejo: {
    label: "Azulejo / Cerámico",
    roughness: 0.34,
    description: "Recubrimiento cerámico con junta fina ideal para baños y cocinas.",
  },
  concreto_aparente: {
    label: "Concreto Aparente",
    roughness: 0.9,
    description: "Muro arquitectónico de concreto colado con veta mineral.",
  },
  ladrillo: {
    label: "Tabique / Barro",
    roughness: 0.95,
    description: "Muro de ladrillo o tabique con relieve tradicional.",
  },
  madera_lambrin: {
    label: "Lambrín de Madera",
    roughness: 0.68,
    description: "Recubrimiento vertical de duelas de madera natural.",
  },
};

export const CEILING_FINISHES: Record<
  CeilingFinish,
  { label: string; description: string }
> = {
  yeso_blanco: { label: "Plafón Liso", description: "Techo liso pintado para máxima luminosidad." },
  vigas_madera: { label: "Vigas de Madera", description: "Losa con vigas aparentes de madera cálida." },
  concreto: { label: "Losa de Concreto", description: "Techo de concreto aparente contemporáneo." },
  plafon: { label: "Plafón Modular / Luz Indirecta", description: "Falso plafón con foseado perimetral." },
};

export const TRIM_MATERIALS: Record<
  TrimMaterial,
  { label: string; defaultHex: string; metalness: number; roughness: number }
> = {
  madera_natural: { label: "Madera Natural", defaultHex: "#8C633E", metalness: 0.05, roughness: 0.62 },
  aluminio_negro: { label: "Aluminio Negro", defaultHex: "#2A2D30", metalness: 0.45, roughness: 0.35 },
  aluminio_blanco: { label: "Aluminio Blanco", defaultHex: "#EAECEF", metalness: 0.3, roughness: 0.38 },
  herreria: { label: "Herrería Oscura", defaultHex: "#3C3835", metalness: 0.55, roughness: 0.48 },
};

export interface MediaSourceItem {
  id: string;
  kind: "photo" | "video_frame";
  title: string;
  roomLabel: string;
  dataUrl: string;
  timeSec?: number;
  analysis?: RoomMaterialAnalysis;
}

export interface MaterialQuantitySummary {
  totalFloorM2: number;
  totalWallM2: number;
  totalCeilingM2: number;
  byFloor: Array<{ label: string; material: FloorMaterial; areaM2: number; tint: string }>;
  byWall: Array<{ label: string; finish: WallFinish; areaM2: number; color: string }>;
  byCeiling: Array<{ label: string; finish: CeilingFinish; areaM2: number; color: string }>;
}

export interface UnifiedMapResult {
  rooms: Room[];
  openings: Opening[];
  furniture: FurnitureItem[];
  photos: ProjectPhoto[];
  summary: string;
  engine: "local" | "gemini";
  quantities: MaterialQuantitySummary;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

interface BandStats {
  r: number;
  g: number;
  b: number;
  lum: number;
  warmth: number;
  sat: number;
  variance: number;
  edgeH: number;
  edgeV: number;
  brightFrac: number;
  darkFrac: number;
}

function sampleBand(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  yStartFrac: number,
  yEndFrac: number,
  xStartFrac = 0.08,
  xEndFrac = 0.92
): BandStats {
  const y0 = Math.max(1, Math.floor(h * yStartFrac));
  const y1 = Math.min(h - 2, Math.floor(h * yEndFrac));
  const x0 = Math.max(1, Math.floor(w * xStartFrac));
  const x1 = Math.min(w - 2, Math.floor(w * xEndFrac));

  let rSum = 0,
    gSum = 0,
    bSum = 0,
    lumSum = 0,
    lumSq = 0,
    satSum = 0,
    edgeH = 0,
    edgeV = 0,
    bright = 0,
    dark = 0,
    count = 0;

  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const p = (y * w + x) * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);

      rSum += r;
      gSum += g;
      bSum += b;
      lumSum += lum;
      lumSq += lum * lum;
      satSum += maxC > 0 ? (maxC - minC) / maxC : 0;
      if (lum > 222) bright++;
      if (lum < 68) dark++;

      const pr = (y * w + (x + 1)) * 4;
      const pd = ((y + 1) * w + x) * 4;
      const lumR = 0.299 * data[pr] + 0.587 * data[pr + 1] + 0.114 * data[pr + 2];
      const lumD = 0.299 * data[pd] + 0.587 * data[pd + 1] + 0.114 * data[pd + 2];
      edgeH += Math.abs(lum - lumD);
      edgeV += Math.abs(lum - lumR);
      count++;
    }
  }

  const n = Math.max(1, count);
  const meanLum = lumSum / n;
  const variance = Math.sqrt(Math.max(0, lumSq / n - meanLum * meanLum));
  const r = rSum / n;
  const g = gSum / n;
  const b = bSum / n;

  return {
    r,
    g,
    b,
    lum: meanLum,
    warmth: r - b,
    sat: satSum / n,
    variance,
    edgeH: edgeH / n,
    edgeV: edgeV / n,
    brightFrac: bright / n,
    darkFrac: dark / n,
  };
}

/**
 * Pixel-level architectural surface material analyzer.
 * Segments Ceiling (top), Walls (mid), Floor (bottom), Trim/Frames, and Accent upholstery
 * so every detected finish is usable directly in 2D CAD, 3D PBR materials, and PDF reports.
 */
export async function analyzeImageMaterials(
  imageUrl: string,
  sourceTitle?: string
): Promise<RoomMaterialAnalysis> {
  const img = await loadImg(imageUrl);
  const w = 240;
  const h = Math.max(150, Math.round((img.height / Math.max(1, img.width)) * w));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const ceil = sampleBand(data, w, h, 0.02, 0.22);
  const wall = sampleBand(data, w, h, 0.24, 0.64);
  const floor = sampleBand(data, w, h, 0.72, 0.97);
  const accent = sampleBand(data, w, h, 0.48, 0.76, 0.22, 0.78);

  // 1. Floor material classification
  let floorMaterial: FloorMaterial = "wood";
  let floorFinishLabel = FLOOR_MATERIALS.wood.label;
  if (floor.g > floor.r + 12 && floor.g > floor.b + 12) {
    floorMaterial = "grass";
    floorFinishLabel = "Jardín / Pasto Natural";
  } else if (floor.warmth > 36 && floor.r > 145 && floor.g < 150) {
    floorMaterial = "terracotta";
    floorFinishLabel = "Barro / Terracota Artesanal";
  } else if (floor.warmth > 20 && floor.lum > 90 && floor.lum < 218) {
    floorMaterial = "wood";
    floorFinishLabel = floor.lum > 158 ? "Duela Madera Encino Claro" : "Madera Nogal / Parota";
  } else if (floor.lum >= 202 && Math.abs(floor.warmth) < 22) {
    floorMaterial = "marble";
    floorFinishLabel = "Mármol / Porcelanato Pulido";
  } else if (floor.variance < 18 && floor.sat < 0.14 && floor.lum < 155) {
    floorMaterial = "concrete";
    floorFinishLabel = "Concreto Pulido / Microcemento";
  } else if (floor.variance > 22 && floor.warmth > 10 && floor.edgeH > floor.edgeV * 1.1) {
    floorMaterial = "carpet";
    floorFinishLabel = "Alfombra / Tejido Natural";
  } else {
    floorMaterial = "tile";
    floorFinishLabel = "Loseta Cerámica Mate";
  }

  // Blend extracted floor RGB gently toward architectural readability
  const floorTint = rgbToHex(
    floor.r * 0.72 + 56,
    floor.g * 0.72 + 52,
    floor.b * 0.72 + 46
  );

  // 2. Wall finish classification + real extracted wall color
  let wallFinish: WallFinish = "yeso_liso";
  if (wall.warmth > 42 && wall.edgeH > 12 && wall.lum < 165) {
    wallFinish = "ladrillo";
  } else if (wall.edgeV > wall.edgeH * 1.32 && wall.warmth > 24 && wall.lum < 175) {
    wallFinish = "madera_lambrin";
  } else if (wall.sat < 0.12 && wall.lum < 158 && wall.variance > 16) {
    wallFinish = "concreto_aparente";
  } else if (wall.lum > 185 && Math.abs(wall.edgeH - wall.edgeV) < 3 && wall.edgeH > 10 && wall.sat < 0.16) {
    wallFinish = "azulejo";
  } else if (wall.warmth > 14 && wall.variance >= 14) {
    wallFinish = "chukum_estuco";
  } else {
    wallFinish = "yeso_liso";
  }

  // Keep extracted wall color crisp and realistic (avoid overly muddy shadow dominance)
  const wallBoost = wall.lum < 135 ? 1.24 : wall.lum < 175 ? 1.08 : 1.0;
  const wallColor = rgbToHex(wall.r * wallBoost, wall.g * wallBoost, wall.b * wallBoost);

  // 3. Ceiling finish classification
  let ceilingFinish: CeilingFinish = "yeso_blanco";
  if (ceil.warmth > 18 && (ceil.variance > 26 || ceil.edgeH > 10)) {
    ceilingFinish = "vigas_madera";
  } else if (ceil.sat < 0.12 && ceil.lum < 155) {
    ceilingFinish = "concreto";
  } else if (ceil.variance > 22 && ceil.lum > 180) {
    ceilingFinish = "plafon";
  }
  const ceilingColor = rgbToHex(
    Math.max(190, ceil.r * 1.06),
    Math.max(188, ceil.g * 1.06),
    Math.max(182, ceil.b * 1.06)
  );

  // 4. Trim / Carpentry (Doors & Windows frames)
  let trimMaterial: TrimMaterial = "madera_natural";
  if (wall.darkFrac > 0.14 && wall.sat < 0.2) {
    trimMaterial = "aluminio_negro";
  } else if (floorMaterial === "concrete" || wallFinish === "concreto_aparente") {
    trimMaterial = "herreria";
  } else if (wall.lum > 205 && wall.warmth < 12) {
    trimMaterial = "aluminio_blanco";
  } else {
    trimMaterial = "madera_natural";
  }
  const trimColor = TRIM_MATERIALS[trimMaterial].defaultHex;

  // 5. Accent / Upholstery color
  const accentColor = rgbToHex(accent.r, accent.g, accent.b);

  return {
    floorMaterial,
    floorTint,
    floorFinishLabel,
    wallColor,
    wallFinish,
    wallFinishLabel: WALL_FINISHES[wallFinish].label,
    ceilingColor,
    ceilingFinish,
    ceilingFinishLabel: CEILING_FINISHES[ceilingFinish].label,
    trimColor,
    trimMaterial,
    trimLabel: TRIM_MATERIALS[trimMaterial].label,
    accentColor,
    palette: [wallColor, floorTint, accentColor, trimColor],
    confidence: Number(Math.min(0.96, 0.72 + (floor.variance + wall.variance) / 280).toFixed(2)),
    sourceTitle,
  };
}

/**
 * Applies a RoomMaterialAnalysis directly onto a Room object so 2D CAD, 3D PBR, and PDF exports
 * immediately reflect the real analyzed finishes.
 */
export function applyMaterialAnalysisToRoom(
  room: Room,
  analysis: RoomMaterialAnalysis
): Room {
  return {
    ...room,
    floorMaterial: analysis.floorMaterial,
    floorTint: analysis.floorTint,
    wallColor: analysis.wallColor,
    wallFinish: analysis.wallFinish,
    ceilingColor: analysis.ceilingColor,
    ceilingFinish: analysis.ceilingFinish,
    trimColor: analysis.trimColor,
    trimMaterial: analysis.trimMaterial,
    accentColor: analysis.accentColor,
    materialAnalysis: analysis,
  };
}

/**
 * Computes architectural finish quantities (m² of floor, net wall area, and ceiling area)
 * grouped by actual analyzed material for budgeting and architectural schedules.
 */
export function computeMaterialQuantities(project: FloorPlanProject): MaterialQuantitySummary {
  const floorMap = new Map<string, { label: string; material: FloorMaterial; areaM2: number; tint: string }>();
  const wallMap = new Map<string, { label: string; finish: WallFinish; areaM2: number; color: string }>();
  const ceilMap = new Map<string, { label: string; finish: CeilingFinish; areaM2: number; color: string }>();

  let totalFloorM2 = 0;
  let totalWallM2 = 0;
  let totalCeilingM2 = 0;

  for (const r of project.rooms) {
    const area = r.width * r.height;
    const perimeter = 2 * (r.width + r.height);
    const ch = r.ceilingHeight || project.defaultCeilingHeight || 2.65;
    // Net wall area accounts ~12% for standard doors/windows
    const netWallArea = perimeter * ch * 0.88;

    totalFloorM2 += area;
    totalWallM2 += netWallArea;
    totalCeilingM2 += area;

    const fLabel = r.materialAnalysis?.floorFinishLabel || FLOOR_MATERIALS[r.floorMaterial].label;
    const fKey = `${r.floorMaterial}:${fLabel}`;
    const prevF = floorMap.get(fKey);
    floorMap.set(fKey, {
      label: fLabel,
      material: r.floorMaterial,
      areaM2: (prevF?.areaM2 || 0) + area,
      tint: r.floorTint || FLOOR_MATERIALS[r.floorMaterial].fill,
    });

    const wf: WallFinish = r.wallFinish || "yeso_liso";
    const wLabel = WALL_FINISHES[wf].label;
    const wKey = `${wf}:${r.wallColor}`;
    const prevW = wallMap.get(wKey);
    wallMap.set(wKey, {
      label: wLabel,
      finish: wf,
      areaM2: (prevW?.areaM2 || 0) + netWallArea,
      color: r.wallColor || "#F7F4EE",
    });

    const cf: CeilingFinish = r.ceilingFinish || "yeso_blanco";
    const cLabel = CEILING_FINISHES[cf].label;
    const cKey = `${cf}`;
    const prevC = ceilMap.get(cKey);
    ceilMap.set(cKey, {
      label: cLabel,
      finish: cf,
      areaM2: (prevC?.areaM2 || 0) + area,
      color: r.ceilingColor || "#FBF9F5",
    });
  }

  return {
    totalFloorM2,
    totalWallM2,
    totalCeilingM2,
    byFloor: Array.from(floorMap.values()).sort((a, b) => b.areaM2 - a.areaM2),
    byWall: Array.from(wallMap.values()).sort((a, b) => b.areaM2 - a.areaM2),
    byCeiling: Array.from(ceilMap.values()).sort((a, b) => b.areaM2 - a.areaM2),
  };
}

function guessRoomDimensions(label: string, refMeters: number): { w: number; h: number } {
  const n = label.toLowerCase();
  if (/baño|bano|sanitario/.test(n)) return { w: Number((refMeters * 0.54).toFixed(2)), h: Number((refMeters * 0.62).toFixed(2)) };
  if (/cocina/.test(n)) return { w: Number((refMeters * 0.82).toFixed(2)), h: Number((refMeters * 0.88).toFixed(2)) };
  if (/comedor/.test(n)) return { w: Number((refMeters * 0.88).toFixed(2)), h: Number((refMeters * 0.85).toFixed(2)) };
  if (/recámara|recamara|habitación|habitacion|dormitorio/.test(n)) return { w: Number(refMeters.toFixed(2)), h: Number((refMeters * 0.88).toFixed(2)) };
  if (/terraza|patio|jardín|jardin/.test(n)) return { w: Number(refMeters.toFixed(2)), h: Number((refMeters * 0.68).toFixed(2)) };
  return { w: Number((refMeters * 1.08).toFixed(2)), h: Number((refMeters * 0.92).toFixed(2)) };
}

/**
 * Builds a complete multi-room floor plan map from ANY mix of uploaded photos and video frames,
 * applying each item's real analyzed materials (floor, wall finish/color, ceiling, carpentry, accent)
 * directly to the generated rooms, furniture, and 3D scene!
 */
export async function buildMapAndMaterialsFromMedia(
  items: MediaSourceItem[],
  options: { referenceMeters?: number } = {}
): Promise<UnifiedMapResult> {
  const ref = Math.max(2.4, Math.min(12, options.referenceMeters || 4.2));

  // Ensure every media item has a fresh material analysis
  const analyzedItems: Array<MediaSourceItem & { analysis: RoomMaterialAnalysis }> = [];
  for (const item of items) {
    const analysis = item.analysis || (await analyzeImageMaterials(item.dataUrl, item.title));
    analyzedItems.push({ ...item, analysis });
  }

  // Group media items by roomLabel so multiple angles/frames of the same room merge cleanly
  const grouped = new Map<string, Array<MediaSourceItem & { analysis: RoomMaterialAnalysis }>>();
  for (const item of analyzedItems) {
    const key = (item.roomLabel || "Espacio").trim() || "Espacio";
    const list = grouped.get(key) || [];
    list.push(item);
    grouped.set(key, list);
  }

  const rooms: Room[] = [];
  const openings: Opening[] = [];
  const furniture: FurnitureItem[] = [];
  const photos: ProjectPhoto[] = [];

  let cursorX = 0;
  let cursorY = 0;
  let rowMaxH = 0;
  let idx = 0;

  for (const [roomName, group] of grouped.entries()) {
    const primary = group[0];
    const dims = guessRoomDimensions(roomName, ref);

    const baseRoom: Room = {
      id: makeId("mroom"),
      name: roomName,
      x: Number(cursorX.toFixed(2)),
      y: Number(cursorY.toFixed(2)),
      width: dims.w,
      height: dims.h,
      wallThickness: /baño|bano/i.test(roomName) ? 0.14 : 0.16,
      ceilingHeight: 2.65,
      floorMaterial: primary.analysis.floorMaterial,
      wallColor: primary.analysis.wallColor,
      notes: `Mapa y acabados extraídos de ${group.length} captura(s): Piso ${primary.analysis.floorFinishLabel}, Muro ${primary.analysis.wallFinishLabel}, Plafón ${primary.analysis.ceilingFinishLabel}, Carpintería ${primary.analysis.trimLabel}.`,
    };
    const room = applyMaterialAnalysisToRoom(baseRoom, primary.analysis);
    rooms.push(room);

    // Window & connecting openings
    openings.push({
      id: makeId("mop"),
      type: "window",
      x: Number((room.x + room.width * 0.5).toFixed(2)),
      y: room.y,
      width: Number(Math.min(2.0, room.width * 0.45).toFixed(2)),
      rotation: 0,
    });

    if (idx === 0) {
      openings.push({
        id: makeId("mop"),
        type: "door",
        x: Number((room.x + room.width * 0.25).toFixed(2)),
        y: Number((room.y + room.height).toFixed(2)),
        width: 0.92,
        rotation: 0,
        flip: true,
      });
    } else {
      const prev = rooms[idx - 1];
      const sameRow = Math.abs(prev.y - room.y) < 0.05;
      const isBath = /baño|bano/i.test(roomName);
      openings.push({
        id: makeId("mop"),
        type: isBath ? "door" : "arch",
        x: sameRow ? room.x : Number((room.x + room.width * 0.45).toFixed(2)),
        y: sameRow ? Number((room.y + Math.min(prev.height, room.height) * 0.5).toFixed(2)) : room.y,
        width: isBath ? 0.85 : 1.45,
        rotation: sameRow ? 90 : 0,
      });
    }

    // Scaled furniture tinted with the real extracted accent color from the photos/video!
    const addFurn = (kind: FurnitureItem["kind"], rx: number, ry: number, rot = 0, useAccent = false) => {
      const spec = FURNITURE_CATALOG.find((c) => c.kind === kind);
      if (!spec) return;
      furniture.push({
        id: makeId("mfurn"),
        kind: spec.kind,
        label: spec.label,
        x: Number((room.x + room.width * rx).toFixed(2)),
        y: Number((room.y + room.height * ry).toFixed(2)),
        width: Math.min(spec.width, Math.max(0.45, room.width - 0.5)),
        depth: Math.min(spec.depth, Math.max(0.45, room.height - 0.5)),
        rotation: rot,
        color: useAccent ? primary.analysis.accentColor : spec.color,
      });
    };

    const rn = roomName.toLowerCase();
    if (/sala|estancia|living/.test(rn)) {
      addFurn("sofa", 0.5, 0.34, 0, true);
      addFurn("coffee_table", 0.5, 0.64, 0, false);
      addFurn("plant", 0.16, 0.2, 0, false);
    } else if (/recámara|recamara|habitación|habitacion|dormitorio/.test(rn)) {
      addFurn("bed_queen", 0.48, 0.5, 0, true);
      addFurn("nightstand", 0.16, 0.36, 0, false);
      addFurn("wardrobe", 0.86, 0.5, 90, false);
    } else if (/cocina/.test(rn)) {
      addFurn("stove", 0.84, 0.26, 90, false);
      addFurn("sink", 0.84, 0.52, 90, false);
      addFurn("fridge", 0.84, 0.78, 90, false);
      addFurn("kitchen_island", 0.42, 0.52, 90, false);
    } else if (/comedor/.test(rn)) {
      addFurn("dining_table", 0.5, 0.5, 0, false);
      addFurn("plant", 0.16, 0.2, 0, false);
    } else if (/baño|bano/.test(rn)) {
      addFurn("shower", 0.72, 0.28, 0, false);
      addFurn("toilet", 0.28, 0.76, 0, false);
      addFurn("vanity", 0.28, 0.34, 90, false);
    } else {
      addFurn("desk", 0.5, 0.36, 0, false);
      addFurn("armchair", 0.5, 0.7, 0, true);
    }

    // Pin each source photo/frame to its mapped room
    group.forEach((g, pIdx) => {
      photos.push({
        id: makeId("mph"),
        title: g.title,
        roomId: room.id,
        dataUrl: g.dataUrl,
        createdAt: new Date().toISOString(),
        notes: `Acabados detectados: Piso ${g.analysis.floorFinishLabel}, Muro ${g.analysis.wallFinishLabel} (${g.analysis.wallColor}), Plafón ${g.analysis.ceilingFinishLabel}, Carpintería ${g.analysis.trimLabel}.`,
        pinX: Number((room.x + room.width * (0.35 + (pIdx % 3) * 0.2)).toFixed(2)),
        pinY: Number((room.y + room.height * 0.5).toFixed(2)),
        annotations: [],
      });
    });

    rowMaxH = Math.max(rowMaxH, dims.h);
    if (idx % 2 === 0) {
      cursorX += dims.w;
    } else {
      cursorX = 0;
      cursorY += rowMaxH;
      rowMaxH = 0;
    }
    idx++;
  }

  const tempProject: FloorPlanProject = {
    id: "tmp",
    name: "Mapa",
    description: "",
    unit: "m",
    visualStyle: "presentation",
    defaultCeilingHeight: 2.65,
    rooms,
    walls: [],
    openings,
    furniture,
    measurements: [],
    underlay: null,
    photos,
    generations: [],
    updatedAt: new Date().toISOString(),
  };
  const quantities = computeMaterialQuantities(tempProject);

  return {
    rooms,
    openings,
    furniture,
    photos,
    engine: "local",
    quantities,
    summary: `Mapa arquitectónico creado desde ${analyzedItems.length} foto(s)/video(s): ${rooms.length} espacio(s), ${quantities.totalFloorM2.toFixed(
      2
    )} m² de piso y ${quantities.totalWallM2.toFixed(1)} m² de muros con acabados aplicados en 2D y 3D.`,
  };
}
