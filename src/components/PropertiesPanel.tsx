"use client";

import React, { useRef, useState } from "react";
import {
  CeilingFinish,
  FloorMaterial,
  FloorPlanProject,
  SelectionTarget,
  TrimMaterial,
  WallFinish,
} from "@/types/plan";
import { computeProjectMetrics, distanceMeters, formatArea, formatLength } from "@/lib/units";
import { FLOOR_MATERIALS, OPENING_LABELS, WALL_COLOR_PRESETS } from "@/lib/templates";
import {
  analyzeImageMaterials,
  applyMaterialAnalysisToRoom,
  CEILING_FINISHES,
  computeMaterialQuantities,
  TRIM_MATERIALS,
  WALL_FINISHES,
} from "@/lib/materialAnalyzer";
import {
  Eye,
  EyeOff,
  Lock,
  Palette,
  RotateCw,
  Ruler,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";

interface PropertiesPanelProps {
  project: FloorPlanProject;
  selection: SelectionTarget;
  setSelection: (sel: SelectionTarget) => void;
  onUpdateProject: (updater: (prev: FloorPlanProject) => FloorPlanProject) => void;
  onStartCalibrate: () => void;
}

export function PropertiesPanel({
  project,
  selection,
  setSelection,
  onUpdateProject,
  onStartCalibrate,
}: PropertiesPanelProps) {
  const metrics = computeProjectMetrics(project);
  const quantities = computeMaterialQuantities(project);
  const [analyzingRoom, setAnalyzingRoom] = useState(false);
  const finishPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const selectedRoom =
    selection?.kind === "room" ? project.rooms.find((r) => r.id === selection.id) : null;
  const selectedWall =
    selection?.kind === "wall" ? project.walls.find((w) => w.id === selection.id) : null;
  const selectedOpening =
    selection?.kind === "opening" ? project.openings.find((o) => o.id === selection.id) : null;
  const selectedFurniture =
    selection?.kind === "furniture" ? project.furniture.find((f) => f.id === selection.id) : null;

  const analyzePhotoOntoSelectedRoom = async (imageUrl: string, title?: string) => {
    if (!selectedRoom) return;
    setAnalyzingRoom(true);
    try {
      const analysis = await analyzeImageMaterials(imageUrl, title);
      onUpdateProject((prev) => ({
        ...prev,
        rooms: prev.rooms.map((r) =>
          r.id === selectedRoom.id ? applyMaterialAnalysisToRoom(r, analysis) : r
        ),
      }));
    } finally {
      setAnalyzingRoom(false);
    }
  };

  return (
    <div className="props-panel">
      <input
        ref={finishPhotoInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const fr = new FileReader();
          fr.onload = () => analyzePhotoOntoSelectedRoom(String(fr.result || ""), f.name);
          fr.readAsDataURL(f);
          e.target.value = "";
        }}
      />

      {/* Selected Room Inspector */}
      {selectedRoom && (
        <div className="prop-section">
          <div className="prop-title">
            <span>Espacio Seleccionado</span>
            <button
              type="button"
              className="btn btn-sm btn-danger-soft"
              onClick={() => {
                onUpdateProject((prev) => ({
                  ...prev,
                  rooms: prev.rooms.filter((r) => r.id !== selectedRoom.id),
                }));
                setSelection(null);
              }}
            >
              <Trash2 size={13} />
              Eliminar
            </button>
          </div>

          <div className="field">
            <label>Nombre del espacio</label>
            <input
              className="input"
              value={selectedRoom.name}
              onChange={(e) =>
                onUpdateProject((prev) => ({
                  ...prev,
                  rooms: prev.rooms.map((r) =>
                    r.id === selectedRoom.id ? { ...r, name: e.target.value } : r
                  ),
                }))
              }
            />
          </div>

          <div className="field-grid">
            <div className="field">
              <label>Ancho (m)</label>
              <input
                type="number"
                step="0.1"
                min="0.8"
                className="input input-mono"
                value={selectedRoom.width}
                onChange={(e) => {
                  const val = Math.max(0.8, parseFloat(e.target.value) || 1);
                  onUpdateProject((prev) => ({
                    ...prev,
                    rooms: prev.rooms.map((r) =>
                      r.id === selectedRoom.id ? { ...r, width: Number(val.toFixed(2)) } : r
                    ),
                  }));
                }}
              />
            </div>
            <div className="field">
              <label>Largo (m)</label>
              <input
                type="number"
                step="0.1"
                min="0.8"
                className="input input-mono"
                value={selectedRoom.height}
                onChange={(e) => {
                  const val = Math.max(0.8, parseFloat(e.target.value) || 1);
                  onUpdateProject((prev) => ({
                    ...prev,
                    rooms: prev.rooms.map((r) =>
                      r.id === selectedRoom.id ? { ...r, height: Number(val.toFixed(2)) } : r
                    ),
                  }));
                }}
              />
            </div>
            <div className="field">
              <label>Altura Techo (m)</label>
              <input
                type="number"
                step="0.1"
                min="2.0"
                max="6.0"
                className="input input-mono"
                value={selectedRoom.ceilingHeight}
                onChange={(e) => {
                  const val = Math.max(2, parseFloat(e.target.value) || 2.7);
                  onUpdateProject((prev) => ({
                    ...prev,
                    rooms: prev.rooms.map((r) =>
                      r.id === selectedRoom.id ? { ...r, ceilingHeight: Number(val.toFixed(2)) } : r
                    ),
                  }));
                }}
              />
            </div>
            <div className="field">
              <label>Grosor Muro (m)</label>
              <input
                type="number"
                step="0.02"
                min="0.08"
                max="0.45"
                className="input input-mono"
                value={selectedRoom.wallThickness}
                onChange={(e) => {
                  const val = Math.max(0.08, parseFloat(e.target.value) || 0.16);
                  onUpdateProject((prev) => ({
                    ...prev,
                    rooms: prev.rooms.map((r) =>
                      r.id === selectedRoom.id ? { ...r, wallThickness: Number(val.toFixed(2)) } : r
                    ),
                  }));
                }}
              />
            </div>
          </div>

          <div
            style={{
              padding: "8px 10px",
              borderRadius: 8,
              background: "var(--bg-subtle)",
              fontFamily: "var(--font-mono-stack)",
              fontSize: 12,
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>Área: {formatArea(selectedRoom.width * selectedRoom.height, project.unit)}</span>
            <span>Perímetro: {formatLength(2 * (selectedRoom.width + selectedRoom.height), project.unit)}</span>
          </div>

          {/* 1-Click Extract Real Materials from Photo onto this room */}
          <button
            type="button"
            className="btn btn-sm btn-soft"
            disabled={analyzingRoom}
            onClick={() => finishPhotoInputRef.current?.click()}
          >
            <Sparkles size={13} />
            {analyzingRoom
              ? "Analizando materiales..."
              : "Extraer Acabados Reales desde una Foto"}
          </button>

          {selectedRoom.materialAnalysis && (
            <div
              style={{
                padding: 8,
                borderRadius: 8,
                background: "var(--accent-sage-soft)",
                fontSize: 11.5,
                display: "flex",
                flexDirection: "column",
                gap: 5,
              }}
            >
              <div style={{ fontWeight: 700, color: "var(--accent-sage)", display: "flex", alignItems: "center", gap: 5 }}>
                <Palette size={12} />
                Paleta Analizada ({Math.round(selectedRoom.materialAnalysis.confidence * 100)}%)
              </div>
              <div style={{ display: "flex", gap: 4 }}>
                {selectedRoom.materialAnalysis.palette.map((hex, i) => (
                  <span
                    key={i}
                    title={hex}
                    style={{
                      flex: 1,
                      height: 12,
                      borderRadius: 4,
                      background: hex,
                      border: "1px solid rgba(0,0,0,0.14)",
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="field">
            <label>Acabado de Piso</label>
            <div className="swatch-grid">
              {(Object.keys(FLOOR_MATERIALS) as FloorMaterial[]).map((mat) => (
                <button
                  key={mat}
                  type="button"
                  className={`swatch-btn ${selectedRoom.floorMaterial === mat ? "active" : ""}`}
                  onClick={() =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      rooms: prev.rooms.map((r) =>
                        r.id === selectedRoom.id
                          ? { ...r, floorMaterial: mat, floorTint: FLOOR_MATERIALS[mat].fill }
                          : r
                      ),
                    }))
                  }
                >
                  <span className="swatch-dot" style={{ background: FLOOR_MATERIALS[mat].fill }} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {FLOOR_MATERIALS[mat].label.split(" ")[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Acabado de Muros (2D y 3D PBR)</label>
            <select
              className="input"
              value={selectedRoom.wallFinish || "yeso_liso"}
              onChange={(e) => {
                const wf = e.target.value as WallFinish;
                onUpdateProject((prev) => ({
                  ...prev,
                  rooms: prev.rooms.map((r) =>
                    r.id === selectedRoom.id ? { ...r, wallFinish: wf } : r
                  ),
                }));
              }}
            >
              {(Object.keys(WALL_FINISHES) as WallFinish[]).map((k) => (
                <option key={k} value={k}>
                  {WALL_FINISHES[k].label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Color de Muros (Vista 3D)</label>
            <div className="swatch-grid">
              {WALL_COLOR_PRESETS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  className={`swatch-btn ${selectedRoom.wallColor === c.hex ? "active" : ""}`}
                  onClick={() =>
                    onUpdateProject((prev) => ({
                      ...prev,
                      rooms: prev.rooms.map((r) =>
                        r.id === selectedRoom.id ? { ...r, wallColor: c.hex } : r
                      ),
                    }))
                  }
                >
                  <span className="swatch-dot" style={{ background: c.hex }} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {c.name.split(" ")[0]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="field-grid">
            <div className="field">
              <label>Plafón / Techo</label>
              <select
                className="input"
                value={selectedRoom.ceilingFinish || "yeso_blanco"}
                onChange={(e) => {
                  const cf = e.target.value as CeilingFinish;
                  onUpdateProject((prev) => ({
                    ...prev,
                    rooms: prev.rooms.map((r) =>
                      r.id === selectedRoom.id ? { ...r, ceilingFinish: cf } : r
                    ),
                  }));
                }}
              >
                {(Object.keys(CEILING_FINISHES) as CeilingFinish[]).map((k) => (
                  <option key={k} value={k}>
                    {CEILING_FINISHES[k].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Carpintería / Marcos</label>
              <select
                className="input"
                value={selectedRoom.trimMaterial || "madera_natural"}
                onChange={(e) => {
                  const tm = e.target.value as TrimMaterial;
                  onUpdateProject((prev) => ({
                    ...prev,
                    rooms: prev.rooms.map((r) =>
                      r.id === selectedRoom.id
                        ? { ...r, trimMaterial: tm, trimColor: TRIM_MATERIALS[tm].defaultHex }
                        : r
                    ),
                  }));
                }}
              >
                {(Object.keys(TRIM_MATERIALS) as TrimMaterial[]).map((k) => (
                  <option key={k} value={k}>
                    {TRIM_MATERIALS[k].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Selected Wall */}
      {selectedWall && (
        <div className="prop-section">
          <div className="prop-title">
            <span>Muro Arquitectónico</span>
            <button
              type="button"
              className="btn btn-sm btn-danger-soft"
              onClick={() => {
                onUpdateProject((prev) => ({
                  ...prev,
                  walls: prev.walls.filter((w) => w.id !== selectedWall.id),
                }));
                setSelection(null);
              }}
            >
              <Trash2 size={13} />
              Borrar
            </button>
          </div>
          <div style={{ fontFamily: "var(--font-mono-stack)", fontSize: 13 }}>
            Longitud:{" "}
            <strong>
              {formatLength(
                distanceMeters(selectedWall.x1, selectedWall.y1, selectedWall.x2, selectedWall.y2),
                project.unit
              )}
            </strong>
          </div>
          <div className="field-grid">
            <div className="field">
              <label>Grosor (m)</label>
              <input
                type="number"
                step="0.02"
                min="0.08"
                className="input input-mono"
                value={selectedWall.thickness}
                onChange={(e) => {
                  const val = Math.max(0.08, parseFloat(e.target.value) || 0.16);
                  onUpdateProject((prev) => ({
                    ...prev,
                    walls: prev.walls.map((w) =>
                      w.id === selectedWall.id ? { ...w, thickness: val } : w
                    ),
                  }));
                }}
              />
            </div>
            <div className="field">
              <label>Altura 3D (m)</label>
              <input
                type="number"
                step="0.1"
                min="1.0"
                className="input input-mono"
                value={selectedWall.height}
                onChange={(e) => {
                  const val = Math.max(1.0, parseFloat(e.target.value) || 2.7);
                  onUpdateProject((prev) => ({
                    ...prev,
                    walls: prev.walls.map((w) =>
                      w.id === selectedWall.id ? { ...w, height: val } : w
                    ),
                  }));
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Selected Opening */}
      {selectedOpening && (
        <div className="prop-section">
          <div className="prop-title">
            <span>{OPENING_LABELS[selectedOpening.type].label}</span>
            <button
              type="button"
              className="btn btn-sm btn-danger-soft"
              onClick={() => {
                onUpdateProject((prev) => ({
                  ...prev,
                  openings: prev.openings.filter((o) => o.id !== selectedOpening.id),
                }));
                setSelection(null);
              }}
            >
              <Trash2 size={13} />
              Quitar
            </button>
          </div>
          <div className="field-grid">
            <div className="field">
              <label>Ancho (m)</label>
              <input
                type="number"
                step="0.05"
                min="0.5"
                max="5"
                className="input input-mono"
                value={selectedOpening.width}
                onChange={(e) => {
                  const val = Math.max(0.5, parseFloat(e.target.value) || 0.9);
                  onUpdateProject((prev) => ({
                    ...prev,
                    openings: prev.openings.map((o) =>
                      o.id === selectedOpening.id ? { ...o, width: val } : o
                    ),
                  }));
                }}
              />
            </div>
            <div className="field">
              <label>Ángulo (°)</label>
              <input
                type="number"
                step="15"
                className="input input-mono"
                value={selectedOpening.rotation}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  onUpdateProject((prev) => ({
                    ...prev,
                    openings: prev.openings.map((o) =>
                      o.id === selectedOpening.id ? { ...o, rotation: val } : o
                    ),
                  }));
                }}
              />
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1 }}
              onClick={() =>
                onUpdateProject((prev) => ({
                  ...prev,
                  openings: prev.openings.map((o) =>
                    o.id === selectedOpening.id ? { ...o, rotation: (o.rotation + 90) % 360 } : o
                  ),
                }))
              }
            >
              <RotateCw size={13} />
              Girar 90°
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1 }}
              onClick={() =>
                onUpdateProject((prev) => ({
                  ...prev,
                  openings: prev.openings.map((o) =>
                    o.id === selectedOpening.id ? { ...o, flip: !o.flip } : o
                  ),
                }))
              }
            >
              Invertir Abatimiento
            </button>
          </div>
        </div>
      )}

      {/* Selected Furniture */}
      {selectedFurniture && (
        <div className="prop-section">
          <div className="prop-title">
            <span>Mobiliario</span>
            <button
              type="button"
              className="btn btn-sm btn-danger-soft"
              onClick={() => {
                onUpdateProject((prev) => ({
                  ...prev,
                  furniture: prev.furniture.filter((f) => f.id !== selectedFurniture.id),
                }));
                setSelection(null);
              }}
            >
              <Trash2 size={13} />
              Eliminar
            </button>
          </div>
          <div className="field">
            <label>Etiqueta</label>
            <input
              className="input"
              value={selectedFurniture.label}
              onChange={(e) =>
                onUpdateProject((prev) => ({
                  ...prev,
                  furniture: prev.furniture.map((f) =>
                    f.id === selectedFurniture.id ? { ...f, label: e.target.value } : f
                  ),
                }))
              }
            />
          </div>
          <div className="field-grid">
            <div className="field">
              <label>Ancho (m)</label>
              <input
                type="number"
                step="0.05"
                min="0.3"
                className="input input-mono"
                value={selectedFurniture.width}
                onChange={(e) => {
                  const val = Math.max(0.3, parseFloat(e.target.value) || 0.8);
                  onUpdateProject((prev) => ({
                    ...prev,
                    furniture: prev.furniture.map((f) =>
                      f.id === selectedFurniture.id ? { ...f, width: val } : f
                    ),
                  }));
                }}
              />
            </div>
            <div className="field">
              <label>Fondo (m)</label>
              <input
                type="number"
                step="0.05"
                min="0.3"
                className="input input-mono"
                value={selectedFurniture.depth}
                onChange={(e) => {
                  const val = Math.max(0.3, parseFloat(e.target.value) || 0.8);
                  onUpdateProject((prev) => ({
                    ...prev,
                    furniture: prev.furniture.map((f) =>
                      f.id === selectedFurniture.id ? { ...f, depth: val } : f
                    ),
                  }));
                }}
              />
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onUpdateProject((prev) => ({
                ...prev,
                furniture: prev.furniture.map((f) =>
                  f.id === selectedFurniture.id ? { ...f, rotation: (f.rotation + 45) % 360 } : f
                ),
              }))
            }
          >
            <RotateCw size={13} />
            Rotar 45° ({selectedFurniture.rotation}°)
          </button>
        </div>
      )}

      {/* Reference Image Underlay Controls */}
      {project.underlay && (
        <div className="prop-section">
          <div className="prop-title">
            <span>Imagen de Referencia (Calco)</span>
            <button
              type="button"
              className="btn btn-sm btn-danger-soft"
              onClick={() => onUpdateProject((prev) => ({ ...prev, underlay: null }))}
            >
              Quitar
            </button>
          </div>
          <div className="field">
            <label>Transparencia ({Math.round(project.underlay.opacity * 100)}%)</label>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={project.underlay.opacity}
              onChange={(e) => {
                const op = parseFloat(e.target.value);
                onUpdateProject((prev) =>
                  prev.underlay ? { ...prev, underlay: { ...prev.underlay, opacity: op } } : prev
                );
              }}
            />
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1 }}
              onClick={() =>
                onUpdateProject((prev) =>
                  prev.underlay
                    ? { ...prev, underlay: { ...prev.underlay, visible: !prev.underlay.visible } }
                    : prev
                )
              }
            >
              {project.underlay.visible ? <Eye size={13} /> : <EyeOff size={13} />}
              {project.underlay.visible ? "Visible" : "Oculta"}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1 }}
              onClick={() =>
                onUpdateProject((prev) =>
                  prev.underlay
                    ? { ...prev, underlay: { ...prev.underlay, locked: !prev.underlay.locked } }
                    : prev
                )
              }
            >
              {project.underlay.locked ? <Lock size={13} /> : <Unlock size={13} />}
              {project.underlay.locked ? "Fija" : "Movible"}
            </button>
          </div>
          <button type="button" className="btn btn-sm btn-soft" onClick={onStartCalibrate}>
            <Ruler size={13} />
            Calibrar Escala 1:1 con Medida Real
          </button>
        </div>
      )}

      {/* Cuadro de Acabados y Cuantificación de Materiales */}
      {project.rooms.length > 0 && (
        <div className="prop-section">
          <div className="prop-title">
            <span>Cuantificación de Acabados</span>
            <span style={{ fontFamily: "var(--font-mono-stack)", color: "var(--accent-warm)" }}>
              {quantities.totalWallM2.toFixed(1)} m² muros
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            {quantities.byFloor.map((f, i) => (
              <div
                key={`fl_${i}`}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span className="swatch-dot" style={{ background: f.tint, width: 12, height: 12 }} />
                  Piso: {f.label}
                </span>
                <strong style={{ fontFamily: "var(--font-mono-stack)" }}>{f.areaM2.toFixed(1)} m²</strong>
              </div>
            ))}
            {quantities.byWall.map((w, i) => (
              <div
                key={`wl_${i}`}
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
              >
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span className="swatch-dot" style={{ background: w.color, width: 12, height: 12 }} />
                  Muro: {w.label}
                </span>
                <strong style={{ fontFamily: "var(--font-mono-stack)" }}>{w.areaM2.toFixed(1)} m²</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Project Area Breakdown Summary */}
      <div className="prop-section">
        <div className="prop-title">
          <span>Cuadro de Áreas ({metrics.roomCount})</span>
          <span style={{ fontFamily: "var(--font-mono-stack)", color: "var(--accent-primary)" }}>
            {formatArea(metrics.totalAreaM2, project.unit)}
          </span>
        </div>

        <div className="room-summary-list">
          {metrics.roomsBreakdown.map((r) => (
            <div
              key={r.id}
              className="room-summary-row"
              style={{
                borderColor:
                  selection?.kind === "room" && selection.id === r.id
                    ? "var(--accent-primary)"
                    : undefined,
              }}
              onClick={() => setSelection({ kind: "room", id: r.id })}
            >
              <div>
                <div className="room-summary-name">{r.name}</div>
                <div style={{ fontSize: 11, color: "var(--ink-muted)", fontFamily: "var(--font-mono-stack)" }}>
                  {formatLength(r.width, project.unit)} × {formatLength(r.height, project.unit)}
                </div>
              </div>
              <div className="room-summary-meta">{formatArea(r.areaM2, project.unit)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
