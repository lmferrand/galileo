"use client";

// El pentagrama dibujado (lib/pistas/pentagrama dice qué va en cada sitio; lib/pistas/dibujoPartitura, qué hay
// que pintar), sobre papel y en una sola línea larga que avanza con la canción, con la tablatura debajo si es
// guitarra o bajo (o la tablatura sola, con el ritmo debajo). El piano, en dos pentagramas: arriba la mano derecha y abajo la izquierda.
// Todo en «espacios» del pentagrama: la escala la pone el SVG. Solo se dibujan los compases que se ven.
//
// Con el ratón o con el dedo: tocar una nota la elige; arrastrarla arriba o abajo la cambia de línea (con la
// alteración de la armadura); con el lápiz, tocar un sitio vacío pone una nota nueva allí. En un acorde, cada
// nota se toca por su lado: en su cabeza o, más fácil con el dedo, en su número de la tablatura. En la tablatura
// sola se tocan los números, y el lápiz pone la nota en la cuerda que se toca.

import { useEffect, useRef, useState, type PointerEvent as PE } from "react";
import { usePulsar } from "@/components/usePulsar";
import type { InstrumentoPartitura, NotaEscrita } from "@/lib/pistas/partitura";
import type { Tonalidad } from "@/lib/pistas/afinarVoz";
import { midiDePaso, qDeX, xDeQ, type CompasEscrito, type Evento, type Maqueta, type Numero } from "@/lib/pistas/pentagrama";
import { DIVISIONES, SEMI, TERCIO } from "@/lib/pistas/rejilla";
import { anchoCabecera, ayudas, dibujarCabecera, dibujarCompas, lineas, margenLlave, SIGNOS, techoDe, yDe, type MedidasPentagrama, type Pieza } from "@/lib/pistas/dibujoPartitura";
import { CABEZA, CABEZA_HUECA, CABEZA_REDONDA, CORCHETE } from "@/lib/pistas/glifos";

/** Las piezas de la partitura (lib/pistas/dibujoPartitura), en SVG */
function Piezas({ piezas }: { piezas: Pieza[] }) {
  return piezas.map((p, i) => {
    switch (p.t) {
      case "signo":
        return <path key={i} d={SIGNOS[p.s]} transform={`translate(${p.x} ${p.y})${p.alReves ? " scale(1 -1)" : ""}`} />;
      case "raya":
        return <rect key={i} className={p.ayuda ? "pg-ayuda" : undefined} x={p.x} y={p.y} width={p.w} height={p.h} />;
      case "papel":
        return <rect key={i} className="pg-papel" x={p.x} y={p.y} width={p.w} height={p.h} />;
      case "punto":
        return <circle key={i} cx={p.x} cy={p.y} r={p.r} />;
      case "forma":
        return <path key={i} d={p.d} />;
      case "texto":
        return (
          <text key={i} className={`pg-${p.clase}`} x={p.x} y={p.y} textAnchor="middle">
            {p.texto}
          </text>
        );
    }
  });
}

const Lineas = ({ medidas, ancho, x = 0 }: { medidas: MedidasPentagrama; ancho: number; x?: number }) => (
  <g className="pg-lineas">
    <Piezas piezas={lineas(medidas, ancho - x, x)} />
  </g>
);

/** La clave, la armadura y el compás: se quedan a la izquierda mientras se desplaza lo demás */
export function CabeceraPentagrama({ instrumento, tonalidad, compas, esp, medidas }: { instrumento: InstrumentoPartitura; tonalidad: Tonalidad; compas: number; esp: number; medidas: MedidasPentagrama }) {
  const ancho = anchoCabecera(instrumento, tonalidad, true, medidas.solo);
  return (
    <svg className="pg" width={ancho * esp} height={medidas.alto * esp} viewBox={`0 0 ${ancho} ${medidas.alto}`} aria-hidden="true">
      <Lineas medidas={medidas} ancho={ancho} x={margenLlave(instrumento)} />
      <Piezas piezas={dibujarCabecera(instrumento, tonalidad, compas, medidas)} />
    </svg>
  );
}

interface Props {
  m: Maqueta;
  notas: NotaEscrita[];
  instrumento: InstrumentoPartitura;
  tonalidad: Tonalidad;
  esp: number;
  medidas: MedidasPentagrama;
  trastes: (Numero | null)[] | null;
  /** Lo que se ve (px): solo se dibujan esos compases */
  desde: number;
  hasta: number;
  sel: number | null;
  /** Con el lápiz: la figura que se pone al tocar (semicorcheas); null, sin lápiz */
  lapiz: number | null;
  texto: (i: number) => string;
  onElegir: (i: number) => void;
  /** Al poner el dedo (o el ratón) en una nota y al levantarlo (`no`: era para desplazar el papel) */
  onPulsar: (i: number) => void;
  onLevantar: (no?: boolean) => void;
  /** Mientras se arrastra una nota: la altura nueva (como suena) */
  onArrastrar: (i: number, midi: number) => void;
  /** Al soltarla, con la altura en que ha quedado */
  onSoltar: (i: number, midi: number) => void;
  /** `izq`: en el pentagrama de abajo (la mano izquierda del piano); `cuerda`: en la tablatura sola, la que se ha tocado */
  onAnadir: (q: number, midi: number, izq: boolean, cuerda?: number) => void;
  /** En la tablatura sola: en qué traste entra una nota puesta ahí, y cuál es */
  enCuerda: (q: number, cuerda: number) => { traste: number; midi: number };
  /** Tocar el papel sin lápiz */
  onFondo: () => void;
}

export default function Pentagrama({ m, notas, instrumento, tonalidad, esp, medidas, trastes, desde, hasta, sel, lapiz, texto, onElegir, onPulsar, onLevantar, onArrastrar, onSoltar, onAnadir, enCuerda, onFondo }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  /** Arrastrando una nota: de qué línea y altura salió, dónde se puso el dedo y por dónde va (null: aún no se ha movido) */
  const gesto = useRef<{ i: number; paso: number; izq: boolean; antes: number; x0: number; y0: number; midi: number | null } | null>(null);
  const toque = useRef<{ x: number; y: number } | null>(null);
  const enNumero = usePulsar({ onElegir, onPulsar, onLevantar });
  const [fantasma, setFantasma] = useState<Sitio | null>(null);
  const vistos = m.compases.filter((c) => (c.x + c.ancho) * esp >= desde && c.x * esp <= hasta);

  // Con el dedo en una nota: si va más arriba o abajo que de lado, mueve la nota (y el papel se queda quieto);
  // si va de lado, desplaza el papel. (touch-action no basta: dentro de un SVG no todos los navegadores lo miran)
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const alMover = (ev: TouchEvent) => {
      const g = gesto.current;
      const t = ev.touches[0];
      if (g && t && ev.cancelable && (g.midi !== null || Math.abs(t.clientY - g.y0) > Math.abs(t.clientX - g.x0))) ev.preventDefault();
    };
    el.addEventListener("touchmove", alMover, { passive: false });
    return () => el.removeEventListener("touchmove", alMover);
  }, []);

  /** Qué parte (lib/pistas/rejilla) y qué línea de qué pentagrama hay en un punto de la pantalla (null: fuera del pentagrama) */
  const donde = (e: PE): Sitio | null => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !lapiz) return null;
    const x = (e.clientX - r.left) / esp;
    const y = (e.clientY - r.top) / esp;
    // (entre los dos del piano, el que esté más cerca)
    const izq = medidas.izq > 0 && y > (medidas.arriba + 4 + medidas.izq) / 2;
    const paso = Math.round((techoDe(medidas, izq) + 4 - y) * 2);
    const cuerda = medidas.solo ? Math.round((y - medidas.tab) / medidas.cuerda) : undefined;
    if (cuerda !== undefined ? cuerda < 0 || cuerda >= medidas.cuerdas : paso < -9 || paso > 18 || (medidas.tab && y > medidas.tab - 1)) return null;
    // Las figuras cortas van a su rejilla; de la negra en adelante, a los tiempos; en un tresillo, a los tercios
    const c = m.compases.find((k) => x >= k.x && x < k.x + k.ancho) ?? m.compases[m.compases.length - 1];
    if (!c) return null;
    const cerca = c.eventos.filter((k) => k.izq === izq).reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
    // (encima o debajo de una nota: en su sitio; en un silencio, sin salirse de él)
    if (cerca.cabezas.length) return { q: notas[cerca.cabezas[0].nota].q, paso, izq, cuerda };
    const rejilla = cerca.tres ? TERCIO : Math.min(DIVISIONES, lapiz * SEMI);
    const q = c.q + Math.round((qDeX(m, x) - c.q) / rejilla) * rejilla;
    return { q: Math.max(cerca.q, Math.min(q, cerca.q + cerca.d - (cerca.tres ? TERCIO : SEMI))), paso, izq, cuerda };
  };

  return (
    <svg
      ref={svg}
      className={`pg${lapiz ? " con-lapiz" : ""}`}
      width={m.ancho * esp}
      height={medidas.alto * esp}
      viewBox={`0 0 ${m.ancho} ${medidas.alto}`}
      role="group"
      aria-label={medidas.solo ? "Tablatura" : "Pentagrama"}
      onPointerDown={(e) => {
        toque.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (lapiz && e.pointerType === "mouse" && !gesto.current) setFantasma(donde(e));
      }}
      onPointerLeave={() => setFantasma(null)}
      onPointerUp={(e) => {
        const t = toque.current;
        toque.current = null;
        if (!t || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 6) return;
        const d = donde(e);
        setFantasma(null);
        if (d?.cuerda !== undefined) onAnadir(d.q, enCuerda(d.q, d.cuerda).midi, false, d.cuerda);
        else if (d) onAnadir(d.q, midiDePaso(d.paso, instrumento, tonalidad, d.izq), d.izq);
        else if (!lapiz) onFondo();
      }}
      onPointerCancel={() => {
        toque.current = null;
      }}
    >
      <Lineas medidas={medidas} ancho={m.ancho} />
      {vistos.map((c) => (
        <Compas key={c.c} c={c} sig={m.compases[m.compases.indexOf(c) + 1] ?? null} final={c === m.compases[m.compases.length - 1]} medidas={medidas} trastes={trastes} sel={sel} />
      ))}
      {fantasma?.cuerda !== undefined && lapiz && (
        <text className="pg-numero pg-fantasma" x={xDeQ(m, fantasma.q)} y={medidas.tab + fantasma.cuerda * medidas.cuerda + 0.7} textAnchor="middle" aria-hidden="true">
          {enCuerda(fantasma.q, fantasma.cuerda).traste}
        </text>
      )}
      {fantasma && fantasma.cuerda === undefined && lapiz && (
        <g className="pg-fantasma" aria-hidden="true">
          <Piezas piezas={ayudas(xDeQ(m, fantasma.q), fantasma.paso, techoDe(medidas, fantasma.izq))} />
          <path d={lapiz >= 16 ? CABEZA_REDONDA : lapiz >= 8 ? CABEZA_HUECA : CABEZA} transform={`translate(${xDeQ(m, fantasma.q)} ${yDe(techoDe(medidas, fantasma.izq), fantasma.paso)})`} />
        </g>
      )}
      {/* Encima de todo, la zona de cada nota para tocarla y arrastrarla */}
      {!medidas.solo && vistos.map((c) =>
        c.eventos.map((e) =>
          zonas(e, techoDe(medidas, e.izq)).map(({ k, y, alto }) => (
            <rect
              key={`${e.q}:${k.nota}`}
              className="pg-toque"
              x={e.x - 1 - (k.aparte && !e.sube ? 1 : 0)}
              y={y}
              width={k.aparte ? 3 : 2}
              height={alto}
              role="button"
              aria-label={texto(k.nota)}
              aria-pressed={sel === k.nota}
              onPointerDown={(ev) => {
                ev.stopPropagation();
                onElegir(k.nota);
                onPulsar(k.nota);
                gesto.current = { i: k.nota, paso: k.paso, izq: e.izq, antes: notas[k.nota].midi, x0: ev.clientX, y0: ev.clientY, midi: null };
                ev.currentTarget.setPointerCapture(ev.pointerId);
              }}
              onPointerMove={(ev) => {
                const g = gesto.current;
                if (!g) return;
                const pasos = Math.round((g.y0 - ev.clientY) / (esp / 2));
                if (g.midi === null && Math.abs(g.y0 - ev.clientY) < 5) return;
                g.midi = pasos === 0 ? g.antes : midiDePaso(g.paso + pasos, instrumento, tonalidad, g.izq);
                onArrastrar(g.i, g.midi);
              }}
              onPointerUp={(ev) => {
                ev.stopPropagation();
                const g = gesto.current;
                gesto.current = null;
                if (g && g.midi !== null) onSoltar(g.i, g.midi);
                if (g) onLevantar();
              }}
              onPointerCancel={() => {
                const g = gesto.current;
                gesto.current = null;
                if (g && g.midi !== null) onSoltar(g.i, g.midi);
                if (g) onLevantar(true);
              }}
            >
              <title>{texto(k.nota)}</title>
            </rect>
          )),
        ),
      )}
      {/* Y los números de la tablatura: tocar uno elige su nota (en la tablatura sola, si va suelto, también justo encima y debajo) */}
      {trastes &&
        vistos.map((c) =>
          c.eventos.map((e) =>
            e.viene
              ? null
              : e.cabezas.map((k) => {
                  const t = trastes[k.nota];
                  const alto = medidas.solo && e.cabezas.length === 1 && !lapiz ? 3 : 1;
                  return (
                    t && (
                      <rect
                        key={`t${e.q}:${k.nota}`}
                        className="pg-toque tab"
                        x={e.x - (medidas.solo ? 1.3 : 1)}
                        y={medidas.tab + (t.cuerda - alto / 2) * medidas.cuerda}
                        width={medidas.solo ? 2.6 : 2}
                        height={medidas.cuerda * alto}
                        {...(medidas.solo ? { role: "button", "aria-label": texto(k.nota), "aria-pressed": sel === k.nota } : { "aria-hidden": true })}
                        {...enNumero(k.nota)}
                      />
                    )
                  );
                }),
          ),
        )}
    </svg>
  );
}

/** Un sitio del papel donde poner una nota: la parte y la línea del pentagrama, o la cuerda en la tablatura sola */
interface Sitio {
  q: number;
  paso: number;
  izq: boolean;
  cuerda: number | undefined;
}

/** Hasta dónde llega, arriba y abajo, la zona de tocar de cada nota: en un acorde, hasta la mitad de la de al lado */
function zonas(e: Evento, techo: number) {
  return e.cabezas.map((k, i) => {
    const y = yDe(techo, k.paso);
    const encima = e.cabezas[i + 1];
    const debajo = e.cabezas[i - 1];
    const y1 = encima ? (y + yDe(techo, encima.paso)) / 2 : y - 1.5;
    const y2 = debajo ? (y + yDe(techo, debajo.paso)) / 2 : y + 1.5;
    return { k, y: y1, alto: Math.max(0.1, y2 - y1) };
  });
}

/** Un compás: cada nota con lo suyo (para pintar en azul la elegida), los silencios y las barras */
function Compas({ c, sig, final, medidas, trastes, sel }: { c: CompasEscrito; sig: CompasEscrito | null; final: boolean; medidas: MedidasPentagrama; trastes: Props["trastes"]; sel: number | null }) {
  const d = dibujarCompas(c, sig, final, medidas, trastes);
  return (
    <g>
      {d.eventos.map((e, j) => (
        <g key={j}>
          {/* (la plica: en azul solo si es de una nota sola) */}
          <g className={!e.cabezas.length ? "pg-silencio" : e.cabezas.length === 1 && sel === e.cabezas[0].nota ? "pg-nota elegida" : "pg-nota"}>
            <Piezas piezas={e.piezas} />
          </g>
          {e.cabezas.map((k) => (
            <g key={k.nota} className={sel === k.nota ? "pg-nota elegida" : "pg-nota"}>
              {/* (en la tablatura sola, alrededor del número) */}
              {sel === k.nota && (!medidas.solo || k.piezas.length > 0) && <ellipse className="pg-halo" cx={k.x} cy={k.y} rx={medidas.solo ? 1.9 : 1.35} ry={medidas.solo ? 1.05 : e.cabezas.length === 1 ? 1.15 : 0.75} />}
              <Piezas piezas={k.piezas} />
            </g>
          ))}
        </g>
      ))}
      <Piezas piezas={d.resto} />
    </g>
  );
}

/** El 3 de los tresillos con su corchete (para su botón) */
export const SignoTresillo = () => (
  <svg className="pg-boton-tres" viewBox="-1.75 -1.35 3.5 2.7" aria-hidden="true">
    <path d="M-1.6 0.75V-0.05H-0.62M0.62 -0.05H1.6V0.75" fill="none" stroke="currentColor" strokeWidth={0.17} />
    <text className="pg-tresillo" x={0} y={0.55} textAnchor="middle">
      3
    </text>
  </svg>
);

/** Una figura suelta (para los botones): su cabeza, su plica, sus corchetes y su puntillo */
export function Figura({ v, puntillo = false }: { v: number; puntillo?: boolean }) {
  return (
    <svg viewBox={v === 16 ? "-1.4 -2.4 2.8 4" : "-1.2 -3.9 3 4.8"} aria-hidden="true">
      <path d={v === 16 ? CABEZA_REDONDA : v === 8 ? CABEZA_HUECA : CABEZA} />
      {v < 16 && <rect x={0.52} y={-3.5} width={0.16} height={3.4} />}
      {v <= 2 && <path d={CORCHETE} transform="translate(0.56 -3.5)" />}
      {v === 1 && <path d={CORCHETE} transform="translate(0.56 -2.65)" />}
      {puntillo && <circle cx={1.15} cy={-0.3} r={0.24} />}
    </svg>
  );
}
