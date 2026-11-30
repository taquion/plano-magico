"use client";

import React, { useMemo, useState } from "react";
import { FloorPlanProject } from "@/types/plan";
import {
  generateEngineeringCSV,
  runComputationalEngineeringAnalysis,
} from "@/lib/computationalEngine";
import { triggerFileDownload } from "@/lib/cadExport";
import { WALL_FINISHES } from "@/lib/materialAnalyzer";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  Layers,
  Mic,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";

interface EngineeringStudioProps {
  project: FloorPlanProject;
  onOpenVoiceAI: () => void;
  onToast: (msg: string) => void;
}

export function EngineeringStudio({
  project,
  onOpenVoiceAI,
  onToast,
}: EngineeringStudioProps) {
  const [slabThicknessCm, setSlabThicknessCm] = useState<number>(12);
  const [soilBearing, setSoilBearing] = useState<number>(8);
  const [selectedWallId, setSelectedWallId] = useState<string | null>(null);

  const report = useMemo(
    () =>
      runComputationalEngineeringAnalysis(project, {
        slabThicknessCm,
        soilBearingTonPerM2: soilBearing,
      }),
    [project, slabThicknessCm, soilBearing]
  );

  const selectedWall =
    report.walls.find((w) => w.id === selectedWallId) || report.walls[0] || null;

  // Compute SVG bounds for structural diagram
  const bounds = useMemo(() => {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const w of report.walls) {
      minX = Math.min(minX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2);
      maxX = Math.max(maxX, w.x1, w.x2);
      maxY = Math.max(maxY, w.y1, w.y2);
    }
    if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 6, maxY: 6 };
    return { minX: minX - 0.9, minY: minY - 0.9, maxX: maxX + 0.9, maxY: maxY + 0.9 };
  }, [report.walls]);

  const svgW = 680;
  const svgH = 440;
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min((svgW - 60) / spanX, (svgH - 60) / spanY);
  const ox = (svgW - spanX * scale) / 2 - bounds.minX * scale;
  const oy = (svgH - spanY * scale) / 2 - bounds.minY * scale;
  const tx = (x: number) => ox + x * scale;
  const ty = (y: number) => oy + y * scale;

  const handleExportCSV = () => {
    const csv = generateEngineeringCSV(project, report);
    const safe = project.name.replace(/[^a-zA-Z0-9_-]+/g, "_") || "PlanoMagico";
    triggerFileDownload(`${safe}_Memoria_Muros_Cargas.csv`, csv, "text/csv;charset=utf-8");
    onToast("Memoria computacional de muros y cargas (.CSV) descargada.");
  };

  return (
    <div className="scroll-workspace">
      <div className="studio-container">
        <div className="section-header">
          <div>
            <h2 className="section-heading">Ingeniería Computacional — Comprobaciones, Muros y Cargas</h2>
            <p className="section-desc">
              Grafo topológico de muros deduplicados, áreas tributarias a 45°, bajada de cargas (NTC-CDMX Grupo B: 1.3 CM + 1.5 CV) y cuantificación real de obra negra y acabados.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary" onClick={handleExportCSV}>
              <Download size={15} />
              Exportar Memoria (.CSV)
            </button>
            <button type="button" className="btn" onClick={onOpenVoiceAI}>
              <Sparkles size={14} />
              <Mic size={14} />
              Consultar por Voz
            </button>
          </div>
        </div>

        {/* Parameters & Engineering Disclaimer */}
        <div
          className="panel-card"
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <div className="field" style={{ minWidth: 160 }}>
              <label>Espesor de losa maciza</label>
              <select
                className="input"
                value={slabThicknessCm}
                onChange={(e) => setSlabThicknessCm(Number(e.target.value))}
              >
                <option value={10}>10 cm (240 kg/m²)</option>
                <option value={12}>12 cm estándar (288 kg/m²)</option>
                <option value={15}>15 cm reforzada (360 kg/m²)</option>
              </select>
            </div>
            <div className="field" style={{ minWidth: 190 }}>
              <label>Capacidad de suelo (qₐ)</label>
              <select
                className="input"
                value={soilBearing}
                onChange={(e) => setSoilBearing(Number(e.target.value))}
              >
                <option value={5}>5 ton/m² (blando / arcilloso)</option>
                <option value={8}>8 ton/m² (conservador medio)</option>
                <option value={12}>12 ton/m² (firme / tepetate)</option>
                <option value={15}>15 ton/m² (muy firme / roca)</option>
              </select>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              maxWidth: 420,
              fontSize: 12,
              color: "var(--ink-secondary)",
              background: "var(--bg-subtle)",
              padding: "8px 11px",
              borderRadius: 9,
              border: "1px solid var(--border-subtle)",
            }}
          >
            <Info size={16} style={{ flexShrink: 0, color: "var(--accent-primary)" }} />
            <span>
              Pre-dimensionamiento computacional preliminar (NTC-CDMX). Para construcción en firme requiere validación de un DRO / Ingeniero Estructural.
            </span>
          </div>
        </div>

        {/* Top KPI Strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
            gap: 12,
          }}
        >
          {[
            {
              label: "Peso Total Diseño (Wᵤ)",
              val: `${report.takeoff.totalFactoredLoadTon.toFixed(1)} ton`,
              sub: `CM ${report.takeoff.totalDeadLoadTon} t · CV ${report.takeoff.totalLiveLoadTon} t`,
            },
            {
              label: "Carga Máxima en Muro",
              val: `${report.takeoff.maxWallLoadKgPerM} kg/m`,
              sub: `${(report.takeoff.maxWallLoadKgPerM / 1000).toFixed(2)} ton/m lineal`,
            },
            {
              label: "Muros Netos (sin duplicar)",
              val: `${report.takeoff.wallAreaNetDeduplicatedM2} m²`,
              sub: `Carga ${report.takeoff.loadBearingWallLengthM} m · Div. ${report.takeoff.partitionWallLengthM} m`,
            },
            {
              label: "Conservación Tributaria",
              val: `Δ ${report.takeoff.loadConservationErrorPct.toFixed(2)}%`,
              sub: `Losa ${report.roomsNetAreaM2} m² · ${report.takeoff.castillosCount} castillos`,
            },
            {
              label: "Obra Negra Estimada",
              val: `${report.takeoff.estimatedBlocksCount} blocks`,
              sub: `o ${report.takeoff.estimatedBricksCount} tabiques · ${report.takeoff.slabConcreteVolumeM3} m³ losa`,
            },
          ].map((kpi) => (
            <div key={kpi.label} className="panel-card" style={{ padding: 13, gap: 4 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--ink-muted)", textTransform: "uppercase" }}>
                {kpi.label}
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, fontFamily: "var(--font-mono-stack)", color: "var(--accent-primary)" }}>
                {kpi.val}
              </div>
              <div style={{ fontSize: 11.5, color: "var(--ink-secondary)" }}>{kpi.sub}</div>
            </div>
          ))}
        </div>

        {/* Diagram + Verification Checks */}
        <div className="studio-grid">
          {/* Left: Verification Audit Checklist */}
          <div className="panel-card">
            <h3 className="panel-card-title">
              <ShieldCheck size={16} />
              Comprobaciones Computacionales
            </h3>

            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              {report.checks.map((chk) => (
                <div
                  key={chk.id}
                  style={{
                    padding: "10px 11px",
                    borderRadius: 10,
                    border: "1px solid var(--border-subtle)",
                    background:
                      chk.status === "pass"
                        ? "var(--accent-sage-soft)"
                        : chk.status === "warn"
                        ? "var(--accent-warm-soft)"
                        : "var(--danger-soft)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 12.5 }}>
                      {chk.status === "pass" && <CheckCircle2 size={15} color="var(--accent-sage)" />}
                      {chk.status === "warn" && <AlertTriangle size={15} color="var(--accent-warm-hover)" />}
                      {chk.status === "fail" && <XCircle size={15} color="var(--danger)" />}
                      {chk.title}
                    </span>
                    <span style={{ fontFamily: "var(--font-mono-stack)", fontSize: 11.5, fontWeight: 700 }}>
                      {chk.metric}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>{chk.detail}</div>
                </div>
              ))}
            </div>

            {/* Deduplicated Materials Summary */}
            <div style={{ marginTop: 6, paddingTop: 10, borderTop: "1px solid var(--border-subtle)" }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--ink-muted)", marginBottom: 6 }}>
                CUANTIFICACIÓN SIN DUPLICAR MUROS COMPARTIDOS
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12.5 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Piso neto + 10% merma</span>
                  <strong style={{ fontFamily: "var(--font-mono-stack)" }}>{report.takeoff.floorWithWaste10M2} m²</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Concreto en losa ({slabThicknessCm} cm + 5%)</span>
                  <strong style={{ fontFamily: "var(--font-mono-stack)" }}>{report.takeoff.slabConcreteVolumeM3} m³</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Volumen real de mampostería</span>
                  <strong style={{ fontFamily: "var(--font-mono-stack)" }}>{report.takeoff.totalWallVolumeM3} m³</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Pintura estimada (2 caras, 2 manos)</span>
                  <strong style={{ fontFamily: "var(--font-mono-stack)" }}>{report.takeoff.paintLitersTwoCoats} L</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Castillos en esquinas / cruces</span>
                  <strong style={{ fontFamily: "var(--font-mono-stack)" }}>{report.takeoff.castillosCount} pzas</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Interactive Structural Diagram (Load-Bearing Walls, Tributary 45° Lines, Castillos) */}
          <div className="panel-card">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <h3 className="panel-card-title">
                <Layers size={16} />
                Diagrama Estructural (Muros de Carga, Áreas Tributarias y Castillos)
              </h3>
              <div style={{ display: "flex", gap: 10, fontSize: 11.5, color: "var(--ink-secondary)" }}>
                <span><strong style={{ color: "#B8443A" }}>━</strong> Muro de carga</span>
                <span><strong style={{ color: "#7B7770" }}>┅</strong> Divisorio</span>
                <span><strong style={{ color: "#1B5A68" }}>■</strong> Castillo</span>
              </div>
            </div>

            <div
              style={{
                width: "100%",
                borderRadius: 10,
                border: "1px solid var(--border-subtle)",
                background: "#FAF8F4",
                overflow: "hidden",
              }}
            >
              <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: "100%", height: "auto", display: "block" }}>
                {/* Rooms + 45° Tributary Slab Lines */}
                {project.rooms.map((r) => {
                  const rx = tx(r.x);
                  const ry = ty(r.y);
                  const rw = r.width * scale;
                  const rh = r.height * scale;
                  const shortHalf = (Math.min(r.width, r.height) / 2) * scale;
                  const isWide = r.width >= r.height;
                  return (
                    <g key={r.id}>
                      <rect x={rx} y={ry} width={rw} height={rh} fill="#FFFFFF" stroke="none" />
                      {/* 45° Tributary Distribution Lines */}
                      {isWide ? (
                        <>
                          <line x1={rx} y1={ry} x2={rx + shortHalf} y2={ry + shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                          <line x1={rx} y1={ry + rh} x2={rx + shortHalf} y2={ry + shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                          <line x1={rx + rw} y1={ry} x2={rx + rw - shortHalf} y2={ry + shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                          <line x1={rx + rw} y1={ry + rh} x2={rx + rw - shortHalf} y2={ry + shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                          <line x1={rx + shortHalf} y1={ry + shortHalf} x2={rx + rw - shortHalf} y2={ry + shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                        </>
                      ) : (
                        <>
                          <line x1={rx} y1={ry} x2={rx + shortHalf} y2={ry + shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                          <line x1={rx + rw} y1={ry} x2={rx + shortHalf} y2={ry + shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                          <line x1={rx} y1={ry + rh} x2={rx + shortHalf} y2={ry + rh - shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                          <line x1={rx + rw} y1={ry + rh} x2={rx + shortHalf} y2={ry + rh - shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                          <line x1={rx + shortHalf} y1={ry + shortHalf} x2={rx + shortHalf} y2={ry + rh - shortHalf} stroke="#D9CEC0" strokeDasharray="4 3" />
                        </>
                      )}
                      <text
                        x={rx + rw / 2}
                        y={ry + rh / 2}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="600"
                        fill="#8A8378"
                      >
                        {r.name}
                      </text>
                    </g>
                  );
                })}

                {/* Deduplicated Structural Walls */}
                {report.walls.map((w) => {
                  const isSel = selectedWall?.id === w.id;
                  const isLoad = w.structuralRole === "muro_carga";
                  const mx = (tx(w.x1) + tx(w.x2)) / 2;
                  const my = (ty(w.y1) + ty(w.y2)) / 2;
                  return (
                    <g
                      key={w.id}
                      style={{ cursor: "pointer" }}
                      onClick={() => setSelectedWallId(w.id)}
                    >
                      <line
                        x1={tx(w.x1)}
                        y1={ty(w.y1)}
                        x2={tx(w.x2)}
                        y2={ty(w.y2)}
                        stroke={isSel ? "#1B5A68" : isLoad ? "#B8443A" : "#7B7770"}
                        strokeWidth={isSel ? 7 : isLoad ? 5 : 3}
                        strokeDasharray={isLoad ? undefined : "6 4"}
                        strokeLinecap="round"
                      />
                      <rect
                        x={mx - 15}
                        y={my - 9}
                        width={30}
                        height={16}
                        rx={4}
                        fill={isSel ? "#1B5A68" : "#FFFFFF"}
                        stroke={isLoad ? "#B8443A" : "#7B7770"}
                        strokeWidth="1"
                      />
                      <text
                        x={mx}
                        y={my + 2.5}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="700"
                        fontFamily="monospace"
                        fill={isSel ? "#FFFFFF" : "#1D1C1A"}
                      >
                        {w.id}
                      </text>
                    </g>
                  );
                })}

                {/* Structural Castillo Nodes */}
                {report.nodes.map((n) => (
                  <g key={n.id}>
                    <rect
                      x={tx(n.x) - 4.5}
                      y={ty(n.y) - 4.5}
                      width={9}
                      height={9}
                      fill="#1B5A68"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                    />
                  </g>
                ))}
              </svg>
            </div>

            {selectedWall && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border-subtle)",
                  fontSize: 12.5,
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>
                    Muro {selectedWall.id} —{" "}
                    {selectedWall.structuralRole === "muro_carga" ? "Muro de Carga" : "Muro Divisorio"} (
                    {selectedWall.isExterior ? "Exterior" : "Interior compartido"})
                  </strong>
                  <span style={{ fontFamily: "var(--font-mono-stack)", color: "var(--accent-primary)", fontWeight: 700 }}>
                    Wᵤ = {selectedWall.factoredLoadKgPerM} kg/m
                  </span>
                </div>
                <div style={{ color: "var(--ink-secondary)" }}>
                  Espacios: {selectedWall.adjacentRoomNames.join(" / ") || "Libre"} · Largo{" "}
                  <strong>{selectedWall.lengthM} m</strong> · Grosor <strong>{selectedWall.thicknessM} m</strong> · Área
                  neta <strong>{selectedWall.netAreaM2} m²</strong> · Acabado{" "}
                  <strong>{WALL_FINISHES[selectedWall.wallFinish].label}</strong>
                </div>
                <div style={{ fontFamily: "var(--font-mono-stack)", fontSize: 11.5, color: "var(--ink-secondary)" }}>
                  Área trib: {selectedWall.tributaryAreaM2} m² · Losa CM: {selectedWall.slabDeadLoadKgPerM} kg/m · Peso
                  muro: {selectedWall.wallSelfWeightKgPerM} kg/m · CV: {selectedWall.slabLiveLoadKgPerM} kg/m · Zapata
                  prelim: {selectedWall.recommendedFootingWidthCm} cm
                </div>
                {selectedWall.warnings.length > 0 && (
                  <div style={{ color: "var(--accent-warm-hover)", fontWeight: 600 }}>
                    ⚠ {selectedWall.warnings.join(" ")}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Full Deduplicated Walls Schedule Table */}
        <div className="panel-card">
          <h3 className="panel-card-title">Tabla Computacional de Muros y Bajada de Cargas ({report.walls.length} muros deduplicados)</h3>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: "var(--bg-subtle)", textAlign: "left" }}>
                  {["ID", "Rol", "Espacios", "Largo", "Área Neta", "Abert.", "Á. Trib.", "Servicio", "Última Wᵤ", "Zapata"].map(
                    (h) => (
                      <th
                        key={h}
                        style={{
                          padding: "8px 9px",
                          borderBottom: "1px solid var(--border-subtle)",
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {report.walls.map((w) => (
                  <tr
                    key={w.id}
                    onClick={() => setSelectedWallId(w.id)}
                    style={{
                      cursor: "pointer",
                      background: selectedWall?.id === w.id ? "var(--accent-primary-soft)" : undefined,
                      borderBottom: "1px solid var(--border-subtle)",
                    }}
                  >
                    <td style={{ padding: "7px 9px", fontFamily: "var(--font-mono-stack)", fontWeight: 700 }}>{w.id}</td>
                    <td style={{ padding: "7px 9px" }}>
                      <span
                        style={{
                          padding: "2px 7px",
                          borderRadius: 99,
                          fontSize: 11,
                          fontWeight: 600,
                          background:
                            w.structuralRole === "muro_carga" ? "var(--danger-soft)" : "var(--bg-app)",
                          color: w.structuralRole === "muro_carga" ? "var(--danger)" : "var(--ink-secondary)",
                        }}
                      >
                        {w.structuralRole === "muro_carga" ? "Carga" : "Divisorio"}
                      </span>
                    </td>
                    <td style={{ padding: "7px 9px" }}>{w.adjacentRoomNames.join(" / ") || "Libre"}</td>
                    <td style={{ padding: "7px 9px", fontFamily: "var(--font-mono-stack)" }}>{w.lengthM.toFixed(2)} m</td>
                    <td style={{ padding: "7px 9px", fontFamily: "var(--font-mono-stack)" }}>{w.netAreaM2.toFixed(2)} m²</td>
                    <td style={{ padding: "7px 9px", fontFamily: "var(--font-mono-stack)" }}>{w.openingRatioPct.toFixed(0)}%</td>
                    <td style={{ padding: "7px 9px", fontFamily: "var(--font-mono-stack)" }}>{w.tributaryAreaM2.toFixed(2)} m²</td>
                    <td style={{ padding: "7px 9px", fontFamily: "var(--font-mono-stack)" }}>{w.serviceLoadKgPerM} kg/m</td>
                    <td style={{ padding: "7px 9px", fontFamily: "var(--font-mono-stack)", fontWeight: 700, color: "var(--accent-primary)" }}>
                      {w.factoredLoadKgPerM} kg/m
                    </td>
                    <td style={{ padding: "7px 9px", fontFamily: "var(--font-mono-stack)" }}>{w.recommendedFootingWidthCm} cm</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
