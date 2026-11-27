"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

const emptySubscribe = () => () => {};

function getSpeechSupportSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

export function useVoiceCommands(onFinalCommand: (transcript: string) => void) {
  const supported = useSyncExternalStore(emptySubscribe, getSpeechSupportSnapshot, () => false);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakReplies, setSpeakReplies] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinalCommand);

  useEffect(() => {
    onFinalRef.current = onFinalCommand;
  }, [onFinalCommand]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(() => {
    setVoiceError(null);
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceError("Tu navegador no soporta dictado por voz. Usa Chrome, Edge o Safari.");
      return;
    }

    if (recognitionRef.current) {
      stopListening();
      return;
    }

    const recognition = new Ctor();
    recognition.lang = "es-MX";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setIsListening(true);
      setInterimTranscript("");
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalText += res[0].transcript;
        } else {
          interim += res[0].transcript;
        }
      }
      setInterimTranscript(interim || finalText);
      if (finalText.trim()) {
        setInterimTranscript("");
        onFinalRef.current(finalText.trim());
      }
    };

    recognition.onerror = (ev) => {
      if (ev?.error && ev.error !== "no-speech" && ev.error !== "aborted") {
        setVoiceError(
          ev.error === "not-allowed"
            ? "Permite el acceso al micrófono en tu navegador para dictar comandos."
            : `Error de micrófono: ${ev.error}`
        );
      }
      setIsListening(false);
      recognitionRef.current = null;
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      recognitionRef.current = null;
    }
  }, [stopListening]);

  const toggleListening = useCallback(() => {
    if (isListening) stopListening();
    else startListening();
  }, [isListening, startListening, stopListening]);

  const speak = useCallback(
    (text: string) => {
      if (!speakReplies || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text.replace(/[•\n]/g, ". ").slice(0, 220));
        utter.lang = "es-MX";
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      } catch {
        // ignore
      }
    },
    [speakReplies]
  );

  return {
    supported,
    isListening,
    interimTranscript,
    voiceError,
    speakReplies,
    setSpeakReplies,
    toggleListening,
    stopListening,
    speak,
  };
}
