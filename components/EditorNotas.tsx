"use client";

// El editor de notas de una toma de voz (abajo de la vista de pistas, como los editores de tono de los
// estudios): a la izquierda un teclado; a la derecha, cada nota que cantas es una barra a su altura, con
// la línea de cómo se mueve tu voz y la onda detrás. Arrastras una nota arriba o abajo para llevarla a
// otro semitono; la «Corrección» lleva las demás al centro de su nota buena de la escala. Al terminar,
// sale una toma nueva («… afinada»), sin borrar la original (lib/pistas/notasVoz).

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as EventoPuntero } from "react";
import { nombreNota, type Notacion } from "@/lib/notas";
import { enEscala, nombreTonalidad, notaCercana, type Tonalidad } from "@/lib/pistas/afinarVoz";
import { hayCambios, SEG_PUNTO, type NotaVoz } from "@/lib/pistas/notasVoz";
import { usePosicion, type Posicion } from "@/lib/pistas/posicion";
import { usePasoAtras } from "@/lib/atras";
import type { Ondas } from "@/lib/pistas/onda";

export interface DatosNotas {
  alturas: Float32Array;
  notas: NotaVoz[];
  tonalidad: Tonalidad;
}

interface Props {
  nombre: string;
  nombreVoz: string;
  color: string;
  ondas: Ondas | undefined;
  /** Dónde empieza la toma en la canción (s) */
  empieza: number;
  posicion: Posicion;
  notacion: Notacion;
  cargar: (progreso: (p: number) => void) => Promise<DatosNotas | string>;
  onCrear: (notas: NotaVoz[], destinos: (number | null)[], correccion: number, tonalidad: Tonalidad, progreso: (p: number) => void) => Promise<string | null>;
  onIr: (s: number) => void;
  onCerrar: () => void;
}

/** «Do4», «La3» (octava científica: el Do central es Do4) */
const nombreConOctava = (m: number, notacion: Notacion) => `${nombreNota(m, notacion)}${Math.floor(Math.round(m) / 12) - 1}`;
const NEGRAS = new Set([1, 3, 6, 8, 10]);
const esNegra = (m: number) => NEGRAS.has(((m % 12) + 12) % 12);

export default function EditorNotas({ nombre, nombreVoz, color, ondas, empieza, posicion, notacion, cargar, onCrear, onIr, onCerrar }: Props) {
  usePasoAtras(true, 8, onCerrar);
  const [datos, setDatos] = useState<DatosNotas | null>(null);
  const [cargando, setCargando] = useState<number | null>(0);
  const [aviso, setAviso] = useState<string | null>(null);
  const [destinos, setDestinos] = useState<(number | null)[]>([]);
  const [correccion, setCorreccion] = useState(0);
  /** "sola": la que se oye; "cromatica"; o "tonica:modo" */
  const [elegida, setElegida] = useState("sola");
  const [sel, setSel] = useState<number | null>(null);
  const [creando, setCreando] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(800);

  // Escuchar la toma una vez (se guarda: la segunda vez sale al momento)
  const cargarUltimo = useRef(cargar);
  useEffect(() => {
    cargarUltimo.current = cargar;
  });
  useEffect(() => {
    let vivo = true;
    void cargarUltimo
      .current((p) => vivo && setCargando(p))
      .then((r) => {
        if (!vivo) return;
        setCargando(null);
        if (typeof r === "string") return setAviso(r);
        setDatos(r);
        setDestinos(r.notas.map(() => null));
      });
    return () => {
      vivo = false;
    };
  }, []);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAncho(el.clientWidth));
    ro.observe(el);
    setAncho(el.clientWidth);
    return () => ro.disconnect();
  }, [datos]);

  const tonalidad: Tonalidad | null = !datos
    ? null
    : elegida === "sola"
      ? datos.tonalidad
      : elegida === "cromatica"
        ? { tonica: 0, modo: "cromatica" }
        : { tonica: Number(elegida.split(":")[0]), modo: elegida.split(":")[1] as Tonalidad["modo"] };

  // La geometría: segundos a píxeles y notas a filas
  const puntos = datos?.alturas.length ?? 0;
  const dur = puntos * SEG_PUNTO;
  const TECLAS = 46;
  // (de entrada, la toma entera a lo ancho; en una pantalla estrecha, al menos 45 px por segundo)
  const pxs = Math.max(ancho < 600 ? 45 : 20, Math.min(600, (Math.max(200, ancho - TECLAS - 8) / Math.max(1, dur)) * zoom));
  const centros = datos?.notas.map((n) => n.centro) ?? [60];
  const metas = datos?.notas.map((n, i) => destinos[i] ?? (tonalidad ? n.centro + correccion * (notaCercana(n.centro, tonalidad) - n.centro) : n.centro)) ?? [];
  const todas = [...centros, ...metas];
  let alto = Math.ceil(Math.max(...todas)) + 4;
  let bajo = Math.floor(Math.min(...todas)) - 4;
  if (alto - bajo < 24) {
    const falta = 24 - (alto - bajo);
    alto += Math.ceil(falta / 2);
    bajo -= Math.floor(falta / 2);
  }
  const filas: number[] = [];
  for (let m = alto; m >= bajo; m--) filas.push(m);
  const FILA = typeof window !== "undefined" && window.matchMedia("(max-width: 600px)").matches ? 13 : 15;
  const yDe = (m: number) => (alto - m + 0.5) * FILA;
  const anchoLienzo = Math.max(1, dur * pxs);
  const altoLienzo = filas.length * FILA;

  // Arrastrar una nota arriba o abajo (por semitonos)
  const arrastre = useRef<{ i: number; y: number; desde: number; movido: boolean } | null>(null);
  const ponerDestino = (i: number, d: number | null) => setDestinos((ds) => ds.map((x, j) => (j === i ? d : x)));
  const alPulsar = (e: EventoPuntero<HTMLButtonElement>, i: number) => {
    if (!datos || creando !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSel(i);
    arrastre.current = { i, y: e.clientY, desde: destinos[i] ?? Math.round(metas[i]), movido: false };
  };
  const alMover = (e: EventoPuntero<HTMLButtonElement>) => {
    const a = arrastre.current;
    if (!a) return;
    const d = Math.round((a.y - e.clientY) / FILA);
    if (!a.movido && Math.abs(a.y - e.clientY) < 4) return;
    a.movido = true;
    ponerDestino(a.i, Math.max(bajo, Math.min(alto, a.desde + d)));
  };
  const alSoltar = () => {
    arrastre.current = null;
  };

  // La línea de la nota que cantas, dentro de cada nota: la de antes, apagada, y la que sonará, en color
  // (se corta donde salta más de dos semitonos de golpe: es la escucha que se equivoca de octava)
  const lineas = (() => {
    if (!datos) return { antes: "", despues: "" };
    let antes = "";
    let despues = "";
    datos.notas.forEach((n, i) => {
      const sube = metas[i] - n.centro;
      let previo = NaN;
      for (let k = n.ini; k < n.fin && k < puntos; k++) {
        const m = datos.alturas[k];
        if (Number.isNaN(m) || Math.abs(m - n.centro) > 3) {
          previo = NaN;
          continue;
        }
        const corte = Number.isNaN(previo) || Math.abs(m - previo) > 2;
        const x = (k * SEG_PUNTO * pxs).toFixed(1);
        antes += `${corte ? "M" : "L"}${x} ${yDe(m).toFixed(1)}`;
        despues += `${corte ? "M" : "L"}${x} ${yDe(m + sube).toFixed(1)}`;
        previo = m;
      }
    });
    return { antes, despues };
  })();

  // La onda, detrás (de lejos: su fuerza cada 40 ms)
  const onda = (() => {
    const o = ondas?.gruesa;
    if (!o || !o.length) return "";
    const arriba: string[] = [];
    const abajo: string[] = [];
    for (let k = 0; k < o.length; k++) {
      const v = Math.max(0.02, o[k]);
      arriba.push(`L${k} ${(1 - v).toFixed(3)}L${k + 1} ${(1 - v).toFixed(3)}`);
      abajo.push(`L${k + 1} ${(1 + v).toFixed(3)}L${k} ${(1 + v).toFixed(3)}`);
    }
    return { d: `M0 1${arriba.join("")}${abajo.reverse().join("")}Z`, n: o.length };
  })();

  // La línea que avanza (la toma empieza en `empieza` de la canción)
  const xLinea = usePosicion(posicion, (s) => Math.round((s - empieza) * pxs));

  const cambios = hayCambios(destinos, correccion);
  const crear = async () => {
    if (!datos || !tonalidad) return;
    setAviso(null);
    setCreando(0);
    const motivo = await onCrear(datos.notas, destinos, correccion, tonalidad, (p) => setCreando(p));
    setCreando(null);
    if (motivo) setAviso(motivo);
  };
  const notaSel = sel !== null && datos ? datos.notas[sel] : null;

  return (
    <section className="vp-notas" style={{ "--color": color, "--fila": `${FILA}px` } as CSSProperties} aria-label={`Notas de ${nombre}`}>
      <header className="vp-notas-barra">
        <span className="vp-notas-titulo">
          <b>Notas de «{nombre}»</b>
          <span>{nombreVoz}</span>
        </span>
        <label className="vp-notas-mando vp-notas-correccion" title="Lleva cada nota que no hayas movido al centro de su nota buena de la escala">
          <span>Corrección</span>
          <input
            type="range"
            className="metro-barra"
            min={0}
            max={100}
            step={5}
            value={Math.round(correccion * 100)}
            disabled={!datos || creando !== null}
            onChange={(e) => setCorreccion(Number(e.target.value) / 100)}
            style={{ "--hecho": `${correccion * 100}%` } as CSSProperties}
            aria-valuetext={`${Math.round(correccion * 100)} %`}
          />
          <output>{Math.round(correccion * 100)} %</output>
        </label>
        <label className="vp-notas-mando vp-notas-escala">
          <span>Escala</span>
          <select value={elegida} disabled={!datos || creando !== null} onChange={(e) => setElegida(e.target.value)}>
            <option value="sola">{datos ? `La que se oye: ${nombreTonalidad(datos.tonalidad, notacion)}` : "Escuchando…"}</option>
            <option value="cromatica">{nombreTonalidad({ tonica: 0, modo: "cromatica" }, notacion)}</option>
            {(["mayor", "menor"] as const).map((modo) =>
              Array.from({ length: 12 }, (_, tonica) => (
                <option key={`${tonica}:${modo}`} value={`${tonica}:${modo}`}>
                  {nombreTonalidad({ tonica, modo }, notacion)}
                </option>
              )),
            )}
          </select>
        </label>
        <span className="vp-notas-zoom">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z / 1.5))} aria-label="Alejar las notas" disabled={zoom <= 0.5}>
            −
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.min(12, z * 1.5))} aria-label="Acercar las notas" disabled={zoom >= 12}>
            +
          </button>
        </span>
        <button
          type="button"
          className="boton-texto vp-notas-como"
          disabled={!cambios || creando !== null}
          onClick={() => {
            setDestinos((ds) => ds.map(() => null));
            setCorreccion(0);
          }}
        >
          Como estaba
        </button>
        <button type="button" className="boton-principal vp-notas-crear" disabled={!cambios || creando !== null || !tonalidad} onClick={() => void crear()}>
          {creando !== null ? `Creando… ${Math.round(creando * 100)} %` : "Crear toma con estas notas"}
        </button>
        <button type="button" className="vp-notas-cerrar" onClick={onCerrar} aria-label="Cerrar el editor de notas">
          ✕
        </button>
      </header>
      <p className="vp-notas-ayuda" aria-live="polite">
        {aviso ??
          (cargando !== null
            ? `Escuchando tu voz… ${Math.round(cargando * 100)} %`
            : notaSel
              ? `${nombreConOctava(notaSel.centro, notacion)} cantado ${notaSel.centro - Math.round(notaSel.centro) >= 0 ? "+" : "−"}${Math.abs(Math.round((notaSel.centro - Math.round(notaSel.centro)) * 100))} céntimos${destinos[sel!] !== null ? ` → ${nombreConOctava(destinos[sel!]!, notacion)}` : ""}. Arrástrala arriba o abajo, o usa las flechas; «0» la deja como estaba.`
              : "Arrastra una nota arriba o abajo para cambiarla de nota. Toca el fondo para oír desde ahí.")}
      </p>
      <div className="vp-notas-cuerpo" ref={caja}>
        {datos && (
          <div className="vp-notas-rejilla" style={{ width: TECLAS + anchoLienzo, height: altoLienzo }}>
            <div className="vp-notas-teclas" style={{ width: TECLAS }} aria-hidden="true">
              {filas.map((m) => (
                <span key={m} className={`vp-tecla-piano${esNegra(m) ? " negra" : ""}${((m % 12) + 12) % 12 === 0 ? " do" : ""}`}>
                  {((m % 12) + 12) % 12 === 0 ? nombreConOctava(m, notacion) : ""}
                </span>
              ))}
            </div>
            <div
              className="vp-notas-lienzo"
              style={{ left: TECLAS, width: anchoLienzo, height: altoLienzo }}
              onPointerDown={(e) => {
                if (e.target !== e.currentTarget) return;
                setSel(null);
                const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
                onIr(Math.max(0, empieza + x / pxs));
              }}
            >
              {filas.map((m) => (
                <span
                  key={m}
                  className={`vp-notas-fila${esNegra(m) ? " negra" : ""}${tonalidad && tonalidad.modo !== "cromatica" && enEscala(m, tonalidad) ? " en-escala" : ""}`}
                  style={{ top: (alto - m) * FILA }}
                  aria-hidden="true"
                />
              ))}
              {onda && (
                <svg className="vp-notas-onda" viewBox={`0 0 ${onda.n} 2`} preserveAspectRatio="none" aria-hidden="true">
                  <path d={onda.d} />
                </svg>
              )}
              <svg className="vp-notas-curva" width={anchoLienzo} height={altoLienzo} aria-hidden="true">
                <path className="antes" d={lineas.antes} />
                <path className="despues" d={lineas.despues} />
              </svg>
              {datos.notas.map((n, i) => {
                const meta = metas[i];
                const movida = destinos[i] !== null;
                const w = Math.max(5, (n.fin - n.ini) * SEG_PUNTO * pxs);
                const x = n.ini * SEG_PUNTO * pxs;
                return (
                  <span key={i}>
                    {movida && <span className="vp-nota-fantasma" style={{ left: x, width: w, top: yDe(n.centro) - FILA / 2 + 2 }} aria-hidden="true" />}
                    <button
                      type="button"
                      className={`vp-nota${sel === i ? " sel" : ""}${movida ? " movida" : ""}`}
                      style={{ left: x, width: w, top: yDe(meta) - FILA / 2 + 1 }}
                      aria-label={`Nota ${i + 1}: ${nombreConOctava(n.centro, notacion)}${movida ? `, llevada a ${nombreConOctava(meta, notacion)}` : ""}`}
                      onPointerDown={(e) => alPulsar(e, i)}
                      onPointerMove={alMover}
                      onPointerUp={alSoltar}
                      onPointerCancel={alSoltar}
                      onFocus={() => setSel(i)}
                      onKeyDown={(e) => {
                        if (creando !== null) return;
                        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                          e.preventDefault();
                          const base = destinos[i] ?? Math.round(meta);
                          ponerDestino(i, Math.max(bajo, Math.min(alto, base + (e.key === "ArrowUp" ? 1 : -1))));
                        } else if (e.key === "0" || e.key === "Delete" || e.key === "Backspace") {
                          e.preventDefault();
                          ponerDestino(i, null);
                        }
                      }}
                    >
                      {w > 38 ? nombreConOctava(meta, notacion) : ""}
                    </button>
                  </span>
                );
              })}
              {xLinea >= 0 && xLinea <= anchoLienzo && <span className="vp-notas-linea" style={{ left: xLinea }} aria-hidden="true" />}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
