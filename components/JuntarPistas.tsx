"use client";

// Tus propias pistas (de tu grabación o de otro programa) juntas en una canción, sin separar: cada
// archivo va tal cual a un canal de la Mesa, con su nombre (lib/pistas/importar: juntarPistas).
// Va dentro de la hoja «¿Dónde las separo?» de Pistas.

import { useState } from "react";
import { juntarPistas, MAX_PROPIAS, proponerPistas } from "@/lib/pistas/importar";
import type { Cancion, Pista } from "@/lib/pistas/tipos";

interface Props {
  archivos: File[];
  onHecha: (c: Cancion) => void;
  onVolver: () => void;
}

export default function JuntarPistas({ archivos, onHecha, onVolver }: Props) {
  const [propuesta] = useState(() => proponerPistas(archivos.map((a) => a.name)));
  const [nombre, setNombre] = useState(propuesta.cancion);
  const [pistas, setPistas] = useState<{ archivo: File; pista: Pista; nombre: string }[]>(() => propuesta.pistas.map((p, i) => ({ archivo: archivos[i], pista: p.pista, nombre: p.nombre })));
  const [progreso, setProgreso] = useState<number | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  if (archivos.length > MAX_PROPIAS)
    return (
      <div className="juntar">
        <p className="nube-texto">
          Has elegido {archivos.length} archivos y una canción lleva como mucho {MAX_PROPIAS} pistas (los canales de la Mesa). Elige {MAX_PROPIAS} o menos.
        </p>
        <button type="button" className="boton-texto suave" onClick={onVolver}>
          Volver
        </button>
      </div>
    );

  const crear = async () => {
    setFallo(null);
    setProgreso(0);
    try {
      const id = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `c${Date.now().toString(36)}`;
      const c = await juntarPistas(pistas, { id, nombre: nombre.trim() || "Mis pistas", creada: Date.now() }, setProgreso);
      onHecha(c);
    } catch (e) {
      const m = (e as Error).message || "";
      setFallo(/quota|QuotaExceeded|lleno/i.test(m) ? "No cabe en el aparato. Borra alguna canción y vuelve a probar." : m || "No se ha podido crear la canción.");
      setProgreso(null);
    }
  };

  const una = archivos.length === 1;
  return (
    <form
      className="juntar"
      onSubmit={(e) => {
        e.preventDefault();
        if (progreso === null) void crear();
      }}
    >
      <p className="nube-texto">
        {una
          ? "Va tal cual a un canal de la Mesa: para grabar encima."
          : "Cada archivo va tal cual a un canal de la Mesa, con su nombre. Para que suenen a tiempo, tienen que empezar todas en el mismo punto (como salen de tu programa de grabación)."}
      </p>
      <label className="campo">
        <span>Nombre de la canción</span>
        <input value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} disabled={progreso !== null} />
      </label>
      <p className="proyectos-sub">{una ? "La pista" : "Las pistas"}</p>
      <ul className="juntar-lista">
        {pistas.map((p, i) => (
          <li key={i}>
            <label className="campo">
              <span className="juntar-archivo">{p.archivo.name}</span>
              <input
                value={p.nombre}
                maxLength={40}
                onChange={(e) => {
                  const v = e.target.value;
                  setPistas((ps) => ps.map((x, j) => (j === i ? { ...x, nombre: v } : x)));
                }}
                aria-label={`Nombre de la pista de ${p.archivo.name}`}
                disabled={progreso !== null}
              />
            </label>
          </li>
        ))}
      </ul>
      {fallo && (
        <p className="nube-error" role="alert">
          {fallo}
        </p>
      )}
      <button type="submit" className="boton-principal ancho" disabled={progreso !== null}>
        {progreso === null ? "Crear la canción" : `Leyendo ${una ? "la pista" : "tus pistas"}… ${Math.round(progreso * 100)} %`}
      </button>
      {progreso === null && (
        <button type="button" className="boton-texto suave" onClick={onVolver}>
          Volver
        </button>
      )}
    </form>
  );
}
