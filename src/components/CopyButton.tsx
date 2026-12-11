"use client";
import { useState } from "react";

export function CopyButton({ text, label = "Copiar enlace" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? "Copiado" : label}
    </button>
  );
}

export function WhatsAppButton({ text }: { text: string }) {
  return (
    <a className="btn ghost" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener">
      Enviar por WhatsApp
    </a>
  );
}
