// Corregir lo tocado en el piano (components/EditorTeclas): las notas de una toma como barras que se
// borran, se mueven, se alargan, cambian de fuerza o se acercan al compás. Aquí, las cuentas (sin
// pantalla): todo en fotogramas del archivo de la toma, como las guarda lib/piano/notas.

import { FOTOGRAMAS, type NotaPiano } from "./notas";

/** Una nota del editor: la de siempre con un número para reconocerla mientras se mueve */
export interface NotaEditable extends NotaPiano {
  id: number;
}

export const NOTA_MAS_GRAVE = 21;
export const NOTA_MAS_AGUDA = 108;
/** Lo menos que dura una nota (fotogramas): 20 ms */
export const DURA_MINIMO = Math.round(FOTOGRAMAS * 0.02);

const entre = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export const conNumeros = (l: readonly NotaPiano[]): NotaEditable[] => l.map((n, i) => ({ ...n, id: i }));
export const sinNumeros = (l: readonly NotaEditable[]): NotaPiano[] =>
  [...l].sort((a, b) => a.ini - b.ini || a.midi - b.midi).map(({ ini, fin, midi, fuerza }) => ({ ini, fin, midi, fuerza }));

/** La línea de la cuadrícula más cercana a `f` (`rejilla`, ordenada); sin cuadrícula, `f` */
export function masCerca(rejilla: readonly number[], f: number): number {
  if (!rejilla.length) return f;
  let lo = 0;
  let hi = rejilla.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (rejilla[m] <= f) lo = m;
    else hi = m;
  }
  return Math.abs(rejilla[lo] - f) <= Math.abs(rejilla[hi] - f) ? rejilla[lo] : rejilla[hi];
}

/** Lo que hay entre dos líneas de la cuadrícula cerca de `f` (para mover con las flechas); sin cuadrícula, 50 ms */
export function pasoDeRejilla(rejilla: readonly number[], f: number): number {
  if (rejilla.length < 2) return Math.round(FOTOGRAMAS * 0.05);
  const c = masCerca(rejilla, f);
  const i = rejilla.indexOf(c);
  const otro = rejilla[i + 1] ?? rejilla[i - 1];
  return Math.max(1, Math.abs(otro - c));
}

/** Dentro de lo que se oye de la toma: una nota no puede empezar antes de su principio ni después de su final */
export interface Margen {
  desde: number;
  hasta: number;
}

/**
 * Mueve las notas `ids` `df` fotogramas y `dm` semitonos (todas juntas: lo que se mueve una, las demás).
 * Ninguna se sale de las teclas del piano ni de lo que se oye de la toma.
 */
export function moverNotas(l: readonly NotaEditable[], ids: ReadonlySet<number>, df: number, dm: number, margen: Margen): NotaEditable[] {
  const elegidas = l.filter((n) => ids.has(n.id));
  if (!elegidas.length) return [...l];
  // (todas a la vez: si una ya no cabe, se mueven todas lo que quepa)
  const minIni = Math.min(...elegidas.map((n) => n.ini));
  const maxIni = Math.max(...elegidas.map((n) => n.ini));
  const minM = Math.min(...elegidas.map((n) => n.midi));
  const maxM = Math.max(...elegidas.map((n) => n.midi));
  // (una que ya empezaba antes de lo que se oye no se mueve más allá, pero tampoco se la empuja dentro)
  const f = entre(Math.round(df), Math.min(0, margen.desde - minIni), Math.max(0, margen.hasta - 1 - maxIni));
  const m = entre(Math.round(dm), NOTA_MAS_GRAVE - minM, NOTA_MAS_AGUDA - maxM);
  return l.map((n) => (ids.has(n.id) ? { ...n, ini: n.ini + f, fin: n.fin + f, midi: n.midi + m } : n));
}

/** Alarga (o acorta) el final de las notas `ids` `df` fotogramas (ninguna se queda en menos de 20 ms) */
export function estirarNotas(l: readonly NotaEditable[], ids: ReadonlySet<number>, df: number): NotaEditable[] {
  return l.map((n) => (ids.has(n.id) ? { ...n, fin: Math.max(n.ini + DURA_MINIMO, Math.round(n.fin + df)) } : n));
}

/** Les pone esa fuerza (1–127) o les suma `cambio` (cada una desde la suya) */
export function fuerzaDe(l: readonly NotaEditable[], ids: ReadonlySet<number>, f: { valor?: number; cambio?: number }): NotaEditable[] {
  return l.map((n) => (ids.has(n.id) ? { ...n, fuerza: entre(Math.round(f.valor ?? n.fuerza + (f.cambio ?? 0)), 1, 127) } : n));
}

export const borrarNotas = (l: readonly NotaEditable[], ids: ReadonlySet<number>): NotaEditable[] => l.filter((n) => !ids.has(n.id));

/** Una nota nueva (con el primer número libre) */
export function anadirNota(l: readonly NotaEditable[], n: NotaPiano): { lista: NotaEditable[]; id: number } {
  const id = l.reduce((m, x) => Math.max(m, x.id), -1) + 1;
  return { lista: [...l, { ...n, midi: entre(Math.round(n.midi), NOTA_MAS_GRAVE, NOTA_MAS_AGUDA), fuerza: entre(Math.round(n.fuerza), 1, 127), id }], id };
}

/**
 * Acerca al compás: el principio de cada nota va hacia la línea de la cuadrícula más cercana, del todo
 * (`cuanto` = 1) o solo un poco (0,5: la mitad del camino), y la nota dura lo mismo. Así se arregla lo
 * que se fue de tiempo sin dejarlo como una máquina. Las que ya están a menos de 3 ms no se tocan.
 */
export function alCompas(l: readonly NotaEditable[], ids: ReadonlySet<number> | null, rejilla: readonly number[], cuanto: number, margen: Margen): NotaEditable[] {
  if (!rejilla.length || cuanto <= 0) return [...l];
  const casi = FOTOGRAMAS * 0.003;
  return l.map((n) => {
    if ((ids && !ids.has(n.id)) || n.ini < margen.desde || n.ini >= margen.hasta) return n;
    const d = masCerca(rejilla, n.ini) - n.ini;
    if (Math.abs(d) < casi) return n;
    const ini = entre(Math.round(n.ini + d * entre(cuanto, 0, 1)), margen.desde, margen.hasta - 1);
    return { ...n, ini, fin: n.fin + (ini - n.ini) };
  });
}

/** Si dos listas son la misma (para no rehacer el sonido por nada) */
export function mismas(a: readonly NotaEditable[], b: readonly NotaEditable[]): boolean {
  if (a.length !== b.length) return false;
  const k = (n: NotaPiano) => `${n.ini}:${n.fin}:${n.midi}:${n.fuerza}`;
  const x = a.map(k).sort();
  const y = b.map(k).sort();
  return x.every((v, i) => v === y[i]);
}
