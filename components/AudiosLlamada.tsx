"use client";

// El sonido de la videollamada: un <audio> escondido por cada uno de los demás, siempre puesto mientras
// estés en la llamada. Los vídeos (las ventanitas, las pantallas de la Mesa) van callados: así pasar de
// la Mesa a la vista de pistas, o agrandar una pantalla, no corta ni duplica a nadie.
// Si el aparato no deja sonar sin un toque (el iPhone, a veces), un botón para oírles.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Ventana } from "@/lib/proyectos/llamada";

export default function AudiosLlamada({ ventanas }: { ventanas: Ventana[] }) {
  const [callados, setCallados] = useState(false);
  const otros = ventanas.filter((v) => !v.yo && v.stream);
  const hay = otros.length > 0;
  useEffect(() => {
    if (hay) return;
    const t = setTimeout(() => setCallados(false));
    return () => clearTimeout(t);
  }, [hay]);
  const oir = () => {
    for (const a of document.querySelectorAll<HTMLAudioElement>("audio.llamada-audio")) void a.play().catch(() => undefined);
    setCallados(false);
  };
  return createPortal(
    <>
      {otros.map((v) => (
        <audio
          key={v.aparato}
          className="llamada-audio"
          autoPlay
          ref={(el) => {
            if (!el || el.srcObject === v.stream) return;
            el.srcObject = v.stream;
            void el.play().catch((e: unknown) => {
              if (e instanceof DOMException && e.name === "NotAllowedError") setCallados(true);
            });
          }}
        />
      ))}
      {callados && hay && (
        <button type="button" className="llamada-oir" onClick={oir}>
          Toca para oír la llamada
        </button>
      )}
    </>,
    document.body,
  );
}
