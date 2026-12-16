// Fundidos y lo que suena donde dos trozos se pisan: el mismo cálculo al escuchar (public/mezclador.worklet.js,
// copiado allí en JS) y al exportar (lib/pistas/exportar).
//
// - Cada clip o toma puede entrar (fe) y salir (fs) con un fundido, lineal o de igual potencia.
// - Donde dos trozos de una misma fila se pisan, suena el de encima: el que empieza después (a la par, el
//   que va detrás en la lista). Mientras el de encima entra con su fundido, el de debajo se va con el
//   contrario (un fundido cruzado); sin fundido, el de debajo se va en 5 ms para que no chasquee. Si el de
//   debajo ya acaba con su propio fundido mientras el de encima entra, se va solo con el suyo.
// - Con «suenan los dos» (Cancion.juntos), nadie tapa a nadie: se suman, cada uno con sus fundidos.

import { FRECUENCIA } from "./tipos";

export type Curva = "lineal" | "potencia";

/** Los fundidos de un clip o una toma (fotogramas): de entrada (fe) y de salida (fs), cada uno con su curva */
export interface Fundidos {
  fe?: number;
  fs?: number;
  ce?: Curva;
  cs?: Curva;
}

/** Un trozo que suena en una fila: dónde empieza y cuánto dura (fotogramas de la canción), con sus fundidos */
export interface Pieza extends Fundidos {
  inicio: number;
  largo: number;
}

/** Lo que tarda en irse el de debajo cuando otro lo pisa sin fundido (5 ms), para que no chasquee */
export const BORDE_PISADA = 220; // (5 ms a 44,1 kHz: el mismo número que BORDE en public/mezclador.worklet.js)
/** El fundido más largo (30 s) */
export const MAX_FUNDIDO = FRECUENCIA * 30;
/** Lo que dura un fundido cruzado nuevo si no se dice otra cosa (20 ms) */
export const CRUZADO_CORTO = Math.round(FRECUENCIA * 0.02);

/** Cuánto suena a esa altura de un fundido de entrada (x de 0 a 1) */
export function curva(c: Curva | undefined, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return c === "potencia" ? Math.sin((x * Math.PI) / 2) : x;
}

/** Sus fundidos, ya limitados: que no se pasen de lo que dura ni se crucen entre sí */
export function fundidosDe(c: Pieza): { fe: number; fs: number } {
  const fe = Math.max(0, Math.min(c.largo, Math.round(c.fe ?? 0)));
  const fs = Math.max(0, Math.min(c.largo - fe, Math.round(c.fs ?? 0)));
  return { fe, fs };
}

/** Su propia envolvente en el fotograma p de la canción (1 fuera de sus fundidos) */
export function propia(c: Pieza, p: number): number {
  const { fe, fs } = fundidosDe(c);
  let e = 1;
  if (fe > 0) {
    const x = (p - c.inicio) / fe;
    if (x < 1) e *= curva(c.ce, x);
  }
  if (fs > 0) {
    const x = (c.inicio + c.largo - p) / fs;
    if (x < 1) e *= curva(c.cs, x);
  }
  return e;
}

/** ¿Va `o` encima de `c`? (empieza después o, a la par, va detrás en la lista; y se pisan) */
function vaEncima(c: Pieza, i: number, o: Pieza, j: number): boolean {
  if (j === i) return false;
  if (!(o.inicio > c.inicio || (o.inicio === c.inicio && j > i))) return false;
  return o.inicio < c.inicio + c.largo && o.inicio + o.largo > c.inicio;
}

/** Para cada trozo de una fila, cuáles van encima de él (índices). Con `juntos`, ninguno: se suman */
export function encimaDe(lista: Pieza[], juntos: boolean): number[][] {
  return lista.map((c, i) => (juntos ? [] : lista.flatMap((o, j) => (vaEncima(c, i, o, j) ? [j] : []))));
}

/**
 * Lo que `o` (encima) deja sonar de `c` (debajo) en el fotograma p: 1 fuera de `o`, 0 donde `o` suena
 * entero y, mientras `o` entra o sale, lo contrario de su fundido.
 */
export function deja(c: Pieza, o: Pieza, p: number): number {
  const fin = o.inicio + o.largo;
  if (p < o.inicio || p >= fin) return 1;
  const { fe: feo, fs: fso } = fundidosDe(o);
  const fe = Math.max(feo, BORDE_PISADA);
  const fs = Math.max(fso, BORDE_PISADA);
  let r = 0;
  const xe = (p - o.inicio) / fe;
  if (xe < 1) {
    // (un fundido cruzado: `c` acaba mientras `o` entra y se va con su propio fundido de salida)
    const sola = fundidosDe(c).fs > 0 && c.inicio + c.largo <= o.inicio + fe + 1;
    r = sola ? 1 : curva(o.ce, 1 - xe);
  }
  const xs = (fin - p) / fs;
  if (xs < 1) r = Math.max(r, curva(o.cs, 1 - xs));
  return r;
}

/** ¿Tapa `o` entero a lo que suena entre los fotogramas a y b? (para no calcular lo que no se oye) */
export function tapaEntre(o: Pieza, a: number, b: number): boolean {
  const { fe, fs } = fundidosDe(o);
  return a >= o.inicio + Math.max(fe, BORDE_PISADA) && b < o.inicio + o.largo - Math.max(fs, BORDE_PISADA);
}

/** Un trozo que se suma: su sonido (Int16 estéreo intercalado), desde dónde lo lee y sus bordes cortados */
export interface PiezaConSonido extends Pieza {
  datos: Int16Array | null | undefined;
  lectura: number;
  /** ¿Lleva el fundido corto de 5 ms al entrar o al salir? (un borde cortado, que no sigue en otro clip) */
  entra?: boolean;
  sale?: boolean;
}

/**
 * Suma a L y R un trozo, por gl y gr, con sus fundidos, sus bordes cortados y lo que le tapan los que van
 * encima. `borde`: lo que dura el fundido corto de un borde cortado. L[0] es el fotograma `desde` de la canción.
 */
export function sumarPieza(L: Float32Array, R: Float32Array, c: PiezaConSonido, encima: Pieza[], gl: number, gr: number, borde: number, desde = 0) {
  const d = c.datos;
  if (!d) return;
  const total = d.length >> 1;
  const n = L.length + desde;
  const { fe, fs } = fundidosDe(c);
  const entra = !!c.entra && fe === 0;
  const sale = !!c.sale && fs === 0;
  const hasta = Math.min(c.largo, total - c.lectura, n - c.inicio);
  const kl = gl / 32768;
  const kr = gr / 32768;
  for (let q = Math.max(0, desde - c.inicio); q < hasta; q++) {
    const p = c.inicio + q;
    let e = 1;
    if (entra && q < borde) e = (q + 1) / (borde + 1);
    if (sale && c.largo - q <= borde) e = Math.min(e, (c.largo - q) / (borde + 1));
    if (fe || fs) e *= propia(c, p);
    for (let j = 0; j < encima.length && e > 0; j++) e *= deja(c, encima[j], p);
    if (e <= 0) continue;
    const a = (c.lectura + q) * 2;
    L[p - desde] += d[a] * kl * e;
    R[p - desde] += d[a + 1] * kr * e;
  }
}

/**
 * Un fundido cruzado entre dos trozos seguidos (o que ya se pisan) de una misma fila, de unos `largo`
 * fotogramas: cada uno se alarga hacia el otro lo que haga falta (sacando sonido que tenía escondido, hasta
 * donde haya) y los dos se cruzan con igual potencia. Devuelve los dos nuevos o un motivo.
 */
export function cruzar<T extends Pieza & { lectura: number; total: number }>(a: T, b: T, largo: number): [T, T] | string {
  if (b.inicio < a.inicio) return cruzar(b, a, largo);
  const ya = a.inicio + a.largo - b.inicio;
  if (ya < -Math.round(FRECUENCIA * 0.05)) return "Para cruzarlos, tienen que estar seguidos (o pisarse).";
  if (b.inicio + b.largo <= a.inicio + a.largo) return "Uno está dentro del otro: no hay un borde donde cruzarlos.";
  const quiero = Math.max(BORDE_PISADA, Math.round(largo));
  const falta = Math.max(0, quiero - ya);
  // (mitad y mitad; si a uno no le queda sonido escondido, el otro pone el resto)
  const libreA = Math.max(0, a.total - a.lectura - a.largo);
  const libreB = Math.max(0, Math.min(b.lectura, b.inicio));
  let ea = Math.min(libreA, Math.ceil(falta / 2));
  const eb = Math.min(libreB, falta - ea);
  ea = Math.min(libreA, falta - eb);
  const solape = ya + ea + eb;
  if (solape < BORDE_PISADA) return "No queda sonido escondido en sus bordes para cruzarlos: recorta un poco uno de los dos y vuelve a probar.";
  const na: T = { ...a, largo: a.largo + ea, fs: solape, cs: "potencia" };
  const nb: T = { ...b, inicio: b.inicio - eb, lectura: b.lectura - eb, largo: b.largo + eb, fe: solape, ce: "potencia" };
  return [na, nb];
}

/** Sin fundidos (lo que queda de un clip al quitárselos) */
export function sinFundidos<T extends Fundidos>(c: T, lado: "fe" | "fs" | "los dos" = "los dos"): T {
  const r = { ...c };
  if (lado !== "fs") {
    delete r.fe;
    delete r.ce;
  }
  if (lado !== "fe") {
    delete r.fs;
    delete r.cs;
  }
  return r;
}
