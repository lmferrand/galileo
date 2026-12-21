"use client";

import { useEffect, useState, type ReactNode } from "react";

// Cuáles dejaste abiertas, en este aparato (es solo cómo se ve: no viaja a la nube)
const CLAVE = "galileo-plegables";

function leer(): Record<string, boolean> {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE) ?? "{}");
    return x && typeof x === "object" ? x : {};
  } catch {
    return {};
  }
}

/**
 * Una herramienta de la canción que se pliega en el móvil: a la vista, su título y un resumen
 * («3 marcas», «85 BPM»…); lo demás, al tocarlo. Con `siempre` (el PC, con sitio de sobra) va
 * abierta y sin botón, como antes. Empieza plegada y recuerda cuáles abriste.
 */
export default function Plegable({ id, titulo, resumen, siempre, children }: { id: string; titulo: string; resumen?: ReactNode; siempre?: boolean; children: ReactNode }) {
  const [abierta, setAbierta] = useState(false);
  // (tras hidratar: el servidor no sabe lo que guardó este aparato)
  useEffect(() => {
    setAbierta(!!leer()[id]);
  }, [id]);

  if (siempre) return <>{children}</>;

  const alternar = () => {
    const nueva = !abierta;
    setAbierta(nueva);
    try {
      localStorage.setItem(CLAVE, JSON.stringify({ ...leer(), [id]: nueva }));
    } catch {
      // (sin sitio o en privado: se pliega igual, solo que no se recuerda)
    }
  };

  return (
    <div className={`plegable${abierta ? " abierta" : ""}`}>
      <button type="button" className="plegable-cabeza" aria-expanded={abierta} onClick={alternar}>
        <span className="practica-titulo">{titulo}</span>
        {resumen ? <span className="plegable-resumen">{resumen}</span> : null}
        <svg className="plegable-flecha" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {abierta && <div className="plegable-cuerpo">{children}</div>}
    </div>
  );
}
