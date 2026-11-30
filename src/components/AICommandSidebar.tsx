"use client";

import React, { useEffect, useRef, useState } from "react";
import { AIMessage } from "@/types/plan";
import {
  Check,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
} from "lucide-react";

interface AICommandSidebarProps {
  messages: AIMessage[];
  isProcessing: boolean;
  isListening: boolean;
  voiceSupported: boolean;
  interimTranscript: string;
  voiceError: string | null;
  speakReplies: boolean;
  setSpeakReplies: (v: boolean) => void;
  aiEngineLabel: string;
  canUndo: boolean;
  onUndo: () => void;
  onSendCommand: (text: string) => void;
  onToggleVoice: () => void;
}

const QUICK_COMMANDS = [
  "Calcula cargas y muros",
  "Mapa con fotos y videos",
  "Video a render",
  "Agrega una recámara de 4 por 3.5 metros",
  "Cambia la sala a 5.5 por 4 metros",
  "Pon dos ventanas en la sala",
  "Amuebla la cocina",
  "Cambia el piso del baño a mármol",
  "Empieza el tour 3D",
  "Modo caminar",
  "Activa vista AutoCAD técnico",
  "Exporta en DXF",
  "¿Cuántos metros cuadrados tiene?",
];

export function AICommandSidebar({
  messages,
  isProcessing,
  isListening,
  voiceSupported,
  interimTranscript,
  voiceError,
  speakReplies,
  setSpeakReplies,
  aiEngineLabel,
  canUndo,
  onUndo,
  onSendCommand,
  onToggleVoice,
}: AICommandSidebarProps) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isListening, interimTranscript]);

  const submit = () => {
    const clean = input.trim();
    if (!clean || isProcessing) return;
    setInput("");
    onSendCommand(clean);
  };

  return (
    <div className="ai-panel">
      <div className="ai-status-bar">
        <span className="ai-badge">
          <Sparkles size={12} />
          {aiEngineLabel}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            className="btn btn-icon btn-sm"
            style={{ width: 28, height: 28 }}
            onClick={() => setSpeakReplies(!speakReplies)}
            title={speakReplies ? "Silenciar respuestas habladas" : "Activar respuestas habladas por voz"}
          >
            {speakReplies ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
          {canUndo && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 28, padding: "0 8px", fontSize: 11.5 }}
              onClick={onUndo}
            >
              <Undo2 size={12} />
              Deshacer
            </button>
          )}
        </div>
      </div>

      {/* Prominent Voice-First Banner */}
      <div
        style={{
          padding: "10px 14px",
          borderBottom: "1px solid var(--border-subtle)",
          background: isListening ? "var(--accent-warm-soft)" : "var(--bg-elevated)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 12.5, color: isListening ? "var(--accent-warm-hover)" : "var(--ink-primary)" }}>
            {isListening ? "Escuchando tu voz (Español)..." : "Control Nativo por Voz y Texto"}
          </div>
          <div
            style={{
              fontSize: 11.5,
              color: "var(--ink-secondary)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {interimTranscript ||
              voiceError ||
              'Presiona el micrófono y di: "Agrega una sala de 5 por 4 metros"'}
          </div>
        </div>
        <button
          type="button"
          className={`btn btn-sm ${isListening ? "btn-warm" : "btn-primary"}`}
          onClick={onToggleVoice}
          disabled={!voiceSupported && !isListening}
          style={{ flexShrink: 0 }}
        >
          {isListening ? <MicOff size={14} /> : <Mic size={14} />}
          {isListening ? "Detener" : "Hablar"}
        </button>
      </div>

      {/* Chat Transcript */}
      <div className="ai-messages">
        {messages.map((msg) => (
          <div key={msg.id} className={`ai-msg ${msg.role}`}>
            <div className="ai-bubble">{msg.content}</div>
            {msg.actionsSummary && msg.actionsSummary.length > 0 && (
              <div className="ai-actions-list">
                {msg.actionsSummary.map((summary, idx) => (
                  <span key={idx} className="ai-action-chip">
                    <Check size={11} />
                    {summary}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {isProcessing && (
          <div className="ai-msg assistant">
            <div className="ai-bubble" style={{ color: "var(--ink-muted)" }}>
              Aplicando cambios en tu plano arquitectónico...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Quick Command Chips */}
      <div className="ai-suggestions">
        {QUICK_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            className="ai-chip"
            onClick={() => onSendCommand(cmd)}
          >
            {cmd}
          </button>
        ))}
      </div>

      {/* Composer */}
      <div className="ai-composer">
        <button
          type="button"
          className={`btn btn-icon mic-btn ${isListening ? "recording" : ""}`}
          onClick={onToggleVoice}
          title={isListening ? "Detener micrófono" : "Dictar instrucción con tu voz"}
        >
          {isListening ? <MicOff size={16} /> : <Mic size={16} />}
        </button>
        <textarea
          className="ai-input"
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Escribe o dicta qué cambiar..."
        />
        <button
          type="button"
          className="btn btn-icon btn-primary"
          onClick={submit}
          disabled={!input.trim() || isProcessing}
          title="Enviar comando"
        >
          <Send size={15} />
        </button>
      </div>
    </div>
  );
}
