"use client";

// El pentagrama dibujado (lib/pistas/pentagrama dice qué va en cada sitio; lib/pistas/glifos, los signos), sobre
// papel y en una sola línea larga que avanza con la canción, con la tablatura debajo si es guitarra o bajo.
// Todo en «espacios» del pentagrama: la escala la pone el SVG. Solo se dibujan los compases que se ven.
//
// Con el ratón o con el dedo: tocar una nota la elige; arrastrarla arriba o abajo la cambia de línea (con la
// alteración de la armadura); con el lápiz, tocar un sitio vacío pone una nota nueva allí.

import { useEffect, useRef, useState, type PointerEvent as PE } from "react";
import type { InstrumentoPartitura, NotaEscrita } from "@/lib/pistas/partitura";
import { REGISTROS } from "@/lib/pistas/partitura";
import type { Tonalidad } from "@/lib/pistas/afinarVoz";
import { midiDePaso, qDeX, signosArmadura, xDeQ, type CompasEscrito, type Evento, type Maqueta } from "@/lib/pistas/pentagrama";
import { ALTERACIONES, CABEZA, CABEZA_HUECA, CABEZA_REDONDA, CLAVE_FA, CLAVE_SOL, CORCHETE, SILENCIOS } from "@/lib/pistas/glifos";

/** Entre las líneas de la tablatura (espacios) */
const CUERDA = 1.35;
/** Del pentagrama a la tablatura, cuando la hay */
const HUECO_TAB = 1;
const LINEA = 0.1;
const PLICA = 0.12;

export interface MedidasPentagrama {
  /** Sitio encima de la línea de arriba, para las notas más agudas */
  arriba: number;
  /** Dónde empieza la tablatura (0: no hay) */
  tab: number;
  cuerdas: number;
  alto: number;
}

/** Lo que ocupa de alto, según lo aguda y lo grave que llegue la melodía y las cuerdas de la tablatura */
export function medirPentagrama(m: Maqueta, cuerdas: number): MedidasPentagrama {
  const arriba = Math.max(4.5, (m.alto - 8) / 2 + 4.2);
  const abajo = Math.max(4, -m.bajo / 2 + 4.2);
  const tab = cuerdas ? arriba + 4 + abajo + HUECO_TAB : 0;
  return { arriba, tab, cuerdas, alto: cuerdas ? tab + (cuerdas - 1) * CUERDA + 2 : arriba + 4 + abajo };
}

const yDe = (arriba: number, paso: number) => arriba + 4 - paso / 2;

/** Lo que ocupa la clave, la armadura y el compás (espacios) */
export const anchoCabecera = (t: Tonalidad, clave: "sol" | "fa") => 4 + signosArmadura(t, clave).length * 0.95 + 2.8;

function Lineas({ medidas, ancho }: { medidas: MedidasPentagrama; ancho: number }) {
  return (
    <g className="pg-lineas">
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={0} y={medidas.arriba + i - LINEA / 2} width={ancho} height={LINEA} />
      ))}
      {Array.from({ length: medidas.cuerdas }, (_, i) => (
        <rect key={`t${i}`} x={0} y={medidas.tab + i * CUERDA - LINEA / 2} width={ancho} height={LINEA} />
      ))}
    </g>
  );
}

/** La clave, la armadura y el compás: se quedan a la izquierda mientras se desplaza lo demás */
export function CabeceraPentagrama({ instrumento, tonalidad, compas, esp, medidas }: { instrumento: InstrumentoPartitura; tonalidad: Tonalidad; compas: number; esp: number; medidas: MedidasPentagrama }) {
  const { clave } = REGISTROS[instrumento];
  const ancho = anchoCabecera(tonalidad, clave);
  const signos = signosArmadura(tonalidad, clave);
  const y = (paso: number) => yDe(medidas.arriba, paso);
  const xCompas = 4 + signos.length * 0.95 + 1.1;
  return (
    <svg className="pg" width={ancho * esp} height={medidas.alto * esp} viewBox={`0 0 ${ancho} ${medidas.alto}`} aria-hidden="true">
      <Lineas medidas={medidas} ancho={ancho} />
      <path d={clave === "sol" ? CLAVE_SOL : CLAVE_FA} transform={`translate(0.7 ${y(clave === "sol" ? 2 : 6)})`} />
      {signos.map((s, i) => (
        <path key={i} d={ALTERACIONES[s.alt]} transform={`translate(${4.2 + i * 0.95} ${y(s.paso)})`} />
      ))}
      <text className="pg-compas" x={xCompas} y={y(4) - 0.04} textAnchor="middle">
        {compas}
      </text>
      <text className="pg-compas" x={xCompas} y={y(0) - 0.04} textAnchor="middle">
        4
      </text>
      {medidas.cuerdas > 0 &&
        ["T", "A", "B"].map((l, i) => (
          <text key={l} className="pg-tab" x={1.7} y={medidas.tab + ((medidas.cuerdas - 1) * CUERDA) / 2 + (i - 1) * 1.55 + 0.55} textAnchor="middle">
            {l}
          </text>
        ))}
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
  trastes: ({ cuerda: number; traste: number } | null)[] | null;
  /** Lo que se ve (px): solo se dibujan esos compases */
  desde: number;
  hasta: number;
  sel: number | null;
  /** Con el lápiz: la figura que se pone al tocar (semicorcheas); null, sin lápiz */
  lapiz: number | null;
  texto: (i: number) => string;
  onElegir: (i: number) => void;
  /** Mientras se arrastra una nota: la altura nueva (como suena) */
  onArrastrar: (i: number, midi: number) => void;
  /** Al soltarla, con la altura en que ha quedado */
  onSoltar: (i: number, midi: number) => void;
  onAnadir: (q: number, midi: number) => void;
  /** Tocar el papel sin lápiz */
  onFondo: () => void;
}

export default function Pentagrama({ m, notas, instrumento, tonalidad, esp, medidas, trastes, desde, hasta, sel, lapiz, texto, onElegir, onArrastrar, onSoltar, onAnadir, onFondo }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  /** Arrastrando una nota: de qué línea y altura salió, dónde se puso el dedo y por dónde va (null: aún no se ha movido) */
  const gesto = useRef<{ i: number; paso: number; antes: number; x0: number; y0: number; midi: number | null } | null>(null);
  const toque = useRef<{ x: number; y: number } | null>(null);
  const [fantasma, setFantasma] = useState<{ q: number; paso: number } | null>(null);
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

  /** Qué semicorchea y qué línea hay en un punto de la pantalla (null: fuera del pentagrama) */
  const donde = (e: PE): { q: number; paso: number } | null => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || !lapiz) return null;
    const x = (e.clientX - r.left) / esp;
    const y = (e.clientY - r.top) / esp;
    const paso = Math.round((medidas.arriba + 4 - y) * 2);
    if (paso < -9 || paso > 18 || (medidas.tab && y > medidas.tab - 1)) return null;
    // Las figuras cortas van a su rejilla; de la negra en adelante, a los tiempos
    const c = m.compases.find((k) => x >= k.x && x < k.x + k.ancho) ?? m.compases[m.compases.length - 1];
    if (!c) return null;
    const cerca = c.eventos.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
    // (encima o debajo de una nota: en su sitio; en un silencio, sin salirse de él)
    if (cerca.nota >= 0) return { q: cerca.viene ? notas[cerca.nota].q : cerca.q, paso };
    const rejilla = Math.min(4, lapiz);
    const q = c.q + Math.round((qDeX(m, x) - c.q) / rejilla) * rejilla;
    return { q: Math.max(cerca.q, Math.min(q, cerca.q + cerca.d - 1)), paso };
  };

  return (
    <svg
      ref={svg}
      className={`pg${lapiz ? " con-lapiz" : ""}`}
      width={m.ancho * esp}
      height={medidas.alto * esp}
      viewBox={`0 0 ${m.ancho} ${medidas.alto}`}
      role="group"
      aria-label="Pentagrama"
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
        if (d) onAnadir(d.q, midiDePaso(d.paso, instrumento, tonalidad));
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
      {fantasma && lapiz && (
        <g className="pg-fantasma" aria-hidden="true">
          <Ayudas x={xDeQ(m, fantasma.q)} paso={fantasma.paso} arriba={medidas.arriba} />
          <path d={lapiz >= 16 ? CABEZA_REDONDA : lapiz >= 8 ? CABEZA_HUECA : CABEZA} transform={`translate(${xDeQ(m, fantasma.q)} ${yDe(medidas.arriba, fantasma.paso)})`} />
        </g>
      )}
      {/* Encima de todo, la zona de cada nota para tocarla y arrastrarla */}
      {vistos.map((c) =>
        c.eventos.map((e) =>
          e.nota < 0 ? null : (
            <rect
              key={`${e.q}`}
              className="pg-toque"
              x={e.x - 1}
              y={yDe(medidas.arriba, e.paso) - 1.5}
              width={2}
              height={3}
              role="button"
              aria-label={texto(e.nota)}
              aria-pressed={sel === e.nota}
              onPointerDown={(ev) => {
                ev.stopPropagation();
                onElegir(e.nota);
                gesto.current = { i: e.nota, paso: e.paso, antes: notas[e.nota].midi, x0: ev.clientX, y0: ev.clientY, midi: null };
                ev.currentTarget.setPointerCapture(ev.pointerId);
              }}
              onPointerMove={(ev) => {
                const g = gesto.current;
                if (!g) return;
                const pasos = Math.round((g.y0 - ev.clientY) / (esp / 2));
                if (g.midi === null && Math.abs(g.y0 - ev.clientY) < 5) return;
                g.midi = pasos === 0 ? g.antes : midiDePaso(g.paso + pasos, instrumento, tonalidad);
                onArrastrar(g.i, g.midi);
              }}
              onPointerUp={(ev) => {
                ev.stopPropagation();
                const g = gesto.current;
                gesto.current = null;
                if (g && g.midi !== null) onSoltar(g.i, g.midi);
              }}
              onPointerCancel={() => {
                const g = gesto.current;
                gesto.current = null;
                if (g && g.midi !== null) onSoltar(g.i, g.midi);
              }}
            >
              <title>{texto(e.nota)}</title>
            </rect>
          ),
        ),
      )}
    </svg>
  );
}

/** Las líneas de más, por encima o por debajo del pentagrama */
function Ayudas({ x, paso, arriba, ancho = 1.1 }: { x: number; paso: number; arriba: number; ancho?: number }) {
  const lineas: number[] = [];
  for (let p = 10; p <= paso; p += 2) lineas.push(p);
  for (let p = -2; p >= paso; p -= 2) lineas.push(p);
  return (
    <>
      {lineas.map((p) => (
        <rect key={p} className="pg-ayuda" x={x - ancho} y={yDe(arriba, p) - 0.07} width={ancho * 2} height={0.14} />
      ))}
    </>
  );
}

/** Un compás: sus notas con plicas, corchetes o barras, alteraciones, puntillos y ligaduras; los silencios; y la tablatura */
function Compas({ c, sig, final, medidas, trastes, sel }: { c: CompasEscrito; sig: CompasEscrito | null; final: boolean; medidas: MedidasPentagrama; trastes: Props["trastes"]; sel: number | null }) {
  const { arriba, tab, cuerdas } = medidas;
  const y = (paso: number) => yDe(arriba, paso);
  // Hacia dónde va la plica y dónde acaba (las unidas, en su barra)
  const plica = new Map<number, { sube: boolean; fin: number }>();
  const barras: { x1: number; y1: number; x2: number; y2: number; sube: boolean }[] = [];
  for (const g of c.grupos) {
    const es = g.map((j) => c.eventos[j]);
    const sube = es.reduce((s, e) => s + e.paso - 4, 0) < 0;
    const xs = es.map((e) => e.x + (sube ? 0.58 : -0.58));
    const ys = es.map((e) => y(e.paso));
    const largo = es.some((e) => e.fig === 1) ? 3.2 : 2.9;
    const lado = sube ? -1 : 1;
    const n = es.length - 1;
    // Inclinada un poco, como va la melodía, y sin que ninguna plica quede corta
    const dy = Math.max(-1, Math.min(1, (ys[n] - ys[0]) * 0.5));
    const pend = dy / Math.max(0.1, xs[n] - xs[0]);
    let base = ys[0] + lado * 3.4;
    const en = (x: number) => base + (x - xs[0]) * pend;
    es.forEach((_, i) => {
      // (y las de muy abajo o muy arriba, hasta la línea de en medio)
      const punta = lado * Math.max(lado * (ys[i] + lado * largo), lado * y(4));
      const falta = lado * (punta - en(xs[i]));
      if (falta > 0) base += lado * falta;
    });
    es.forEach((e, i) => plica.set(g[i], { sube, fin: en(xs[i]) }));
    barras.push({ x1: xs[0], y1: en(xs[0]), x2: xs[n], y2: en(xs[n]), sube });
    // La segunda barra, en las semicorcheas (una sola: un trozo corto hacia su vecina)
    const dos = es.map((e) => e.fig === 1);
    const otra = (a: number, b: number) => barras.push({ x1: a, y1: en(a) - lado * 0.78, x2: b, y2: en(b) - lado * 0.78, sube });
    dos.forEach((d, i) => {
      if (!d) return;
      if (dos[i + 1]) otra(xs[i], xs[i + 1]);
      else if (!dos[i - 1]) otra(i < n ? xs[i] : xs[i] - 0.9, i < n ? xs[i] + 0.9 : xs[i]);
    });
  }
  const suelta = (e: Evento) => {
    const sube = e.paso < 4;
    const fin = sube ? Math.min(y(e.paso) - 3.5, y(4)) : Math.max(y(e.paso) + 3.5, y(4));
    return { sube, fin };
  };
  const siguiente = (j: number) => c.eventos[j + 1] ?? sig?.eventos[0] ?? null;

  return (
    <g>
      {c.eventos.map((e, j) => {
        if (e.nota < 0) return <path key={j} className="pg-silencio" d={SILENCIOS[e.entero ? 16 : e.fig]} transform={`translate(${e.x} ${y(4)})`} />;
        const p = plica.get(j) ?? suelta(e);
        const yn = y(e.paso);
        const unida = plica.has(j);
        const xp = e.x + (p.sube ? 0.58 : -0.58);
        const s = e.ligada ? siguiente(j) : null;
        const t = trastes?.[e.nota];
        return (
          <g key={j} className={sel === e.nota ? "pg-nota elegida" : "pg-nota"}>
            {sel === e.nota && <ellipse className="pg-halo" cx={e.x} cy={yn} rx={1.35} ry={1.15} />}
            <Ayudas x={e.x} paso={e.paso} arriba={arriba} ancho={e.fig === 16 ? 1.3 : 1.1} />
            {e.alt !== null && <path d={ALTERACIONES[e.alt] ?? ""} transform={`translate(${e.x - (e.fig === 16 ? 1.65 : 1.4)} ${yn})`} />}
            <path d={e.fig === 16 ? CABEZA_REDONDA : e.fig === 8 ? CABEZA_HUECA : CABEZA} transform={`translate(${e.x} ${yn})`} />
            {e.fig < 16 && <rect x={xp - PLICA / 2} y={Math.min(p.fin, yn)} width={PLICA} height={Math.abs(p.fin - yn) - 0.12} transform={p.sube ? undefined : "translate(0 0.12)"} />}
            {!unida && e.fig <= 2 && <path d={CORCHETE} transform={`translate(${xp - 0.04} ${p.fin}) scale(1 ${p.sube ? 1 : -1})`} />}
            {!unida && e.fig === 1 && <path d={CORCHETE} transform={`translate(${xp - 0.04} ${p.fin + (p.sube ? 0.85 : -0.85)}) scale(1 ${p.sube ? 1 : -1})`} />}
            {e.puntillo && <circle cx={e.x + (e.fig === 16 ? 1.3 : !unida && e.fig <= 2 && p.sube ? 1.65 : 1.1)} cy={e.paso % 2 === 0 ? yn - 0.5 : yn} r={0.2} />}
            {s && <path d={ligadura(e.x + 0.5, s.x - 0.5, yn + (p.sube ? 0.75 : -0.75), p.sube ? 1 : -1)} />}
            {t && !e.viene && (
              <>
                <rect className="pg-papel" x={e.x - (t.traste > 9 ? 0.85 : 0.5)} y={tab + t.cuerda * CUERDA - 0.6} width={t.traste > 9 ? 1.7 : 1} height={1.2} />
                <text className="pg-traste" x={e.x} y={tab + t.cuerda * CUERDA + 0.5} textAnchor="middle">
                  {t.traste}
                </text>
              </>
            )}
          </g>
        );
      })}
      {barras.map((b, i) => {
        const g = b.sube ? 0.5 : -0.5;
        return <path key={i} d={`M${b.x1 - PLICA / 2} ${b.y1}L${b.x2 + PLICA / 2} ${b.y2}L${b.x2 + PLICA / 2} ${b.y2 + g}L${b.x1 - PLICA / 2} ${b.y1 + g}Z`} />;
      })}
      {/* La barra del final del compás (la última, doble) */}
      <rect x={c.x + c.ancho - (final ? 0.4 : LINEA / 2)} y={arriba} width={final ? 0.4 : LINEA * 1.3} height={4} />
      {final && <rect x={c.x + c.ancho - 0.8} y={arriba} width={LINEA * 1.3} height={4} />}
      {cuerdas > 0 && <rect x={c.x + c.ancho - LINEA / 2} y={tab} width={LINEA * 1.3} height={(cuerdas - 1) * CUERDA} />}
    </g>
  );
}

/** Una ligadura: una media luna entre dos notas (lado 1: por debajo) */
function ligadura(x1: number, x2: number, y: number, lado: number) {
  const b = Math.max(x2, x1 + 0.6);
  const h = Math.min(1.3, 0.45 + (b - x1) * 0.09) * lado;
  const m = (x1 + b) / 2;
  return `M${x1} ${y}Q${m} ${y + h * 1.25} ${b} ${y}Q${m} ${y + h * 0.75} ${x1} ${y}Z`;
}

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
