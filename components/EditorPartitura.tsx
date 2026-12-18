"use client";

// La partitura de una pista o de una toma, en el editor de abajo de la vista de pistas (pestaña
// «Partitura»): Galileo la escucha (lib/pistas/partitura), coloca cada nota en los compases de la canción y
// las enseña en compases, a su altura, con su nombre. Tocando una nota (o el número de un compás) la
// canción va allí. «Oír lo escrito» la toca con el piano de cola (una versión ligera, lib/piano/cola),
// desde la línea, para comparar con lo que suena. La partitura en pentagrama y editarla llegan después.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePosicion, type Posicion } from "@/lib/pistas/posicion";
import { nombreNota, octava, type Notacion } from "@/lib/notas";
import { nombreTonalidad } from "@/lib/pistas/afinarVoz";
import {
  compasDe,
  conBemoles,
  DIVISIONES,
  figura,
  inicioCompas,
  nombreEscrito,
  qDeSegundo,
  REGISTROS,
  segundoDeQ,
  semisCompas,
  type InstrumentoPartitura,
  type Partitura,
} from "@/lib/pistas/partitura";
import { PianoCola } from "@/lib/piano/cola";

/** Alto de cada semitono (px) */
const FILA = 13;
/** Ancho del teclado de la izquierda */
const TECLAS = 46;
/** Alto de la regla de compases */
const REGLA = 22;
const INSTRUMENTOS: InstrumentoPartitura[] = ["voz", "bajo", "guitarra", "piano"];

interface Props {
  /** Las pestañas del editor de abajo (las pone la vista de pistas) */
  pestanas?: ReactNode;
  nombre: string;
  color: string;
  /** El instrumento que parece (null: la batería, que no tiene notas) */
  instrumento: InstrumentoPartitura | null;
  notacion: Notacion;
  posicion: Posicion;
  cargar: (instrumento: InstrumentoPartitura, progreso: (p: number) => void) => Promise<Partitura | string>;
  onIr: (s: number) => void;
  onCerrar: () => void;
}

const esNegra = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

export default function EditorPartitura({ pestanas, nombre, color, instrumento, notacion, posicion, cargar, onIr, onCerrar }: Props) {
  const [instr, setInstr] = useState<InstrumentoPartitura>(instrumento ?? "voz");
  const [resultado, setResultado] = useState<{ instr: InstrumentoPartitura; valor: Partitura | string } | null>(null);
  const [progreso, setProgreso] = useState(0);
  const [zoom, setZoom] = useState(12);
  const [sel, setSel] = useState<number | null>(null);
  const [oyendo, setOyendo] = useState<"no" | "cargando" | "si">("no");
  const cabezalPiano = useRef<HTMLDivElement>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const cargarAhora = useRef(cargar);
  useEffect(() => {
    cargarAhora.current = cargar;
  });

  // Escuchar la pista con el instrumento elegido (una vez por instrumento)
  useEffect(() => {
    let vivo = true;
    void cargarAhora
      .current(instr, (p) => vivo && setProgreso(p))
      .then((valor) => {
        if (!vivo) return;
        setResultado({ instr, valor });
        setSel(null);
      });
    return () => {
      vivo = false;
    };
  }, [instr]);

  const listo = resultado?.instr === instr ? resultado.valor : null;
  const p = listo && typeof listo !== "string" ? listo : null;
  const error = typeof listo === "string" ? listo : null;

  // ---- Oír lo escrito con el piano ----
  const sonando = useRef<{ ctx: AudioContext; timer: ReturnType<typeof setInterval> | null; raf: number } | null>(null);
  const parar = () => {
    const s = sonando.current;
    if (!s) return;
    if (s.timer) clearInterval(s.timer);
    cancelAnimationFrame(s.raf);
    void s.ctx.close().catch(() => undefined);
    sonando.current = null;
    if (cabezalPiano.current) cabezalPiano.current.style.display = "none";
    setOyendo("no");
  };
  useEffect(() => () => parar(), []);
  const oir = async () => {
    if (sonando.current) {
      parar();
      return;
    }
    if (!p || !p.notas.length) return;
    const ctx = new AudioContext();
    const piano = new PianoCola(ctx, { ligero: true });
    piano.salida.connect(ctx.destination);
    const s = { ctx, timer: null as ReturnType<typeof setInterval> | null, raf: 0 };
    sonando.current = s;
    setOyendo("cargando");
    await piano.cargar();
    if (sonando.current !== s) return;
    setOyendo("si");
    // Desde la línea (o desde el principio, si la línea ya pasó de la última nota)
    const ultima = p.notas[p.notas.length - 1];
    let q0 = qDeSegundo(p, posicion.leer());
    if (q0 >= ultima.q + ultima.d) q0 = p.notas[0].q;
    const sIni = segundoDeQ(p, q0);
    const lista = p.notas.filter((n) => n.q + 0.01 >= q0);
    const t0 = ctx.currentTime + 0.15;
    const fin = t0 + segundoDeQ(p, ultima.q + ultima.d) - sIni;
    let i = 0;
    const programar = () => {
      const hasta = ctx.currentTime + 0.4;
      while (i < lista.length) {
        const n = lista[i];
        const a = t0 + segundoDeQ(p, n.q) - sIni;
        if (a > hasta) break;
        piano.tocarNota(n.midi, 84, a, t0 + segundoDeQ(p, n.q + n.d) - sIni - 0.02);
        i++;
      }
      if (ctx.currentTime > fin + 1.2) parar();
    };
    programar();
    s.timer = setInterval(programar, 100);
    // La línea del piano, a su ritmo
    const qIniVista = inicioCompas(p, compasDe(p, p.notas[0].q));
    const mover = () => {
      if (sonando.current !== s) return;
      const el = cabezalPiano.current;
      const q = qDeSegundo(p, sIni + Math.max(0, ctx.currentTime - t0));
      if (el) {
        el.style.display = "block";
        el.style.transform = `translateX(${TECLAS + (q - qIniVista) * zoom}px)`;
      }
      s.raf = requestAnimationFrame(mover);
    };
    s.raf = requestAnimationFrame(mover);
  };

  // Al tener las notas: la vista, a la altura de la mayoría de ellas
  useEffect(() => {
    const c = cuerpo.current;
    if (!c || !p || !p.notas.length) return;
    const alturas = p.notas.map((n) => n.midi).sort((a, b) => a - b);
    const centro = alturas[alturas.length >> 1];
    const techo = Math.max(...alturas) + 2;
    c.scrollTop = Math.max(0, REGLA + (techo - centro) * FILA - c.clientHeight / 2);
  }, [p]);

  // ---- Lo que se pinta ----
  const notas = p?.notas ?? [];
  const bemoles = p ? conBemoles(p.tonalidad) : false;
  const min = notas.length ? Math.min(...notas.map((n) => n.midi)) : 60;
  const max = notas.length ? Math.max(...notas.map((n) => n.midi)) : 72;
  const alto = Math.max(max + 2, min + 13);
  const bajo = min - 2;
  const filas = Array.from({ length: alto - bajo + 1 }, (_, k) => alto - k);
  const cPrimero = p && notas.length ? compasDe(p, notas[0].q) : 1;
  const cUltimo = p && notas.length ? compasDe(p, notas[notas.length - 1].q + notas[notas.length - 1].d - 1) : 1;
  const qIni = p ? inicioCompas(p, cPrimero) : 0;
  const semis = p ? semisCompas(p) : 16;
  const compases = cUltimo - cPrimero + 1;
  const ancho = compases * semis * zoom;
  const altoLienzo = filas.length * FILA;
  const notaSel = sel !== null ? notas[sel] : null;

  const textoNota = (i: number) => {
    const n = notas[i];
    if (!p || !n) return "";
    const c = compasDe(p, n.q);
    const dentro = n.q - inicioCompas(p, c);
    const tiempo = Math.floor(dentro / DIVISIONES) + 1;
    const resto = dentro % DIVISIONES;
    const donde = resto ? `tiempo ${tiempo} y ${resto === 2 ? "medio" : resto === 1 ? "un cuarto" : "tres cuartos"}` : `tiempo ${tiempo}`;
    return `Compás ${c}, ${donde}: ${nombreEscrito(n.midi, notacion, bemoles)}, ${figura(n.d)}`;
  };
  const ir = (q: number) => onIr(segundoDeQ(p as Partitura, q));

  const ayuda = error
    ? error
    : !p
      ? `Escuchando la pista nota a nota… ${Math.round(progreso * 100)} %`
      : !notas.length
        ? `No se oye ninguna nota clara como ${REGISTROS[instr].nombre.toLowerCase()}: prueba con otro instrumento.`
        : notaSel
          ? textoNota(sel as number)
          : `${Math.round(p.bpm)} por minuto · ${p.compas}/4 · ${nombreTonalidad(p.tonalidad, notacion)} · ${notas.length} notas en ${compases} compases. Toca una nota o un compás para ir allí.`;

  return (
    <section className="vp-notas vp-parti" style={{ "--color": color, "--fila": `${FILA}px`, "--semi": `${zoom}px`, "--golpe": `${zoom * DIVISIONES}px`, "--compas": `${zoom * semis}px` } as CSSProperties} aria-label={`Partitura de ${nombre}`}>
      <header className="vp-notas-barra">
        {pestanas}
        <span className="vp-notas-titulo">
          <b>Partitura de «{nombre}»</b>
          <span>{p ? `Clave de ${REGISTROS[instr].clave}` : "Escuchando…"}</span>
        </span>
        <label className="vp-notas-mando">
          <span>Se oye como</span>
          <select value={instr} onChange={(e) => setInstr(e.target.value as InstrumentoPartitura)} aria-label="Qué instrumento es">
            {INSTRUMENTOS.map((i) => (
              <option key={i} value={i}>
                {REGISTROS[i].nombre}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={`boton-secundario vp-parti-oir${oyendo !== "no" ? " activo" : ""}`} onClick={() => void oir()} disabled={!notas.length}>
          {oyendo === "cargando" ? "Preparando el piano…" : oyendo === "si" ? "■ Parar" : "▶ Oír lo escrito"}
        </button>
        <span className="vp-notas-zoom">
          <button type="button" onClick={() => setZoom((z) => Math.max(5, z / 1.4))} aria-label="Alejar los compases" disabled={zoom <= 5}>
            −
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.min(48, z * 1.4))} aria-label="Acercar los compases" disabled={zoom >= 48}>
            +
          </button>
        </span>
        <button type="button" className="vp-notas-cerrar" onClick={onCerrar} aria-label="Cerrar la partitura">
          ✕
        </button>
      </header>
      <p className={`vp-notas-ayuda${!p && !error ? " afinando" : ""}`} aria-live="polite">
        {instrumento === null && !p ? "La batería no tiene notas que escribir: elige el instrumento que quieras escuchar. " : ""}
        {ayuda}
      </p>
      <div className="vp-notas-cuerpo" ref={cuerpo}>
        {p && notas.length > 0 && (
          <div className="vp-notas-rejilla" style={{ width: TECLAS + ancho, height: REGLA + altoLienzo }}>
            <div className="vp-parti-regla" style={{ marginLeft: TECLAS, width: ancho }}>
              {Array.from({ length: compases }, (_, k) => (
                <button key={k} type="button" className="vp-parti-num" style={{ left: k * semis * zoom }} onClick={() => ir(inicioCompas(p, cPrimero + k))} aria-label={`Ir al compás ${cPrimero + k}`}>
                  {cPrimero + k}
                </button>
              ))}
            </div>
            <div className="vp-notas-teclas" style={{ width: TECLAS }} aria-hidden="true">
              {filas.map((m) => (
                <span key={m} className={`vp-tecla-piano${esNegra(m) ? " negra" : ""}${((m % 12) + 12) % 12 === 0 ? " do" : ""}`}>
                  {((m % 12) + 12) % 12 === 0 ? `${nombreNota(m, notacion)}${octava(m)}` : ""}
                </span>
              ))}
            </div>
            <div className="vp-parti-lienzo" style={{ left: TECLAS, top: REGLA, width: ancho, height: altoLienzo }}>
              {filas.map((m, k) => (
                <span key={m} className={`vp-parti-fila${esNegra(m) ? " negra" : ""}`} style={{ top: k * FILA }} aria-hidden="true" />
              ))}
              {notas.map((n, i) => {
                const w = Math.max(3, n.d * zoom - 2);
                return (
                  <button
                    key={`${n.q}:${n.midi}`}
                    type="button"
                    className={`vp-parti-nota${sel === i ? " elegida" : ""}`}
                    style={{ left: (n.q - qIni) * zoom + 1, top: (alto - n.midi) * FILA + 1, width: w }}
                    onClick={() => {
                      setSel(i);
                      ir(n.q);
                    }}
                    aria-label={textoNota(i)}
                    title={textoNota(i)}
                  >
                    {w >= 30 ? nombreEscrito(n.midi, notacion, bemoles) : ""}
                  </button>
                );
              })}
            </div>
            <Cabezal p={p} posicion={posicion} qIni={qIni} zoom={zoom} alto={REGLA + altoLienzo} />
            <div ref={cabezalPiano} className="vp-parti-cabezal piano" style={{ height: REGLA + altoLienzo, display: "none" }} aria-hidden="true" />
          </div>
        )}
      </div>
    </section>
  );
}

/** La línea de la canción sobre los compases (solo esto se repinta mientras suena); la sigue con la vista */
function Cabezal({ p, posicion, qIni, zoom, alto }: { p: Partitura; posicion: Posicion; qIni: number; zoom: number; alto: number }) {
  const q = usePosicion(posicion, (s) => Math.round(qDeSegundo(p, s) * 4) / 4);
  const x = TECLAS + (q - qIni) * zoom;
  const yo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = yo.current?.closest<HTMLElement>(".vp-notas-cuerpo");
    if (!c) return;
    const visto = x - c.scrollLeft;
    if (visto < TECLAS + 20 || visto > c.clientWidth - 40) c.scrollLeft = Math.max(0, x - TECLAS - c.clientWidth * 0.2);
  }, [x]);
  return <div ref={yo} className="vp-parti-cabezal" style={{ height: alto, transform: `translateX(${x}px)` }} aria-hidden="true" />;
}
