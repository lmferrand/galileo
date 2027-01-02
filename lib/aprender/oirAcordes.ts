// Qué acordes suenan en una canción y cuándo. El oído es el mismo de las partituras (Basic Pitch:
// lib/pistas/acordes), que dice cuánto suena cada tecla en cada momento. De ahí, por cada tiempo del compás,
// se suman las notas (las de arriba por un lado y el bajo por otro), se comparan con cada clase de acorde y se
// busca el camino que mejor cuadra con toda la canción: cambiar cuesta, y menos en el 1 y el 3 del compás.
//
// Medido el 1-ene-2027 (nota y mayor o menor bien): «Octopus’s Garden», el 96 % del tiempo; «How Deep Is Your
// Love», jazz a dedo, el 76 %; 20 canciones de prueba sin su batería, el 84 % (de 49 a 100 %).
// Las séptimas se deciden después, aparte (2-ene-2027): encuentra el 79 % de las de «How Deep» y el 74 % de las de
// prueba; de más, pone pocas (en «Octopus’s Garden», que no lleva, el 7 % del tiempo). Las novenas no se ponen solas:
// fallarían al menos la mitad. Por eso cada acorde se puede corregir (components/CorregirAcorde).

import { notasDe, type Acorde, type Tipo } from "./acordes";

/** Lo que oye el modelo: cuánto suena cada una de las 88 teclas en cada momento */
export interface Oida {
  suena: Float32Array;
  tiempos: Float32Array;
}
/** Un tiempo del compás: dónde empieza, cuánto dura y qué puesto tiene (0: el 1) */
export interface Tiempo {
  s: number;
  d: number;
  puesto: number;
}

const TECLAS = 88;
const PRIMERA = 21;
/** Por debajo de esto, la tecla no suena */
const CALLADA = 0.12;
/** Las clases que se reconocen solas: con más, se confunde más de lo que acierta */
const CLASES: Tipo[] = ["", "m", "7", "m7", "maj7", "dim"];
/** Lo que tiene que ganar una clase menos corriente para ponerse en lugar de un mayor o un menor */
const DE_MAS: Partial<Record<Tipo, number>> = { "7": 0.07, m7: 0.07, maj7: 0.08, dim: 0.12 };
const PESO_BAJO = 0.4;
const CAMBIAR = 0.15;
const FUERA_DE_TONO = 0.05;
const ESCALA = [0, 2, 4, 5, 7, 9, 11];
/** Las séptimas: la menor (Do–Si♭) y la mayor (Do–Si), en semitonos */
const SEPTIMAS = [10, 11] as const;
/** Lo que tiene que sonar cada una por encima del fondo para ponerla, y lo que se le quita si no es del tono */
const PONER = { 10: 0.2, 11: 0.3 };
const SEPTIMA_FUERA = 0.1;
/** Por encima de esto, una tecla cuenta como que suena (para las séptimas) */
const SUENA = 0.15;
/** Lo que se le quita a una tecla por ser armónico de otra más grave (una 12.ª, dos octavas y una 3.ª, casi tres octavas) */
const ARMONICO = 0.18;
/** Al empezar un acorde aún queda el de antes (s) */
const COLA = 0.12;
/** Cuánto pesa cada nota en una tonalidad mayor y en una menor (Krumhansl) */
const PERFIL_MAYOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const PERFIL_MENOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const MEDIA = { mayor: PERFIL_MAYOR.reduce((a, v) => a + v, 0) / 12, menor: PERFIL_MENOR.reduce((a, v) => a + v, 0) / 12 };

const normal = (v: ArrayLike<number>, elevado = 1): number[] => {
  const r = Array.from(v, (x) => (elevado === 1 ? x : x ** elevado));
  const s = Math.hypot(...r);
  return s > 1e-6 ? r.map((x) => x / s) : r.map(() => 0);
};

interface Suma {
  arriba: Float64Array;
  bajo: Float64Array;
  total: number;
}

function sumar(o: Oida, tiempos: Tiempo[]): Suma[] {
  let k = 0;
  return tiempos.map((t) => {
    const arriba = new Float64Array(12);
    const bajo = new Float64Array(12);
    let total = 0;
    while (k < o.tiempos.length && o.tiempos[k] < t.s) k++;
    let q = k;
    for (; q < o.tiempos.length && o.tiempos[q] < t.s + t.d; q++) {
      for (let n = 0; n < TECLAS; n++) {
        const v = o.suena[q * TECLAS + n];
        if (v < CALLADA) continue;
        const midi = n + PRIMERA;
        // (muy arriba manda la melodía, que no siempre es del acorde)
        if (midi >= 45 && midi <= 84) arriba[midi % 12] += midi > 72 ? v / 2 : v;
        if (midi >= 28 && midi <= 50) bajo[midi % 12] += v * (1 + (50 - midi) / 12);
        total += v;
      }
    }
    return { arriba, bajo, total: q > k ? total / (q - k) : 0 };
  });
}

/** La tonalidad mayor con las notas de la canción (La menor y Do mayor: las dos, Do) */
function tonoMayor(sumas: Suma[]): number {
  const c = new Array<number>(12).fill(0);
  for (const s of sumas) normal(s.arriba).forEach((v, i) => (c[i] += v));
  let mejor = 0;
  let gana = -Infinity;
  const cuadra = (perfil: number[], media: number, t: number) => perfil.reduce((a, v, i) => a + (v - media) * c[(i + t) % 12], 0) / Math.hypot(...perfil.map((v) => v - media));
  for (let t = 0; t < 12; t++) {
    const p = Math.max(cuadra(PERFIL_MAYOR, MEDIA.mayor, t), cuadra(PERFIL_MENOR, MEDIA.menor, (t + 9) % 12));
    if (p > gana) [gana, mejor] = [p, t];
  }
  return mejor;
}

export interface AcordesOidos {
  /** El acorde de cada tiempo; null donde no suena nada (la entrada) */
  porTiempo: (Acorde | null)[];
  /** La tonalidad mayor con esas notas, y si la canción está en su relativo menor */
  mayor: number;
  menor: boolean;
}

const esMenor = (t: Tipo) => t === "m" || t === "m7";

/** Seguidos con la misma nota y el mismo mayor o menor */
interface Trozo {
  i: number;
  f: number;
  r: number;
  menor: boolean;
  /** Qué parte del trozo suena cada nota, contando desde la suya */
  rato: Float64Array;
}

/**
 * Las séptimas, aparte: con el acorde ya puesto, se mira cuánto rato suena la suya, mitad en ese trozo y mitad en
 * todos los iguales de la canción. Se le quita lo que esa misma nota suena en los acordes que no la llevan: una
 * guitarra con distorsión deja notas sonando siempre, que no son de ningún acorde
 */
function ponerSeptimas(o: Oida, tiempos: Tiempo[], acordes: Acorde[], delTono: Set<number>): Acorde[] {
  const trozos: Trozo[] = [];
  let q = 0;
  for (let i = 0; i < acordes.length; ) {
    const { r, tipo } = acordes[i];
    const menor = esMenor(tipo);
    let f = i + 1;
    while (f < acordes.length && acordes[f].r === r && (acordes[f].tipo === "dim") === (tipo === "dim") && esMenor(acordes[f].tipo) === menor) f++;
    const de = tiempos[i].s;
    const a = tiempos[f - 1].s + tiempos[f - 1].d;
    const desde = de + Math.min(COLA, (a - de) * 0.15);
    while (q < o.tiempos.length && o.tiempos[q] < desde) q++;
    const rato = new Float64Array(12);
    const hay = new Uint8Array(12);
    let n = 0;
    for (; q < o.tiempos.length && o.tiempos[q] < a; q++, n++) {
      hay.fill(0);
      const t = q * TECLAS;
      for (let k = 24; k <= 55; k++) {
        const v = o.suena[t + k];
        if (v <= SUENA) continue;
        const grave = Math.max(o.suena[t + k - 19], k >= 28 ? o.suena[t + k - 28] : 0, k >= 34 ? o.suena[t + k - 34] : 0);
        if (v - ARMONICO * grave > SUENA) hay[(k + PRIMERA - r + 12) % 12] = 1;
      }
      for (let p = 0; p < 12; p++) rato[p] += hay[p];
    }
    if (n) for (let p = 0; p < 12; p++) rato[p] /= n;
    if (tipo !== "dim") trozos.push({ i, f, r, menor, rato });
    i = f;
  }
  const salen = [...acordes];
  const media = (x: Trozo[], nota: number) => {
    let [suma, todo] = [0, 0];
    for (const t of x) {
      suma += t.rato[(nota - t.r + 12) % 12] * (t.f - t.i);
      todo += t.f - t.i;
    }
    return todo ? suma / todo : 0;
  };
  for (const t of trozos) {
    const iguales = trozos.filter((x) => x.r === t.r && x.menor === t.menor);
    let pone: 0 | 10 | 11 = 0;
    let gana = 0;
    for (const p of SEPTIMAS) {
      if (p === 11 && t.menor) continue;
      const nota = (t.r + p) % 12;
      const fondo = media(
        trozos.filter((x) => x.r !== t.r && ![0, x.menor ? 3 : 4, 7].includes((nota - x.r + 12) % 12)),
        nota,
      );
      const sobra = (t.rato[p] + media(iguales, nota)) / 2 - fondo - (delTono.has(nota) ? 0 : SEPTIMA_FUERA) - PONER[p];
      if (sobra >= gana) [pone, gana] = [p, sobra];
    }
    const tipo: Tipo = t.menor ? (pone ? "m7" : "m") : pone === 10 ? "7" : pone === 11 ? "maj7" : "";
    for (let i = t.i; i < t.f; i++) if (salen[i].tipo !== tipo) salen[i] = { ...salen[i], tipo };
  }
  return salen;
}

export function reconocer(o: Oida, tiempos: Tiempo[]): AcordesOidos {
  const sumas = sumar(o, tiempos);
  const mayor = tonoMayor(sumas);
  const delTono = new Set(ESCALA.map((x) => (x + mayor) % 12));
  const clases = Array.from({ length: 12 }, (_, r) => r).flatMap((r) =>
    CLASES.map((tipo) => {
      const notas = notasDe(tipo);
      const molde = new Array<number>(12).fill(0);
      notas.forEach((n, i) => (molde[(r + n) % 12] = i === 0 ? 1 : n === 7 ? 0.75 : i === 3 ? 0.7 : 1));
      const pega = (DE_MAS[tipo] ?? 0) + FUERA_DE_TONO * notas.filter((n) => !delTono.has((r + n) % 12)).length;
      return { acorde: { r, tipo, bajo: null } as Acorde, molde: normal(molde), pega };
    }),
  );
  const K = clases.length;
  let antes = new Float64Array(K);
  const pasos: (Int16Array | null)[] = [];
  sumas.forEach((s, i) => {
    const a = normal(s.arriba, 0.7);
    const b = normal(s.bajo, 0.7);
    const hay = a.some((v) => v > 0);
    const cuadra = clases.map(({ acorde: { r }, molde, pega }) => (hay ? molde.reduce((t, v, n) => t + v * a[n], 0) + PESO_BAJO * (b[r] * 0.8 + b[(r + 7) % 12] * 0.2) - pega : 0));
    if (!i) {
      antes = Float64Array.from(cuadra);
      pasos.push(null);
      return;
    }
    let mejor = 0;
    for (let k = 1; k < K; k++) if (antes[k] > antes[mejor]) mejor = k;
    const puesto = tiempos[i].puesto;
    const saltar = antes[mejor] - CAMBIAR * (puesto === 0 ? 0.6 : puesto === 2 ? 0.9 : 1.5);
    const ahora = new Float64Array(K);
    const de = new Int16Array(K);
    for (let k = 0; k < K; k++) {
      de[k] = antes[k] >= saltar ? k : mejor;
      ahora[k] = Math.max(antes[k], saltar) + cuadra[k];
    }
    antes = ahora;
    pasos.push(de);
  });
  let k = 0;
  for (let q = 1; q < K; q++) if (antes[q] > antes[k]) k = q;
  const puestos = new Array<Acorde>(sumas.length);
  for (let i = sumas.length - 1; i >= 0; i--) {
    puestos[i] = clases[k].acorde;
    const de = pasos[i];
    if (de) k = de[k];
  }
  const porTiempo: (Acorde | null)[] = ponerSeptimas(o, tiempos, puestos, delTono);
  // Antes de la primera nota no hay acorde
  const normalDe = [...sumas].map((s) => s.total).sort((x, y) => x - y)[sumas.length >> 1] ?? 0;
  for (let i = 0; i < sumas.length && sumas[i].total < normalDe * 0.15; i++) porTiempo[i] = null;
  return { porTiempo, mayor, menor: enMenor(porTiempo, tiempos, mayor) };
}

/**
 * Con las mismas notas, ¿Do mayor o La menor? El que más suena de los dos. Cuenta también el acorde que
 * pide volver a cada uno (Sol, o Mi mayor), y mucho en cuál acaba la canción
 */
function enMenor(acordes: (Acorde | null)[], tiempos: Tiempo[], mayor: number): boolean {
  const relativo = (mayor + 9) % 12;
  const es = (a: Acorde | null | undefined, r: number, menor: boolean) => !!a && a.r === r && esMenor(a.tipo) === menor;
  let [si, no, todo] = [0, 0, 0];
  acordes.forEach((a, i) => {
    const { d } = tiempos[i];
    todo += d;
    if (es(a, relativo, true)) si += d;
    if (es(a, mayor, false)) no += d;
    if (es(a, (relativo + 7) % 12, false)) si += d;
    if (es(a, (mayor + 7) % 12, false)) no += d / 3;
  });
  const primero = acordes.find((x) => x);
  const ultimo = acordes[acordes.length - 1];
  si += (es(primero, relativo, true) ? 0.08 : 0) * todo + (es(ultimo, relativo, true) ? 0.15 : 0) * todo;
  no += (es(primero, mayor, false) ? 0.08 : 0) * todo + (es(ultimo, mayor, false) ? 0.15 : 0) * todo;
  return si > no;
}
