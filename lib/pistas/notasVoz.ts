// Las notas de una toma de voz, para el afinador de la vista de pistas (como los editores de tono de los
// estudios): la voz se parte en notas (lo que cantas seguido en una misma altura), cada nota se puede
// subir o bajar arrastrándola, poco a poco (en céntimos) o de semitono en semitono, y la «Corrección»
// lleva cada nota al centro de la nota buena de la tonalidad. Cada nota tiene además su forma (enderezar
// la entrada y la salida, más o menos vibrato) y el paso de una nota a otra puede ir de golpe o deslizando
// («Suavidad»). Se vuelve a pegar con el mismo PSOLA que «Afinar la voz» (lib/pistas/afinarVoz): tu voz tal
// cual, solo que en otra nota.

import { marcasDeVoz, notaCercana, pegarVoz, PASO_ANALISIS, respirar, type Analisis, type Tonalidad } from "./afinarVoz";
import type { NotaMovida } from "./tipos";

/** Una nota cantada: de qué punto a qué punto (cada punto, 10 ms) y su altura (MIDI con decimales) */
export interface NotaVoz {
  ini: number;
  fin: number;
  centro: number;
}

/** Lo que dura un punto del análisis (s) */
export const SEG_PUNTO = 0.01;
/** Una nota dura al menos esto (puntos): lo más corto se queda como está */
const MIN_NOTA = 6;
/** Cuánto (semitonos) y cuánto rato (puntos) tiene que cambiar la altura para que sea otra nota */
const SALTO = 0.75;
const SALTO_PUNTOS = 5;

/** La altura de cada punto en notas MIDI (NaN donde no hay nota) */
export function alturas(f0: Float32Array, la4 = 440): Float32Array {
  const m = new Float32Array(f0.length);
  for (let k = 0; k < f0.length; k++) m[k] = f0[k] > 0 ? 69 + 12 * Math.log2(f0[k] / la4) : NaN;
  return m;
}

function mediana(v: number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const h = o.length >> 1;
  return o.length % 2 ? o[h] : (o[h - 1] + o[h]) / 2;
}

/** Parte la voz en notas: cada tramo con nota, y dentro, donde la altura se queda en otro semitono un rato */
export function notasDeVoz({ f0 }: Analisis, la4 = 440): NotaVoz[] {
  const m = alturas(f0, la4);
  // (suavizada con la mediana de 5 puntos: un punto suelto no parte la nota)
  const s = new Float32Array(m.length).fill(NaN);
  for (let k = 0; k < m.length; k++) {
    if (Number.isNaN(m[k])) continue;
    const v: number[] = [];
    for (let j = Math.max(0, k - 2); j <= Math.min(m.length - 1, k + 2); j++) if (!Number.isNaN(m[j])) v.push(m[j]);
    s[k] = mediana(v);
  }
  const notas: NotaVoz[] = [];
  const cerrar = (ini: number, fin: number) => {
    if (fin - ini < MIN_NOTA) return;
    const v: number[] = [];
    for (let k = ini; k < fin; k++) if (!Number.isNaN(m[k])) v.push(m[k]);
    if (v.length) notas.push({ ini, fin, centro: mediana(v) });
  };
  let k = 0;
  while (k < s.length) {
    if (Number.isNaN(s[k])) {
      k++;
      continue;
    }
    // Un tramo con nota: se parte donde la altura se va a otro semitono y se queda allí
    let ini = k;
    let ref = Math.round(s[k]);
    let fuera = 0;
    let j = k;
    while (j < s.length && !Number.isNaN(s[j])) {
      if (Math.abs(s[j] - ref) > SALTO) {
        fuera++;
        if (fuera >= SALTO_PUNTOS) {
          const corte = j - fuera + 1;
          cerrar(ini, corte);
          ini = corte;
          ref = Math.round(s[j]);
          fuera = 0;
        }
      } else fuera = 0;
      j++;
    }
    cerrar(ini, j);
    k = j;
  }
  return notas;
}

/**
 * La forma de una nota (las asas de cada nota en los editores de tono): `e`, cuánto se endereza la voz al
 * entrar en la nota (0: como la cantaste; 1: recta desde el principio); `s`, lo mismo al salir; `v`, el
 * vibrato (0: recta; 1: como lo cantaste; 2: el doble).
 */
export interface FormaNota {
  e: number;
  s: number;
  v: number;
}
export const FORMA_IGUAL: FormaNota = { e: 0, s: 0, v: 1 };
/** Si la nota se queda con la forma con la que la cantaste */
export const formaIgual = (f: FormaNota | null | undefined) => !f || (Math.abs(f.e) < 0.005 && Math.abs(f.s) < 0.005 && Math.abs(f.v - 1) < 0.005);
/** Lo que se puede hacer además de mover notas: la forma de cada una y la suavidad del paso de una a otra (0 a 1) */
export interface ExtraNotas {
  formas?: (FormaNota | null)[];
  suavidad?: number;
  /** El La4 (Hz) con que se analizó la voz */
  la4?: number;
}

const limitar = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/**
 * La altura a la que va cada nota (MIDI con decimales): la que le has dado arrastrándola o, si no, la
 * cantada llevada `correccion` (0 a 1) hacia el centro de su nota buena de la tonalidad.
 */
export function metasDeNotas(notas: NotaVoz[], destinos: (number | null)[], correccion: number, tonalidad: Tonalidad): number[] {
  const c = limitar(correccion, 0, 1);
  return notas.map((n, i) => {
    const d = destinos[i];
    return d !== null && d !== undefined && Number.isFinite(d) ? d : n.centro + c * (notaCercana(n.centro, tonalidad) - n.centro);
  });
}

/** Media de `v` en cada punto con los de `radio` puntos a cada lado (solo los puntos con valor, `vale`) */
function media(v: Float32Array, radio: number, vale: (k: number) => boolean, desde = 0, hasta = v.length): Float32Array {
  const r = new Float32Array(v.length).fill(NaN);
  for (let k = desde; k < hasta; k++) {
    if (!vale(k)) continue;
    let t = 0;
    let c = 0;
    for (let j = Math.max(desde, k - radio); j <= Math.min(hasta - 1, k + radio); j++)
      if (vale(j)) {
        t += v[j];
        c++;
      }
    r[k] = c ? t / c : NaN;
  }
  return r;
}

/**
 * Cuántos semitonos se sube o baja la voz en cada punto (10 ms). `m`: la altura que cantaste en cada punto
 * (MIDI, NaN sin nota); `metas`: la altura a la que va cada nota. Cada nota se mueve entera (y lo de su
 * alrededor sin nota, para que la entrada y la salida vayan con ella); con `suavidad` (0 a 1) el paso de
 * una nota a otra se hace deslizando (de 30 ms a 190 ms) y no de golpe; y la forma de cada nota endereza
 * su entrada y su salida y cambia su vibrato (lo rápido alrededor de su línea lenta), sin tocar su centro.
 */
export function subidas(m: Float32Array, notas: NotaVoz[], metas: number[], formas: (FormaNota | null)[] = [], suavidad = 0): Float32Array {
  const n = m.length;
  // a) El escalón: cada nota, lo que sube
  const sube = new Float32Array(n);
  const tiene = new Uint8Array(n);
  notas.forEach((nota, i) => {
    const x = limitar((metas[i] ?? nota.centro) - nota.centro, -12, 12);
    for (let k = nota.ini; k < nota.fin && k < n; k++) {
      sube[k] = x;
      tiene[k] = 1;
    }
    // (lo de alrededor de la nota sin nota propia: lo mismo)
    for (let k = nota.ini - 1; k >= Math.max(0, nota.ini - 4) && !notas.some((o) => k >= o.ini && k < o.fin); k--) {
      sube[k] = x;
      tiene[k] = 1;
    }
    for (let k = nota.fin; k < Math.min(n, nota.fin + 4) && !notas.some((o) => k >= o.ini && k < o.fin); k++) {
      sube[k] = x;
      tiene[k] = 1;
    }
  });
  // b) Suavidad: de una nota a la de al lado, deslizando (solo entre puntos con nota: el silencio no tira)
  const radio = Math.round(limitar(suavidad, 0, 1) * 9);
  const deslizado = radio ? media(sube, radio, (k) => tiene[k] === 1) : sube;
  // y siempre, una media de 3 puntos (30 ms) para que no haya saltos
  const r = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let t = 0;
    let c = 0;
    for (let j = Math.max(0, k - 1); j <= Math.min(n - 1, k + 1); j++) {
      t += tiene[j] ? deslizado[j] : 0;
      c++;
    }
    r[k] = t / c;
  }
  // c) La forma de cada nota: su línea lenta (media de ±10 puntos, 210 ms) y lo rápido alrededor (el vibrato)
  notas.forEach((nota, i) => {
    const f = formas[i];
    if (formaIgual(f)) return;
    const { e, s, v } = { e: limitar(f!.e, 0, 1), s: limitar(f!.s, 0, 1), v: limitar(f!.v, 0, 2) };
    const c = nota.centro;
    const fin = Math.min(n, nota.fin);
    // (los puntos que se van más de 3 semitonos son la escucha que se equivoca de octava: no se tocan)
    const vale = (k: number) => !Number.isNaN(m[k]) && Math.abs(m[k] - c) <= 3;
    const lenta = media(m, 10, vale, nota.ini, fin);
    // (en cada borde, la primera mitad del todo y la otra mitad volviendo poco a poco a como la cantaste)
    const largo = fin - nota.ini;
    const borde = limitar(Math.round(largo * 0.35), 4, 18);
    const medio = borde / 2;
    const peso = (d: number) => (d < medio ? 1 : d < borde ? 0.5 * (1 + Math.cos((Math.PI * (d - medio)) / medio)) : 0);
    for (let k = nota.ini; k < fin; k++) {
      if (!vale(k) || Number.isNaN(lenta[k])) continue;
      const wIn = peso(k - nota.ini);
      const wOut = peso(fin - 1 - k);
      const deriva = 1 - Math.min(1, e * wIn + s * wOut);
      const nueva = c + deriva * (lenta[k] - c + v * (m[k] - lenta[k]));
      r[k] += nueva - m[k];
    }
  });
  for (let k = 0; k < n; k++) r[k] = limitar(r[k], -12, 12);
  return r;
}

/**
 * Cuánto se sube o baja la voz cada 10 ms (veces: 1 = igual). `destinos[i]`: la altura a la que llevas la
 * nota i arrastrándola, o null; `correccion` (0 a 1): cuánto se lleva cada nota sin mover al centro de la
 * nota buena de la tonalidad; `extra`: la forma de cada nota y la suavidad entre notas.
 */
export function vecesDeNotas(analisis: Analisis, notas: NotaVoz[], destinos: (number | null)[], correccion: number, tonalidad: Tonalidad, extra: ExtraNotas = {}): Float32Array {
  const n = analisis.f0.length;
  const metas = metasDeNotas(notas, destinos, correccion, tonalidad);
  // (la altura de cada punto solo hace falta para la forma de las notas)
  const m = extra.formas?.some((f) => !formaIgual(f)) ? alturas(analisis.f0, extra.la4) : new Float32Array(n).fill(NaN);
  const s = subidas(m, notas, metas, extra.formas, extra.suavidad);
  const veces = new Float32Array(n);
  for (let k = 0; k < n; k++) veces[k] = Math.pow(2, s[k] / 12);
  return veces;
}

/** Si hay algo que cambiar (alguna nota movida o con otra forma, o corrección) */
export const hayCambios = (destinos: (number | null)[], correccion: number, formas: (FormaNota | null)[] = []) =>
  correccion > 0.001 || destinos.some((d) => d !== null) || formas.some((f) => !formaIgual(f));

/** La toma con las notas cambiadas (mismo largo, las dos orejas). `progreso`: de 0 a 1 */
export async function cambiarNotas(
  datos: Int16Array,
  analisis: Analisis,
  notas: NotaVoz[],
  destinos: (number | null)[],
  correccion: number,
  tonalidad: Tonalidad,
  extra: ExtraNotas = {},
  progreso?: (p: number) => void,
): Promise<Int16Array> {
  const n = datos.length >> 1;
  const veces = vecesDeNotas(analisis, notas, destinos, correccion, tonalidad, extra);
  const marcas = marcasDeVoz(datos, analisis.f0);
  progreso?.(0.2);
  await respirar();
  return pegarVoz(datos, analisis.f0, marcas, n, (t) => t, veces, progreso, 0.2);
}

/** La tonalidad de una escala del afinador: «sola» (la que se oye, `sola`), «cromatica» o «tónica:modo» */
export function tonalidadDeEscala(escala: string, sola: Tonalidad): Tonalidad {
  if (escala === "sola") return sola;
  if (escala === "cromatica") return { tonica: 0, modo: "cromatica" };
  const [t, m] = escala.split(":");
  const tonica = Number(t);
  return Number.isFinite(tonica) && (m === "mayor" || m === "menor") ? { tonica: ((tonica % 12) + 12) % 12, modo: m } : sola;
}

/**
 * Las notas movidas guardadas (centro en puntos desde el principio del archivo), en las notas de esta voz:
 * cada nota coge la movida cuyo centro cae dentro de ella (la más cercana a su centro). `desde`: el
 * fotograma del archivo en que empieza la voz analizada.
 */
function movidasDeNotas(notas: NotaVoz[], movidas: NotaMovida[], desde: number): (NotaMovida | null)[] {
  const p0 = desde / PASO_ANALISIS;
  return notas.map((n) => {
    const c = p0 + (n.ini + n.fin) / 2;
    let mejor: NotaMovida | null = null;
    for (const m of movidas) if (m.t >= p0 + n.ini && m.t < p0 + n.fin && (!mejor || Math.abs(m.t - c) < Math.abs(mejor.t - c))) mejor = m;
    return mejor;
  });
}
export function destinosDeMovidas(notas: NotaVoz[], movidas: NotaMovida[], desde: number): (number | null)[] {
  return movidasDeNotas(notas, movidas, desde).map((m) => (m && typeof m.a === "number" && Number.isFinite(m.a) ? m.a : null));
}
/** Lo mismo, con la forma de cada nota (null: como la cantaste) */
export function formasDeMovidas(notas: NotaVoz[], movidas: NotaMovida[], desde: number): (FormaNota | null)[] {
  const num = (x: unknown, defecto: number) => (typeof x === "number" && Number.isFinite(x) ? x : defecto);
  return movidasDeNotas(notas, movidas, desde).map((m) => {
    if (!m) return null;
    const f = { e: limitar(num(m.e, 0), 0, 1), s: limitar(num(m.s, 0), 0, 1), v: limitar(num(m.v, 1), 0, 2) };
    return formaIgual(f) ? null : f;
  });
}

/** Al revés: las notas movidas (o con otra forma) de esta voz, para guardarlas (centro en puntos desde el principio del archivo) */
export function movidasDeDestinos(notas: NotaVoz[], destinos: (number | null)[], desde: number, formas: (FormaNota | null)[] = []): NotaMovida[] {
  const p0 = desde / PASO_ANALISIS;
  const r: NotaMovida[] = [];
  const cien = (x: number) => Math.round(x * 100) / 100;
  notas.forEach((n, i) => {
    const d = destinos[i];
    const f = formas[i];
    const conAltura = d !== null && d !== undefined && Number.isFinite(d);
    if (!conAltura && formaIgual(f)) return;
    const mov: NotaMovida = { t: cien(p0 + (n.ini + n.fin) / 2) };
    if (conAltura) mov.a = Math.round(d * 1000) / 1000;
    if (!formaIgual(f)) {
      if (f!.e > 0.005) mov.e = cien(f!.e);
      if (f!.s > 0.005) mov.s = cien(f!.s);
      if (Math.abs(f!.v - 1) > 0.005) mov.v = cien(f!.v);
    }
    r.push(mov);
  });
  return r;
}
