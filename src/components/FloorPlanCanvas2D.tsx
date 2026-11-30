"use client";

import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  CanvasTool,
  FloorPlanProject,
  FurnitureKind,
  OpeningType,
  Room,
  SelectionTarget,
} from "@/types/plan";
import {
  computeProjectMetrics,
  distanceMeters,
  formatArea,
  formatLength,
  makeId,
  snapValue,
} from "@/lib/units";
import { FLOOR_MATERIALS, FURNITURE_CATALOG, OPENING_LABELS } from "@/lib/templates";
import {
  Maximize2,
  Mic,
  Minus,
  Plus,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

export interface Canvas2DHandle {
  capturePng: () => string | null;
  fitView: () => void;
}

interface FloorPlanCanvas2DProps {
  project: FloorPlanProject;
  tool: CanvasTool;
  setTool: (tool: CanvasTool) => void;
  selection: SelectionTarget;
  setSelection: (sel: SelectionTarget) => void;
  snapMeters: number;
  showDimensions: boolean;
  showFurnitureLabels: boolean;
  selectedFurnitureKind: FurnitureKind;
  setSelectedFurnitureKind: (k: FurnitureKind) => void;
  selectedOpeningType: OpeningType;
  setSelectedOpeningType: (o: OpeningType) => void;
  onUpdateProject: (updater: (prev: FloorPlanProject) => FloorPlanProject, recordHistory?: boolean) => void;
  onOpenVoiceAI: (contextHint?: string) => void;
  isVoiceListening: boolean;
  onUploadUnderlay: () => void;
  onToast: (msg: string) => void;
}

interface ViewTransform {
  offsetX: number;
  offsetY: number;
  scale: number; // pixels per meter
}

type DragState =
  | { type: "none" }
  | { type: "pan"; startClientX: number; startClientY: number; origX: number; origY: number }
  | { type: "draw_room"; x1: number; y1: number; x2: number; y2: number }
  | { type: "draw_wall"; x1: number; y1: number; x2: number; y2: number }
  | { type: "draw_measure"; x1: number; y1: number; x2: number; y2: number }
  | { type: "calibrate"; x1: number; y1: number; x2: number; y2: number }
  | { type: "move_room"; id: string; startMx: number; startMy: number; origX: number; origY: number }
  | {
      type: "resize_room";
      id: string;
      corner: "se" | "ne" | "sw" | "nw";
      origRoom: Room;
    }
  | { type: "move_furniture"; id: string; startMx: number; startMy: number; origX: number; origY: number }
  | { type: "move_opening"; id: string; startMx: number; startMy: number; origX: number; origY: number }
  | { type: "move_underlay"; startMx: number; startMy: number; origX: number; origY: number };

const TOOL_HINTS: Record<CanvasTool, string> = {
  select: "Haz clic para seleccionar · Arrastra para mover · Esquinas azules para redimensionar",
  pan: "Arrastra para moverte por el plano · Usa la rueda para acercar o alejar",
  room: "Arrastra en el lienzo para dibujar una habitación con medidas exactas",
  wall: "Arrastra para trazar un muro arquitectónico con cota automática",
  door: "Haz clic sobre cualquier muro para colocar una puerta (se alinea automáticamente)",
  window: "Haz clic sobre cualquier muro para colocar una ventana",
  furniture: "Elige un mueble del catálogo y haz clic en el plano para colocarlo",
  measure: "Arrastra entre dos puntos para medir distancias reales",
  calibrate: "Traza una línea sobre una pared de tu imagen de referencia para calibrar la escala 1:1",
  pin: "Haz clic en el plano para ver la posición de tus fotografías",
};

export const FloorPlanCanvas2D = React.forwardRef<Canvas2DHandle, FloorPlanCanvas2DProps>(
  function FloorPlanCanvas2D(props, ref) {
    const {
      project,
      tool,
      setTool,
      selection,
      setSelection,
      snapMeters,
      showDimensions,
      showFurnitureLabels,
      selectedFurnitureKind,
      setSelectedFurnitureKind,
      selectedOpeningType,
      setSelectedOpeningType,
      onUpdateProject,
      onOpenVoiceAI,
      isVoiceListening,
      onUploadUnderlay,
      onToast,
    } = props;

    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const underlayImgRef = useRef<HTMLImageElement | null>(null);
    const dragRef = useRef<DragState>({ type: "none" });
    const [view, setView] = useState<ViewTransform>({ offsetX: 110, offsetY: 95, scale: 58 });
    const [livePreview, setLivePreview] = useState<DragState>({ type: "none" });
    const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
    const [canvasSize, setCanvasSize] = useState({ w: 960, h: 640 });
    const [calibPrompt, setCalibPrompt] = useState<{ distMeters: number } | null>(null);
    const [calibInput, setCalibInput] = useState("4.00");

    // Load underlay image element whenever dataUrl changes
    useEffect(() => {
      if (!project.underlay?.dataUrl) {
        underlayImgRef.current = null;
        return;
      }
      const img = new Image();
      img.onload = () => {
        underlayImgRef.current = img;
      };
      img.src = project.underlay.dataUrl;
    }, [project.underlay?.dataUrl]);

    // Resize observer
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) {
            setCanvasSize({ w: Math.round(width), h: Math.round(height) });
          }
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    const fitView = useCallback(() => {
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
        setView({ offsetX: canvasSize.w * 0.25, offsetY: canvasSize.h * 0.25, scale: 58 });
        return;
      }
      const spanX = Math.max(3, maxX - minX + 2.4);
      const spanY = Math.max(3, maxY - minY + 2.4);
      const scale = Math.max(24, Math.min(115, Math.min(canvasSize.w / spanX, canvasSize.h / spanY) * 0.84));
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      setView({
        scale,
        offsetX: canvasSize.w / 2 - cx * scale,
        offsetY: canvasSize.h / 2 - cy * scale,
      });
    }, [canvasSize.h, canvasSize.w, project.rooms, project.walls]);

    // Fit on initial mount / project switch
    const lastProjectIdRef = useRef<string>("");
    useEffect(() => {
      if (canvasSize.w > 100 && lastProjectIdRef.current !== project.id) {
        lastProjectIdRef.current = project.id;
        fitView();
      }
    }, [canvasSize.w, fitView, project.id]);

    useImperativeHandle(
      ref,
      () => ({
        capturePng: () => canvasRef.current?.toDataURL("image/png") || null,
        fitView,
      }),
      [fitView]
    );

    const screenToWorld = useCallback(
      (sx: number, sy: number) => ({
        x: (sx - view.offsetX) / view.scale,
        y: (sy - view.offsetY) / view.scale,
      }),
      [view]
    );

    const worldToScreen = useCallback(
      (wx: number, wy: number) => ({
        x: wx * view.scale + view.offsetX,
        y: wy * view.scale + view.offsetY,
      }),
      [view]
    );

    const snapWallForOpening = useCallback(
      (wx: number, wy: number): { x: number; y: number; rotation: number } => {
        let bestDist = 0.65;
        let result = { x: snapValue(wx, snapMeters), y: snapValue(wy, snapMeters), rotation: 0 };

        const testSegment = (x1: number, y1: number, x2: number, y2: number) => {
          const dx = x2 - x1;
          const dy = y2 - y1;
          const len2 = dx * dx + dy * dy;
          if (len2 < 0.01) return;
          const t = Math.max(0.08, Math.min(0.92, ((wx - x1) * dx + (wy - y1) * dy) / len2));
          const px = x1 + t * dx;
          const py = y1 + t * dy;
          const dist = Math.hypot(wx - px, wy - py);
          if (dist < bestDist) {
            bestDist = dist;
            const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
            result = {
              x: Number(px.toFixed(2)),
              y: Number(py.toFixed(2)),
              rotation: Math.round(deg / 15) * 15,
            };
          }
        };

        for (const r of project.rooms) {
          testSegment(r.x, r.y, r.x + r.width, r.y);
          testSegment(r.x, r.y + r.height, r.x + r.width, r.y + r.height);
          testSegment(r.x, r.y, r.x, r.y + r.height);
          testSegment(r.x + r.width, r.y, r.x + r.width, r.y + r.height);
        }
        for (const w of project.walls) {
          testSegment(w.x1, w.y1, w.x2, w.y2);
        }
        return result;
      },
      [project.rooms, project.walls, snapMeters]
    );

    // ==================== RENDER CANVAS ====================
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = canvasSize.w * dpr;
      canvas.height = canvasSize.h * dpr;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      const isCad = project.visualStyle === "blueprint";

      // 1. Background drafting paper
      ctx.fillStyle = isCad ? "#FCFCFA" : "#FAF8F4";
      ctx.fillRect(0, 0, canvasSize.w, canvasSize.h);

      // Subtle architectural metric scale grid (1m major dots/ticks)
      const stepPx = view.scale;
      if (stepPx >= 18) {
        const startX = ((view.offsetX % stepPx) + stepPx) % stepPx;
        const startY = ((view.offsetY % stepPx) + stepPx) % stepPx;
        ctx.strokeStyle = isCad ? "rgba(27, 90, 104, 0.09)" : "rgba(140, 128, 112, 0.11)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = startX; x < canvasSize.w; x += stepPx) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, canvasSize.h);
        }
        for (let y = startY; y < canvasSize.h; y += stepPx) {
          ctx.moveTo(0, y);
          ctx.lineTo(canvasSize.w, y);
        }
        ctx.stroke();

        // Sub-grid 0.5m dots when zoomed in
        if (stepPx >= 54) {
          ctx.fillStyle = "rgba(140, 128, 112, 0.22)";
          for (let x = startX - stepPx / 2; x < canvasSize.w; x += stepPx) {
            for (let y = startY - stepPx / 2; y < canvasSize.h; y += stepPx) {
              ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
            }
          }
        }
      }

      // 2. Underlay Reference Image (Photo / Scanned Blueprint)
      if (project.underlay && project.underlay.visible && underlayImgRef.current) {
        const u = project.underlay;
        const p = worldToScreen(u.x, u.y);
        const uw = u.widthMeters * view.scale;
        const uh = u.heightMeters * view.scale;
        ctx.save();
        ctx.globalAlpha = u.opacity;
        ctx.translate(p.x + uw / 2, p.y + uh / 2);
        ctx.rotate((u.rotation * Math.PI) / 180);
        ctx.drawImage(underlayImgRef.current, -uw / 2, -uh / 2, uw, uh);
        if (selection?.kind === "underlay") {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = "#1B5A68";
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(-uw / 2, -uh / 2, uw, uh);
        }
        ctx.restore();
      }

      // 3. Rooms (Floor finish + Double-line architectural walls + Cotas)
      for (const room of project.rooms) {
        const p = worldToScreen(room.x, room.y);
        const rw = room.width * view.scale;
        const rh = room.height * view.scale;
        const mat = FLOOR_MATERIALS[room.floorMaterial];
        const isSelected = selection?.kind === "room" && selection.id === room.id;

        // Floor fill (uses real analyzed floorTint when present!)
        ctx.save();
        ctx.fillStyle = isCad ? "#FFFFFF" : room.floorTint || mat.fill;
        ctx.fillRect(p.x, p.y, rw, rh);

        // Floor architectural texture pattern
        if (!isCad) {
          ctx.beginPath();
          ctx.rect(p.x, p.y, rw, rh);
          ctx.clip();
          ctx.strokeStyle = mat.patternColor;
          ctx.lineWidth = 1;
          if (room.floorMaterial === "wood") {
            const plank = Math.max(8, view.scale * 0.22);
            for (let py = p.y; py < p.y + rh; py += plank) {
              ctx.beginPath();
              ctx.moveTo(p.x, py);
              ctx.lineTo(p.x + rw, py);
              ctx.stroke();
            }
          } else if (room.floorMaterial === "tile" || room.floorMaterial === "terracotta" || room.floorMaterial === "marble") {
            const tile = Math.max(12, view.scale * (room.floorMaterial === "marble" ? 0.65 : 0.42));
            for (let px = p.x; px < p.x + rw; px += tile) {
              ctx.beginPath();
              ctx.moveTo(px, p.y);
              ctx.lineTo(px, p.y + rh);
              ctx.stroke();
            }
            for (let py = p.y; py < p.y + rh; py += tile) {
              ctx.beginPath();
              ctx.moveTo(p.x, py);
              ctx.lineTo(p.x + rw, py);
              ctx.stroke();
            }
          }
        }
        ctx.restore();

        // Walls (Double-line filled architectural stroke)
        const wallPx = Math.max(4, room.wallThickness * view.scale);
        ctx.strokeStyle = isSelected ? "#1B5A68" : "#1E1D1B";
        ctx.lineWidth = wallPx;
        ctx.strokeRect(p.x, p.y, rw, rh);

        // Inner fine CAD wall line
        if (wallPx >= 7) {
          ctx.strokeStyle = isCad ? "#E6E0D6" : room.wallColor || "rgba(255,255,255,0.22)";
          ctx.lineWidth = Math.max(1.5, wallPx - 4);
          ctx.strokeRect(p.x, p.y, rw, rh);
        }

        // Room title, real-time Area, and analyzed Finish callout
        const cx = p.x + rw / 2;
        const cy = p.y + rh / 2;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#1D1C1A";
        ctx.font = `700 ${Math.max(11, Math.min(15, view.scale * 0.23))}px var(--font-sans), sans-serif`;
        ctx.fillText(room.name, cx, cy - 8);
        ctx.fillStyle = "#5C574F";
        ctx.font = `600 ${Math.max(10, Math.min(12.5, view.scale * 0.19))}px var(--font-mono), monospace`;
        ctx.fillText(formatArea(room.width * room.height, project.unit), cx, cy + 9);
        if (room.materialAnalysis && view.scale >= 42 && rh >= 72) {
          ctx.fillStyle = "#1B5A68";
          ctx.font = "600 9.5px sans-serif";
          ctx.fillText(
            `${room.materialAnalysis.floorFinishLabel.split(" ")[0]} · ${room.materialAnalysis.wallFinishLabel.split(" ")[0]}`,
            cx,
            cy + 23
          );
        }

        // Architectural dimension lines (Cotas)
        if (showDimensions) {
          const offset = 20;
          ctx.strokeStyle = isSelected ? "#1B5A68" : "#C26A47";
          ctx.fillStyle = isSelected ? "#1B5A68" : "#A75535";
          ctx.lineWidth = 1.15;
          ctx.font = "600 11px monospace";

          // Top cota (width)
          const ty = p.y - offset;
          ctx.beginPath();
          ctx.moveTo(p.x, ty);
          ctx.lineTo(p.x + rw, ty);
          ctx.moveTo(p.x, p.y - 6);
          ctx.lineTo(p.x, ty - 5);
          ctx.moveTo(p.x + rw, p.y - 6);
          ctx.lineTo(p.x + rw, ty - 5);
          ctx.stroke();

          const wLabel = formatLength(room.width, project.unit);
          const wTW = ctx.measureText(wLabel).width + 10;
          ctx.fillStyle = isCad ? "#FCFCFA" : "#FAF8F4";
          ctx.fillRect(cx - wTW / 2, ty - 8, wTW, 15);
          ctx.fillStyle = isSelected ? "#1B5A68" : "#A75535";
          ctx.fillText(wLabel, cx, ty);

          // Left cota (height)
          const lx = p.x - offset;
          ctx.beginPath();
          ctx.moveTo(lx, p.y);
          ctx.lineTo(lx, p.y + rh);
          ctx.moveTo(p.x - 6, p.y);
          ctx.lineTo(lx - 5, p.y);
          ctx.moveTo(p.x - 6, p.y + rh);
          ctx.lineTo(lx - 5, p.y + rh);
          ctx.stroke();

          ctx.save();
          ctx.translate(lx, cy);
          ctx.rotate(-Math.PI / 2);
          const hLabel = formatLength(room.height, project.unit);
          const hTW = ctx.measureText(hLabel).width + 10;
          ctx.fillStyle = isCad ? "#FCFCFA" : "#FAF8F4";
          ctx.fillRect(-hTW / 2, -8, hTW, 15);
          ctx.fillStyle = isSelected ? "#1B5A68" : "#A75535";
          ctx.fillText(hLabel, 0, 0);
          ctx.restore();
        }

        // Resize handles if selected
        if (isSelected) {
          const corners = [
            [p.x, p.y],
            [p.x + rw, p.y],
            [p.x + rw, p.y + rh],
            [p.x, p.y + rh],
          ];
          for (const [hx, hy] of corners) {
            ctx.fillStyle = "#FFFFFF";
            ctx.strokeStyle = "#1B5A68";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(hx, hy, 5.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      // 4. Free Architectural Walls
      for (const wall of project.walls) {
        const a = worldToScreen(wall.x1, wall.y1);
        const b = worldToScreen(wall.x2, wall.y2);
        const isSelected = selection?.kind === "wall" && selection.id === wall.id;
        ctx.strokeStyle = isSelected ? "#1B5A68" : "#1E1D1B";
        ctx.lineWidth = Math.max(4, wall.thickness * view.scale);
        ctx.lineCap = "square";
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        if (showDimensions) {
          const len = distanceMeters(wall.x1, wall.y1, wall.x2, wall.y2);
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          ctx.fillStyle = "#A75535";
          ctx.font = "600 10.5px monospace";
          ctx.textAlign = "center";
          ctx.fillText(formatLength(len, project.unit), mx, my - 10);
        }
      }

      // 5. Openings (Doors with CAD swing arc, Windows with mullions, Arches)
      for (const op of project.openings) {
        const p = worldToScreen(op.x, op.y);
        const wPx = op.width * view.scale;
        const isSelected = selection?.kind === "opening" && selection.id === op.id;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((op.rotation * Math.PI) / 180);

        // Cut wall gap
        ctx.fillStyle = isCad ? "#FCFCFA" : "#FAF8F4";
        ctx.fillRect(-wPx / 2, -6, wPx, 12);

        if (op.type === "window") {
          ctx.fillStyle = "#FFFFFF";
          ctx.strokeStyle = isSelected ? "#C26A47" : "#1B5A68";
          ctx.lineWidth = 1.8;
          ctx.fillRect(-wPx / 2, -4.5, wPx, 9);
          ctx.strokeRect(-wPx / 2, -4.5, wPx, 9);
          ctx.beginPath();
          ctx.moveTo(-wPx / 2, 0);
          ctx.lineTo(wPx / 2, 0);
          ctx.stroke();
        } else if (op.type === "arch") {
          ctx.strokeStyle = isSelected ? "#C26A47" : "#8A8378";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(-wPx / 2, 0);
          ctx.lineTo(wPx / 2, 0);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (op.type === "sliding_door") {
          ctx.strokeStyle = isSelected ? "#C26A47" : "#1E1D1B";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-wPx / 2, -2);
          ctx.lineTo(wPx * 0.08, -2);
          ctx.moveTo(-wPx * 0.08, 2);
          ctx.lineTo(wPx / 2, 2);
          ctx.stroke();
        } else {
          // Single or double swinging door
          const dir = op.flip ? -1 : 1;
          ctx.strokeStyle = isSelected ? "#C26A47" : "#1E1D1B";
          const leaf = op.type === "double_door" ? wPx / 2 : wPx;
          // Leaf 1
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(-wPx / 2, 0);
          ctx.lineTo(-wPx / 2, leaf * dir);
          ctx.stroke();
          // Swing arc 1
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(-wPx / 2, 0, leaf, dir > 0 ? 0 : -Math.PI / 2, dir > 0 ? Math.PI / 2 : 0);
          ctx.stroke();
          if (op.type === "double_door") {
            ctx.setLineDash([]);
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(wPx / 2, 0);
            ctx.lineTo(wPx / 2, leaf * dir);
            ctx.stroke();
            ctx.lineWidth = 1.2;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.arc(wPx / 2, 0, leaf, dir > 0 ? Math.PI / 2 : Math.PI, dir > 0 ? Math.PI : Math.PI * 1.5);
            ctx.stroke();
          }
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // 6. Furniture Architectural Symbols
      for (const item of project.furniture) {
        const p = worldToScreen(item.x, item.y);
        const fw = item.width * view.scale;
        const fd = item.depth * view.scale;
        const isSelected = selection?.kind === "furniture" && selection.id === item.id;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((item.rotation * Math.PI) / 180);

        ctx.fillStyle = isCad ? "#FFFFFF" : item.color;
        ctx.strokeStyle = isSelected ? "#1B5A68" : "#3E3A35";
        ctx.lineWidth = isSelected ? 2.2 : 1.3;

        if (item.kind === "plant") {
          ctx.beginPath();
          ctx.arc(0, 0, Math.min(fw, fd) / 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, Math.min(fw, fd) / 4, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.roundRect(-fw / 2, -fd / 2, fw, fd, 4);
          ctx.fill();
          ctx.stroke();

          // Architectural internal detail per furniture type
          ctx.strokeStyle = "rgba(30, 29, 27, 0.32)";
          ctx.lineWidth = 1;
          if (item.kind.startsWith("bed")) {
            // Pillows + folded sheet line
            ctx.strokeRect(-fw * 0.42, -fd * 0.42, fw * 0.36, fd * 0.2);
            ctx.strokeRect(fw * 0.06, -fd * 0.42, fw * 0.36, fd * 0.2);
            ctx.beginPath();
            ctx.moveTo(-fw / 2, -fd * 0.12);
            ctx.lineTo(fw / 2, -fd * 0.12);
            ctx.stroke();
          } else if (item.kind === "sofa") {
            ctx.strokeRect(-fw / 2, -fd / 2, fw, fd * 0.26);
            ctx.beginPath();
            ctx.moveTo(-fw / 6, -fd * 0.24);
            ctx.lineTo(-fw / 6, fd / 2);
            ctx.moveTo(fw / 6, -fd * 0.24);
            ctx.lineTo(fw / 6, fd / 2);
            ctx.stroke();
          } else if (item.kind === "stove") {
            const r = Math.min(fw, fd) * 0.15;
            for (const [bx, by] of [
              [-fw * 0.22, -fd * 0.2],
              [fw * 0.22, -fd * 0.2],
              [-fw * 0.22, fd * 0.2],
              [fw * 0.22, fd * 0.2],
            ]) {
              ctx.beginPath();
              ctx.arc(bx, by, r, 0, Math.PI * 2);
              ctx.stroke();
            }
          } else if (item.kind === "stairs") {
            const steps = 8;
            for (let i = 1; i < steps; i++) {
              const sy = -fd / 2 + (fd / steps) * i;
              ctx.beginPath();
              ctx.moveTo(-fw / 2, sy);
              ctx.lineTo(fw / 2, sy);
              ctx.stroke();
            }
          } else if (item.kind === "shower") {
            ctx.beginPath();
            ctx.moveTo(-fw / 2, -fd / 2);
            ctx.lineTo(fw / 2, fd / 2);
            ctx.moveTo(fw / 2, -fd / 2);
            ctx.lineTo(-fw / 2, fd / 2);
            ctx.stroke();
          }
        }

        if (showFurnitureLabels && view.scale >= 34 && item.kind !== "plant") {
          ctx.fillStyle = "#2A2724";
          ctx.font = "600 9.5px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(item.label, 0, item.kind.startsWith("bed") ? fd * 0.16 : 0);
        }
        ctx.restore();
      }

      // 7. Custom Measurements
      for (const m of project.measurements) {
        const a = worldToScreen(m.x1, m.y1);
        const b = worldToScreen(m.x2, m.y2);
        const len = distanceMeters(m.x1, m.y1, m.x2, m.y2);
        ctx.strokeStyle = "#1B5A68";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const pt of [a, b]) {
          ctx.fillStyle = "#1B5A68";
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const lbl = m.label || formatLength(len, project.unit);
        ctx.font = "700 11px monospace";
        const tw = ctx.measureText(lbl).width + 12;
        ctx.fillStyle = "#1B5A68";
        ctx.beginPath();
        ctx.roundRect(mx - tw / 2, my - 11, tw, 20, 5);
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(lbl, mx, my - 1);
      }

      // 8. Photo Pins on Floor Plan
      for (const ph of project.photos) {
        if (ph.pinX === undefined || ph.pinY === undefined) continue;
        const p = worldToScreen(ph.pinX, ph.pinY);
        ctx.fillStyle = "#C26A47";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "700 9px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("📷", p.x, p.y + 0.5);
      }

      // 9. Live Drag Previews (Draw Room, Draw Wall, Measure, Calibrate)
      if (livePreview.type === "draw_room") {
        const x = Math.min(livePreview.x1, livePreview.x2);
        const y = Math.min(livePreview.y1, livePreview.y2);
        const w = Math.abs(livePreview.x2 - livePreview.x1);
        const h = Math.abs(livePreview.y2 - livePreview.y1);
        const p = worldToScreen(x, y);
        ctx.fillStyle = "rgba(27, 90, 104, 0.14)";
        ctx.strokeStyle = "#1B5A68";
        ctx.lineWidth = 2.5;
        ctx.fillRect(p.x, p.y, w * view.scale, h * view.scale);
        ctx.strokeRect(p.x, p.y, w * view.scale, h * view.scale);
        ctx.fillStyle = "#1B5A68";
        ctx.font = "700 12px monospace";
        ctx.textAlign = "center";
        ctx.fillText(
          `${formatLength(w, project.unit)} × ${formatLength(h, project.unit)} (${formatArea(w * h, project.unit)})`,
          p.x + (w * view.scale) / 2,
          p.y - 10
        );
      } else if (
        livePreview.type === "draw_wall" ||
        livePreview.type === "draw_measure" ||
        livePreview.type === "calibrate"
      ) {
        const a = worldToScreen(livePreview.x1, livePreview.y1);
        const b = worldToScreen(livePreview.x2, livePreview.y2);
        const len = distanceMeters(livePreview.x1, livePreview.y1, livePreview.x2, livePreview.y2);
        ctx.strokeStyle = livePreview.type === "calibrate" ? "#C26A47" : "#1B5A68";
        ctx.lineWidth = livePreview.type === "draw_wall" ? 7 : 2.2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.fillStyle = "#1D1C1A";
        ctx.font = "700 12px monospace";
        ctx.textAlign = "center";
        ctx.fillText(formatLength(len, project.unit), (a.x + b.x) / 2, (a.y + b.y) / 2 - 12);
      }

      // 10. Architectural Scale Bar (bottom-left)
      const barMeters = view.scale >= 70 ? 1 : view.scale >= 35 ? 2 : 5;
      const barPx = barMeters * view.scale;
      const bx = 20;
      const by = canvasSize.h - 62;
      ctx.strokeStyle = "#5C574F";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx, by - 5);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + barPx, by);
      ctx.lineTo(bx + barPx, by - 5);
      ctx.stroke();
      ctx.fillStyle = "#5C574F";
      ctx.font = "600 10.5px monospace";
      ctx.textAlign = "center";
      ctx.fillText(formatLength(barMeters, project.unit), bx + barPx / 2, by - 8);

      ctx.restore();
    }, [
      canvasSize,
      livePreview,
      project,
      selection,
      showDimensions,
      showFurnitureLabels,
      view,
      worldToScreen,
    ]);

    // ==================== POINTER HANDLERS ====================
    const getLocalCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current!.getBoundingClientRect();
      return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const { sx, sy } = getLocalCoords(e);
      const w = screenToWorld(sx, sy);
      const wx = snapValue(w.x, snapMeters);
      const wy = snapValue(w.y, snapMeters);

      // Middle click or Pan tool
      if (e.button === 1 || tool === "pan") {
        dragRef.current = {
          type: "pan",
          startClientX: e.clientX,
          startClientY: e.clientY,
          origX: view.offsetX,
          origY: view.offsetY,
        };
        return;
      }

      if (tool === "room") {
        const d: DragState = { type: "draw_room", x1: wx, y1: wy, x2: wx, y2: wy };
        dragRef.current = d;
        setLivePreview(d);
        return;
      }

      if (tool === "wall") {
        const d: DragState = { type: "draw_wall", x1: wx, y1: wy, x2: wx, y2: wy };
        dragRef.current = d;
        setLivePreview(d);
        return;
      }

      if (tool === "measure") {
        const d: DragState = { type: "draw_measure", x1: wx, y1: wy, x2: wx, y2: wy };
        dragRef.current = d;
        setLivePreview(d);
        return;
      }

      if (tool === "calibrate") {
        if (!project.underlay) {
          onToast("Primero sube una imagen o fotografía de referencia para calibrar su escala.");
          onUploadUnderlay();
          return;
        }
        const d: DragState = { type: "calibrate", x1: w.x, y1: w.y, x2: w.x, y2: w.y };
        dragRef.current = d;
        setLivePreview(d);
        return;
      }

      if (tool === "door" || tool === "window") {
        const opType: OpeningType = tool === "window" ? "window" : selectedOpeningType;
        const snapped = snapWallForOpening(w.x, w.y);
        const newId = makeId("op");
        onUpdateProject((prev) => ({
          ...prev,
          openings: [
            ...prev.openings,
            {
              id: newId,
              type: opType,
              x: snapped.x,
              y: snapped.y,
              width: OPENING_LABELS[opType].defaultWidth,
              rotation: snapped.rotation,
            },
          ],
        }));
        setSelection({ kind: "opening", id: newId });
        return;
      }

      if (tool === "furniture") {
        const spec = FURNITURE_CATALOG.find((c) => c.kind === selectedFurnitureKind) || FURNITURE_CATALOG[0];
        const newId = makeId("furn");
        onUpdateProject((prev) => ({
          ...prev,
          furniture: [
            ...prev.furniture,
            {
              id: newId,
              kind: spec.kind,
              label: spec.label,
              x: wx,
              y: wy,
              width: spec.width,
              depth: spec.depth,
              rotation: 0,
              color: spec.color,
            },
          ],
        }));
        setSelection({ kind: "furniture", id: newId });
        return;
      }

      // SELECT TOOL hit-testing
      // 1. Check resize handles of currently selected room
      if (selection?.kind === "room") {
        const room = project.rooms.find((r) => r.id === selection.id);
        if (room) {
          const corners: Array<["nw" | "ne" | "se" | "sw", number, number]> = [
            ["nw", room.x, room.y],
            ["ne", room.x + room.width, room.y],
            ["se", room.x + room.width, room.y + room.height],
            ["sw", room.x, room.y + room.height],
          ];
          for (const [corner, cx, cy] of corners) {
            const sp = worldToScreen(cx, cy);
            if (Math.hypot(sx - sp.x, sy - sp.y) <= 11) {
              dragRef.current = { type: "resize_room", id: room.id, corner, origRoom: { ...room } };
              return;
            }
          }
        }
      }

      // 2. Hit test furniture
      for (let i = project.furniture.length - 1; i >= 0; i--) {
        const f = project.furniture[i];
        if (Math.abs(w.x - f.x) <= f.width / 2 + 0.12 && Math.abs(w.y - f.y) <= f.depth / 2 + 0.12) {
          setSelection({ kind: "furniture", id: f.id });
          dragRef.current = { type: "move_furniture", id: f.id, startMx: w.x, startMy: w.y, origX: f.x, origY: f.y };
          return;
        }
      }

      // 3. Hit test openings
      for (let i = project.openings.length - 1; i >= 0; i--) {
        const op = project.openings[i];
        if (Math.hypot(w.x - op.x, w.y - op.y) <= Math.max(0.4, op.width / 2)) {
          setSelection({ kind: "opening", id: op.id });
          dragRef.current = { type: "move_opening", id: op.id, startMx: w.x, startMy: w.y, origX: op.x, origY: op.y };
          return;
        }
      }

      // 4. Hit test rooms
      for (let i = project.rooms.length - 1; i >= 0; i--) {
        const r = project.rooms[i];
        if (w.x >= r.x && w.x <= r.x + r.width && w.y >= r.y && w.y <= r.y + r.height) {
          setSelection({ kind: "room", id: r.id });
          dragRef.current = { type: "move_room", id: r.id, startMx: w.x, startMy: w.y, origX: r.x, origY: r.y };
          return;
        }
      }

      // 5. Hit test free walls
      for (let i = project.walls.length - 1; i >= 0; i--) {
        const wall = project.walls[i];
        const dx = wall.x2 - wall.x1;
        const dy = wall.y2 - wall.y1;
        const len2 = dx * dx + dy * dy || 0.01;
        const t = Math.max(0, Math.min(1, ((w.x - wall.x1) * dx + (w.y - wall.y1) * dy) / len2));
        const dist = Math.hypot(w.x - (wall.x1 + t * dx), w.y - (wall.y1 + t * dy));
        if (dist <= 0.25) {
          setSelection({ kind: "wall", id: wall.id });
          return;
        }
      }

      // 6. Hit test unlocked underlay
      if (project.underlay && project.underlay.visible && !project.underlay.locked) {
        const u = project.underlay;
        if (w.x >= u.x && w.x <= u.x + u.widthMeters && w.y >= u.y && w.y <= u.y + u.heightMeters) {
          setSelection({ kind: "underlay" });
          dragRef.current = { type: "move_underlay", startMx: w.x, startMy: w.y, origX: u.x, origY: u.y };
          return;
        }
      }

      // Otherwise pan canvas on empty click-drag
      setSelection(null);
      dragRef.current = {
        type: "pan",
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: view.offsetX,
        origY: view.offsetY,
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const { sx, sy } = getLocalCoords(e);
      const w = screenToWorld(sx, sy);
      setCursorWorld({ x: Number(w.x.toFixed(2)), y: Number(w.y.toFixed(2)) });

      const drag = dragRef.current;
      if (drag.type === "none") return;

      if (drag.type === "pan") {
        setView((v) => ({
          ...v,
          offsetX: drag.origX + (e.clientX - drag.startClientX),
          offsetY: drag.origY + (e.clientY - drag.startClientY),
        }));
        return;
      }

      const wx = snapValue(w.x, snapMeters);
      const wy = snapValue(w.y, snapMeters);

      if (drag.type === "draw_room" || drag.type === "draw_measure") {
        const updated = { ...drag, x2: wx, y2: wy };
        dragRef.current = updated;
        setLivePreview(updated);
        return;
      }

      if (drag.type === "calibrate") {
        const updated = { ...drag, x2: w.x, y2: w.y };
        dragRef.current = updated;
        setLivePreview(updated);
        return;
      }

      if (drag.type === "draw_wall") {
        // Snap horizontally or vertically if within 12 degrees for crisp CAD lines
        let tx = wx;
        let ty = wy;
        const dx = Math.abs(tx - drag.x1);
        const dy = Math.abs(ty - drag.y1);
        if (dx > dy * 3.5) ty = drag.y1;
        else if (dy > dx * 3.5) tx = drag.x1;
        const updated = { ...drag, x2: tx, y2: ty };
        dragRef.current = updated;
        setLivePreview(updated);
        return;
      }

      if (drag.type === "move_room") {
        const nx = snapValue(drag.origX + (w.x - drag.startMx), snapMeters);
        const ny = snapValue(drag.origY + (w.y - drag.startMy), snapMeters);
        onUpdateProject(
          (prev) => ({
            ...prev,
            rooms: prev.rooms.map((r) => (r.id === drag.id ? { ...r, x: nx, y: ny } : r)),
          }),
          false
        );
        return;
      }

      if (drag.type === "resize_room") {
        const orig = drag.origRoom;
        let x = orig.x;
        let y = orig.y;
        let width = orig.width;
        let height = orig.height;
        if (drag.corner === "se") {
          width = Math.max(1, wx - orig.x);
          height = Math.max(1, wy - orig.y);
        } else if (drag.corner === "ne") {
          width = Math.max(1, wx - orig.x);
          const bottom = orig.y + orig.height;
          y = Math.min(bottom - 1, wy);
          height = bottom - y;
        } else if (drag.corner === "sw") {
          const right = orig.x + orig.width;
          x = Math.min(right - 1, wx);
          width = right - x;
          height = Math.max(1, wy - orig.y);
        } else if (drag.corner === "nw") {
          const right = orig.x + orig.width;
          const bottom = orig.y + orig.height;
          x = Math.min(right - 1, wx);
          y = Math.min(bottom - 1, wy);
          width = right - x;
          height = bottom - y;
        }
        onUpdateProject(
          (prev) => ({
            ...prev,
            rooms: prev.rooms.map((r) =>
              r.id === drag.id
                ? {
                    ...r,
                    x: Number(x.toFixed(2)),
                    y: Number(y.toFixed(2)),
                    width: Number(width.toFixed(2)),
                    height: Number(height.toFixed(2)),
                  }
                : r
            ),
          }),
          false
        );
        return;
      }

      if (drag.type === "move_furniture") {
        const nx = snapValue(drag.origX + (w.x - drag.startMx), snapMeters / 2);
        const ny = snapValue(drag.origY + (w.y - drag.startMy), snapMeters / 2);
        onUpdateProject(
          (prev) => ({
            ...prev,
            furniture: prev.furniture.map((f) => (f.id === drag.id ? { ...f, x: nx, y: ny } : f)),
          }),
          false
        );
        return;
      }

      if (drag.type === "move_opening") {
        const snapped = snapWallForOpening(w.x, w.y);
        onUpdateProject(
          (prev) => ({
            ...prev,
            openings: prev.openings.map((o) =>
              o.id === drag.id ? { ...o, x: snapped.x, y: snapped.y, rotation: snapped.rotation } : o
            ),
          }),
          false
        );
        return;
      }

      if (drag.type === "move_underlay") {
        const nx = Number((drag.origX + (w.x - drag.startMx)).toFixed(2));
        const ny = Number((drag.origY + (w.y - drag.startMy)).toFixed(2));
        onUpdateProject(
          (prev) => (prev.underlay ? { ...prev, underlay: { ...prev.underlay, x: nx, y: ny } } : prev),
          false
        );
      }
    };

    const handlePointerUp = () => {
      const drag = dragRef.current;
      dragRef.current = { type: "none" };
      setLivePreview({ type: "none" });

      if (drag.type === "draw_room") {
        const x = Math.min(drag.x1, drag.x2);
        const y = Math.min(drag.y1, drag.y2);
        const width = Math.abs(drag.x2 - drag.x1);
        const height = Math.abs(drag.y2 - drag.y1);
        if (width >= 0.8 && height >= 0.8) {
          const newId = makeId("room");
          onUpdateProject((prev) => ({
            ...prev,
            rooms: [
              ...prev.rooms,
              {
                id: newId,
                name: `Espacio ${prev.rooms.length + 1}`,
                x: Number(x.toFixed(2)),
                y: Number(y.toFixed(2)),
                width: Number(width.toFixed(2)),
                height: Number(height.toFixed(2)),
                wallThickness: 0.16,
                ceilingHeight: prev.defaultCeilingHeight,
                floorMaterial: "wood",
                wallColor: "#F7F4EE",
              },
            ],
          }));
          setSelection({ kind: "room", id: newId });
          setTool("select");
        }
      } else if (drag.type === "draw_wall") {
        const len = distanceMeters(drag.x1, drag.y1, drag.x2, drag.y2);
        if (len >= 0.3) {
          const newId = makeId("wall");
          onUpdateProject((prev) => ({
            ...prev,
            walls: [
              ...prev.walls,
              {
                id: newId,
                x1: drag.x1,
                y1: drag.y1,
                x2: drag.x2,
                y2: drag.y2,
                thickness: 0.16,
                height: prev.defaultCeilingHeight,
                kind: "interior",
              },
            ],
          }));
          setSelection({ kind: "wall", id: newId });
        }
      } else if (drag.type === "draw_measure") {
        const len = distanceMeters(drag.x1, drag.y1, drag.x2, drag.y2);
        if (len >= 0.2) {
          onUpdateProject((prev) => ({
            ...prev,
            measurements: [
              ...prev.measurements,
              { id: makeId("m"), x1: drag.x1, y1: drag.y1, x2: drag.x2, y2: drag.y2 },
            ],
          }));
        }
      } else if (drag.type === "calibrate") {
        const dist = distanceMeters(drag.x1, drag.y1, drag.x2, drag.y2);
        if (dist >= 0.2) {
          setCalibInput(dist.toFixed(2));
          setCalibPrompt({ distMeters: dist });
        }
      }
    };

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      const rect = canvasRef.current!.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      setView((v) => {
        const nextScale = Math.max(18, Math.min(180, v.scale * factor));
        const ratio = nextScale / v.scale;
        return {
          scale: nextScale,
          offsetX: sx - (sx - v.offsetX) * ratio,
          offsetY: sy - (sy - v.offsetY) * ratio,
        };
      });
    };

    const applyCalibration = () => {
      if (!calibPrompt || !project.underlay) return;
      const targetMeters = parseFloat(calibInput.replace(",", "."));
      if (!Number.isFinite(targetMeters) || targetMeters <= 0) return;
      const factor = targetMeters / calibPrompt.distMeters;
      onUpdateProject((prev) =>
        prev.underlay
          ? {
              ...prev,
              underlay: {
                ...prev.underlay,
                widthMeters: Number((prev.underlay.widthMeters * factor).toFixed(2)),
                heightMeters: Number((prev.underlay.heightMeters * factor).toFixed(2)),
              },
            }
          : prev
      );
      setCalibPrompt(null);
      setTool("select");
      onToast(`Escala calibrada exactamente a ${formatLength(targetMeters, project.unit)}`);
    };

    const metrics = computeProjectMetrics(project);

    const categories = ["Sala", "Cocina y Comedor", "Recámara", "Baño", "General"] as const;

    return (
      <div className="canvas-wrapper" ref={containerRef}>
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          style={{
            cursor:
              tool === "pan"
                ? "grab"
                : tool === "select"
                ? "default"
                : "crosshair",
          }}
        />

        {/* Top Floating Architectural HUD */}
        <div className="canvas-hud-top">
          <div className="hud-group">
            <div className="hud-card">
              <div className="hud-metric">
                <span className="hud-metric-label">Área Total</span>
                <span className="hud-metric-value">{formatArea(metrics.totalAreaM2, project.unit)}</span>
              </div>
              <span style={{ color: "var(--border-strong)" }}>|</span>
              <div className="hud-metric">
                <span className="hud-metric-label">Espacios</span>
                <span className="hud-metric-value">{metrics.roomCount}</span>
              </div>
              {cursorWorld && (
                <>
                  <span style={{ color: "var(--border-strong)" }}>|</span>
                  <span className="hud-metric-value" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                    X {cursorWorld.x.toFixed(2)} · Y {cursorWorld.y.toFixed(2)} m
                  </span>
                </>
              )}
            </div>

            <div className="hud-card" style={{ padding: 3, gap: 2 }}>
              <button
                type="button"
                className={`unit-pill ${project.visualStyle === "presentation" ? "active" : ""}`}
                onClick={() => onUpdateProject((p) => ({ ...p, visualStyle: "presentation" }), false)}
                style={{ fontFamily: "var(--font-sans-stack)", padding: "0 10px" }}
              >
                Color
              </button>
              <button
                type="button"
                className={`unit-pill ${project.visualStyle === "blueprint" ? "active" : ""}`}
                onClick={() => onUpdateProject((p) => ({ ...p, visualStyle: "blueprint" }), false)}
                style={{ fontFamily: "var(--font-sans-stack)", padding: "0 10px" }}
              >
                AutoCAD Técnico
              </button>
            </div>
          </div>

          <div className="hud-group">
            <button
              type="button"
              className="btn btn-sm"
              onClick={onUploadUnderlay}
              title="Subir imagen o plano escaneado como plantilla para calcar y medir"
            >
              <Upload size={14} />
              Calcar Imagen
            </button>
            <button
              type="button"
              className={`btn btn-sm ${isVoiceListening ? "btn-warm" : "btn-primary"}`}
              onClick={() => onOpenVoiceAI()}
              title="Dictar o escribir un comando de IA sobre el plano"
            >
              <Sparkles size={14} />
              <Mic size={14} />
              {isVoiceListening ? "Escuchando voz..." : "IA por Voz"}
            </button>
          </div>
        </div>

        {/* Floating Furniture Catalog Picker */}
        {tool === "furniture" && (
          <div className="floating-picker">
            <div className="floating-picker-header">
              <span>Catálogo de Mobiliario</span>
              <button type="button" className="btn btn-icon btn-sm" onClick={() => setTool("select")}>
                <X size={14} />
              </button>
            </div>
            <div className="floating-picker-body">
              {categories.map((cat) => (
                <div key={cat}>
                  <div className="catalog-category">{cat}</div>
                  <div className="catalog-grid">
                    {FURNITURE_CATALOG.filter((item) => item.category === cat).map((item) => (
                      <button
                        key={item.kind}
                        type="button"
                        className={`catalog-item ${selectedFurnitureKind === item.kind ? "active" : ""}`}
                        onClick={() => setSelectedFurnitureKind(item.kind)}
                      >
                        <span className="catalog-item-name">{item.label}</span>
                        <span className="catalog-item-dim">
                          {formatLength(item.width, project.unit)} × {formatLength(item.depth, project.unit)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Floating Door / Opening Type Picker */}
        {tool === "door" && (
          <div className="floating-picker" style={{ width: 240 }}>
            <div className="floating-picker-header">
              <span>Tipo de Puerta / Paso</span>
              <button type="button" className="btn btn-icon btn-sm" onClick={() => setTool("select")}>
                <X size={14} />
              </button>
            </div>
            <div className="floating-picker-body">
              {(["door", "double_door", "sliding_door", "arch"] as OpeningType[]).map((opType) => (
                <button
                  key={opType}
                  type="button"
                  className={`catalog-item ${selectedOpeningType === opType ? "active" : ""}`}
                  onClick={() => setSelectedOpeningType(opType)}
                >
                  <span className="catalog-item-name">{OPENING_LABELS[opType].label}</span>
                  <span className="catalog-item-dim">
                    Ancho estándar: {formatLength(OPENING_LABELS[opType].defaultWidth, project.unit)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Scale Calibration Prompt */}
        {calibPrompt && (
          <div className="modal-backdrop">
            <div className="modal-card" style={{ maxWidth: 420 }}>
              <div className="modal-header">
                <h3 className="modal-title">Calibrar Escala Real 1:1</h3>
                <button type="button" className="btn btn-icon btn-sm" onClick={() => setCalibPrompt(null)}>
                  <X size={15} />
                </button>
              </div>
              <div className="modal-body">
                <p style={{ margin: 0, color: "var(--ink-secondary)" }}>
                  ¿Cuánto mide en la realidad la línea que acabas de trazar sobre la imagen? (en metros)
                </p>
                <div className="field">
                  <label>Medida real (metros)</label>
                  <input
                    className="input input-mono"
                    value={calibInput}
                    onChange={(e) => setCalibInput(e.target.value)}
                    placeholder="Ej. 3.50"
                    autoFocus
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setCalibPrompt(null)}>
                  Cancelar
                </button>
                <button type="button" className="btn btn-primary" onClick={applyCalibration}>
                  Aplicar Escala Exacta
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Floating Hint & Zoom Controls */}
        <div className="canvas-hud-bottom">
          <div className="tool-hint-bar">{TOOL_HINTS[tool]}</div>
          <div className="zoom-controls">
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={() => setView((v) => ({ ...v, scale: Math.max(18, v.scale * 0.85) }))}
              title="Alejar"
            >
              <Minus size={14} />
            </button>
            <span className="zoom-readout">{Math.round((view.scale / 58) * 100)}%</span>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={() => setView((v) => ({ ...v, scale: Math.min(180, v.scale * 1.18) }))}
              title="Acercar"
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={fitView}
              title="Ajustar plano a pantalla"
            >
              <Maximize2 size={14} />
            </button>
          </div>
        </div>
      </div>
    );
  }
);
