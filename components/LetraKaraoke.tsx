"use client";

// La letra avanzando con la canción, como un karaoke: la línea que suena en grande y la que viene
// debajo. Solo se repinta al cambiar de línea (lib/pistas/posicion), no en cada décima de segundo.

import { lineaEn, siguienteDe, type LineaLetra } from "@/lib/pistas/letra";
import { Posicion, usePosicion } from "@/lib/pistas/posicion";

interface Props {
  letra: LineaLetra[];
  posicion: Posicion;
  className?: string;
}

export default function LetraKaraoke({ letra, posicion, className = "" }: Props) {
  const i = usePosicion(posicion, (s) => lineaEn(letra, s));
  const sig = siguienteDe(letra, i);
  const ahora = i >= 0 ? letra[i].texto : null;
  const luego = sig !== null ? letra[sig].texto : null;
  if (!ahora && !luego) return null;
  return (
    <div className={`letra-karaoke ${className}`} aria-live="polite" aria-label="Letra">
      <p key={`a${i}`} className={`letra-k-ahora${ahora ? "" : " espera"}`}>
        {ahora ?? "♪"}
      </p>
      {luego && (
        <p key={`l${sig}`} className="letra-k-luego">
          {luego}
        </p>
      )}
    </div>
  );
}
