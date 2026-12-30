// La rejilla de las partituras: en cuántas partes se cuenta cada tiempo y a cuáles van las notas. Un tiempo
// normal se parte en cuatro (semicorcheas); uno de tresillo, en tres. Para que quepan los dos, todo se cuenta en
// doceavos de tiempo: una semicorchea son 3 y una corchea de tresillo, 4.
//
// Qué tiempos van en tresillo se decide oyendo dónde empiezan las notas, y mirando los tiempos de alrededor: un
// blues o un shuffle lo es seguido, y en lo demás un tresillo suelto solo se escribe si se oye muy claro.

import type { NotaEscrita } from "./partitura";

/** Las partes en que se cuenta cada golpe (negra) */
export const DIVISIONES = 12;
/** Las de una semicorchea */
export const SEMI = 3;
/** Las de una corchea de tresillo */
export const TERCIO = 4;

/** En qué golpe cae un segundo (con decimales: 2,5 = a mitad entre el golpe 2 y el 3) */
export function golpeDe(golpes: number[], s: number): number {
  const n = golpes.length;
  if (n < 2) return 0;
  if (s <= golpes[0]) return (s - golpes[0]) / (golpes[1] - golpes[0]);
  if (s >= golpes[n - 1]) return n - 1 + (s - golpes[n - 1]) / (golpes[n - 1] - golpes[n - 2]);
  let a = 0;
  let b = n - 1;
  while (b - a > 1) {
    const c = (a + b) >> 1;
    if (golpes[c] <= s) a = c;
    else b = c;
  }
  return a + (s - golpes[a]) / (golpes[a + 1] - golpes[a]);
}

/** El segundo en que cae un golpe (con decimales) */
export function segundoDe(golpes: number[], g: number): number {
  const n = golpes.length;
  if (n < 2) return 0;
  if (g <= 0) return golpes[0] + g * (golpes[1] - golpes[0]);
  if (g >= n - 1) return golpes[n - 1] + (g - (n - 1)) * (golpes[n - 1] - golpes[n - 2]);
  const a = Math.floor(g);
  return golpes[a] + (g - a) * (golpes[a + 1] - golpes[a]);
}

/** Dice si un tiempo (el golpe número tal) va en tresillo */
export type EnTres = (golpe: number) => boolean;
export const SIN_TRESILLOS: EnTres = () => false;

const resto = (q: number) => ((q % DIVISIONES) + DIVISIONES) % DIVISIONES;
/** El golpe en que cae una parte */
export const tiempoDe = (q: number) => Math.floor(q / DIVISIONES);
/** Un sitio que solo existe en los tresillos (a un tercio o a dos) */
export const esTercio = (q: number) => resto(q) % SEMI !== 0;
/** Un sitio que solo existe en los tiempos normales (a un cuarto, a la mitad o a tres cuartos) */
const esCuarto = (q: number) => resto(q) % TERCIO !== 0;

// ——— Reconocer los tresillos ———

/** Lo que se adelanta o se atrasa quien toca (s), sin dejar de ir a tiempo */
export const PULSO_FIRME = 0.02;
/** Quien canta va más suelto */
export const PULSO_SUELTO = 0.035;
/** De cada diez notas, las que caen en cualquier sitio */
const SUELTAS = 0.1;
/** Cuánto se toca en cada sitio del tiempo (las dos rejillas, igual de cargadas en el golpe) */
const NORMAL = [
  { en: 0, w: 0.42 },
  { en: 0.25, w: 0.14 },
  { en: 0.5, w: 0.3 },
  { en: 0.75, w: 0.14 },
  { en: 1, w: 0.42 },
];
const TRESILLO = [
  { en: 0, w: 0.42 },
  { en: 1 / 3, w: 0.24 },
  { en: 2 / 3, w: 0.34 },
  { en: 1, w: 0.42 },
];
/** Lo que cuesta pasar de una rejilla a la otra: un tresillo suelto tiene que oírse muy claro */
const CAMBIAR = 3;
/** Lo más que cuenta un solo tiempo, por claro que sea */
const TOPE = 8;
/** Un tramo es de tresillos si, de las notas que no van en el golpe, tantas caen en los tercios (a menos de tantas veces lo que se aparta quien toca) */
const ENCAJA = { cuantas: 0.7, cerca: 2 };

/** Lo que pueden llegar tarde (o pronto) todas las notas respecto al pulso, según quién las oiga (s) */
const RETRASOS = Array.from({ length: 14 }, (_, i) => (i - 4) * 0.01);
/** Lo normal es que lleguen a tiempo: cuanto más, más claro tiene que estar */
const RETRASO_NORMAL = 0.04;

export interface Rejilla {
  enTres: EnTres;
  /** Lo que llegan tarde las notas (s; negativo: pronto) */
  tarde: number;
}
/** Dónde cae un segundo de la canción, en partes con decimales */
export const partesDe = (golpes: number[], s: number) => golpeDe(golpes, s) * DIVISIONES;
/**
 * El sitio de la rejilla más cercano a un segundo de la canción. En los tiempos normales, tal como suena; en los
 * de tresillo, donde un tercio y un cuarto están muy cerca, descontando el retraso.
 */
export function cuadrar(r: Rejilla, golpes: number[], s: number): number {
  const g = golpeDe(golpes, s - r.tarde);
  const t = Math.floor(g);
  if (!r.enTres(t)) {
    const q = Math.round(golpeDe(golpes, s) * (DIVISIONES / SEMI)) * SEMI;
    if (!resto(q) || !r.enTres(tiempoDe(q))) return q;
  }
  const paso = r.enTres(t) ? TERCIO : SEMI;
  return t * DIVISIONES + Math.round(((g - t) * DIVISIONES) / paso) * paso;
}
/** Lo que mide un paso de la rejilla en ese sitio */
export const pasoEn = (r: Rejilla, q: number) => (r.enTres(tiempoDe(q)) ? TERCIO : SEMI);

/**
 * Qué tiempos van en tresillo y cuánto llegan tarde las notas. `ataques`: el segundo en que empieza cada nota o
 * cada acorde; `golpes`: los de la canción (s).
 */
export function oirRejilla(ataques: number[], golpes: number[], suelto = PULSO_FIRME): Rejilla {
  if (golpes.length < 2 || ataques.length < 3) return { enTres: SIN_TRESILLOS, tarde: 0 };
  let mejor: { v: number; tarde: number; si: Set<number> } | null = null;
  for (const tarde of RETRASOS) {
    const r = repartir(ataques, golpes, suelto, tarde);
    const v = r.v - (tarde / RETRASO_NORMAL) ** 2 / 2;
    if (!mejor || v > mejor.v) mejor = { v, tarde, si: r.si };
  }
  const { si, tarde } = mejor as { si: Set<number>; tarde: number };
  quitarDudosos(si, ataques, golpes, suelto, tarde);
  return { enTres: (t) => si.has(t), tarde };
}

/** Quita los tramos en que las notas no van bien ni en tres ni en cuatro (el pulso se ha movido, o se toca a su aire) */
function quitarDudosos(si: Set<number>, ataques: number[], golpes: number[], suelto: number, tarde: number) {
  const tramos: number[][] = [];
  for (const t of [...si].sort((a, b) => a - b)) {
    const u = tramos[tramos.length - 1];
    if (u && u[u.length - 1] === t - 1) u.push(t);
    else tramos.push([t]);
  }
  const de = new Map(tramos.flatMap((tramo, i) => tramo.map((t) => [t, i] as const)));
  const cuenta = tramos.map(() => ({ bien: 0, todas: 0 }));
  for (const s of ataques) {
    const g = golpeDe(golpes, s - tarde);
    const t = Math.floor(g);
    const i = de.get(t);
    if (i === undefined) continue;
    const x = g - t;
    const k = Math.max(0, Math.min(golpes.length - 2, t));
    const cerca = (ENCAJA.cerca * suelto) / Math.max(0.15, golpes[k + 1] - golpes[k]);
    // (las de alrededor del golpe, aunque vayan algo tarde, no dicen nada)
    if (Math.min(x, 1 - x) < 1 / 6) continue;
    cuenta[i].todas++;
    if (Math.min(Math.abs(x - 1 / 3), Math.abs(x - 2 / 3)) < cerca) cuenta[i].bien++;
  }
  tramos.forEach((tramo, i) => {
    if (cuenta[i].bien < ENCAJA.cuantas * cuenta[i].todas) for (const t of tramo) si.delete(t);
  });
}

/** Con ese retraso, el reparto de tiempos normales y en tresillo que mejor cuadra, y lo bien que cuadra */
function repartir(ataques: number[], golpes: number[], suelto: number, tarde: number): { v: number; si: Set<number> } {
  const dura = (t: number) => {
    const k = Math.max(0, Math.min(golpes.length - 2, t));
    return golpes[k + 1] - golpes[k];
  };
  // Lo bien que cuadra cada tiempo como normal, y cuánto mejor (o peor) como tresillo
  const tiempos = new Map<number, { normal: number; tres: number }>();
  let de = Infinity;
  let a = -Infinity;
  for (const seg of ataques) {
    const g = golpeDe(golpes, seg - tarde);
    const t = Math.floor(g);
    const x = g - t;
    const s = suelto / Math.max(0.15, dura(t));
    const caben = (r: typeof NORMAL) => Math.log(SUELTAS + (1 - SUELTAS) * r.reduce((m, { en, w }) => m + (w * Math.exp(-(((x - en) / s) ** 2) / 2)) / (s * 2.507), 0));
    const suyo = tiempos.get(t) ?? { normal: 0, tres: 0 };
    suyo.normal += caben(NORMAL);
    suyo.tres += caben(TRESILLO);
    tiempos.set(t, suyo);
    de = Math.min(de, t);
    a = Math.max(a, t);
  }
  // (cambiando de rejilla lo menos posible)
  const viene: [boolean, boolean][] = [];
  let normal = 0;
  let tres = -CAMBIAR;
  for (let t = de; t <= a; t++) {
    const v = tiempos.get(t) ?? { normal: 0, tres: 0 };
    viene.push([tres - CAMBIAR > normal, normal - CAMBIAR <= tres]);
    [normal, tres] = [Math.max(normal, tres - CAMBIAR) + v.normal, Math.max(tres, normal - CAMBIAR) + v.normal + Math.max(-TOPE, Math.min(TOPE, v.tres - v.normal))];
  }
  const si = new Set<number>();
  let ahora = tres - CAMBIAR > normal;
  const v = Math.max(normal, tres - CAMBIAR);
  for (let t = a; t >= de; t--) {
    if (ahora) si.add(t);
    ahora = viene[t - de][ahora ? 1 : 0];
  }
  return { v, si };
}

// ——— Los tresillos de unas notas ya escritas ———

/** Los tiempos en que esas notas (de una mano) van en tresillo: alguna empieza o acaba a un tercio o a dos */
export function tiemposEnTres(notas: { q: number; d: number }[]): Set<number> {
  const si = new Set<number>();
  for (const n of notas) for (const q of [n.q, n.q + n.d]) if (esTercio(q)) si.add(tiempoDe(q));
  return si;
}

const suMano = (notas: NotaEscrita[], izq: boolean) => notas.filter((n) => !n.izq === !izq);
/** Si ese tiempo de esa mano va en tresillo */
export const vaEnTres = (notas: NotaEscrita[], golpe: number, izq = false) => tiemposEnTres(suMano(notas, izq)).has(golpe);

/**
 * Pone de acuerdo las notas de cada tiempo: en uno no puede haber a la vez tercios y cuartos. Mandan los
 * principios de las notas (y, si hay de los dos, la mayoría); los finales van a lo suyo.
 */
export function ponerDeAcuerdo(notas: NotaEscrita[]): NotaEscrita[] {
  if (!notas.some((n) => esTercio(n.q) || esTercio(n.q + n.d))) return notas;
  const votos = new Map<string, number>();
  const clave = (q: number, izq?: boolean) => `${tiempoDe(q)}${izq ? "i" : ""}`;
  const vota = (q: number, izq: boolean | undefined, v: number) => {
    if (!resto(q)) return;
    const k = clave(q, izq);
    votos.set(k, (votos.get(k) ?? 0) + (esTercio(q) ? v : -v));
  };
  for (const n of notas) {
    vota(n.q, n.izq, 1000);
    vota(n.q + n.d, n.izq, 1);
  }
  const paso = (q: number, izq?: boolean) => ((votos.get(clave(q, izq)) ?? 0) > 0 ? TERCIO : SEMI);
  const sitio = (q: number, izq?: boolean) => {
    const p = paso(q, izq);
    return tiempoDe(q) * DIVISIONES + Math.round(resto(q) / p) * p;
  };
  return notas.map((n) => {
    if (!esTercio(n.q) && !esTercio(n.q + n.d) && !esCuarto(n.q) && !esCuarto(n.q + n.d)) return n;
    const q = sitio(n.q, n.izq);
    const fin = sitio(n.q + n.d, n.izq);
    return { ...n, q, d: fin > q ? fin - q : paso(q, n.izq) };
  });
}

/**
 * Pasa un tiempo (de una mano) a tresillo, o lo devuelve a normal, sin cambiar el orden de sus notas. null: no
 * se puede (hay cuatro notas en él, y en un tresillo caben tres).
 */
export function cambiarTresillo(notas: NotaEscrita[], golpe: number, izq: boolean, enTres: boolean): NotaEscrita[] | null {
  const q0 = golpe * DIVISIONES;
  const mia = (n: NotaEscrita) => !n.izq === !izq;
  const dentro = (q: number) => q > q0 && q < q0 + DIVISIONES;
  const sitios = [...new Set(notas.filter((n) => mia(n) && dentro(n.q)).map((n) => n.q - q0))].sort((a, b) => a - b);
  if (enTres && sitios.length > 2) return null;
  /** A dónde va cada sitio: el shuffle (negra y corchea de tresillo) son dos corcheas de las de siempre, y al revés */
  const otro = (q: number) => {
    if (!dentro(q)) return q;
    const s = q - q0;
    if (!enTres) return q0 + (s <= TERCIO ? SEMI : 2 * SEMI);
    // (si hay dos notas dentro, a un tercio y a dos)
    const i = sitios.length === 2 ? sitios.indexOf(s) : -1;
    return q0 + (i === 0 || (i < 0 && s === SEMI) ? TERCIO : 2 * TERCIO);
  };
  let alguno = false;
  const nuevas = notas.map((n) => {
    if (!mia(n) || (!dentro(n.q) && !dentro(n.q + n.d))) return n;
    const q = otro(n.q);
    const fin = otro(n.q + n.d);
    if (q !== n.q || fin !== n.q + n.d) alguno = true;
    return { ...n, q, d: Math.max(enTres ? TERCIO : SEMI, fin - q) };
  });
  if (alguno || !enTres) return nuevas;
  // Una nota sola que llena el tiempo (o más): se queda en el primer tercio y deja sitio a las otras dos
  const sola = notas.find((n) => mia(n) && n.q === q0);
  return sola ? notas.map((n) => (mia(n) && n.q === q0 ? { ...n, d: TERCIO } : n)) : null;
}
