import { FloorPlanProject } from "@/types/plan";
import { computeProjectMetrics, distanceMeters, formatArea, formatLength } from "@/lib/units";
import { FLOOR_MATERIALS } from "@/lib/templates";
import {
  CEILING_FINISHES,
  computeMaterialQuantities,
  TRIM_MATERIALS,
  WALL_FINISHES,
} from "@/lib/materialAnalyzer";

function dxfLine(layer: string, x1: number, y1: number, x2: number, y2: number, color = 7): string {
  // Invert Y so DXF Cartesian +Y points North (matching standard AutoCAD convention)
  return [
    "0",
    "LINE",
    "8",
    layer,
    "62",
    String(color),
    "10",
    x1.toFixed(4),
    "20",
    (-y1).toFixed(4),
    "30",
    "0.0",
    "11",
    x2.toFixed(4),
    "21",
    (-y2).toFixed(4),
    "31",
    "0.0",
  ].join("\n");
}

function dxfRect(layer: string, x: number, y: number, w: number, h: number, color = 7): string {
  return [
    dxfLine(layer, x, y, x + w, y, color),
    dxfLine(layer, x + w, y, x + w, y + h, color),
    dxfLine(layer, x + w, y + h, x, y + h, color),
    dxfLine(layer, x, y + h, x, y, color),
  ].join("\n");
}

function dxfArc(
  layer: string,
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  color = 3
): string {
  return [
    "0",
    "ARC",
    "8",
    layer,
    "62",
    String(color),
    "10",
    cx.toFixed(4),
    "20",
    (-cy).toFixed(4),
    "30",
    "0.0",
    "40",
    r.toFixed(4),
    "50",
    startDeg.toFixed(2),
    "51",
    endDeg.toFixed(2),
  ].join("\n");
}

function dxfText(
  layer: string,
  x: number,
  y: number,
  height: number,
  text: string,
  color = 7
): string {
  const safe = text.replace(/[\r\n]+/g, " ");
  return [
    "0",
    "TEXT",
    "8",
    layer,
    "62",
    String(color),
    "10",
    x.toFixed(4),
    "20",
    (-y).toFixed(4),
    "30",
    "0.0",
    "40",
    height.toFixed(3),
    "1",
    safe,
  ].join("\n");
}

/**
 * Generates a real, layered ASCII AutoCAD DXF (R12 compatible — opens in AutoCAD,
 * LibreCAD, QCAD, SketchUp, Rhino, Revit, Blender, etc.) with real-world meter coordinates.
 */
export function generateAutoCADDXF(project: FloorPlanProject): string {
  const entities: string[] = [];

  // 1. Rooms: double-line architectural walls + room labels + dimension lines
  for (const room of project.rooms) {
    const t = room.wallThickness / 2;
    // Outer and inner wall boundaries
    entities.push(dxfRect("A-MUROS", room.x - t, room.y - t, room.width + t * 2, room.height + t * 2, 7));
    entities.push(dxfRect("A-MUROS", room.x + t, room.y + t, Math.max(0.1, room.width - t * 2), Math.max(0.1, room.height - t * 2), 7));

    // Room name & exact area text
    const cx = room.x + room.width / 2;
    const cy = room.y + room.height / 2;
    entities.push(dxfText("A-TEXTOS", cx - room.name.length * 0.07, cy - 0.12, 0.22, room.name.toUpperCase(), 7));
    entities.push(
      dxfText(
        "A-TEXTOS",
        cx - 0.55,
        cy + 0.18,
        0.15,
        `${formatLength(room.width, project.unit)} x ${formatLength(room.height, project.unit)} (${formatArea(room.width * room.height, project.unit)})`,
        8
      )
    );

    // Top horizontal cota
    const dimOffset = 0.45;
    const yDim = room.y - dimOffset;
    entities.push(dxfLine("A-COTAS", room.x, yDim, room.x + room.width, yDim, 1));
    entities.push(dxfLine("A-COTAS", room.x, room.y - 0.12, room.x, yDim - 0.1, 1));
    entities.push(dxfLine("A-COTAS", room.x + room.width, room.y - 0.12, room.x + room.width, yDim - 0.1, 1));
    entities.push(dxfText("A-COTAS", room.x + room.width / 2 - 0.3, yDim - 0.1, 0.14, formatLength(room.width, project.unit), 1));

    // Left vertical cota
    const xDim = room.x - dimOffset;
    entities.push(dxfLine("A-COTAS", xDim, room.y, xDim, room.y + room.height, 1));
    entities.push(dxfLine("A-COTAS", room.x - 0.12, room.y, xDim - 0.1, room.y, 1));
    entities.push(dxfLine("A-COTAS", room.x - 0.12, room.y + room.height, xDim - 0.1, room.y + room.height, 1));
    entities.push(dxfText("A-COTAS", xDim - 0.65, room.y + room.height / 2, 0.14, formatLength(room.height, project.unit), 1));
  }

  // 2. Free walls with thickness
  for (const wall of project.walls) {
    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;
    const len = Math.hypot(dx, dy) || 0.001;
    const nx = (-dy / len) * (wall.thickness / 2);
    const ny = (dx / len) * (wall.thickness / 2);

    entities.push(dxfLine("A-MUROS", wall.x1 + nx, wall.y1 + ny, wall.x2 + nx, wall.y2 + ny, 7));
    entities.push(dxfLine("A-MUROS", wall.x1 - nx, wall.y1 - ny, wall.x2 - nx, wall.y2 - ny, 7));
    entities.push(dxfLine("A-MUROS", wall.x1 + nx, wall.y1 + ny, wall.x1 - nx, wall.y1 - ny, 7));
    entities.push(dxfLine("A-MUROS", wall.x2 + nx, wall.y2 + ny, wall.x2 - nx, wall.y2 - ny, 7));

    // Wall dimension text
    const mx = (wall.x1 + wall.x2) / 2;
    const my = (wall.y1 + wall.y2) / 2;
    entities.push(dxfText("A-COTAS", mx + nx * 2.4, my + ny * 2.4, 0.13, formatLength(len, project.unit), 1));
  }

  // 3. Doors & Windows
  for (const op of project.openings) {
    const rad = (op.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const half = op.width / 2;
    const x1 = op.x - cos * half;
    const y1 = op.y - sin * half;
    const x2 = op.x + cos * half;
    const y2 = op.y + sin * half;

    if (op.type === "window") {
      entities.push(dxfLine("A-VENTANAS", x1, y1, x2, y2, 4));
      const nx = -sin * 0.07;
      const ny = cos * 0.07;
      entities.push(dxfLine("A-VENTANAS", x1 + nx, y1 + ny, x2 + nx, y2 + ny, 4));
      entities.push(dxfLine("A-VENTANAS", x1 - nx, y1 - ny, x2 - nx, y2 - ny, 4));
    } else if (op.type === "door" || op.type === "double_door") {
      // Door leaf + swing arc
      const leafLen = op.type === "double_door" ? op.width / 2 : op.width;
      const nx = -sin * leafLen;
      const ny = cos * leafLen;
      entities.push(dxfLine("A-PUERTAS", x1, y1, x1 + nx, y1 + ny, 3));
      const baseAngle = (-op.rotation + 360) % 360;
      entities.push(dxfArc("A-PUERTAS", x1, y1, leafLen, baseAngle, (baseAngle + 90) % 360, 3));
      if (op.type === "double_door") {
        entities.push(dxfLine("A-PUERTAS", x2, y2, x2 + nx, y2 + ny, 3));
        entities.push(dxfArc("A-PUERTAS", x2, y2, leafLen, (baseAngle + 90) % 360, (baseAngle + 180) % 360, 3));
      }
    } else {
      entities.push(dxfLine("A-PUERTAS", x1, y1, x2, y2, 3));
    }
  }

  // 4. Furniture blocks
  for (const item of project.furniture) {
    const rad = (item.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const hw = item.width / 2;
    const hd = item.depth / 2;
    const corners = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ].map(([lx, ly]) => ({
      x: item.x + lx * cos - ly * sin,
      y: item.y + lx * sin + ly * cos,
    }));

    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      entities.push(dxfLine("A-MOBILIARIO", a.x, a.y, b.x, b.y, 2));
    }
    entities.push(dxfText("A-MOBILIARIO", item.x - 0.25, item.y, 0.11, item.label, 2));
  }

  // 5. Custom tape measurements
  for (const m of project.measurements) {
    const len = distanceMeters(m.x1, m.y1, m.x2, m.y2);
    entities.push(dxfLine("A-COTAS", m.x1, m.y1, m.x2, m.y2, 1));
    entities.push(
      dxfText("A-COTAS", (m.x1 + m.x2) / 2, (m.y1 + m.y2) / 2, 0.13, m.label || formatLength(len, project.unit), 1)
    );
  }

  const layersTable = [
    ["A-MUROS", "7"],
    ["A-PUERTAS", "3"],
    ["A-VENTANAS", "4"],
    ["A-MOBILIARIO", "2"],
    ["A-COTAS", "1"],
    ["A-TEXTOS", "7"],
  ]
    .map(
      ([name, color]) =>
        `0\nLAYER\n2\n${name}\n70\n0\n62\n${color}\n6\nCONTINUOUS`
    )
    .join("\n");

  return [
    "0",
    "SECTION",
    "2",
    "HEADER",
    "9",
    "$ACADVER",
    "1",
    "AC1009",
    "9",
    "$INSUNITS",
    "70",
    "6", // Meters
    "0",
    "ENDSEC",
    "0",
    "SECTION",
    "2",
    "TABLES",
    "0",
    "TABLE",
    "2",
    "LAYER",
    "70",
    "6",
    layersTable,
    "0",
    "ENDTAB",
    "0",
    "ENDSEC",
    "0",
    "SECTION",
    "2",
    "ENTITIES",
    ...entities,
    "0",
    "ENDSEC",
    "0",
    "EOF",
  ].join("\n");
}

function getBounds(project: FloorPlanProject) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const r of project.rooms) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  for (const w of project.walls) {
    minX = Math.min(minX, w.x1, w.x2);
    minY = Math.min(minY, w.y1, w.y2);
    maxX = Math.max(maxX, w.x1, w.x2);
    maxY = Math.max(maxY, w.y1, w.y2);
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 10, maxY: 8 };
  }
  return { minX: minX - 1.4, minY: minY - 1.4, maxX: maxX + 1.4, maxY: maxY + 1.6 };
}

function escXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates a print-ready Architectural Vector SVG with real scale, cotas,
 * north arrow, scale bar, and pie de plano (title block).
 */
export function generateArchitecturalSVG(project: FloorPlanProject): string {
  const b = getBounds(project);
  const scale = 80; // px per meter
  const planW = (b.maxX - b.minX) * scale;
  const planH = (b.maxY - b.minY) * scale;
  const pad = 44;
  const footerH = 92;
  const totalW = Math.max(820, planW + pad * 2);
  const totalH = Math.max(580, planH + pad * 2 + footerH);
  const metrics = computeProjectMetrics(project);

  const tx = (mx: number) => pad + (mx - b.minX) * scale;
  const ty = (my: number) => pad + (my - b.minY) * scale;

  const isCad = project.visualStyle === "blueprint";

  const roomsSvg = project.rooms
    .map((r) => {
      const mat = FLOOR_MATERIALS[r.floorMaterial];
      const rx = tx(r.x);
      const ry = ty(r.y);
      const rw = r.width * scale;
      const rh = r.height * scale;
      const fill = isCad ? "#FFFFFF" : mat.fill;
      const wallW = Math.max(4, r.wallThickness * scale);

      return `
        <g id="room-${escXml(r.id)}">
          <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${fill}" stroke="#1E1D1B" stroke-width="${wallW}" />
          <text x="${rx + rw / 2}" y="${ry + rh / 2 - 4}" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="14" font-weight="700" fill="#1E1D1B">${escXml(r.name)}</text>
          <text x="${rx + rw / 2}" y="${ry + rh / 2 + 14}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11" fill="#5C574F">${escXml(formatArea(r.width * r.height, project.unit))}</text>
          <!-- Top Cota -->
          <line x1="${rx}" y1="${ry - 22}" x2="${rx + rw}" y2="${ry - 22}" stroke="#C26A47" stroke-width="1.2" />
          <line x1="${rx}" y1="${ry - 28}" x2="${rx}" y2="${ry - 10}" stroke="#C26A47" stroke-width="1" />
          <line x1="${rx + rw}" y1="${ry - 28}" x2="${rx + rw}" y2="${ry - 10}" stroke="#C26A47" stroke-width="1" />
          <text x="${rx + rw / 2}" y="${ry - 26}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600" fill="#A75535">${escXml(formatLength(r.width, project.unit))}</text>
          <!-- Left Cota -->
          <line x1="${rx - 22}" y1="${ry}" x2="${rx - 22}" y2="${ry + rh}" stroke="#C26A47" stroke-width="1.2" />
          <line x1="${rx - 28}" y1="${ry}" x2="${rx - 10}" y2="${ry}" stroke="#C26A47" stroke-width="1" />
          <line x1="${rx - 28}" y1="${ry + rh}" x2="${rx - 10}" y2="${ry + rh}" stroke="#C26A47" stroke-width="1" />
          <text x="${rx - 27}" y="${ry + rh / 2}" text-anchor="middle" transform="rotate(-90 ${rx - 27} ${ry + rh / 2})" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600" fill="#A75535">${escXml(formatLength(r.height, project.unit))}</text>
        </g>`;
    })
    .join("\n");

  const wallsSvg = project.walls
    .map((w) => {
      const len = distanceMeters(w.x1, w.y1, w.x2, w.y2);
      const x1 = tx(w.x1);
      const y1 = ty(w.y1);
      const x2 = tx(w.x2);
      const y2 = ty(w.y2);
      return `
        <g>
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1E1D1B" stroke-width="${Math.max(4, w.thickness * scale)}" stroke-linecap="square" />
          <text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 8}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10.5" fill="#A75535">${escXml(formatLength(len, project.unit))}</text>
        </g>`;
    })
    .join("\n");

  const openingsSvg = project.openings
    .map((op) => {
      const cx = tx(op.x);
      const cy = ty(op.y);
      const w = op.width * scale;
      if (op.type === "window") {
        return `<g transform="translate(${cx},${cy}) rotate(${op.rotation})">
          <rect x="${-w / 2}" y="-6" width="${w}" height="12" fill="#FFFFFF" stroke="#1B5A68" stroke-width="1.6" />
          <line x1="${-w / 2}" y1="0" x2="${w / 2}" y2="0" stroke="#1B5A68" stroke-width="1.2" />
        </g>`;
      }
      if (op.type === "arch") {
        return `<g transform="translate(${cx},${cy}) rotate(${op.rotation})">
          <rect x="${-w / 2}" y="-7" width="${w}" height="14" fill="#FAF8F4" stroke="none" />
          <line x1="${-w / 2}" y1="0" x2="${w / 2}" y2="0" stroke="#8A8378" stroke-dasharray="5 4" stroke-width="1.3" />
        </g>`;
      }
      const r = op.type === "double_door" ? w / 2 : w;
      return `<g transform="translate(${cx},${cy}) rotate(${op.rotation})">
        <rect x="${-w / 2}" y="-7" width="${w}" height="14" fill="#FAF8F4" stroke="none" />
        <line x1="${-w / 2}" y1="0" x2="${-w / 2}" y2="${r}" stroke="#1E1D1B" stroke-width="2.4" />
        <path d="M ${-w / 2} ${r} A ${r} ${r} 0 0 0 ${-w / 2 + r} 0" fill="none" stroke="#1E1D1B" stroke-dasharray="4 3" stroke-width="1.2" />
      </g>`;
    })
    .join("\n");

  const furnitureSvg = project.furniture
    .map((f) => {
      const cx = tx(f.x);
      const cy = ty(f.y);
      const w = f.width * scale;
      const d = f.depth * scale;
      return `<g transform="translate(${cx},${cy}) rotate(${f.rotation})">
        <rect x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" rx="4" fill="${isCad ? "#FFFFFF" : f.color}" fill-opacity="${isCad ? "0.9" : "0.75"}" stroke="#44403A" stroke-width="1.3" />
        <text x="0" y="3" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="9.5" fill="#1E1D1B">${escXml(f.label)}</text>
      </g>`;
    })
    .join("\n");

  const footerY = totalH - footerH;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">
  <rect width="100%" height="100%" fill="#FAF8F4" />
  <rect x="14" y="14" width="${totalW - 28}" height="${totalH - 28}" fill="none" stroke="#1E1D1B" stroke-width="2" />
  <g id="layer-rooms">${roomsSvg}</g>
  <g id="layer-walls">${wallsSvg}</g>
  <g id="layer-openings">${openingsSvg}</g>
  <g id="layer-furniture">${furnitureSvg}</g>

  <!-- North Arrow -->
  <g transform="translate(${totalW - 62}, 58)">
    <circle cx="0" cy="0" r="22" fill="#FFFFFF" stroke="#1E1D1B" stroke-width="1.5" />
    <polygon points="0,-16 6,6 0,2 -6,6" fill="#1E1D1B" />
    <text x="0" y="18" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700" fill="#1E1D1B">N</text>
  </g>

  <!-- Title Block / Pie de Plano -->
  <g transform="translate(14, ${footerY})">
    <rect x="0" y="0" width="${totalW - 28}" height="${footerH - 14}" fill="#FFFFFF" stroke="#1E1D1B" stroke-width="1.5" />
    <text x="18" y="27" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="16" font-weight="700" fill="#1E1D1B">${escXml(project.name)}</text>
    <text x="18" y="47" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="12" fill="#5C574F">PlanoMágico — Dibujo Arquitectónico Vectorial Editable · Escala 1:50</text>
    <text x="18" y="65" font-family="JetBrains Mono, monospace" font-size="11.5" fill="#1B5A68">Área Total: ${escXml(formatArea(metrics.totalAreaM2, project.unit))} · Espacios: ${metrics.roomCount} · Puertas: ${metrics.doorCount} · Ventanas: ${metrics.windowCount}</text>
    <text x="${totalW - 46}" y="44" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="11" fill="#5C574F">Unidades: ${project.unit.toUpperCase()} · ${new Date().toLocaleDateString("es-MX")}</text>
  </g>
</svg>`;
}

/**
 * Generates a Wavefront 3D .OBJ mesh directly from the architectural floor plan
 * so it can be opened in Blender, SketchUp, AutoCAD 3D, Rhino, or Unity.
 */
export function generateArchitecturalOBJ(project: FloorPlanProject): string {
  const lines: string[] = [
    `# PlanoMagico 3D Architectural Export (.OBJ)`,
    `# Project: ${project.name}`,
    `# Units: meters`,
    "",
  ];
  let vIndex = 1;

  const pushBox = (
    name: string,
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number
  ) => {
    lines.push(`o ${name.replace(/\s+/g, "_")}`);
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const verts = [
      [cx - hx, cy - hy, cz - hz],
      [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz],
      [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz],
      [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz],
      [cx - hx, cy + hy, cz + hz],
    ];
    for (const [x, y, z] of verts) {
      lines.push(`v ${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)}`);
    }
    const b = vIndex;
    const faces = [
      [b, b + 1, b + 2, b + 3],
      [b + 4, b + 7, b + 6, b + 5],
      [b, b + 4, b + 5, b + 1],
      [b + 2, b + 6, b + 7, b + 3],
      [b, b + 3, b + 7, b + 4],
      [b + 1, b + 5, b + 6, b + 2],
    ];
    for (const f of faces) {
      lines.push(`f ${f.join(" ")}`);
    }
    vIndex += 8;
  };

  for (const room of project.rooms) {
    const h = room.ceilingHeight || project.defaultCeilingHeight;
    const t = room.wallThickness || 0.16;
    // Floor slab
    pushBox(`Piso_${room.name}`, room.x + room.width / 2, 0.04, room.y + room.height / 2, room.width, 0.08, room.height);
    // 4 perimeter walls
    pushBox(`MuroN_${room.name}`, room.x + room.width / 2, h / 2, room.y, room.width + t, h, t);
    pushBox(`MuroS_${room.name}`, room.x + room.width / 2, h / 2, room.y + room.height, room.width + t, h, t);
    pushBox(`MuroO_${room.name}`, room.x, h / 2, room.y + room.height / 2, t, h, room.height);
    pushBox(`MuroE_${room.name}`, room.x + room.width, h / 2, room.y + room.height / 2, t, h, room.height);
  }

  for (const f of project.furniture) {
    const fh = f.kind.includes("wardrobe") || f.kind.includes("fridge") ? 2.0 : f.kind.includes("table") || f.kind.includes("desk") ? 0.78 : 0.85;
    pushBox(`Mueble_${f.label}`, f.x, fh / 2 + 0.08, f.y, f.width, fh, f.depth);
  }

  return lines.join("\n");
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerDataUrlDownload(filename: string, dataUrl: string): void {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function openPrintableArchitecturalPDF(project: FloorPlanProject): void {
  const svg = generateArchitecturalSVG(project);
  const metrics = computeProjectMetrics(project);
  const quantities = computeMaterialQuantities(project);

  const rows = project.rooms
    .map((room) => {
      const area = room.width * room.height;
      const perim = 2 * (room.width + room.height);
      const floorLbl = room.materialAnalysis?.floorFinishLabel || FLOOR_MATERIALS[room.floorMaterial].label;
      const wallLbl = WALL_FINISHES[room.wallFinish || "yeso_liso"].label;
      const ceilLbl = CEILING_FINISHES[room.ceilingFinish || "yeso_blanco"].label;
      const trimLbl = TRIM_MATERIALS[room.trimMaterial || "madera_natural"].label;
      return `<tr>
        <td><strong>${escXml(room.name)}</strong></td>
        <td>${formatLength(room.width, project.unit)} × ${formatLength(room.height, project.unit)}</td>
        <td><strong>${formatArea(area, project.unit)}</strong></td>
        <td>${formatLength(perim, project.unit)}</td>
        <td>${escXml(floorLbl)}</td>
        <td>${escXml(wallLbl)} (${escXml(room.wallColor)})</td>
        <td>${escXml(ceilLbl)} / ${escXml(trimLbl)}</td>
      </tr>`;
    })
    .join("");

  const quantRows = [
    ...quantities.byFloor.map((f) => `<tr><td>Piso</td><td>${escXml(f.label)}</td><td><strong>${f.areaM2.toFixed(2)} m²</strong></td></tr>`),
    ...quantities.byWall.map((w) => `<tr><td>Muro (neto)</td><td>${escXml(w.label)} (${escXml(w.color)})</td><td><strong>${w.areaM2.toFixed(2)} m²</strong></td></tr>`),
    ...quantities.byCeiling.map((c) => `<tr><td>Plafón / Techo</td><td>${escXml(c.label)}</td><td><strong>${c.areaM2.toFixed(2)} m²</strong></td></tr>`),
  ].join("");

  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${escXml(project.name)} — Lámina Arquitectónica y Acabados</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 24px; color: #1d1c1a; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  h2 { margin: 18px 0 8px; font-size: 15px; }
  p { margin: 0 0 14px; color: #5c574f; font-size: 13px; }
  .plan-box { width: 100%; border: 1px solid #d3cabd; border-radius: 8px; overflow: hidden; margin-bottom: 18px; }
  .plan-box svg { width: 100%; height: auto; display: block; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 14px; }
  th, td { padding: 7px 9px; border: 1px solid #e6e0d6; text-align: left; }
  th { background: #f4f1eb; font-weight: 700; }
  @media print { .no-print { display: none; } body { margin: 8mm; } }
</style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
    <div>
      <h1>${escXml(project.name)}</h1>
      <p>Lámina Arquitectónica, Cuadro de Áreas y Especificación de Acabados · PlanoMágico</p>
    </div>
    <button class="no-print" onclick="window.print()" style="padding:8px 14px;background:#1b5a68;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;">Imprimir / Guardar PDF</button>
  </div>
  <div class="plan-box">${svg}</div>
  <h2>Cuadro de Áreas y Acabados por Espacio</h2>
  <table>
    <thead>
      <tr><th>Espacio</th><th>Medidas</th><th>Área</th><th>Perímetro</th><th>Piso</th><th>Muros</th><th>Plafón / Carpintería</th></tr>
    </thead>
    <tbody>
      ${rows}
      <tr style="background:#f8f6f2;">
        <td colspan="2"><strong>TOTAL (${metrics.roomCount} espacios)</strong></td>
        <td><strong>${formatArea(metrics.totalAreaM2, project.unit)}</strong></td>
        <td><strong>${formatLength(metrics.totalPerimeterM, project.unit)}</strong></td>
        <td colspan="3">Piso: ${quantities.totalFloorM2.toFixed(1)} m² · Muros netos: ${quantities.totalWallM2.toFixed(1)} m²</td>
      </tr>
    </tbody>
  </table>
  <h2>Resumen de Cuantificación de Materiales</h2>
  <table>
    <thead>
      <tr><th>Superficie</th><th>Acabado Especificado</th><th>Cantidad Estimada</th></tr>
    </thead>
    <tbody>${quantRows}</tbody>
  </table>
</body>
</html>`;

  const w = window.open("", "_blank");
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}
