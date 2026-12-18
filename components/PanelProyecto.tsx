"use client";

// Lo del proyecto en la canción abierta: los comentarios (cada uno en un punto de la canción: tocarlo
// lleva ahí a todos los de la sesión; con sus respuestas y «Resuelto») y las partituras (PDF o foto)
// que sube cada uno.
// Va en el panel del reproductor y, en la Mesa, en la hoja que abre la pastilla de «en directo».

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePosicion, type Posicion } from "@/lib/pistas/posicion";
import { formatoTiempo, FRECUENCIA } from "@/lib/pistas/tipos";
import type { CosasProyecto, Partitura, Propuesta, TipoCosa } from "@/lib/proyectos/cliente";

export interface VistaProyecto {
  cosas: CosasProyecto | null;
  error: string | null;
  posicion: Posicion;
  onIr: (segundo: number) => void;
  onProponer: (segundo: number, texto: string) => Promise<void>;
  onResponder: (comentario: Propuesta, texto: string) => Promise<void>;
  onResolver: (comentario: Propuesta, si: boolean) => Promise<void>;
  onSubirPartitura: (archivo: File) => Promise<void>;
  onQuitar: (tipo: TipoCosa, id: string) => Promise<void>;
}

const dia = (t: number) => new Date(t).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

/** «En el 1:23», al día mientras suena */
function PuntoAhora({ posicion }: { posicion: Posicion }) {
  return <>{usePosicion(posicion, formatoTiempo)}</>;
}

export default function PanelProyecto({ proyecto }: { proyecto: VistaProyecto }) {
  const { cosas, error, posicion } = proyecto;
  const [texto, setTexto] = useState("");
  const [proponiendo, setProponiendo] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const [quitando, setQuitando] = useState<string | null>(null);
  const [viendo, setViendo] = useState<Partitura | null>(null);
  /** El comentario al que se está respondiendo, y lo escrito */
  const [respondiendo, setRespondiendo] = useState<{ id: string; texto: string; guardando: boolean } | null>(null);
  const [verResueltos, setVerResueltos] = useState(false);
  const [grande, setGrande] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);

  const puedeQuitar = (autor: string) => !!cosas && (autor === cosas.yo || cosas.dueno === cosas.yo);
  const hacer = async (trabajo: () => Promise<void>) => {
    setFallo(null);
    try {
      await trabajo();
      return true;
    } catch (e) {
      setFallo((e as Error).message || "No se ha podido hacer. Comprueba la conexión.");
      return false;
    }
  };

  const proponer = async () => {
    const t = texto.trim();
    if (!t) return;
    setProponiendo(true);
    if (await hacer(() => proyecto.onProponer(posicion.leer(), t))) setTexto("");
    setProponiendo(false);
  };
  const subir = async (f: File | undefined) => {
    if (!f) return;
    setSubiendo(true);
    await hacer(() => proyecto.onSubirPartitura(f));
    setSubiendo(false);
    if (archivo.current) archivo.current.value = "";
  };
  const responder = async (p: Propuesta) => {
    const t = respondiendo?.id === p.id ? respondiendo.texto.trim() : "";
    if (!t) return;
    setRespondiendo({ id: p.id, texto: t, guardando: true });
    if (await hacer(() => proyecto.onResponder(p, t))) setRespondiendo(null);
    else setRespondiendo({ id: p.id, texto: t, guardando: false });
  };
  const quitar = async (tipo: TipoCosa, id: string) => {
    setQuitando(null);
    await hacer(() => proyecto.onQuitar(tipo, id));
  };

  /** «Quitar» con un segundo toque para confirmar */
  const botonQuitar = (tipo: TipoCosa, id: string) =>
    quitando === id ? (
      <span className="pp-confirmar">
        <button type="button" className="boton-texto pp-quitar-si" onClick={() => void quitar(tipo, id)}>
          Sí, quitar
        </button>
        <button type="button" className="boton-texto suave" onClick={() => setQuitando(null)}>
          No
        </button>
      </span>
    ) : (
      <button type="button" className="boton-texto suave pp-quitar" onClick={() => setQuitando(id)}>
        Quitar
      </button>
    );

  return (
    <div className="pp">
      {!cosas && !error && <p className="nube-texto suave">Abriendo lo del proyecto…</p>}
      {error && !cosas && <p className="nube-error">{error}</p>}

      <h3 className="proyectos-sub">Comentarios</h3>
      <form
        className="pp-proponer"
        onSubmit={(e) => {
          e.preventDefault();
          void proponer();
        }}
      >
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={2}
          maxLength={400}
          placeholder="Por ejemplo: aquí la guitarra entra tarde"
          aria-label="Tu comentario en este punto de la canción"
        />
        <button type="submit" className="boton-secundario" disabled={proponiendo || !texto.trim()}>
          {proponiendo ? (
            "Guardando…"
          ) : (
            <>
              Comentar en el <PuntoAhora posicion={posicion} />
            </>
          )}
        </button>
      </form>
      {cosas && cosas.propuestas.length === 0 && <p className="pp-vacio">Aún no hay comentarios. Para la canción donde quieras y escribe el tuyo.</p>}
      {cosas && cosas.propuestas.length > 0 && (
        <>
          {cosas.propuestas.some((p) => p.resuelta) && (
            <label className="pp-ver-resueltos">
              <input type="checkbox" checked={verResueltos} onChange={(e) => setVerResueltos(e.target.checked)} />
              Ver también los resueltos ({cosas.propuestas.filter((p) => p.resuelta).length})
            </label>
          )}
          <ul className="pp-lista">
            {cosas.propuestas
              .filter((p) => verResueltos || !p.resuelta)
              .map((p) => (
                <li key={p.id} className={`pp-propuesta${p.resuelta ? " resuelta" : ""}`}>
                  <button type="button" className="pp-punto" onClick={() => proyecto.onIr(p.segundo)} aria-label={`Ir al ${formatoTiempo(p.segundo)}`}>
                    {formatoTiempo(p.segundo)}
                  </button>
                  <div className="pp-cuerpo">
                    <p className="pp-texto">{p.texto}</p>
                    <p className="pp-de">
                      {p.autorNombre}, {dia(p.creada)}
                      {p.resuelta ? " · resuelto" : ""}
                    </p>
                    {(p.respuestas?.length ?? 0) > 0 && (
                      <ul className="pp-respuestas">
                        {p.respuestas!.map((r) => (
                          <li key={r.id}>
                            <p className="pp-texto">{r.texto}</p>
                            <p className="pp-de">
                              {r.autorNombre}, {dia(r.creada)}
                              {puedeQuitar(r.autor) && <> · {botonQuitar("respuesta", r.id)}</>}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                    {respondiendo?.id === p.id ? (
                      <form
                        className="pp-responder"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void responder(p);
                        }}
                      >
                        <textarea
                          value={respondiendo.texto}
                          onChange={(e) => setRespondiendo({ id: p.id, texto: e.target.value, guardando: false })}
                          rows={2}
                          maxLength={400}
                          autoFocus
                          aria-label={`Tu respuesta al comentario del ${formatoTiempo(p.segundo)}`}
                        />
                        <span className="pp-acciones">
                          <button type="submit" className="boton-secundario" disabled={respondiendo.guardando || !respondiendo.texto.trim()}>
                            {respondiendo.guardando ? "Guardando…" : "Responder"}
                          </button>
                          <button type="button" className="boton-texto suave" onClick={() => setRespondiendo(null)}>
                            Cancelar
                          </button>
                        </span>
                      </form>
                    ) : (
                      <span className="pp-acciones">
                        <button type="button" className="boton-texto" onClick={() => setRespondiendo({ id: p.id, texto: "", guardando: false })}>
                          Responder
                        </button>
                        <button type="button" className="boton-texto" aria-pressed={!!p.resuelta} onClick={() => void hacer(() => proyecto.onResolver(p, !p.resuelta))}>
                          {p.resuelta ? "Volver a abrir" : "✓ Resuelto"}
                        </button>
                        {puedeQuitar(p.autor) && botonQuitar("propuesta", p.id)}
                      </span>
                    )}
                  </div>
                </li>
              ))}
          </ul>
        </>
      )}

      <h3 className="proyectos-sub">Tomas</h3>
      <p className="pp-vacio">Lo que grabáis en la Mesa se comparte solo: sale en la canción de todos (en «Vista de pistas»), y lo que uno corta, mueve o afina lo ven los demás al momento.</p>
      {cosas && cosas.tomas.length > 0 && (
        <ul className="pp-lista">
          {cosas.tomas.map((t) => (
            <li key={t.id} className="pp-propuesta">
              {/* (su sitio va sin el retraso del MP3: unas centésimas antes de donde suena) */}
              <button type="button" className="pp-punto" onClick={() => proyecto.onIr(t.desde)} aria-label={`Ir al ${formatoTiempo(Math.round(t.desde))}`}>
                {formatoTiempo(Math.round(t.desde))}
              </button>
              <div className="pp-cuerpo">
                <p className="pp-texto">{t.nombre}</p>
                <p className="pp-de">
                  {t.autor === cosas.yo ? "Tuya" : t.autorNombre}, {dia(t.creada)} · dura {formatoTiempo(t.frames / FRECUENCIA)}
                </p>
              </div>
              {puedeQuitar(t.autor) && botonQuitar("toma", t.id)}
            </li>
          ))}
        </ul>
      )}
      {cosas && cosas.tomas.length > 0 && <p className="pp-vacio">Suenan con la canción en la Mesa y en la vista de pistas, cada una en su sitio.</p>}

      <h3 className="proyectos-sub">Partituras</h3>
      {cosas && cosas.partituras.length === 0 && <p className="pp-vacio">Sube la partitura o la letra de tu parte: un PDF o una foto.</p>}
      {cosas && cosas.partituras.length > 0 && (
        <ul className="pp-lista">
          {cosas.partituras.map((p) => (
            <li key={p.id} className="pp-partitura">
              {p.ext === "pdf" ? (
                <a className="pp-abrir" href={p.url ?? undefined} target="_blank" rel="noopener noreferrer">
                  <IconoPartitura pdf />
                  <span className="pp-cuerpo">
                    <span className="pp-nombre">{p.nombre}</span>
                    <span className="pp-de">PDF de {p.autorNombre}</span>
                  </span>
                </a>
              ) : (
                <button
                  type="button"
                  className="pp-abrir"
                  onClick={() => {
                    setGrande(false);
                    setViendo(p);
                  }}
                >
                  <IconoPartitura />
                  <span className="pp-cuerpo">
                    <span className="pp-nombre">{p.nombre}</span>
                    <span className="pp-de">Foto de {p.autorNombre}</span>
                  </span>
                </button>
              )}
              {puedeQuitar(p.autor) && botonQuitar("partitura", p.id)}
            </li>
          ))}
        </ul>
      )}
      <input ref={archivo} type="file" accept="application/pdf,image/*" hidden onChange={(e) => void subir(e.target.files?.[0])} />
      <button type="button" className="boton-secundario ancho" disabled={subiendo || !cosas} onClick={() => archivo.current?.click()}>
        {subiendo ? "Subiendo la partitura…" : "Subir una partitura (PDF o foto)"}
      </button>

      {fallo && (
        <p className="nube-error" role="alert">
          {fallo}
        </p>
      )}

      {/* El visor de una foto: encima de todo (también de la Mesa), fuera de la hoja */}
      {viendo &&
        createPortal(
        <div className="pp-visor" role="dialog" aria-modal="true" aria-label={viendo.nombre}>
          <div className="pp-visor-arriba">
            <span className="pp-nombre">{viendo.nombre}</span>
            <button type="button" className="estudio-boton estudio-cerrar" onClick={() => setViendo(null)} aria-label="Cerrar la partitura">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <div className={`pp-visor-hoja${grande ? " grande" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viendo.url ?? undefined} alt={viendo.nombre} onClick={() => setGrande((g) => !g)} />
          </div>
          <p className="pp-visor-ayuda">{grande ? "Toca la partitura para verla entera" : "Toca la partitura para verla más grande"}</p>
        </div>,
          document.body,
        )}
    </div>
  );
}

function IconoPartitura({ pdf = false }: { pdf?: boolean }) {
  return (
    <svg className="pp-icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4" />
      {pdf ? (
        <path d="M9 12h7M9 15h7M9 18h4" />
      ) : (
        <>
          <path d="M9 11v6M9 11l5-1.2v6" />
          <circle cx="8" cy="17" r="1.2" fill="currentColor" />
          <circle cx="13" cy="15.8" r="1.2" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
