import { FloorMaterial, FloorPlanProject, Opening, Room, WallFinish } from "@/types/plan";
import { FLOOR_MATERIALS } from "@/lib/templates";
import { WALL_FINISHES } from "@/lib/materialAnalyzer";

export interface StructuralWallEdge {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lengthM: number;
  thicknessM: number;
  heightM: number;
  orientation: "H" | "V" | "D";
  isExterior: boolean;
  structuralRole: "muro_carga" | "muro_divisorio";
  adjacentRoomIds: string[];
  adjacentRoomNames: string[];
  openings: Opening[];
  openingsLengthM: number;
  openingRatioPct: number;
  grossAreaM2: number;
  netAreaM2: number;
  tributaryAreaM2: number;
  slabDeadLoadKgPerM: number;
  slabLiveLoadKgPerM: number;
  wallSelfWeightKgPerM: number;
  serviceLoadKgPerM: number;
  factoredLoadKgPerM: number; // Wu = 1.3 CM + 1.5 CV (NTC-CDMX)
  recommendedFootingWidthCm: number;
  wallFinish: WallFinish;
  warnings: string[];
}

export interface StructuralNode {
  id: string;
  x: number;
  y: number;
  degree: number; // 2 = L corner, 3 = T junction, 4 = + cross
  kind: "castillo_esquina" | "castillo_T" | "castillo_cruz" | "remate";
}

export interface VerificationCheck {
  id: string;
  category: "geometria" | "estructura" | "habitabilidad" | "conservacion";
  title: string;
  status: "pass" | "warn" | "fail";
  detail: string;
  metric: string;
}

export interface EngineeringTakeoff {
  floorAreaNetM2: number;
  floorWithWaste10M2: number;
  wallAreaGrossM2: number;
  wallAreaNetDeduplicatedM2: number;
  loadBearingWallLengthM: number;
  partitionWallLengthM: number;
  totalWallVolumeM3: number;
  estimatedBlocksCount: number; // Block 15x20x40 (12.5 pzas/m²)
  estimatedBricksCount: number; // Tabique rojo común (52 pzas/m²)
  slabConcreteVolumeM3: number; // Losa 12 cm espesor
  paintLitersTwoCoats: number; // 2 caras x 2 manos (~8 m²/L)
  castillosCount: number;
  totalDeadLoadTon: number;
  totalLiveLoadTon: number;
  totalFactoredLoadTon: number;
  maxWallLoadKgPerM: number;
  loadConservationErrorPct: number; // |sum(wall_slab_loads) - total_slab_load| / total_slab_load
}

export interface EngineeringAnalysisReport {
  walls: StructuralWallEdge[];
  nodes: StructuralNode[];
  checks: VerificationCheck[];
  takeoff: EngineeringTakeoff;
  footprintWidthM: number;
  footprintHeightM: number;
  boundingBoxAreaM2: number;
  roomsNetAreaM2: number;
  overlapAreaM2: number;
  connectedRoomsCount: number;
  soilBearingTonPerM2: number;
  slabThicknessCm: number;
}

// Dead load weights (kg/m²) per real analyzed floor finish (NTC-CDMX typical values)
const FLOOR_DEAD_LOAD_KG_M2: Record<FloorMaterial, number> = {
  wood: 28,
  marble: 75,
  tile: 62,
  concrete: 45,
  carpet: 15,
  terracotta: 68,
  grass: 35,
};

// Wall unit weight (kg/m³) based on finish/construction type
const WALL_DENSITY_KG_M3: Record<WallFinish, number> = {
  yeso_liso: 1550, // Tabique/block + aplanado yeso
  chukum_estuco: 1620, // Block + aplanado mineral chukum
  azulejo: 1680, // Muro + adhesivo + cerámico
  concreto_aparente: 2400, // Concreto armado
  ladrillo: 1750, // Tabique rojo recocido
  madera_lambrin: 1450, // Muro base + lambrín madera
};

const EPS = 0.04; // 4 cm tolerance for collinear shared walls

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function approxEq(a: number, b: number, tol = EPS): boolean {
  return Math.abs(a - b) <= tol;
}

/**
 * Exact 45° structural tributary slab area for a rectangular slab (w x h)
 * supported on all 4 perimeter edges (textbook NTC / ACI two-way slab distribution).
 * Conservation identity: A_north + A_south + A_west + A_east === w * h ALWAYS.
 */
export function computeTributaryAreas(w: number, h: number): {
  north: number;
  south: number;
  west: number;
  east: number;
} {
  const shortSide = Math.min(w, h);
  const longSide = Math.max(w, h);
  // Two triangles on the short edges: base = shortSide, height = shortSide / 2
  const triArea = (shortSide * (shortSide / 2)) / 2;
  // Two trapezoids on the long edges: ((longSide + (longSide - shortSide)) / 2) * (shortSide / 2)
  const trapArea = ((2 * longSide - shortSide) * shortSide) / 4;

  if (w >= h) {
    return { north: trapArea, south: trapArea, west: triArea, east: triArea };
  }
  return { north: triArea, south: triArea, west: trapArea, east: trapArea };
}

interface RawSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  orientation: "H" | "V" | "D";
  thickness: number;
  height: number;
  roomId?: string;
  roomName?: string;
  side?: "north" | "south" | "west" | "east";
  tributaryAreaM2: number;
  roomFloorMat?: FloorMaterial;
  roomWallFinish?: WallFinish;
}

/**
 * Deduplicates collinear overlapping horizontal and vertical wall segments across all rooms
 * so shared interior walls are represented ONCE with accurate combined tributary loads
 * from BOTH adjacent rooms (zero double-counting!).
 */
function buildCanonicalWallGraph(
  project: FloorPlanProject,
  slabThicknessCm: number,
  soilBearingTonPerM2: number
): { walls: StructuralWallEdge[]; nodes: StructuralNode[] } {
  const rawH: RawSegment[] = [];
  const rawV: RawSegment[] = [];
  const rawD: RawSegment[] = [];

  for (const r of project.rooms) {
    const trib = computeTributaryAreas(r.width, r.height);
    const h = r.ceilingHeight || project.defaultCeilingHeight || 2.65;
    const t = r.wallThickness || 0.16;
    const wf = r.wallFinish || "yeso_liso";

    // North & South horizontal edges
    rawH.push({
      x1: r.x,
      y1: r.y,
      x2: r.x + r.width,
      y2: r.y,
      orientation: "H",
      thickness: t,
      height: h,
      roomId: r.id,
      roomName: r.name,
      side: "north",
      tributaryAreaM2: trib.north,
      roomFloorMat: r.floorMaterial,
      roomWallFinish: wf,
    });
    rawH.push({
      x1: r.x,
      y1: r.y + r.height,
      x2: r.x + r.width,
      y2: r.y + r.height,
      orientation: "H",
      thickness: t,
      height: h,
      roomId: r.id,
      roomName: r.name,
      side: "south",
      tributaryAreaM2: trib.south,
      roomFloorMat: r.floorMaterial,
      roomWallFinish: wf,
    });

    // West & East vertical edges
    rawV.push({
      x1: r.x,
      y1: r.y,
      x2: r.x,
      y2: r.y + r.height,
      orientation: "V",
      thickness: t,
      height: h,
      roomId: r.id,
      roomName: r.name,
      side: "west",
      tributaryAreaM2: trib.west,
      roomFloorMat: r.floorMaterial,
      roomWallFinish: wf,
    });
    rawV.push({
      x1: r.x + r.width,
      y1: r.y,
      x2: r.x + r.width,
      y2: r.y + r.height,
      orientation: "V",
      thickness: t,
      height: h,
      roomId: r.id,
      roomName: r.name,
      side: "east",
      tributaryAreaM2: trib.east,
      roomFloorMat: r.floorMaterial,
      roomWallFinish: wf,
    });
  }

  // Include free drawn walls
  for (const w of project.walls) {
    const h = w.height || project.defaultCeilingHeight || 2.65;
    const t = w.thickness || 0.16;
    if (approxEq(w.y1, w.y2, 0.02)) {
      rawH.push({
        x1: Math.min(w.x1, w.x2),
        y1: w.y1,
        x2: Math.max(w.x1, w.x2),
        y2: w.y1,
        orientation: "H",
        thickness: t,
        height: h,
        tributaryAreaM2: 0,
      });
    } else if (approxEq(w.x1, w.x2, 0.02)) {
      rawV.push({
        x1: w.x1,
        y1: Math.min(w.y1, w.y2),
        x2: w.x1,
        y2: Math.max(w.y1, w.y2),
        orientation: "V",
        thickness: t,
        height: h,
        tributaryAreaM2: 0,
      });
    } else {
      rawD.push({
        x1: w.x1,
        y1: w.y1,
        x2: w.x2,
        y2: w.y2,
        orientation: "D",
        thickness: t,
        height: h,
        tributaryAreaM2: 0,
      });
    }
  }

  const slabConcreteKgM2 = (slabThicknessCm / 100) * 2400; // 12 cm -> 288 kg/m²
  const baseExtrasKgM2 = 40 + 20; // Aplanado plafón + instalaciones = 60 kg/m²
  const liveLoadKgM2 = 170; // NTC-CDMX habitacional máxima

  const walls: StructuralWallEdge[] = [];
  let wallIdx = 1;

  const finalizeEdge = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    orientation: "H" | "V" | "D",
    contributors: RawSegment[]
  ) => {
    const lengthM = Math.hypot(x2 - x1, y2 - y1);
    if (lengthM < 0.08) return;

    const adjIds = Array.from(new Set(contributors.map((c) => c.roomId).filter(Boolean))) as string[];
    const adjNames = Array.from(new Set(contributors.map((c) => c.roomName).filter(Boolean))) as string[];
    const thicknessM = Math.max(...contributors.map((c) => c.thickness));
    const heightM = Math.max(...contributors.map((c) => c.height));
    const wallFinish: WallFinish = contributors.find((c) => c.roomWallFinish)?.roomWallFinish || "yeso_liso";

    // Check which openings fall onto this exact canonical wall segment
    const dx = x2 - x1;
    const dy = y2 - y1;
    const ux = dx / lengthM;
    const uy = dy / lengthM;
    const matchedOpenings: Opening[] = [];
    for (const op of project.openings) {
      const px = op.x - x1;
      const py = op.y - y1;
      const proj = px * ux + py * uy;
      const perp = Math.abs(px * -uy + py * ux);
      if (perp <= 0.25 && proj >= -0.08 && proj <= lengthM + 0.08) {
        matchedOpenings.push(op);
      }
    }

    const openingsLengthM = Math.min(
      lengthM,
      matchedOpenings.reduce((acc, o) => acc + o.width, 0)
    );
    const openingRatioPct = (openingsLengthM / lengthM) * 100;

    // Proportional tributary area contributed by each room segment covering this atomic interval
    let tributaryAreaM2 = 0;
    let slabDeadTotalKg = 0;
    let slabLiveTotalKg = 0;

    for (const c of contributors) {
      const cLen = Math.hypot(c.x2 - c.x1, c.y2 - c.y1) || 1;
      const share = Math.min(1, lengthM / cLen);
      const contribArea = c.tributaryAreaM2 * share;
      tributaryAreaM2 += contribArea;

      const floorFinishLoad = c.roomFloorMat ? FLOOR_DEAD_LOAD_KG_M2[c.roomFloorMat] : 50;
      const deadKgM2 = slabConcreteKgM2 + baseExtrasKgM2 + floorFinishLoad;
      slabDeadTotalKg += contribArea * deadKgM2;
      slabLiveTotalKg += contribArea * liveLoadKgM2;
    }

    // If wall is an open arch spanning > 80% of the segment, it is an open pass-through (no masonry self-weight)
    const isArchOpen =
      matchedOpenings.some((o) => o.type === "arch") && openingRatioPct >= 75;

    const isExterior = adjIds.length <= 1;
    const structuralRole: "muro_carga" | "muro_divisorio" =
      isArchOpen || thicknessM <= 0.125
        ? "muro_divisorio"
        : isExterior || thicknessM >= 0.15
        ? "muro_carga"
        : "muro_divisorio";

    const grossAreaM2 = lengthM * heightM;
    const openingsAreaM2 = matchedOpenings.reduce((acc, o) => {
      const hOp = o.type === "window" ? 1.3 : o.type === "arch" ? heightM : 2.15;
      return acc + Math.min(lengthM, o.width) * Math.min(heightM, hOp);
    }, 0);
    const netAreaM2 = Math.max(0, grossAreaM2 - openingsAreaM2);

    const wallDensity = WALL_DENSITY_KG_M3[wallFinish];
    const effectiveWallWeightKg = isArchOpen
      ? 0
      : netAreaM2 * thicknessM * wallDensity;

    const slabDeadLoadKgPerM = slabDeadTotalKg / lengthM;
    const slabLiveLoadKgPerM = slabLiveTotalKg / lengthM;
    const wallSelfWeightKgPerM = effectiveWallWeightKg / lengthM;

    const totalDeadKgPerM = slabDeadLoadKgPerM + wallSelfWeightKgPerM;
    const serviceLoadKgPerM = totalDeadKgPerM + slabLiveLoadKgPerM;
    // NTC-CDMX Grupo B: 1.3 CM + 1.5 CV
    const factoredLoadKgPerM = 1.3 * totalDeadKgPerM + 1.5 * slabLiveLoadKgPerM;

    // Preliminary footing width (zapata corrida): B = q_service / (q_a * 1000) in meters, min 40 cm
    const footingM = Math.max(0.4, serviceLoadKgPerM / (soilBearingTonPerM2 * 1000));
    const recommendedFootingWidthCm = Math.ceil((footingM * 100) / 5) * 5;

    const warnings: string[] = [];
    if (structuralRole === "muro_carga" && openingRatioPct > 55 && !isArchOpen) {
      warnings.push(
        `Aberturas ocupan ${openingRatioPct.toFixed(0)}% del muro de carga: requiere trabe / dintel reforzado.`
      );
    }
    if (structuralRole === "muro_carga" && lengthM > 4.2) {
      warnings.push(
        `Muro de ${lengthM.toFixed(2)} m (> 4.0 m): incluir castillo intermedio según NTC Mampostería.`
      );
    }

    walls.push({
      id: `M${wallIdx++}`,
      x1: round2(x1),
      y1: round2(y1),
      x2: round2(x2),
      y2: round2(y2),
      lengthM: round2(lengthM),
      thicknessM,
      heightM,
      orientation,
      isExterior,
      structuralRole,
      adjacentRoomIds: adjIds,
      adjacentRoomNames: adjNames,
      openings: matchedOpenings,
      openingsLengthM: round2(openingsLengthM),
      openingRatioPct: round2(openingRatioPct),
      grossAreaM2: round2(grossAreaM2),
      netAreaM2: round2(netAreaM2),
      tributaryAreaM2: Number(tributaryAreaM2.toFixed(4)),
      slabDeadLoadKgPerM: Math.round(slabDeadLoadKgPerM),
      slabLiveLoadKgPerM: Math.round(slabLiveLoadKgPerM),
      wallSelfWeightKgPerM: Math.round(wallSelfWeightKgPerM),
      serviceLoadKgPerM: Math.round(serviceLoadKgPerM),
      factoredLoadKgPerM: Math.round(factoredLoadKgPerM),
      recommendedFootingWidthCm,
      wallFinish,
      warnings,
    });
  };

  // Group horizontal segments by Y line and split into atomic non-overlapping intervals
  const hGroups: Array<{ y: number; segs: RawSegment[] }> = [];
  for (const s of rawH) {
    const g = hGroups.find((grp) => approxEq(grp.y, s.y1));
    if (g) g.segs.push(s);
    else hGroups.push({ y: s.y1, segs: [s] });
  }
  for (const grp of hGroups) {
    const coords = Array.from(
      new Set(grp.segs.flatMap((s) => [round2(s.x1), round2(s.x2)]))
    ).sort((a, b) => a - b);
    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i];
      const b = coords[i + 1];
      if (b - a < 0.08) continue;
      const mid = (a + b) / 2;
      const active = grp.segs.filter((s) => mid >= s.x1 - EPS && mid <= s.x2 + EPS);
      if (active.length > 0) {
        finalizeEdge(a, grp.y, b, grp.y, "H", active);
      }
    }
  }

  // Group vertical segments by X line and split into atomic non-overlapping intervals
  const vGroups: Array<{ x: number; segs: RawSegment[] }> = [];
  for (const s of rawV) {
    const g = vGroups.find((grp) => approxEq(grp.x, s.x1));
    if (g) g.segs.push(s);
    else vGroups.push({ x: s.x1, segs: [s] });
  }
  for (const grp of vGroups) {
    const coords = Array.from(
      new Set(grp.segs.flatMap((s) => [round2(s.y1), round2(s.y2)]))
    ).sort((a, b) => a - b);
    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i];
      const b = coords[i + 1];
      if (b - a < 0.08) continue;
      const mid = (a + b) / 2;
      const active = grp.segs.filter((s) => mid >= s.y1 - EPS && mid <= s.y2 + EPS);
      if (active.length > 0) {
        finalizeEdge(grp.x, a, grp.x, b, "V", active);
      }
    }
  }

  // Diagonal walls
  for (const d of rawD) {
    finalizeEdge(d.x1, d.y1, d.x2, d.y2, "D", [d]);
  }

  // Detect structural column/castillo junction nodes
  const nodeMap: Array<{ x: number; y: number; degree: number }> = [];
  const registerPt = (px: number, py: number) => {
    const existing = nodeMap.find((n) => approxEq(n.x, px, 0.08) && approxEq(n.y, py, 0.08));
    if (existing) existing.degree += 1;
    else nodeMap.push({ x: round2(px), y: round2(py), degree: 1 });
  };
  for (const w of walls) {
    registerPt(w.x1, w.y1);
    registerPt(w.x2, w.y2);
  }

  const nodes: StructuralNode[] = nodeMap
    .filter((n) => n.degree >= 2)
    .map((n, idx) => ({
      id: `K${idx + 1}`,
      x: n.x,
      y: n.y,
      degree: n.degree,
      kind:
        n.degree >= 4
          ? "castillo_cruz"
          : n.degree === 3
          ? "castillo_T"
          : "castillo_esquina",
    }));

  return { walls, nodes };
}

/**
 * Runs complete computational geometry, topology, force-conservation, structural load
 * (NTC-CDMX preliminary sizing), and deduplicated material takeoff verification.
 */
export function runComputationalEngineeringAnalysis(
  project: FloorPlanProject,
  options: { slabThicknessCm?: number; soilBearingTonPerM2?: number } = {}
): EngineeringAnalysisReport {
  const slabThicknessCm = options.slabThicknessCm ?? 12;
  const soilBearingTonPerM2 = options.soilBearingTonPerM2 ?? 8; // Conservative soil capacity

  const { walls, nodes } = buildCanonicalWallGraph(project, slabThicknessCm, soilBearingTonPerM2);

  // 1. Bounding box & pairwise room overlap check
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let roomsNetAreaM2 = 0;

  for (const r of project.rooms) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
    roomsNetAreaM2 += r.width * r.height;
  }

  const footprintWidthM = Number.isFinite(minX) ? round2(maxX - minX) : 0;
  const footprintHeightM = Number.isFinite(minY) ? round2(maxY - minY) : 0;
  const boundingBoxAreaM2 = round2(footprintWidthM * footprintHeightM);

  let overlapAreaM2 = 0;
  const overlapPairs: string[] = [];
  for (let i = 0; i < project.rooms.length; i++) {
    for (let j = i + 1; j < project.rooms.length; j++) {
      const a = project.rooms[i];
      const b = project.rooms[j];
      const ox = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
      const oy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
      if (ox > 0.03 && oy > 0.03) {
        overlapAreaM2 += ox * oy;
        overlapPairs.push(`${a.name} ↔ ${b.name}`);
      }
    }
  }
  overlapAreaM2 = round2(overlapAreaM2);

  // 2. Room connectivity graph (BFS over shared wall edges)
  const adj = new Map<string, Set<string>>();
  for (const r of project.rooms) adj.set(r.id, new Set());
  for (const w of walls) {
    if (w.adjacentRoomIds.length >= 2) {
      for (const a of w.adjacentRoomIds) {
        for (const b of w.adjacentRoomIds) {
          if (a !== b) adj.get(a)?.add(b);
        }
      }
    }
  }
  const visited = new Set<string>();
  if (project.rooms.length > 0) {
    const queue = [project.rooms[0].id];
    visited.add(project.rooms[0].id);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const nxt of adj.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
  }
  const connectedRoomsCount = visited.size;

  // 3. Deduplicated Bill of Quantities & Force Conservation Check
  const wallAreaGrossM2 = round2(walls.reduce((a, w) => a + w.grossAreaM2, 0));
  const wallAreaNetDeduplicatedM2 = round2(walls.reduce((a, w) => a + w.netAreaM2, 0));
  const loadBearingWallLengthM = round2(
    walls.filter((w) => w.structuralRole === "muro_carga").reduce((a, w) => a + w.lengthM, 0)
  );
  const partitionWallLengthM = round2(
    walls.filter((w) => w.structuralRole === "muro_divisorio").reduce((a, w) => a + w.lengthM, 0)
  );
  const totalWallVolumeM3 = round2(walls.reduce((a, w) => a + w.netAreaM2 * w.thicknessM, 0));

  // Total slab area distributed onto walls vs actual rooms area (Conservation Law!)
  const totalTribAreaM2 = walls.reduce((a, w) => a + w.tributaryAreaM2, 0);
  const loadConservationErrorPct =
    roomsNetAreaM2 > 0
      ? round2((Math.abs(totalTribAreaM2 - roomsNetAreaM2) / roomsNetAreaM2) * 100)
      : 0;

  const totalDeadLoadKg = walls.reduce(
    (a, w) => a + (w.slabDeadLoadKgPerM + w.wallSelfWeightKgPerM) * w.lengthM,
    0
  );
  const totalLiveLoadKg = walls.reduce((a, w) => a + w.slabLiveLoadKgPerM * w.lengthM, 0);
  const totalFactoredLoadKg = walls.reduce((a, w) => a + w.factoredLoadKgPerM * w.lengthM, 0);
  const maxWallLoadKgPerM = walls.reduce((m, w) => Math.max(m, w.factoredLoadKgPerM), 0);

  const takeoff: EngineeringTakeoff = {
    floorAreaNetM2: round2(roomsNetAreaM2),
    floorWithWaste10M2: round2(roomsNetAreaM2 * 1.1),
    wallAreaGrossM2,
    wallAreaNetDeduplicatedM2,
    loadBearingWallLengthM,
    partitionWallLengthM,
    totalWallVolumeM3,
    estimatedBlocksCount: Math.ceil(wallAreaNetDeduplicatedM2 * 12.5 * 1.05), // 12.5 pzas/m² + 5%
    estimatedBricksCount: Math.ceil(wallAreaNetDeduplicatedM2 * 52 * 1.05),
    slabConcreteVolumeM3: round2(roomsNetAreaM2 * (slabThicknessCm / 100) * 1.05),
    paintLitersTwoCoats: Math.ceil((wallAreaNetDeduplicatedM2 * 2) / 8), // 2 sides, ~8 m²/L two coats
    castillosCount: nodes.length,
    totalDeadLoadTon: round2(totalDeadLoadKg / 1000),
    totalLiveLoadTon: round2(totalLiveLoadKg / 1000),
    totalFactoredLoadTon: round2(totalFactoredLoadKg / 1000),
    maxWallLoadKgPerM,
    loadConservationErrorPct,
  };

  // 4. Automated Engineering & Habitability Checks
  const checks: VerificationCheck[] = [];

  checks.push({
    id: "chk_overlap",
    category: "geometria",
    title: "Cero traslapes geométricos entre espacios",
    status: overlapAreaM2 === 0 ? "pass" : "fail",
    detail:
      overlapAreaM2 === 0
        ? "Ninguna habitación se empalma con otra; el polígono interno cuadra limpiamente."
        : `Se detectó traslape de ${overlapAreaM2} m² entre: ${overlapPairs.join(", ")}.`,
    metric: `${overlapAreaM2.toFixed(2)} m²`,
  });

  checks.push({
    id: "chk_connectivity",
    category: "geometria",
    title: "Continuidad de muros compartidos y cierre",
    status:
      project.rooms.length <= 1 || connectedRoomsCount === project.rooms.length ? "pass" : "warn",
    detail:
      connectedRoomsCount === project.rooms.length
        ? `Todos los ${project.rooms.length} espacios comparten muros alineados sin huecos sueltos (${walls.length} muros deduplicados).`
        : `${connectedRoomsCount} de ${project.rooms.length} espacios están conectados; hay cuartos separados en el plano.`,
    metric: `${connectedRoomsCount}/${project.rooms.length}`,
  });

  checks.push({
    id: "chk_conservation",
    category: "conservacion",
    title: "Conservación de áreas tributarias (ΣA_trib = A_losa)",
    status: loadConservationErrorPct <= 1.0 ? "pass" : "warn",
    detail: `Suma tributaria en muros = ${totalTribAreaM2.toFixed(2)} m² vs. área de losa = ${roomsNetAreaM2.toFixed(
      2
    )} m² (error ${loadConservationErrorPct.toFixed(2)}%).`,
    metric: `Δ ${loadConservationErrorPct.toFixed(2)}%`,
  });

  const maxSpanRoom = project.rooms.reduce<Room | null>(
    (best, r) => (!best || Math.min(r.width, r.height) > Math.min(best.width, best.height) ? r : best),
    null
  );
  const maxShortSpan = maxSpanRoom ? Math.min(maxSpanRoom.width, maxSpanRoom.height) : 0;
  checks.push({
    id: "chk_span",
    category: "estructura",
    title: "Claros estructurales en losa maciza (≤ 4.50 m)",
    status: maxShortSpan <= 4.5 ? "pass" : "warn",
    detail:
      maxShortSpan <= 4.5
        ? `Claro corto máximo de ${maxShortSpan.toFixed(2)} m${
            maxSpanRoom ? ` (${maxSpanRoom.name})` : ""
          }: adecuado para losa maciza de ${slabThicknessCm} cm sin trabe intermedia.`
        : `${maxSpanRoom?.name} tiene claro corto de ${maxShortSpan.toFixed(
            2
          )} m (> 4.50 m): se recomienda trabe/viga intermedia o losa aligerada.`,
    metric: `${maxShortSpan.toFixed(2)} m`,
  });

  const wallWarnings = walls.flatMap((w) => w.warnings.map((msg) => `${w.id}: ${msg}`));
  checks.push({
    id: "chk_walls_openings",
    category: "estructura",
    title: "Densidad de muros de carga y aberturas",
    status: wallWarnings.length === 0 ? "pass" : "warn",
    detail:
      wallWarnings.length === 0
        ? `${loadBearingWallLengthM.toFixed(1)} m de muro de carga con ${nodes.length} castillos en intersecciones sin exceso de aberturas.`
        : wallWarnings.slice(0, 2).join(" · "),
    metric: `${nodes.length} castillos`,
  });

  const narrowOpenings = project.openings.filter((o) => o.type === "door" && o.width < 0.7);
  checks.push({
    id: "chk_doors",
    category: "habitabilidad",
    title: "Ancho mínimo reglamentario de puertas (≥ 0.70 m)",
    status: narrowOpenings.length === 0 ? "pass" : "warn",
    detail:
      narrowOpenings.length === 0
        ? `Todas las puertas cumplen ancho mínimo de paso (${project.openings.length} aberturas revisadas).`
        : `${narrowOpenings.length} puerta(s) tienen menos de 0.70 m de ancho.`,
    metric: narrowOpenings.length === 0 ? "OK" : `${narrowOpenings.length} bajas`,
  });

  return {
    walls,
    nodes,
    checks,
    takeoff,
    footprintWidthM,
    footprintHeightM,
    boundingBoxAreaM2,
    roomsNetAreaM2: round2(roomsNetAreaM2),
    overlapAreaM2,
    connectedRoomsCount,
    soilBearingTonPerM2,
    slabThicknessCm,
  };
}

export function generateEngineeringCSV(project: FloorPlanProject, report: EngineeringAnalysisReport): string {
  const header = [
    "Muro_ID",
    "Tipo",
    "Exterior",
    "Espacios_Adyacentes",
    "Longitud_m",
    "Grosor_m",
    "Altura_m",
    "Area_Neta_m2",
    "Aberturas_pct",
    "Area_Tributaria_m2",
    "Carga_Muerta_Losa_kg_m",
    "Peso_Muro_kg_m",
    "Carga_Viva_kg_m",
    "Carga_Servicio_kg_m",
    "Carga_Ultima_Wu_kg_m",
    "Zapata_Prelim_cm",
    "Acabado_Muro",
  ].join(",");

  const rows = report.walls.map((w) =>
    [
      w.id,
      w.structuralRole,
      w.isExterior ? "SI" : "NO",
      `"${w.adjacentRoomNames.join(" / ")}"`,
      w.lengthM.toFixed(2),
      w.thicknessM.toFixed(2),
      w.heightM.toFixed(2),
      w.netAreaM2.toFixed(2),
      w.openingRatioPct.toFixed(1),
      w.tributaryAreaM2.toFixed(2),
      w.slabDeadLoadKgPerM,
      w.wallSelfWeightKgPerM,
      w.slabLiveLoadKgPerM,
      w.serviceLoadKgPerM,
      w.factoredLoadKgPerM,
      w.recommendedFootingWidthCm,
      `"${WALL_FINISHES[w.wallFinish].label}"`,
    ].join(",")
  );

  return [
    `# Memoria Computacional de Muros y Cargas - ${project.name}`,
    `# Area Total Losa (m2): ${report.roomsNetAreaM2}, Muros Netos Deduplicados (m2): ${report.takeoff.wallAreaNetDeduplicatedM2}, Peso Total Servicio (ton): ${(report.takeoff.totalDeadLoadTon + report.takeoff.totalLiveLoadTon).toFixed(2)}`,
    header,
    ...rows,
  ].join("\n");
}
