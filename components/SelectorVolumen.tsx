"use client";

// Elegir el volumen final de la mezcla que exportas: como suena en la Mesa, para plataformas (−14 LUFS)
// o más fuerte (−9 LUFS) (lib/pistas/volumenFinal). Va junto al formato (SelectorFormato).

import { OPCIONES_VOLUMEN, ponerVolumenFinal, useVolumenFinal } from "@/lib/pistas/volumenFinal";

const CORTO: Record<string, string> = { mesa: "Mesa", plataformas: "Plataformas", fuerte: "Más fuerte" };

export default function SelectorVolumen() {
  const volumen = useVolumenFinal();
  const elegida = OPCIONES_VOLUMEN.find((o) => o.valor === volumen) ?? OPCIONES_VOLUMEN[0];
  return (
    <div className="formato">
      <span className="formato-titulo">Volumen final</span>
      <div className="segmentado formato-opciones volumen-opciones" role="group" aria-label="Volumen final de la mezcla">
        {OPCIONES_VOLUMEN.map((o) => (
          <button key={o.valor} type="button" aria-pressed={volumen === o.valor} onClick={() => ponerVolumenFinal(o.valor)} title={o.nombre}>
            {CORTO[o.valor]}
          </button>
        ))}
      </div>
      <span className="formato-nota">{elegida.nota}</span>
    </div>
  );
}
