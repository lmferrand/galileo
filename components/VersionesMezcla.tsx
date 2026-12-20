"use client";

// Las versiones guardadas de la mezcla, en una hoja de la Mesa: guardar la de ahora con su nombre,
// volver a ponerla y comparar dos (A/B) con un toque, sin parar la canción (lib/mesa/versiones).

import { useEffect, useRef, useState } from "react";
import type { VersionMezcla } from "@/lib/mesa/versiones";

export interface MezclasMesa {
  /** De la más antigua a la última */
  lista: VersionMezcla[];
  /** Son del equipo (las ven y las ponen todos) */
  equipo: boolean;
  /** Aún no han llegado las del equipo */
  cargando: boolean;
  /** No se pueden guardar ni quitar (equipo terminado): por qué */
  soloLeer?: string;
  /** El nombre que se le pone si no escribes otro («Mezcla 3») */
  nombreNuevo: string;
  /** La versión que suena tal cual ahora (su id) */
  queSuena: () => string | null;
  /** Hay una mezcla sin guardar de antes de probar las versiones */
  hayAntes: boolean;
  volverAntes: () => void;
  /** La pone (suena al momento). Devuelve el motivo si no se puede */
  poner: (v: VersionMezcla) => string | null;
  guardar: (nombre: string) => Promise<void>;
  quitar: (v: VersionMezcla) => Promise<void>;
  puedeQuitar: (v: VersionMezcla) => boolean;
}

/** Las dos que se comparan (sus id) */
export interface ParAB {
  a: string | null;
  b: string | null;
}

const fecha = (t: number) => new Date(t).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function VersionesMezcla({ mezclas, ab, onAB, onCerrar }: { mezclas: MezclasMesa; ab: ParAB; onAB: (ab: ParAB) => void; onCerrar: () => void }) {
  const [nombre, setNombre] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** La que se va a quitar (pide confirmación) */
  const [quitando, setQuitando] = useState<string | null>(null);
  const hoja = useRef<HTMLDivElement>(null);
  // Escape cierra esta hoja (antes de que lo oiga el estudio, que se cerraba entero)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onCerrar();
    };
    document.addEventListener("keydown", tecla, true);
    return () => document.removeEventListener("keydown", tecla, true);
  }, [onCerrar]);
  const suena = mezclas.queSuena();
  const deId = (id: string | null) => (id ? (mezclas.lista.find((v) => v.id === id) ?? null) : null);
  const A = deId(ab.a);
  const B = deId(ab.b);

  const poner = (v: VersionMezcla) => setError(mezclas.poner(v));
  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      await mezclas.guardar(nombre);
      setNombre("");
    } catch (e) {
      setError((e as Error).message || "No se ha podido guardar. Comprueba la conexión.");
    } finally {
      setGuardando(false);
    }
  };
  const quitar = async (v: VersionMezcla) => {
    setError(null);
    try {
      await mezclas.quitar(v);
      setQuitando(null);
      onAB({ a: ab.a === v.id ? null : ab.a, b: ab.b === v.id ? null : ab.b });
    } catch (e) {
      setError((e as Error).message || "No se ha podido quitar. Comprueba la conexión.");
    }
  };
  /** Marca esa como A o como B (si ya lo era, la desmarca; no puede ser las dos) */
  const marcar = (cual: "a" | "b", id: string) => {
    const otra = cual === "a" ? "b" : "a";
    const nuevo = { ...ab, [cual]: ab[cual] === id ? null : id, [otra]: ab[otra] === id ? null : ab[otra] };
    onAB(nuevo);
    // (con las dos elegidas, arriba salen A y B: se sube a ellas, que en el móvil tumbado quedan fuera)
    if (nuevo.a && nuevo.b) for (const el of [hoja.current, hoja.current?.querySelector(".hoja-cuerpo")]) el?.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="hoja-fondo" onClick={onCerrar}>
      <div ref={hoja} className="hoja vm-hoja" role="dialog" aria-modal="true" aria-label="Versiones de la mezcla" onClick={(e) => e.stopPropagation()}>
        <div className="hoja-asa" aria-hidden="true" />
        <header className="hoja-cabecera">
          <h2>Versiones de la mezcla</h2>
          <button type="button" className="boton-texto" onClick={onCerrar}>
            Listo
          </button>
        </header>
        <div className="hoja-cuerpo vm">
          {A && B ? (
            <div className="vm-ab" role="group" aria-label="Comparar A y B">
              {[
                { letra: "A", v: A },
                { letra: "B", v: B },
              ].map(({ letra, v }) => (
                <button key={letra} type="button" className={`vm-ab-boton${suena === v.id ? " on" : ""}`} aria-pressed={suena === v.id} onClick={() => poner(v)}>
                  <b>{letra}</b>
                  <span>{v.nombre}</span>
                </button>
              ))}
            </div>
          ) : (
            mezclas.lista.length > 1 && (
              <p className="vm-ayuda">
                {A || B ? "Marca otra como " + (A ? "B" : "A") + " para compararlas." : "Para comparar dos, marca una como A y otra como B: luego pasas de una a otra con un toque, sin parar la canción."}
              </p>
            )
          )}

          {error && (
            <p className="vm-error" role="alert">
              {error}
            </p>
          )}

          {mezclas.soloLeer ? (
            <p className="vm-ayuda">{mezclas.soloLeer}</p>
          ) : (
            <form
              className="vm-guardar"
              onSubmit={(e) => {
                e.preventDefault();
                void guardar();
              }}
            >
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={mezclas.nombreNuevo} maxLength={40} aria-label="Nombre de la mezcla" />
              <button type="submit" className="boton-principal" disabled={guardando || mezclas.cargando}>
                {guardando ? "Guardando…" : "Guardar la de ahora"}
              </button>
            </form>
          )}

          {mezclas.hayAntes && (
            <div className="vm-antes">
              <span>Como sonaba antes de probar (sin guardar)</span>
              <button type="button" className="boton-secundario" onClick={mezclas.volverAntes}>
                Volver a ella
              </button>
            </div>
          )}

          {mezclas.cargando ? (
            <p className="vm-ayuda">Cargando las mezclas del equipo…</p>
          ) : mezclas.lista.length === 0 ? (
            <p className="vm-vacio">Aún no hay mezclas guardadas. Cuando te guste cómo suena, guárdala aquí con un nombre: luego podrás volver a ella o compararla con otra.</p>
          ) : (
            <ul className="vm-lista">
              {[...mezclas.lista].reverse().map((v) => (
                <li key={v.id} className={suena === v.id ? "suena" : undefined}>
                  <div className="vm-nombre">
                    <strong>{v.nombre}</strong>
                    <span>
                      {mezclas.equipo && v.autorNombre ? `${v.autorNombre}, ` : ""}
                      {fecha(v.creada)}
                      {suena === v.id ? " · suena ahora" : ""}
                    </span>
                  </div>
                  <div className="vm-acciones">
                    <button type="button" className="boton-secundario" onClick={() => poner(v)} disabled={suena === v.id}>
                      Poner esta
                    </button>
                    {(["a", "b"] as const).map((cual) => (
                      <button
                        key={cual}
                        type="button"
                        className={`vm-letra${ab[cual] === v.id ? " on" : ""}`}
                        aria-pressed={ab[cual] === v.id}
                        aria-label={`Comparar «${v.nombre}» como ${cual.toUpperCase()}`}
                        onClick={() => marcar(cual, v.id)}
                      >
                        {cual.toUpperCase()}
                      </button>
                    ))}
                    {!mezclas.soloLeer &&
                      mezclas.puedeQuitar(v) &&
                      (quitando === v.id ? (
                        <span className="vm-confirmar">
                          <button type="button" className="boton-texto vm-quitar-si" onClick={() => void quitar(v)}>
                            Sí, quitar
                          </button>
                          <button type="button" className="boton-texto suave" onClick={() => setQuitando(null)}>
                            No
                          </button>
                        </span>
                      ) : (
                        <button type="button" className="boton-texto suave" onClick={() => setQuitando(v.id)} aria-label={`Quitar «${v.nombre}»`}>
                          Quitar
                        </button>
                      ))}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <p className="vm-ayuda">
            Cada versión guarda el volumen, el silencio y los efectos de los canales de la canción, y el MASTER (tu micro y tus cascos, no).{" "}
            {mezclas.equipo ? "Son del equipo: las ven todos, y al poner una cambia para todos los que están en la canción." : "Se guardan en este aparato, con la canción."}
          </p>
        </div>
      </div>
    </div>
  );
}
