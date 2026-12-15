// Llevar una voz al ritmo de la base («cuantizar»). Se busca dónde empieza cada sílaba (donde la voz
// empieza a sonar tras un hueco, donde sube de golpe tras una consonante, o donde arranca una nota tras
// un trozo sin nota) y cada una se acerca a su golpe de la rejilla: negras, corcheas, tresillos o
// semicorcheas del pulso de la base (lib/pistas/pulso). Lo de en medio se estira o se encoge sin cambiar
// la nota ni la voz: los trozos de cada periodo de la voz se vuelven a pegar más juntos o más separados
// (PSOLA, como al afinar: lib/pistas/afinarVoz, pegarVoz).

import { marcasDeVoz, mono, pegarVoz, PASO_ANALISIS, type Analisis } from "./afinarVoz";

const FRECUENCIA = 44100;
/** Cada cuánto se mira la fuerza de la voz: 10 ms, como la nota (en muestras de la toma) */
const PASO = PASO_ANALISIS;
/** Dos sílabas, como poco, a 90 ms (en pasos de 10 ms) */
const ENTRE_SILABAS = 9;
/** Lo más que se estira (×2,5) o se encoge (×0,4) lo que hay entre dos sílabas: más, y suena raro */
const ESTIRAR_MAX = 2.5;
const ENCOGER_MAX = 0.4;
/** Entre dos sílabas movidas quedan, como poco, 30 ms */
const HUECO_MIN = Math.round(0.03 * FRECUENCIA);

/** Cuántos golpes de rejilla en cada golpe del pulso: negras 1, corcheas 2, tresillos 3, semicorcheas 4 */
export type Rejilla = 1 | 2 | 3 | 4;
export const REJILLAS: { div: Rejilla; nombre: string }[] = [
  { div: 1, nombre: "Negras" },
  { div: 2, nombre: "Corcheas" },
  { div: 3, nombre: "Tresillos" },
  { div: 4, nombre: "Semicorcheas" },
];

/** El nombre de la toma llevada al ritmo: «Toma 3 al ritmo» (si ya lo estaba, no se repite) */
export const nombreAlRitmo = (nombre: string) => `${nombre.replace(/^★\s*/, "").replace(/( al ritmo)+$/, "")} al ritmo`;

/** Es una copia hecha con «Al ritmo» (o esa copia afinada después) */
export const esCopiaAlRitmo = (nombre: string) => / al ritmo( afinada)*$/.test(nombre);

/** Los puntos de la rejilla (segundos de la canción): cada golpe partido en `div`, y 8 golpes más antes y después al paso de los del borde */
export function puntosRejilla(golpes: number[], div: number): number[] {
  const g = golpes.filter(Number.isFinite);
  if (g.length < 2) return [];
  const antes = g[1] - g[0];
  const despues = g[g.length - 1] - g[g.length - 2];
  const todos = [...Array.from({ length: 8 }, (_, i) => g[0] - (8 - i) * antes), ...g, ...Array.from({ length: 8 }, (_, i) => g[g.length - 1] + (i + 1) * despues)];
  const puntos: number[] = [];
  for (let i = 0; i + 1 < todos.length; i++) for (let k = 0; k < div; k++) puntos.push(todos[i] + ((todos[i + 1] - todos[i]) * k) / div);
  puntos.push(todos[todos.length - 1]);
  return puntos.filter((s) => s >= 0);
}

/** Dónde empieza cada sílaba (muestras desde el principio de la toma) */
export function silabas(datos: Int16Array, { f0 }: Analisis): number[] {
  const x = mono(datos);
  const F = Math.floor(x.length / PASO);
  if (F < 3) return [];
  // La fuerza de la voz cada 10 ms (un poco suavizada) y en dB
  const rms = new Float32Array(F);
  for (let i = 0; i < F; i++) {
    let s = 0;
    for (let k = i * PASO; k < (i + 1) * PASO; k++) s += x[k] * x[k];
    rms[i] = Math.sqrt(s / PASO);
  }
  const e = new Float32Array(F);
  for (let i = 0; i < F; i++) e[i] = (rms[Math.max(0, i - 1)] + rms[i] + rms[Math.min(F - 1, i + 1)]) / 3;
  const orden = Float32Array.from(e).sort();
  // (lo que suena: como al escuchar la nota, por encima de una décima de lo fuerte de la toma)
  const umbral = Math.max(0.0015, 0.1 * (orden[Math.floor(F * 0.9)] ?? 0));
  const db = Array.from(e, (v) => 20 * Math.log10(v + 1e-7));
  const suena = (i: number) => e[i] >= umbral;
  const sinNota = (i: number) => i < 0 || i >= f0.length || !f0[i];

  const candidatas: number[] = [];
  // 1) Empieza a sonar tras un hueco (y dura al menos 60 ms)
  for (let i = 1; i < F; i++) {
    if (!suena(i) || suena(i - 1)) continue;
    let k = i;
    while (k < F && suena(k) && k - i < 6) k++;
    if (k - i >= 6) candidatas.push(i);
  }
  // 2) Dentro de lo que suena, la fuerza sube de golpe tras bajar (una consonante entre dos vocales):
  //    donde más sube, si del valle de antes (hasta 150 ms) al pico de después (hasta 100 ms) hay 8 dB
  for (let i = 3; i < F - 1; i++) {
    if (!suena(i)) continue;
    const sube = db[i] - db[i - 2];
    if (sube < 4 || sube < db[i - 1] - db[i - 3] || sube <= db[i + 1] - db[i - 1]) continue;
    let valle = i - 1;
    for (let k = i - 1; k >= Math.max(0, i - 15); k--) if (db[k] < db[valle]) valle = k;
    let pico = i;
    for (let k = i; k < Math.min(F, i + 10); k++) if (db[k] > db[pico]) pico = k;
    if (db[pico] - db[valle] >= 8) candidatas.push(valle + 1);
  }
  // 3) Arranca una nota tras 30 ms sin nota: la sílaba empieza en su consonante (lo que suena justo antes, sin nota, hasta 120 ms)
  for (let i = 3; i < Math.min(F, f0.length); i++) {
    if (!f0[i] || !sinNota(i - 1) || !sinNota(i - 2) || !sinNota(i - 3) || !suena(i)) continue;
    let k = i;
    while (k > 0 && i - k < 12 && suena(k - 1) && sinNota(k - 1)) k--;
    candidatas.push(k);
  }
  candidatas.sort((a, b) => a - b);
  const juntas: number[] = [];
  for (const c of candidatas) if (!juntas.length || c - juntas[juntas.length - 1] >= ENTRE_SILABAS) juntas.push(c);

  // Cada una, al milisegundo: donde la fuerza (en trozos de 2,5 ms) ya ha subido una cuarta parte de
  // lo que sube del valle de antes (hasta 20 ms) al golpe de después (hasta 40 ms)
  const B = 110;
  const fino = (q: number) => {
    const ini = Math.max(0, q);
    const fin = Math.min(x.length, q + B);
    let s = 0;
    for (let k = ini; k < fin; k++) s += x[k] * x[k];
    return fin > ini ? Math.sqrt(s / (fin - ini)) : 0;
  };
  const alMilisegundo = (c: number) => {
    const p = c * PASO;
    const ini = Math.max(0, p - 2 * PASO);
    const fin = Math.max(ini, Math.min(x.length - B, p + 4 * PASO));
    let bajo = Infinity;
    let dondeBajo = ini;
    let alto = 0;
    for (let q = ini; q <= p; q += B / 2) {
      const v = fino(q);
      if (v < bajo) {
        bajo = v;
        dondeBajo = q;
      }
    }
    for (let q = p; q <= fin; q += B / 2) alto = Math.max(alto, fino(q));
    const listo = bajo + 0.25 * (alto - bajo);
    for (let q = dondeBajo; q <= fin; q += 11) if (fino(q) >= listo) return Math.round(q + B / 2);
    return p;
  };
  const fuera: number[] = [];
  for (const c of juntas) {
    const s = alMilisegundo(c);
    if (!fuera.length || s - fuera[fuera.length - 1] >= ENTRE_SILABAS * PASO) fuera.push(s);
  }
  return fuera;
}

export interface TomaAlRitmo {
  /** Lo que sale (Int16, las dos orejas) */
  datos: Int16Array;
  /** Dónde empieza ahora en la canción (fotogramas) */
  desde: number;
  /** Cuántas sílabas se han movido (5 ms o más) */
  movidas: number;
  /** Las sílabas que se han encontrado */
  encontradas: number;
  /** Dónde queda ahora un sitio de la toma de antes (muestras desde su principio): para sus cortes */
  llevar: (s: number) => number;
}

/**
 * La toma al ritmo. `desde`: dónde empieza en la canción (fotogramas); `rejilla`: los puntos de
 * puntosRejilla (segundos de la canción); `fuerza`: de 0 (nada) a 1 (cada sílaba justo en su golpe).
 * null si no se encuentra ninguna sílaba. `progreso`: de 0 a 1.
 */
export async function alRitmo(datos: Int16Array, analisis: Analisis, desde: number, rejilla: number[], fuerza: number, progreso?: (p: number) => void): Promise<TomaAlRitmo | null> {
  const n = datos.length >> 1;
  const empiezan = silabas(datos, analisis);
  if (!empiezan.length || !rejilla.length) return null;

  // 1) Cada sílaba, a su golpe más cercano (a medias según la fuerza)
  const golpeDe = (t: number) => {
    let lo = 0;
    let hi = rejilla.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (rejilla[m] <= t) lo = m;
      else hi = m;
    }
    return Math.abs(rejilla[lo] - t) <= Math.abs(rejilla[hi] - t) ? lo : hi;
  };
  const f = Math.max(0, Math.min(1, fuerza));
  let cada = empiezan.map((s) => {
    const t = (desde + s) / FRECUENCIA;
    const g = golpeDe(t);
    return { s, g, lejos: Math.abs(rejilla[g] - t), d: Math.round(f * (rejilla[g] - t) * FRECUENCIA) };
  });
  // (dos sílabas al mismo golpe: va la que está más cerca; la otra se queda entre las dos)
  cada = cada.filter((c, i) => !cada.some((o, j) => j !== i && o.g === c.g && (o.lejos < c.lejos || (o.lejos === c.lejos && j < i))));

  // 2) Las anclas (de la toma de antes → la de ahora, en muestras desde su principio): el principio y el
  //    final se mueven con la primera y la última sílaba; entre medias, sin estirar ni encoger de más
  const de: number[] = [0];
  const a: number[] = [cada[0]?.d ?? 0];
  let movidas = 0;
  for (const c of cada) {
    const ds = c.s - de[de.length - 1];
    const dt = c.s + c.d - a[a.length - 1];
    if (ds <= 0) continue;
    const r = dt / ds;
    if (r < ENCOGER_MAX || r > ESTIRAR_MAX || (de.length > 1 && dt < HUECO_MIN)) continue;
    de.push(c.s);
    a.push(c.s + c.d);
    if (Math.abs(c.d) >= 0.005 * FRECUENCIA) movidas++;
  }
  const ultimo = a[a.length - 1] - de[de.length - 1];
  de.push(n);
  a.push(n + ultimo);
  // (nada antes del principio de la canción: si se iría antes, el principio se encoge)
  if (desde + a[0] < 0) a[0] = -desde;
  if (a[1] !== undefined && a[1] <= a[0]) a[0] = a[1] - 1;
  const cero = a[0];
  const largo = Math.max(1, Math.round(a[a.length - 1] - cero));

  /** De un sitio de la toma de ahora (muestras desde su principio) al de la de antes */
  const fuente = (t: number) => {
    const x = t + cero;
    let lo = 0;
    let hi = a.length - 1;
    if (x <= a[0]) return de[0] + (x - a[0]);
    if (x >= a[hi]) return de[hi] + (x - a[hi]);
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (a[m] <= x) lo = m;
      else hi = m;
    }
    return de[lo] + ((x - a[lo]) * (de[hi] - de[lo])) / (a[hi] - a[lo]);
  };
  const llevar = (s: number) => {
    let lo = 0;
    let hi = de.length - 1;
    if (s <= de[0]) return a[0] + (s - de[0]) - cero;
    if (s >= de[hi]) return a[hi] + (s - de[hi]) - cero;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (de[m] <= s) lo = m;
      else hi = m;
    }
    return a[lo] + ((s - de[lo]) * (a[hi] - a[lo])) / (de[hi] - de[lo]) - cero;
  };

  // 3) Se vuelve a pegar la voz por periodos, cada trozo donde le toca
  const marcas = marcasDeVoz(datos, analisis.f0);
  const fuera = await pegarVoz(datos, analisis.f0, marcas, largo, fuente, null, progreso);
  return { datos: fuera, desde: Math.max(0, Math.round(desde + cero)), movidas, encontradas: empiezan.length, llevar };
}
