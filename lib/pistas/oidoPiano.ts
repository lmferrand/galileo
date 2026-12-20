// Qué notas de las que oye el modelo se han tocado de verdad en un piano. Al tocar fuerte una nota grave, el
// modelo oye también sus armónicos como si fueran otras notas; y cuando la mano derecha repite un acorde, las
// notas que siguen sonando debajo parecen tocadas otra vez. Para distinguirlas se miran varias cosas de cada
// nota a la vez (su fuerza, lo claro que empieza, si ya sonaba, qué suena una octava por debajo…) con unos
// árboles de decisión ajustados con cientos de piezas cortas tocadas con el piano de cola de la app, de las
// que se sabe la verdad (lib/pistas/oidoPianoArboles, que no se toca a mano).
//
// Las notas más graves (las octavas de la mano izquierda) el modelo casi no las oye: oye la octava de encima.
// Esas se buscan en el propio sonido. Una nota y su octava comparten los armónicos pares; los impares son solo
// de la grave: si al tocar suben, está.

import { ARBOLES, BASE, BASE_GRAVES, GRAVES } from "./oidoPianoArboles";
import type { NotaFuerte, Oido } from "./acordes";

const TECLAS = 88;
const PRIMERA = 21;

/** Lo que se mira de cada nota (en este orden: los árboles cuentan con él) */
export function rasgosPiano(g: NotaFuerte[], todas: NotaFuerte[], o: Oido, empieza: number, corre: number): number[][] {
  const n = o.tiempos.length;
  const paso = n > 1 ? o.tiempos[n - 1] / (n - 1) : 1;
  const media = (de: Float32Array, t: number, a: number, b: number) => {
    if (t < 0 || t >= TECLAS) return 0;
    let s = 0;
    for (let k = a; k < b; k++) s += k >= 0 && k < n ? de[k * TECLAS + t] : 0;
    return s / (b - a);
  };
  const maximo = (de: Float32Array, t: number, a: number, b: number) => {
    if (t < 0 || t >= TECLAS) return 0;
    let m = 0;
    for (let k = Math.max(0, a); k < Math.min(n, b); k++) m = Math.max(m, de[k * TECLAS + t]);
    return m;
  };
  const maxF = Math.max(...g.map((x) => x.fuerza));
  const maxA = Math.max(...g.map((x) => x.ataque));
  return g.map((x) => {
    const t = x.midi - corre - PRIMERA;
    const k = Math.round((x.ini - empieza) / paso);
    const ya = todas.find((y) => y.midi === x.midi && y.ini < x.ini - 0.03 && Math.abs(y.fin - x.ini) < 0.04);
    const de = (d: number) => g.find((y) => y.midi === x.midi - d)?.fuerza ?? 0;
    const antes = media(o.suena, t, k - 5, k - 1);
    const luego = maximo(o.suena, t, k, k + 8);
    const abajo = [12, 19, 24, 28].map((d) => media(o.suena, t - d, k + 1, k + 9));
    return [
      x.fuerza,
      x.ataque,
      Math.log2(x.fin - x.ini + 0.02),
      ya ? ya.fuerza : 0,
      x.fuerza / maxF,
      x.ataque / maxA,
      Math.min(3, Math.max(de(12), de(19), de(24), de(28), de(31), de(36)) / x.fuerza),
      Math.min(3, de(12) / x.fuerza),
      (x.midi - 60) / 24,
      g.length,
      antes,
      luego - antes,
      media(o.suena, t, k + 2, k + 10),
      media(o.suena, t, k + 14, k + 22),
      maximo(o.empieza, t, k - 2, k + 3),
      maximo(o.empieza, t - 12, k - 3, k + 4),
      maximo(o.empieza, t + 12, k - 3, k + 4),
      maximo(o.empieza, t - 19, k - 3, k + 4),
      ...abajo,
      media(o.suena, t + 12, k + 1, k + 9),
      media(o.suena, t + 19, k + 1, k + 9),
      media(o.suena, t - 12, k - 5, k - 1),
      Math.max(media(o.suena, t - 1, k + 1, k + 9), media(o.suena, t + 1, k + 1, k + 9)),
      g.filter((y) => y.fuerza > x.fuerza).length,
    ];
  });
}

/** Lo seguro que es que una nota se ha tocado (de 0 a 1) */
export function seguridad(r: number[], arboles = ARBOLES, base = BASE): number {
  let z = base;
  for (const a of arboles) {
    // (cada nudo, tres números: qué rasgo, hasta cuánto va por la primera rama y dónde está la segunda; −1: el final)
    let i = 0;
    while (a[i] >= 0) i = r[a[i]] <= a[i + 1] ? i + 3 : a[i + 2];
    z += a[i + 1];
  }
  return 1 / (1 + Math.exp(-z));
}

/** Las que empiezan a la vez (y, de cada altura, una) */
export function golpesDe(oidas: NotaFuerte[], rasgueo: number): NotaFuerte[][] {
  const golpes: NotaFuerte[][] = [];
  for (const n of oidas) {
    const g = golpes[golpes.length - 1];
    if (g && n.ini - g[g.length - 1].ini < rasgueo && n.ini - g[0].ini < 2 * rasgueo) g.push(n);
    else golpes.push([n]);
  }
  return golpes.map((g) => {
    const una = new Map<number, NotaFuerte>();
    for (const n of g) {
      const ya = una.get(n.midi);
      una.set(n.midi, ya ? { ...n, ini: Math.min(ya.ini, n.ini), fin: Math.max(ya.fin, n.fin), fuerza: Math.max(ya.fuerza, n.fuerza), ataque: Math.max(ya.ataque, n.ataque) } : n);
    }
    return [...una.values()];
  });
}

/** Hasta qué nota (MIDI) se buscan en el sonido */
export const GRAVE = 40;
/** La nota más grave que se busca (Do1) */
const MAS_GRAVE = 24;

/** La fuerza de una frecuencia en un trozo de sonido (con los bordes suavizados) */
function fuerzaDe(x: Float32Array, desde: number, n: number, f: number, muestras: number): number {
  const w = (2 * Math.PI * f) / muestras;
  let re = 0;
  let im = 0;
  for (let i = Math.max(0, -desde); i < n && desde + i < x.length; i++) {
    const v = x[desde + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n));
    re += v * Math.cos(w * i);
    im += v * Math.sin(w * i);
  }
  return (2 * Math.hypot(re, im)) / n;
}

/** Las notas graves que puede haber en un golpe: las que oye el modelo y las de una octava por debajo de otra */
export function gravesPosibles(g: NotaFuerte[]): number[] {
  const r = new Set<number>();
  for (const x of g) for (const m of [x.midi, x.midi - 12]) if (m >= MAS_GRAVE && m <= GRAVE) r.add(m);
  return [...r].sort((a, b) => a - b);
}

/** Lo que se mira de una nota grave: sus armónicos impares contra los pares, y lo que suben al tocarla */
export function rasgosGrave(m: number, g: NotaFuerte[], o: Oido, empieza: number, la4: number): number[] {
  const { graves, muestrasGraves: muestras, tiempos } = o;
  const n = tiempos.length;
  const paso = n > 1 ? tiempos[n - 1] / (n - 1) : 1;
  const ini = Math.min(...g.map((x) => x.ini)) - empieza;
  const f = la4 * 2 ** ((m - 69) / 12);
  const w = Math.round((8 / f) * muestras);
  const antes = Math.round((ini - 0.012) * muestras) - w;
  const despues = Math.round((ini + 0.02) * muestras);
  const A = [1, 2, 3, 4, 5, 6].map((h) => fuerzaDe(graves, despues, w, f * h, muestras));
  const B = [1, 2, 3, 4, 5, 6].map((h) => fuerzaDe(graves, antes, w, f * h, muestras));
  const L = (v: number) => Math.log2(v + 3e-4);
  const impar = (v: number[]) => v[0] + v[2] + v[4];
  const par = (v: number[]) => v[1] + v[3] + v[5];
  const alLado = Math.max(...[-1, 1].map((d) => fuerzaDe(graves, despues, w, f * 3 * 2 ** (d / 12), muestras)));
  const t = m - Math.round(12 * Math.log2(440 / la4)) - PRIMERA;
  const k = Math.round(ini / paso);
  let suena = 0;
  let ataque = 0;
  for (let j = k - 3; j < k + 10; j++) {
    if (j < 0 || j >= n || t < 0) continue;
    if (j > k) suena += o.suena[j * TECLAS + t] / 9;
    ataque = Math.max(ataque, o.empieza[j * TECLAS + t]);
  }
  const de = (d: number) => g.find((x) => x.midi === m + d)?.fuerza ?? 0;
  return [
    L(impar(A)) - L(par(A)),
    L(A[0]) - L(A[1]),
    L(A[2]) - L((A[1] + A[3]) / 2),
    L(A[4]) - L((A[3] + A[5]) / 2),
    L(impar(A)) - L(impar(B)),
    L(A[0]) - L(B[0]),
    L(A[2]) - L(B[2]),
    L(par(A)) - L(par(B)),
    L(impar(A)),
    L(A[2]) - L(alLado),
    suena,
    ataque,
    (m - 32) / 8,
    de(0),
    de(12),
    de(19),
    de(28),
    de(-12),
  ];
}

/** De todo lo que se oye en un piano, solo lo que se ha tocado */
export function soloTocadas(oidas: NotaFuerte[], o: Oido, empieza: number, la4: number, rasgueo: number): NotaFuerte[] {
  const corre = Math.round(12 * Math.log2(440 / la4));
  const tocadas: NotaFuerte[] = [];
  /** La última tocada de cada altura */
  const ultima = new Map<number, NotaFuerte>();
  for (const g of golpesDe(oidas, rasgueo)) {
    const r = rasgosPiano(g, oidas, o, empieza, corre);
    const buenas = g.filter((x, i) => x.midi > GRAVE && seguridad(r[i]) >= 0.5);
    for (const m of gravesPosibles(g)) {
      if (seguridad(rasgosGrave(m, g, o, empieza, la4), GRAVES, BASE_GRAVES) < 0.5) continue;
      // (la que el modelo no oye empieza y dura como su octava)
      buenas.push(g.find((x) => x.midi === m) ?? { ...(g.find((x) => x.midi === m + 12) as NotaFuerte), midi: m });
    }
    for (const x of g) {
      // (no se ha tocado otra vez: es la de antes, que sigue sonando)
      const antes = ultima.get(x.midi);
      if (antes && !buenas.some((y) => y.midi === x.midi) && Math.abs(antes.fin - x.ini) < 0.06) antes.fin = Math.max(antes.fin, x.fin);
    }
    for (const x of buenas) {
      const nueva = { ...x };
      ultima.set(x.midi, nueva);
      tocadas.push(nueva);
    }
  }
  return tocadas.sort((a, b) => a.ini - b.ini || a.midi - b.midi);
}
