"use client";

import React, { useRef } from "react";
import { AISettings, ExportFormat, FloorPlanProject } from "@/types/plan";
import { PROJECT_TEMPLATES } from "@/lib/templates";
import {
  Box,
  Download,
  FileCode2,
  FileJson,
  FileText,
  Image as ImageIcon,
  Printer,
  Upload,
  X,
} from "lucide-react";

interface ProjectsModalProps {
  project: FloorPlanProject;
  onClose: () => void;
  onRenameProject: (name: string) => void;
  onLoadTemplate: (templateId: string) => void;
  onImportJson: (proj: FloorPlanProject) => void;
}

export function ProjectsModal({
  project,
  onClose,
  onRenameProject,
  onLoadTemplate,
  onImportJson,
}: ProjectsModalProps) {
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const handleJsonUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        if (parsed && Array.isArray(parsed.rooms)) {
          onImportJson(parsed as FloorPlanProject);
          onClose();
        }
      } catch {
        // ignore invalid file
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Proyectos y Plantillas</h3>
          <button type="button" className="btn btn-icon btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label>Nombre del proyecto actual</label>
            <input
              className="input"
              value={project.name}
              onChange={(e) => onRenameProject(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-muted)" }}>
              PLANTILLAS ARQUITECTÓNICAS
            </span>
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json"
              style={{ display: "none" }}
              onChange={handleJsonUpload}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => jsonInputRef.current?.click()}
            >
              <Upload size={13} />
              Importar Proyecto (.json)
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {PROJECT_TEMPLATES.map((tpl) => (
              <div key={tpl.id} className="template-card">
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{tpl.name}</div>
                  <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>{tpl.subtitle}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    onLoadTemplate(tpl.id);
                    onClose();
                  }}
                >
                  Abrir
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

interface ExportModalProps {
  onClose: () => void;
  onExport: (format: ExportFormat) => void;
}

export function ExportModal({ onClose, onExport }: ExportModalProps) {
  const formats: Array<{
    format: ExportFormat;
    title: string;
    subtitle: string;
    badge: string;
    icon: React.ReactNode;
  }> = [
    {
      format: "dxf",
      title: "AutoCAD DXF (.dxf)",
      subtitle: "Formato CAD estándar con capas separadas: A-MUROS, A-PUERTAS, A-VENTANAS, A-COTAS, A-MOBILIARIO. Abre en AutoCAD, LibreCAD, SketchUp y Revit.",
      badge: "CAD Estándar",
      icon: <FileCode2 size={18} />,
    },
    {
      format: "svg",
      title: "Plano Vectorial Escalable (.svg)",
      subtitle: "Dibujo arquitectónico vectorial editable con pie de plano, norte, escala y cotas.",
      badge: "Vector 2D",
      icon: <FileText size={18} />,
    },
    {
      format: "obj",
      title: "Modelo 3D Arquitectónico (.obj)",
      subtitle: "Geometría 3D en metros con pisos, muros y muebles lista para Blender, SketchUp, Rhino o Unreal.",
      badge: "Malla 3D",
      icon: <Box size={18} />,
    },
    {
      format: "pdf",
      title: "Lámina Arquitectónica y Cuadro de Áreas (PDF / Imprimir)",
      subtitle: "Hoja de presentación con plano completo y tabla detallada de medidas, áreas y perímetros.",
      badge: "PDF / Impresión",
      icon: <Printer size={18} />,
    },
    {
      format: "png",
      title: "Imagen de Alta Resolución (.png)",
      subtitle: "Captura instantánea del plano actual para enviar por WhatsApp o correo.",
      badge: "Imagen",
      icon: <ImageIcon size={18} />,
    },
    {
      format: "json",
      title: "Archivo Editable PlanoMágico (.json)",
      subtitle: "Guarda o comparte el proyecto completo con medidas, fotos y muebles para volver a editarlo.",
      badge: "Respaldo",
      icon: <FileJson size={18} />,
    },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Exportar en Formatos CAD y 3D</h3>
          <button type="button" className="btn btn-icon btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {formats.map((item) => (
            <div key={item.format} className="template-card">
              <div style={{ display: "flex", alignItems: "flex-start", gap: 11 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 9,
                    background: "var(--accent-primary-soft)",
                    color: "var(--accent-primary)",
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                  }}
                >
                  {item.icon}
                </div>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{item.title}</span>
                    <span className="ai-badge" style={{ fontSize: 10.5 }}>
                      {item.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.2, color: "var(--ink-secondary)", marginTop: 2 }}>
                    {item.subtitle}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  onExport(item.format);
                  onClose();
                }}
              >
                <Download size={13} />
                Descargar
              </button>
            </div>
          ))}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

interface SettingsModalProps {
  settings: AISettings;
  onChange: (next: AISettings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Preferencias de CAD, Voz e IA</h3>
          <button type="button" className="btn btn-icon btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="prop-section" style={{ paddingBottom: 12 }}>
            <div className="prop-title">Precisión de Dibujo CAD</div>
            <div className="field-grid">
              <div className="field">
                <label>Ajuste de cuadrícula (Snap)</label>
                <select
                  className="input"
                  value={settings.snapMeters}
                  onChange={(e) => onChange({ ...settings, snapMeters: parseFloat(e.target.value) })}
                >
                  <option value={0.05}>5 cm (alta precisión)</option>
                  <option value={0.1}>10 cm (estándar)</option>
                  <option value={0.25}>25 cm (rápido)</option>
                  <option value={0}>Libre (sin snap)</option>
                </select>
              </div>
              <div className="field">
                <label>Visualización</label>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingTop: 4 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 500 }}>
                    <input
                      type="checkbox"
                      checked={settings.showDimensions}
                      onChange={(e) => onChange({ ...settings, showDimensions: e.target.checked })}
                    />
                    Mostrar cotas en plano 2D
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 500 }}>
                    <input
                      type="checkbox"
                      checked={settings.showFurnitureLabels}
                      onChange={(e) =>
                        onChange({ ...settings, showFurnitureLabels: e.target.checked })
                      }
                    />
                    Mostrar nombres de muebles
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="prop-section" style={{ borderBottom: "none", paddingBottom: 0 }}>
            <div className="prop-title">Motor de Inteligencia Artificial</div>
            <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-secondary)" }}>
              PlanoMágico funciona <strong>100% gratis sin API keys</strong> usando su motor integrado de comandos por voz y procesamiento arquitectónico. Opcionalmente puedes agregar una clave de Gemini u OpenAI (o configurarla como variable de entorno en Vercel) para comandos complejos y renders generativos en la nube.
            </p>

            <div className="field">
              <label>Proveedor preferido</label>
              <select
                className="input"
                value={settings.provider}
                onChange={(e) =>
                  onChange({ ...settings, provider: e.target.value as AISettings["provider"] })
                }
              >
                <option value="auto">Automático (Nube si hay clave, si no Gratuito Integrado)</option>
                <option value="local">Solo Motor Gratuito Integrado (Local)</option>
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI</option>
              </select>
            </div>

            <div className="field">
              <label>Gemini API Key (opcional, se guarda solo en tu navegador)</label>
              <input
                type="password"
                className="input input-mono"
                value={settings.geminiApiKey}
                onChange={(e) => onChange({ ...settings, geminiApiKey: e.target.value })}
                placeholder="AIza..."
              />
            </div>

            <div className="field">
              <label>OpenAI API Key (opcional)</label>
              <input
                type="password"
                className="input input-mono"
                value={settings.openaiApiKey}
                onChange={(e) => onChange({ ...settings, openaiApiKey: e.target.value })}
                placeholder="sk-..."
              />
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Guardar y Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
