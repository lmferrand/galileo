// Fundidos y lo que suena donde dos trozos se pisan: el mismo cálculo al escuchar (public/mezclador.worklet.js,
// copiado allí en JS) y al exportar (lib/pistas/exportar).
//
// - Cada clip o toma puede entrar (fe) y salir (fs) con un fundido, lineal o de igual potencia.
// - Donde dos trozos de una misma fila se pisan, suena el de encima: el que empieza después (a la par, el
//   que va detrás en la lista). Mientras el de encima entra con su fundido, el de debajo se va con el
//   contrario (un fundido cruzado); sin fundido, el de debajo se va en 5 ms para que no chasquee. Si el de
//   debajo ya acaba con su propio fundido mientras el de encima entra, se va solo con el suyo.
// - Con «suenan los dos» (Cancion.juntos), nadie tapa a nadie: se suman, cada uno con sus fundidos.
// - Un clip con bucle (ClipPista.semilla) repite lo que se repite hasta su largo. En cada unión de una vuelta con
//   la siguiente, los últimos 5 ms de la vuelta se cruzan con el sonido de justo antes de lo que se repite (que
//   sigue sin costura en el principio de la vuelta nueva); si no hay sonido antes, la vuelta se apaga en 5 ms y
//   la siguiente entra en otros 5 ms. Los fundidos del clip son los de su principio y su final, no los de cada vuelta.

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

// ---- Bucle: un clip que repite lo que se repite (su semilla) ----

/** Lo que dura la unión entre dos vueltas de un bucle (5 ms), al escuchar, al unir y al exportar */
export const UNION_BUCLE = BORDE_PISADA;

/** Lo que hace falta para leer un clip (con bucle o sin él) */
export interface Lectura {
  inicio: number;
  lectura: number;
  largo: number;
  semilla?: number;
  desfase?: number;
}

/** Lo que dura lo que se repite (0: no tiene bucle) */
export const semillaDe = (c: Pick<Lectura, "semilla">) => (c.semilla && c.semilla > 0 ? Math.round(c.semilla) : 0);

/** Dónde lee de su sonido el fotograma q del clip (sin contar las uniones de un bucle) */
export function leeEn(c: Lectura, q: number): number {
  const S = semillaDe(c);
  return S ? c.lectura + (((((c.desfase ?? 0) + q) % S) + S) % S) : c.lectura + q;
}

/** El primer fotograma de su sonido que se oye y, si el sonido sigue sin costura después del último, el siguiente (NaN si acaba en una unión de su bucle) */
export const primeroQueLee = (c: Lectura) => leeEn(c, 0);
export function siguienteAlFinal(c: Lectura): number {
  const S = semillaDe(c);
  if (!S) return c.lectura + c.largo;
  const r = ((c.desfase ?? 0) + c.largo) % S;
  return r === 0 ? NaN : c.lectura + r;
}

/** Lo que suena en un fotograma de un bucle: dónde lee (a) y cuánto (wa) y, cerca de una unión, el sonido de justo antes de lo que se repite (b, wb; b < 0: nada) */
const LEIDO = { a: 0, wa: 1, b: -1, wb: 0 };
export function leerEnBucle(c: Lectura, q: number): typeof LEIDO {
  const S = semillaDe(c);
  const r = ((((c.desfase ?? 0) + q) % S) + S) % S;
  LEIDO.a = c.lectura + r;
  LEIDO.wa = 1;
  LEIDO.b = -1;
  LEIDO.wb = 0;
  const falta = S - r;
  if (falta <= UNION_BUCLE && q + falta < c.largo) {
    // (se acerca la unión con la vuelta siguiente)
    const x = (UNION_BUCLE - falta + 1) / (UNION_BUCLE + 1);
    if (c.lectura >= UNION_BUCLE) {
      LEIDO.b = c.lectura - falta;
      LEIDO.wa = Math.cos((x * Math.PI) / 2);
      LEIDO.wb = Math.sin((x * Math.PI) / 2);
    } else LEIDO.wa = falta / (UNION_BUCLE + 1);
  } else if (r < UNION_BUCLE && q > r && c.lectura < UNION_BUCLE) LEIDO.wa = (r + 1) / (UNION_BUCLE + 1);
  return LEIDO;
}

/** El clip, con su bucle en orden: el desfase dentro de lo que se repite y, si ya no da ni una vuelta, sin bucle (lee seguido) */
export function normalizarBucle<T extends Lectura>(c: T): T {
  const S = semillaDe(c);
  if (!S) {
    if (c.semilla === undefined && c.desfase === undefined) return c;
    const r = { ...c };
    delete r.semilla;
    delete r.desfase;
    return r;
  }
  const dz = ((Math.round(c.desfase ?? 0) % S) + S) % S;
  if (dz + c.largo <= S) {
    const r = { ...c, lectura: c.lectura + dz };
    delete r.semilla;
    delete r.desfase;
    return r;
  }
  const r: T = { ...c, semilla: S, desfase: dz };
  if (!dz) delete r.desfase;
  return r;
}

/** El clip empezando `k` fotogramas después (k < 0: antes), leyendo lo que toca (con bucle, sigue en su vuelta) */
export function desdeDentro<T extends Lectura>(c: T, k: number): T {
  if (!k) return c;
  const S = semillaDe(c);
  if (S) return normalizarBucle({ ...c, inicio: c.inicio + k, largo: c.largo - k, desfase: (c.desfase ?? 0) + k });
  return { ...c, inicio: c.inicio + k, lectura: c.lectura + k, largo: c.largo - k };
}

/** Cada vuelta de un clip (con bucle; sin él, una sola): dónde empieza en la canción, desde dónde lee y cuánto dura */
export function vueltasDe(c: Lectura, max = 4000): { inicio: number; lectura: number; largo: number }[] {
  const S = semillaDe(c);
  if (!S) return [{ inicio: c.inicio, lectura: c.lectura, largo: c.largo }];
  const r: { inicio: number; lectura: number; largo: number }[] = [];
  for (let q = 0; q < c.largo && r.length < max;) {
    const k = leeEn(c, q) - c.lectura;
    const n = Math.min(S - k, c.largo - q);
    r.push({ inicio: c.inicio + q, lectura: c.lectura + k, largo: n });
    q += n;
  }
  return r;
}

/** Un trozo que se suma: su sonido (Int16 estéreo intercalado), desde dónde lo lee y sus bordes cortados */
export interface PiezaConSonido extends Pieza {
  datos: Int16Array | null | undefined;
  lectura: number;
  /** Con bucle (ClipPista.semilla y desfase) */
  semilla?: number;
  desfase?: number;
  /** ¿Lleva el fundido corto de 5 ms al entrar o al salir? (un borde cortado, que no sigue en otro clip) */
  entra?: boolean;
  sale?: boolean;
}

/**
 * Suma a L y R un trozo, por gl y gr, con sus fundidos, sus bordes cortados y lo que le tapan los que van
 * encima. `borde`: lo que dura el fundido corto de un borde cortado. L[0] es el fotograma `desde` de la canción.
 */
export function sumarPieza(
  L: Float32Array,
  R: Float32Array,
  c: PiezaConSonido,
  encima: Pieza[],
  gl: number,
  gr: number,
  borde: number,
  desde = 0,
  /** La automatización de volumen de su fila (lib/pistas/automatizacion): por cuánto suena en cada fotograma */
  auto: { en(p: number): number } | null = null,
) {
  const d = c.datos;
  if (!d) return;
  const total = d.length >> 1;
  const n = L.length + desde;
  const { fe, fs } = fundidosDe(c);
  const entra = !!c.entra && fe === 0;
  const sale = !!c.sale && fs === 0;
  const S = semillaDe(c);
  const hasta = S ? Math.min(c.largo, n - c.inicio) : Math.min(c.largo, total - c.lectura, n - c.inicio);
  const kl = gl / 32768;
  const kr = gr / 32768;
  for (let q = Math.max(0, desde - c.inicio); q < hasta; q++) {
    const p = c.inicio + q;
    let e = 1;
    if (entra && q < borde) e = (q + 1) / (borde + 1);
    if (sale && c.largo - q <= borde) e = Math.min(e, (c.largo - q) / (borde + 1));
    if (fe || fs) e *= propia(c, p);
    for (let j = 0; j < encima.length && e > 0; j++) e *= deja(c, encima[j], p);
    if (auto) e *= auto.en(p);
    if (e <= 0) continue;
    if (S) {
      // (con bucle: la vuelta en que va y, cerca de una unión, el cruce con el sonido de antes de lo que se repite)
      const l = leerEnBucle(c, q);
      if (l.a >= total) continue;
      let vl = d[l.a * 2] * l.wa;
      let vr = d[l.a * 2 + 1] * l.wa;
      if (l.b >= 0) {
        vl += d[l.b * 2] * l.wb;
        vr += d[l.b * 2 + 1] * l.wb;
      }
      L[p - desde] += vl * kl * e;
      R[p - desde] += vr * kr * e;
      continue;
    }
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
export function cruzar<T extends Pieza & Lectura & { total: number }>(a: T, b: T, largo: number): [T, T] | string {
  if (b.inicio < a.inicio) return cruzar(b, a, largo);
  const ya = a.inicio + a.largo - b.inicio;
  if (ya < -Math.round(FRECUENCIA * 0.05)) return "Para cruzarlos, tienen que estar seguidos (o pisarse).";
  if (b.inicio + b.largo <= a.inicio + a.largo) return "Uno está dentro del otro: no hay un borde donde cruzarlos.";
  const quiero = Math.max(BORDE_PISADA, Math.round(largo));
  const falta = Math.max(0, quiero - ya);
  // (mitad y mitad; si a uno no le queda sonido escondido, el otro pone el resto)
  // (con bucle, sigue dando vueltas: no se le acaba el sonido)
  const libreA = semillaDe(a) ? Infinity : Math.max(0, a.total - a.lectura - a.largo);
  const libreB = Math.max(0, semillaDe(b) ? b.inicio : Math.min(b.lectura, b.inicio));
  let ea = Math.min(libreA, Math.ceil(falta / 2));
  const eb = Math.min(libreB, falta - ea);
  ea = Math.min(libreA, falta - eb);
  const solape = ya + ea + eb;
  if (solape < BORDE_PISADA) return "No queda sonido escondido en sus bordes para cruzarlos: recorta un poco uno de los dos y vuelve a probar.";
  const na: T = { ...a, largo: a.largo + ea, fs: solape, cs: "potencia" };
  const nb: T = { ...desdeDentro(b, -eb), fe: solape, ce: "potencia" };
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
