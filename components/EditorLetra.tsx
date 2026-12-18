"use client";

// La letra de la canción: se escribe (o se pega) y luego se marca el momento de cada línea mientras
// suena, tocando «Marcar» (o Intro) justo cuando empieza. Cada línea se puede llevar a donde está la
// canción, quitarle el momento o ir a ella. En un equipo terminado solo se lee.

import { useEffect, useRef, useState } from "react";
import Hoja from "./Hoja";
import { conMomentos, letraATexto, lineaEn, textoALetra, type LineaLetra } from "@/lib/pistas/letra";
import { Posicion, usePosicion } from "@/lib/pistas/posicion";
import { formatoTiempo } from "@/lib/pistas/tipos";

interface Props {
  abierta: boolean;
  letra: LineaLetra[];
  onCambiar: (l: LineaLetra[]) => void;
  onCerrar: () => void;
  posicion: Posicion;
  tocando: boolean;
  cargando: boolean;
  onAlternar: () => void;
  onIr: (s: number) => void;
  /** Equipo terminado: solo se lee */
  soloLeer?: boolean;
}

const redondo = (s: number) => Math.round(s * 100) / 100;

export default function EditorLetra({ abierta, letra, onCambiar, onCerrar, posicion, tocando, cargando, onAlternar, onIr, soloLeer = false }: Props) {
  return (
    <Hoja abierta={abierta} titulo="Letra" onCerrar={onCerrar}>
      {abierta && (
        <Cuerpo letra={letra} onCambiar={onCambiar} posicion={posicion} tocando={tocando} cargando={cargando} onAlternar={onAlternar} onIr={onIr} soloLeer={soloLeer} />
      )}
    </Hoja>
  );
}

function Cuerpo({ letra, onCambiar, posicion, tocando, cargando, onAlternar, onIr, soloLeer }: Omit<Props, "abierta" | "onCerrar">) {
  const [escribiendo, setEscribiendo] = useState(letra.length === 0 && !soloLeer);
  const [texto, setTexto] = useState(() => letraATexto(letra));
  // La línea que toca marcar: la primera sin momento (si ya las tienen todas, ninguna: se toca una para volver a marcar desde ella)
  const [toca, setToca] = useState(() => {
    const i = letra.findIndex((x) => x.segundo === null);
    return i < 0 ? letra.length : i;
  });
  const sonando = usePosicion(posicion, (s) => lineaEn(letra, s));
  const lista = useRef<HTMLOListElement>(null);

  const guardarTexto = () => {
    const nueva = textoALetra(texto, letra);
    onCambiar(nueva);
    const i = nueva.findIndex((x) => x.segundo === null);
    setToca(i < 0 ? nueva.length : i);
    setEscribiendo(nueva.length === 0);
  };

  const ponerMomento = (i: number, s: number | null) => onCambiar(letra.map((x, j) => (j === i ? { ...x, segundo: s === null ? null : redondo(Math.max(0, s)) } : x)));

  const marcar = () => {
    if (soloLeer || toca >= letra.length) return;
    ponerMomento(toca, posicion.leer());
    setToca((t) => Math.min(letra.length, t + 1));
  };
  const marcarAhora = useRef(marcar);
  useEffect(() => {
    marcarAhora.current = marcar;
  });

  // Intro marca la línea que toca (si no se está escribiendo)
  useEffect(() => {
    if (escribiendo || soloLeer) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (el?.closest("input, textarea, select, button")) return;
      e.preventDefault();
      marcarAhora.current();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [escribiendo, soloLeer]);

  // La línea que toca marcar, a la vista
  useEffect(() => {
    lista.current?.querySelector<HTMLElement>(`[data-linea="${toca}"]`)?.scrollIntoView({ block: "nearest" });
  }, [toca]);

  if (escribiendo) {
    return (
      <div className="letra-editor">
        <p className="practica-ayuda">Escribe o pega la letra: una línea de la canción en cada renglón. Luego marcarás cuándo empieza cada una.</p>
        <textarea
          className="letra-texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={12}
          placeholder={"Primera línea de la canción\nSegunda línea…"}
          aria-label="La letra de la canción"
          autoFocus
        />
        <div className="letra-botones">
          <button type="button" className="boton-principal" onClick={guardarTexto}>
            {texto.trim() ? "Guardar la letra" : letra.length ? "Quitar la letra" : "Guardar la letra"}
          </button>
          {letra.length > 0 && (
            <button
              type="button"
              className="boton-texto"
              onClick={() => {
                setTexto(letraATexto(letra));
                setEscribiendo(false);
              }}
            >
              Cancelar
            </button>
          )}
        </div>
      </div>
    );
  }

  const marcadas = letra.filter((x) => x.segundo !== null).length;
  const siguiente = toca < letra.length ? letra[toca] : null;

  return (
    <div className="letra-editor">
      <div className="letra-transporte">
        <button type="button" className="boton-redondo" onClick={() => onIr(0)} disabled={cargando} aria-label="Al principio de la canción">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 5v14M18 6l-9 6 9 6z" />
          </svg>
        </button>
        <button type="button" className="boton-redondo letra-tocar" onClick={onAlternar} disabled={cargando} aria-label={tocando ? "Parar" : "Tocar"}>
          {tocando ? (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5v14M16 5v14" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 5l11 7-11 7z" />
            </svg>
          )}
        </button>
        <output className="letra-ahora" aria-live="off">
          <TiempoLetra posicion={posicion} />
        </output>
        <span className="letra-cuenta">
          {marcadas} de {letra.length} marcadas
        </span>
      </div>

      {!soloLeer &&
        (siguiente ? (
          <button type="button" className="boton-principal letra-marcar" onClick={marcar} disabled={cargando}>
            <span>Marcar</span>
            <strong>{siguiente.texto}</strong>
          </button>
        ) : (
          <p className="letra-hecho">Todas las líneas tienen su momento. Toca una para volver a marcar desde ella.</p>
        ))}
      {!soloLeer && <p className="practica-ayuda">Toca «Tocar» y pulsa «Marcar» (o la tecla Intro) justo cuando empieza cada línea.</p>}

      <ol className="letra-lista" ref={lista}>
        {letra.map((x, i) => (
          <li key={i} data-linea={i} className={`letra-linea${i === sonando ? " sonando" : ""}${i === toca && !soloLeer ? " toca" : ""}`}>
            <button type="button" className="letra-momento" onClick={() => x.segundo !== null && onIr(x.segundo)} disabled={x.segundo === null || cargando} aria-label={x.segundo === null ? `«${x.texto}» aún sin momento` : `Ir a «${x.texto}» (${formatoTiempo(x.segundo)})`}>
              {x.segundo === null ? "—:—" : formatoTiempo(x.segundo)}
            </button>
            {soloLeer ? (
              <span className="letra-frase">{x.texto}</span>
            ) : (
              <button type="button" className="letra-frase" onClick={() => setToca(i)} aria-label={`Marcar desde «${x.texto}»`}>
                {x.texto}
              </button>
            )}
            {!soloLeer && (
              <span className="letra-acciones">
                <button type="button" className="boton-texto suave" onClick={() => ponerMomento(i, posicion.leer())} aria-label={`«${x.texto}» empieza donde está la canción`}>
                  Aquí
                </button>
                {x.segundo !== null && (
                  <button type="button" className="boton-texto suave" onClick={() => ponerMomento(i, null)} aria-label={`Quitar el momento de «${x.texto}»`}>
                    ✕
                  </button>
                )}
              </span>
            )}
          </li>
        ))}
      </ol>

      {!soloLeer && (
        <div className="letra-botones">
          <button
            type="button"
            className="boton-texto"
            onClick={() => {
              setTexto(letraATexto(letra));
              setEscribiendo(true);
            }}
          >
            Cambiar el texto
          </button>
          {conMomentos(letra) && (
            <button
              type="button"
              className="boton-texto"
              onClick={() => {
                if (!window.confirm("¿Quitar el momento de todas las líneas? La letra se queda.")) return;
                onCambiar(letra.map((x) => ({ ...x, segundo: null })));
                setToca(0);
              }}
            >
              Marcar todo de nuevo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function TiempoLetra({ posicion }: { posicion: Posicion }) {
  return usePosicion(posicion, formatoTiempo);
}
