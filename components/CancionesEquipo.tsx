"use client";

// Las canciones del equipo, dentro de la Mesa (en la hoja «El equipo»): cada una con su carátula y las
// caras de quién está ahora en ella. Tocar una la abre sin salir del estudio (si aún no está en este
// aparato, se baja antes); la videollamada sigue, porque es del equipo.

import { useState } from "react";
import { colorDe, iniciales } from "@/lib/proyectos/sala";
import { formatoTiempo } from "@/lib/pistas/tipos";
import type { VistaEquipo } from "./SalaProyecto";

export default function CancionesEquipo({ equipo, onAbierta }: { equipo: VistaEquipo; onAbierta?: () => void }) {
  const [bajando, setBajando] = useState<{ pid: string; f: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="ce" aria-label={`Canciones de ${equipo.nombre}`}>
      <p className="ce-titulo">Canciones de «{equipo.nombre}»</p>
      <ul className="ce-lista">
        {equipo.canciones.map((c) => {
          const dentro = equipo.gente.filter((p) => p.cancion === c.id);
          const actual = c.id === equipo.actual;
          const esta = bajando?.pid === c.id;
          return (
            <li key={c.id}>
              <button
                type="button"
                className={`ce-fila${actual ? " actual" : ""}`}
                aria-current={actual ? "true" : undefined}
                disabled={actual || bajando !== null}
                onClick={async () => {
                  setError(null);
                  setBajando({ pid: c.id, f: 0 });
                  try {
                    await equipo.abrir(c, (f) => setBajando({ pid: c.id, f }));
                    onAbierta?.();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBajando(null);
                  }
                }}
              >
                <span
                  className={`equipo-funda${c.cancion.caratula ? " con-caratula" : ""}`}
                  style={c.cancion.caratula ? { backgroundImage: `url(${c.cancion.caratula})` } : undefined}
                  aria-hidden="true"
                />
                <span className="ce-textos">
                  <span className="ce-nombre">{c.cancion.nombre}</span>
                  <span className="ce-datos">
                    {actual ? "Estás aquí" : esta ? `Bajando… ${Math.round((bajando?.f ?? 0) * 100)} %` : formatoTiempo(c.cancion.duracion)}
                  </span>
                </span>
                {dentro.length > 0 && (
                  <span className="ce-caras" aria-label={`Dentro: ${dentro.map((p) => (p.yo ? "tú" : p.nombre)).join(", ")}`}>
                    {dentro.map((p) => (
                      <span key={p.uid} className="sala-cara" style={{ background: colorDe(p.uid) }} title={p.yo ? "Tú" : p.nombre} aria-hidden="true">
                        {iniciales(p.nombre)}
                      </span>
                    ))}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="nube-error">{error}</p>}
    </section>
  );
}
