import { FloorPlanProject, Unit } from "@/types/plan";

export function makeId(prefix = "id"): string {
  const rand = Math.random().toString(36).slice(2, 9);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}_${ts}${rand}`;
}

export function metersToUnitValue(meters: number, unit: Unit): number {
  if (unit === "cm") return meters * 100;
  if (unit === "ft") return meters * 3.28084;
  return meters;
}

export function unitValueToMeters(value: number, unit: Unit): number {
  if (unit === "cm") return value / 100;
  if (unit === "ft") return value / 3.28084;
  return value;
}

export function formatLength(meters: number, unit: Unit): string {
  if (!Number.isFinite(meters)) return "0 m";
  if (unit === "cm") {
    return `${Math.round(meters * 100)} cm`;
  }
  if (unit === "ft") {
    const totalInches = meters * 39.3701;
    const feet = Math.floor(totalInches / 12);
    const inches = Math.round(totalInches % 12);
    if (inches === 12) return `${feet + 1}' 0"`;
    return `${feet}' ${inches}"`;
  }
  return `${meters.toFixed(2)} m`;
}

export function formatArea(squareMeters: number, unit: Unit): string {
  if (!Number.isFinite(squareMeters)) return "0 m²";
  if (unit === "ft") {
    return `${(squareMeters * 10.7639).toFixed(1)} ft²`;
  }
  return `${squareMeters.toFixed(2)} m²`;
}

export function parseDimensionToMeters(raw: string, fallbackUnit: Unit): number | null {
  const cleaned = raw.trim().toLowerCase().replace(",", ".");
  const match = cleaned.match(/(-?\d+(?:\.\d+)?)\s*(cm|m|metros|metro|ft|pies|pie|pulgadas|in)?/);
  if (!match) return null;
  const num = parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unitToken = match[2];
  if (unitToken === "cm") return num / 100;
  if (unitToken === "ft" || unitToken === "pie" || unitToken === "pies") return num / 3.28084;
  if (unitToken === "in" || unitToken === "pulgadas") return num * 0.0254;
  if (unitToken === "m" || unitToken === "metro" || unitToken === "metros") return num;
  return unitValueToMeters(num, fallbackUnit);
}

export function snapValue(value: number, snapStep: number): number {
  if (snapStep <= 0) return Number(value.toFixed(3));
  return Number((Math.round(value / snapStep) * snapStep).toFixed(3));
}

export function distanceMeters(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export interface ProjectMetrics {
  totalAreaM2: number;
  totalPerimeterM: number;
  freeWallsLengthM: number;
  roomCount: number;
  doorCount: number;
  windowCount: number;
  furnitureCount: number;
  photoCount: number;
  roomsBreakdown: Array<{
    id: string;
    name: string;
    width: number;
    height: number;
    areaM2: number;
    perimeterM: number;
  }>;
}

export function computeProjectMetrics(project: FloorPlanProject): ProjectMetrics {
  const roomsBreakdown = project.rooms.map((r) => ({
    id: r.id,
    name: r.name,
    width: r.width,
    height: r.height,
    areaM2: r.width * r.height,
    perimeterM: 2 * (r.width + r.height),
  }));

  const totalAreaM2 = roomsBreakdown.reduce((acc, r) => acc + r.areaM2, 0);
  const totalPerimeterM = roomsBreakdown.reduce((acc, r) => acc + r.perimeterM, 0);
  const freeWallsLengthM = project.walls.reduce(
    (acc, w) => acc + distanceMeters(w.x1, w.y1, w.x2, w.y2),
    0
  );

  const doorCount = project.openings.filter(
    (o) => o.type === "door" || o.type === "double_door" || o.type === "sliding_door"
  ).length;
  const windowCount = project.openings.filter((o) => o.type === "window").length;

  return {
    totalAreaM2,
    totalPerimeterM,
    freeWallsLengthM,
    roomCount: project.rooms.length,
    doorCount,
    windowCount,
    furnitureCount: project.furniture.length,
    photoCount: project.photos.length,
    roomsBreakdown,
  };
}
