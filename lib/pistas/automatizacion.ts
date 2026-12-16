// La automatización de volumen de cada fila (las pistas y las voces), como en un estudio: unos puntos en el
// tiempo de la canción con un volumen cada uno, y entre dos puntos el volumen pasa de uno a otro (en línea
// recta o con curva). Antes del primer punto, el del primero; después del último, el del último. Sin puntos,
// la fila suena como está (×1). Va sobre el volumen del canal (el fader), no en su lugar.
//
// Es de la FILA, fija en el tiempo: al mover un trozo, su automatización no se mueve con él. Solo «Cerrar
// hueco» la corre en las filas donde cierra el hueco (lo de después del hueco se corre lo mismo que el sonido).
//
// La misma cuenta suena en el reproductor (public/mezclador.worklet.js) y en la mezcla guardada (exportar).

import { FRECUENCIA } from "./tipos";

/** Un punto: fotograma de la canción, volumen (multiplicador: 1 = como está) y curva del tramo que empieza en él */
export interface PuntoAuto {
  t: number;
  v: number;
  /** De −1 a 1 (0 o sin el dato: recta). Positiva: empieza despacio y acaba deprisa; negativa, al revés */
  c?: number;
}

/** Los puntos de cada fila: "p:0".."p:5" (pistas) y "v:0".."v:3" (voces) */
export type Automatizacion = Record<string, PuntoAuto[]>;

/** Lo más alto (+6 dB) */
export const AUTO_MAX = 2;
/** Cuántos puntos puede tener una fila */
export const MAX_PUNTOS = 400;

export const aDb = (v: number) => (v <= 0.00001 ? -Infinity : 20 * Math.log10(v));
export const deDb = (db: number) => (Number.isFinite(db) ? Math.pow(10, db / 20) : 0);
/** «+3,0 dB», «−∞ dB» */
export const textoDb = (v: number) => {
  const db = aDb(v);
  if (!Number.isFinite(db)) return "−∞ dB";
  const r = Math.round(db * 10) / 10;
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r).toFixed(1).replace(".", ",")} dB`;
};
/** Dónde va un volumen en la fila (0 abajo, 1 arriba), como un fader: 0 dB a unos dos tercios */
export const alturaDe = (v: number) => Math.sqrt(Math.max(0, Math.min(AUTO_MAX, v)) / AUTO_MAX);
export const deAltura = (f: number) => AUTO_MAX * Math.max(0, Math.min(1, f)) ** 2;

/** La forma de un tramo: de 0 a 1 según x (0 a 1) y su curva */
export function forma(x: number, c = 0) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (Math.abs(c) < 0.001) return x;
  const k = 1 + 4 * Math.abs(c);
  return c > 0 ? Math.pow(x, k) : 1 - Math.pow(1 - x, k);
}

/** Ordenados, dentro de sus topes y sin dos en el mismo fotograma (se queda el último) */
export function limpiarPuntos(ps: unknown): PuntoAuto[] {
  if (!Array.isArray(ps)) return [];
  const buenos = ps
    .filter((p): p is PuntoAuto => !!p && typeof p.t === "number" && typeof p.v === "number" && Number.isFinite(p.t) && Number.isFinite(p.v))
    .map((p) => {
      const c = typeof p.c === "number" && Number.isFinite(p.c) ? Math.max(-1, Math.min(1, p.c)) : 0;
      return { t: Math.max(0, Math.round(p.t)), v: Math.max(0, Math.min(AUTO_MAX, p.v)), ...(Math.abs(c) >= 0.001 ? { c } : {}) };
    })
    .sort((a, b) => a.t - b.t);
  const r: PuntoAuto[] = [];
  for (const p of buenos) {
    if (r.length && r[r.length - 1].t === p.t) r[r.length - 1] = p;
    else r.push(p);
  }
  return r.slice(0, MAX_PUNTOS);
}

/** La de una canción, limpia (sin las filas vacías) */
export function limpiarAutomatizacion(a: unknown): Automatizacion {
  const r: Automatizacion = {};
  if (!a || typeof a !== "object") return r;
  for (const [k, v] of Object.entries(a as Record<string, unknown>)) {
    if (!/^[pv]:\d$/.test(k)) continue;
    const ps = limpiarPuntos(v);
    if (ps.length) r[k] = ps;
  }
  return r;
}

/** El volumen en el fotograma `p` (1 sin puntos) */
export function valorEn(ps: PuntoAuto[] | undefined, p: number) {
  if (!ps || !ps.length) return 1;
  if (p <= ps[0].t) return ps[0].v;
  const u = ps[ps.length - 1];
  if (p >= u.t) return u.v;
  let lo = 0;
  let hi = ps.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (ps[m].t <= p) lo = m;
    else hi = m;
  }
  const a = ps[lo];
  const b = ps[hi];
  return a.v + (b.v - a.v) * forma((p - a.t) / (b.t - a.t), a.c);
}

/** Lee el volumen fotograma a fotograma, deprisa cuando avanza (vuelve a buscar si salta atrás) */
export class LectorAuto {
  private i = 0;
  private ps: PuntoAuto[];
  constructor(ps: PuntoAuto[]) {
    this.ps = ps;
  }
  en(p: number) {
    const ps = this.ps;
    const n = ps.length;
    if (!n) return 1;
    if (p <= ps[0].t) return ps[0].v;
    if (p >= ps[n - 1].t) return ps[n - 1].v;
    let i = this.i;
    if (i >= n - 1 || ps[i].t > p) i = 0;
    while (i < n - 2 && ps[i + 1].t <= p) i++;
    this.i = i;
    const a = ps[i];
    const b = ps[i + 1];
    return a.v + (b.v - a.v) * forma((p - a.t) / (b.t - a.t), a.c);
  }
}

/** Un lector para una fila, o null si no tiene puntos (suena tal cual) */
export const lectorDe = (ps: PuntoAuto[] | undefined) => (ps && ps.length ? new LectorAuto(ps) : null);

/**
 * Cierra un hueco de `largo` fotogramas que empieza en `desde`: lo de dentro del hueco se quita y lo de
 * después se corre a la izquierda. En los bordes quedan puntos con el volumen que había, para que lo de antes
 * y lo de después del hueco suenen como sonaban.
 */
export function cerrarHuecoAuto(ps: PuntoAuto[], desde: number, largo: number): PuntoAuto[] {
  if (!ps.length || largo <= 0) return ps;
  const fin = desde + largo;
  if (ps[ps.length - 1].t < desde) return ps;
  const antes = ps.filter((p) => p.t < desde);
  const despues = ps.filter((p) => p.t >= fin).map((p) => ({ ...p, t: p.t - largo }));
  const r = [...antes];
  // (si había puntos a los dos lados o dentro, se marca el volumen justo a cada lado del corte)
  const dentro = ps.some((p) => p.t >= desde && p.t < fin);
  if (antes.length && (dentro || despues.length)) r.push({ t: desde, v: valorEn(ps, desde) });
  if (despues.length && (dentro || antes.length) && despues[0].t > desde) r.push({ t: desde + 1, v: valorEn(ps, fin) });
  return limpiarPuntos([...r, ...despues]);
}

/**
 * Abre un hueco de `largo` fotogramas en `desde`: lo de después se corre a la derecha y, en el hueco, el
 * volumen se queda como estaba en `desde`.
 */
export function abrirHuecoAuto(ps: PuntoAuto[], desde: number, largo: number): PuntoAuto[] {
  if (!ps.length || largo <= 0 || ps[ps.length - 1].t < desde) return ps;
  const v = valorEn(ps, desde);
  const antes = ps.filter((p) => p.t < desde);
  const despues = ps.filter((p) => p.t >= desde).map((p) => ({ ...p, t: p.t + largo }));
  return limpiarPuntos([...antes, ...(antes.length ? [{ t: desde, v }] : []), { t: desde + largo, v }, ...despues]);
}

/**
 * Corre la automatización de las filas del ámbito (null: todas) como el sonido al cerrar u abrir un hueco:
 * lo que hay desde `desde` se corre `d` fotogramas (negativo: se cierra el hueco que tiene delante).
 */
export function correrAutomatizacion(a: Automatizacion, desde: number, d: number, ambito: { pistas: Set<number> | null; voces: Set<number> | null }): Automatizacion {
  if (!d) return a;
  let cambio = false;
  const r: Automatizacion = {};
  for (const [k, ps] of Object.entries(a)) {
    const n = Number(k.slice(2));
    const dentro = k[0] === "p" ? !ambito.pistas || ambito.pistas.has(n) : !ambito.voces || ambito.voces.has(n);
    const nuevo = !dentro ? ps : d < 0 ? cerrarHuecoAuto(ps, desde + d, -d) : abrirHuecoAuto(ps, desde, d);
    if (nuevo !== ps) cambio = true;
    r[k] = nuevo;
  }
  return cambio ? r : a;
}

/** Lo que dura un fotograma en segundos (para los textos) */
export const segundosDe = (t: number) => t / FRECUENCIA;
