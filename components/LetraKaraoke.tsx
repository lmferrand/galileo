"use client";

// La letra en la pantalla de la grabadora de la Mesa (en la franja entre la grabadora y la mesa): la
// línea que se canta y, más apagada, la que viene. Al cambiar de línea, la nueva entra desde abajo,
// como en un display de los de antes. Solo se repinta al cambiar de línea (lib/pistas/posicion).

import { lineaEn, siguienteDe, type LineaLetra } from "@/lib/pistas/letra";
import { usePosicion, type Posicion } from "@/lib/pistas/posicion";

export default function LetraEnPantalla({ letra, posicion }: { letra: LineaLetra[]; posicion: Posicion }) {
  const i = usePosicion(posicion, (s) => lineaEn(letra, s));
  const sig = siguienteDe(letra, i);
  return (
    <span className="pc-letra" aria-live="polite" aria-label="Letra">
      <span key={`a${i}`} className={`pc-letra-ahora${i < 0 ? " espera" : ""}`}>
        {i >= 0 ? letra[i].texto : "♪"}
      </span>
      {sig !== null && (
        <span key={`l${sig}`} className="pc-letra-luego">
          {letra[sig].texto}
        </span>
      )}
    </span>
  );
}
