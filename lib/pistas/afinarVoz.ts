// Afinar la voz de una toma (como los afinadores de voz de los estudios): se escucha la nota que cantas
// en cada momento (YIN, lib/yin), se busca la nota buena más cercana de la tonalidad y se corrige el
// tono sin cambiar el timbre (PSOLA: se cortan trozos de un periodo de la voz y se vuelven a pegar más
// juntos o más separados; como cada trozo es tu voz tal cual, suena a ti, solo que en la nota).
// La fuerza va de «natural» (corrige despacio: se queda el vibrato y la entrada a la nota) a «robot»
// (salta de nota al instante, el efecto famoso). Todo sin conexión y en el aparato.

import { detectarTono } from "@/lib/yin";
import { nombreNota, type Notacion } from "@/lib/notas";

const FRECUENCIA = 44100;
/** Se escucha a la cuarta parte de muestras (la voz no pasa de ~1.000 Hz): va cuatro veces más rápido */
const BAJAR = 4;
const FRECUENCIA_BAJA = FRECUENCIA / BAJAR;
/** Cada cuánto se mira la nota: 10 ms (en muestras de la toma) */
const PASO = 441;
export const PASO_ANALISIS = PASO;
/** Lo que se escucha cada vez: 46 ms (en muestras bajadas) */
const VENTANA = 512;
/** Entre una nota y otra (o en silencio), los trozos van cada 5 ms */
const PASO_SORDO = 220;

export type Modo = "mayor" | "menor" | "cromatica";
export interface Tonalidad {
  /** 0 = Do … 11 = Si */
  tonica: number;
  modo: Modo;
}

/** La nota que cantas cada 10 ms (Hz; 0 donde no hay una nota clara: silencio, consonantes, aire) */
export interface Analisis {
  f0: Float32Array;
}

const ESCALAS: Record<Modo, number[]> = {
  mayor: [0, 2, 4, 5, 7, 9, 11],
  menor: [0, 2, 3, 5, 7, 8, 10],
  cromatica: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

/** «La menor», «Mi♭ mayor», «Cromática (todas las notas)» */
export function nombreTonalidad({ tonica, modo }: Tonalidad, notacion: Notacion): string {
  if (modo === "cromatica") return "Cromática (todas las notas)";
  const bemoles = modo === "mayor" ? [1, 3, 8, 10].includes(tonica) : [3, 10].includes(tonica);
  return `${nombreNota(tonica, notacion, bemoles)} ${modo}`;
}

/** El nombre de la toma afinada: «Toma 3 afinada» (si ya lo estaba, no se repite) */
export const nombreAfinada = (nombre: string) => `${nombre.replace(/^★\s*/, "").replace(/( afinada)+$/, "")} afinada`;

/** Deja pasar la pantalla un momento (para que no se quede congelada mientras trabaja) */
export const respirar = () => new Promise<void>((ok) => setTimeout(ok, 0));

/** La voz en una sola señal (las dos orejas juntas), de −1 a 1 */
export function mono(datos: Int16Array): Float32Array {
  const n = datos.length >> 1;
  const m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = (datos[2 * i] + datos[2 * i + 1]) / 65536;
  return m;
}

/** Escucha la toma y apunta la nota que cantas cada 10 ms. `progreso`: de 0 a 1 */
export async function analizarVoz(datos: Int16Array, progreso?: (p: number) => void): Promise<Analisis> {
  const x = mono(datos);
  const n = x.length;
  const nb = Math.floor(n / BAJAR);
  const baja = new Float32Array(nb);
  for (let i = 0; i < nb; i++) {
    let s = 0;
    for (let k = 0; k < BAJAR; k++) s += x[i * BAJAR + k];
    baja[i] = s / BAJAR;
  }
  // Lo flojo que puede ser algo para contar como voz: la décima parte de lo fuerte de la toma (así
  // vale igual con un micro que coge poco)
  const fuerzas: number[] = [];
  for (let i = 0; i + VENTANA <= nb; i += VENTANA) {
    let s = 0;
    for (let k = 0; k < VENTANA; k++) s += baja[i + k] * baja[i + k];
    fuerzas.push(Math.sqrt(s / VENTANA));
  }
  fuerzas.sort((a, b) => a - b);
  const fuerte = fuerzas.length ? fuerzas[Math.floor(fuerzas.length * 0.9)] : 0;
  const minimo = Math.max(0.0015, fuerte * 0.1);

  const puntos = Math.ceil(n / PASO);
  const f0 = new Float32Array(puntos);
  const trozo = new Float32Array(VENTANA);
  let reloj = performance.now();
  for (let k = 0; k < puntos; k++) {
    const centro = Math.round((k * PASO) / BAJAR);
    const ini = centro - VENTANA / 2;
    for (let i = 0; i < VENTANA; i++) {
      const j = ini + i;
      trozo[i] = j >= 0 && j < nb ? baja[j] : 0;
    }
    const l = detectarTono(trozo, FRECUENCIA_BAJA, { frecuenciaMin: 70, frecuenciaMax: 1000, umbral: 0.2, volumenMin: minimo });
    f0[k] = l && l.claridad > 0.6 ? l.frecuencia : 0;
    if (performance.now() - reloj > 30) {
      progreso?.(k / puntos);
      await respirar();
      reloj = performance.now();
    }
  }
  limpiar(f0);
  progreso?.(1);
  return { f0 };
}

/** Quita los saltos de octava sueltos, las notas de menos de 40 ms y los huecos de 1–2 puntos en medio de una nota */
function limpiar(f0: Float32Array) {
  const n = f0.length;
  const midi = (f: number) => 12 * Math.log2(f / 440);
  // Saltos sueltos (una octava de más o de menos en un punto): la mediana de sus vecinos
  const copia = f0.slice();
  for (let k = 0; k < n; k++) {
    if (!copia[k]) continue;
    const vecinos: number[] = [];
    for (let j = Math.max(0, k - 2); j <= Math.min(n - 1, k + 2); j++) if (copia[j]) vecinos.push(copia[j]);
    if (vecinos.length < 3) continue;
    vecinos.sort((a, b) => a - b);
    const med = vecinos[vecinos.length >> 1];
    if (Math.abs(midi(copia[k]) - midi(med)) > 0.7) f0[k] = med;
  }
  // Huecos cortos dentro de una nota: se rellenan
  for (let k = 1; k < n - 1; k++) {
    if (f0[k] || !f0[k - 1]) continue;
    let fin = k;
    while (fin < n && !f0[fin] && fin - k < 3) fin++;
    if (fin < n && f0[fin] && fin - k <= 2 && Math.abs(midi(f0[k - 1]) - midi(f0[fin])) < 1) {
      for (let j = k; j < fin; j++) f0[j] = f0[k - 1] + ((f0[fin] - f0[k - 1]) * (j - k + 1)) / (fin - k + 1);
    }
  }
  // Notas de menos de 4 puntos: fuera (suelen ser consonantes o ruido)
  for (let k = 0; k < n;) {
    if (!f0[k]) {
      k++;
      continue;
    }
    let fin = k;
    while (fin < n && f0[fin]) fin++;
    if (fin - k < 4) f0.fill(0, k, fin);
    k = fin;
  }
}

// Perfiles de tonalidad (Krumhansl y Kessler): lo que pesa cada nota en una canción en esa tonalidad
const PERFIL_MAYOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const PERFIL_MENOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** La tonalidad en la que cantas, mirando cuánto rato cantas cada nota (con muy poca voz, cromática) */
export function tonalidadDe({ f0 }: Analisis, la4 = 440): Tonalidad {
  const cuenta = new Array<number>(12).fill(0);
  let total = 0;
  for (const f of f0) {
    if (!f) continue;
    const pc = (((Math.round(69 + 12 * Math.log2(f / la4)) % 12) + 12) % 12) as number;
    cuenta[pc]++;
    total++;
  }
  if (total < 30) return { tonica: 0, modo: "cromatica" };
  const correlacion = (perfil: number[], t: number) => {
    let ma = 0;
    let mb = 0;
    for (let i = 0; i < 12; i++) {
      ma += cuenta[(i + t) % 12];
      mb += perfil[i];
    }
    ma /= 12;
    mb /= 12;
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let i = 0; i < 12; i++) {
      const a = cuenta[(i + t) % 12] - ma;
      const b = perfil[i] - mb;
      ab += a * b;
      aa += a * a;
      bb += b * b;
    }
    return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
  };
  let mejor: Tonalidad = { tonica: 0, modo: "mayor" };
  let max = -Infinity;
  for (let t = 0; t < 12; t++) {
    for (const [modo, perfil] of [
      ["mayor", PERFIL_MAYOR],
      ["menor", PERFIL_MENOR],
    ] as const) {
      const c = correlacion(perfil, t);
      if (c > max) {
        max = c;
        mejor = { tonica: t, modo };
      }
    }
  }
  return mejor;
}

/**
 * Cuánto se sube o baja la voz cada 10 ms (veces: 1 = igual). Cada punto va a la nota de la escala más
 * cercana (sin cambiar de nota por poco: si sigues cerca de la de antes, se queda en ella). Lo que se
 * corrige se suaviza con un tiempo que da la fuerza: así, en «natural», el vibrato y las subidas rápidas
 * se quedan y solo se corrige hacia dónde va la nota; en «robot» se clava al instante.
 */
/** Si una nota (MIDI) es de la tonalidad */
export function enEscala(m: number, tonalidad: Tonalidad): boolean {
  return ESCALAS[tonalidad.modo].some((g) => (g + tonalidad.tonica) % 12 === ((Math.round(m) % 12) + 12) % 12);
}

/** La nota de la tonalidad (MIDI entero) más cercana a una nota cantada (MIDI con decimales) */
export function notaCercana(m: number, tonalidad: Tonalidad): number {
  const r = Math.round(m);
  for (let d = 0; d <= 6; d++) {
    // (de las dos que estén a la misma distancia, la más cercana de verdad)
    const a = r - d;
    const b = r + d;
    const va = enEscala(a, tonalidad);
    const vb = enEscala(b, tonalidad);
    if (va && vb) return Math.abs(m - a) <= Math.abs(m - b) ? a : b;
    if (va) return a;
    if (vb) return b;
  }
  return r;
}

export function correcciones({ f0 }: Analisis, tonalidad: Tonalidad, fuerza: number, la4 = 440): Float32Array {
  const vale = (m: number) => enEscala(m, tonalidad);
  const cercana = (m: number) => notaCercana(m, tonalidad);
  const f = Math.max(0, Math.min(1, fuerza));
  const tiempo = 0.2 * Math.pow(1 - f, 1.5);
  const seguir = tiempo > 0 ? Math.exp(-PASO / FRECUENCIA / tiempo) : 0;
  const r = new Float32Array(f0.length).fill(1);
  let nota = NaN;
  let estado = 0;
  for (let k = 0; k < f0.length; k++) {
    if (!f0[k]) {
      nota = NaN;
      estado = 0;
      continue;
    }
    const m = 69 + 12 * Math.log2(f0[k] / la4);
    const nueva = cercana(m);
    if (!(Number.isFinite(nota) && vale(nota) && Math.abs(m - nota) < 0.65)) nota = nueva;
    const falta = Math.max(-2, Math.min(2, nota - m));
    estado = seguir * estado + (1 - seguir) * falta;
    r[k] = Math.pow(2, estado / 12);
  }
  return r;
}

/** La nota (Hz; 0 sin nota) y lo que se sube (veces) en una muestra de la toma: entre dos puntos, a medias; si uno no tiene nota, el más cercano */
function enMuestra(f0: Float32Array, veces: Float32Array | null, t: number): { f: number; r: number } {
  const x = t / PASO;
  const k = Math.floor(x);
  const a = Math.min(f0.length - 1, Math.max(0, k));
  const b = Math.min(f0.length - 1, a + 1);
  if (f0[a] && f0[b]) {
    const p = x - k;
    return { f: f0[a] + (f0[b] - f0[a]) * p, r: veces ? veces[a] + (veces[b] - veces[a]) * p : 1 };
  }
  const c = x - k < 0.5 ? a : b;
  return { f: f0[c], r: f0[c] && veces ? veces[c] : 1 };
}

/** Las marcas de cada periodo de la voz (en el pico de cada vuelta de la onda; sin nota, cada 5 ms) */
export function marcasDeVoz(datos: Int16Array, f0: Float32Array): number[] {
  const n = datos.length >> 1;
  const x = mono(datos);
  const suave = new Float32Array(n);
  {
    let s = 0;
    const L = 9;
    for (let i = 0; i < n; i++) {
      s += x[i];
      if (i >= L) s -= x[i - L];
      suave[i] = s;
    }
  }
  const marcas: number[] = [];
  for (let t = 0; t < n;) {
    marcas.push(t);
    const { f } = enMuestra(f0, null, t);
    if (f > 0) {
      const P = FRECUENCIA / f;
      const desde = Math.max(t + Math.ceil(P * 0.6), Math.round(t + P - P / 3));
      const hasta = Math.min(n - 1, Math.round(t + P + P / 3));
      let mejor = Math.round(t + P);
      if (desde <= hasta) {
        mejor = desde;
        for (let i = desde + 1; i <= hasta; i++) if (suave[i] > suave[mejor]) mejor = i;
      }
      t = Math.max(t + 16, mejor);
    } else t += PASO_SORDO;
  }
  return marcas;
}

/**
 * Vuelve a pegar la voz (PSOLA): cada trozo de dos periodos, con su ventana, donde toca. `largo`: las
 * muestras de lo que sale; `fuente(τ)`: qué muestra de la toma va en la muestra τ de lo que sale (para
 * estirar o encoger sin cambiar la nota); `veces`: lo que se sube la nota en cada punto (null: igual).
 * `progreso` va de `p0` a 1.
 */
export async function pegarVoz(
  datos: Int16Array,
  f0: Float32Array,
  marcas: number[],
  largo: number,
  fuente: (t: number) => number,
  veces: Float32Array | null,
  progreso?: (p: number) => void,
  p0 = 0,
): Promise<Int16Array> {
  const n = datos.length >> 1;
  const salida = new Float32Array(largo * 2);
  const peso = new Float32Array(largo);
  const M = marcas.length;
  let j = 0;
  let ts = 0;
  let reloj = performance.now();
  while (ts < largo && M > 0) {
    const u = fuente(ts);
    while (j + 1 < M && Math.abs(marcas[j + 1] - u) <= Math.abs(marcas[j] - u)) j++;
    const a = marcas[j];
    const izq = j > 0 ? a - marcas[j - 1] : j + 1 < M ? marcas[j + 1] - a : PASO_SORDO;
    const der = j + 1 < M ? marcas[j + 1] - a : izq;
    const centro = Math.round(ts);
    for (let d = -izq; d < der; d++) {
      const o = a + d;
      const destino = centro + d;
      if (o < 0 || o >= n || destino < 0 || destino >= largo) continue;
      const w = d < 0 ? 0.5 * (1 + Math.cos((Math.PI * d) / izq)) : 0.5 * (1 + Math.cos((Math.PI * d) / der));
      salida[2 * destino] += w * datos[2 * o];
      salida[2 * destino + 1] += w * datos[2 * o + 1];
      peso[destino] += w;
    }
    const { f, r } = enMuestra(f0, veces, u);
    if (f > 0) ts += Math.max(16, der / r);
    else {
      // (sin nota, a la marca siguiente: sin estirar ni afinar, sale tal cual; estirando, con trozos que se pisan)
      const sig = marcas[j] > u ? marcas[j] : j + 1 < M ? marcas[j + 1] : n;
      const pendiente = Math.max(0.1, (fuente(ts + 64) - u) / 64);
      ts += sig > u ? Math.min(Math.max(16, der), Math.max(16, (sig - u) / pendiente)) : PASO_SORDO;
    }
    if (performance.now() - reloj > 30) {
      progreso?.(p0 + ((1 - p0) * ts) / largo);
      await respirar();
      reloj = performance.now();
    }
  }
  const fuera = new Int16Array(largo * 2);
  for (let i = 0; i < largo; i++) {
    const p = peso[i] > 1e-4 ? peso[i] : 1;
    fuera[2 * i] = Math.max(-32768, Math.min(32767, Math.round(salida[2 * i] / p)));
    fuera[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(salida[2 * i + 1] / p)));
  }
  progreso?.(1);
  return fuera;
}

/**
 * La toma afinada (mismo largo, las dos orejas): `analisis` de analizarVoz, la tonalidad, la fuerza (0
 * natural, 1 robot). `progreso`: de 0 a 1.
 */
export async function afinarVoz(datos: Int16Array, analisis: Analisis, tonalidad: Tonalidad, fuerza: number, la4 = 440, progreso?: (p: number) => void): Promise<Int16Array> {
  const n = datos.length >> 1;
  const veces = correcciones(analisis, tonalidad, fuerza, la4);
  const marcas = marcasDeVoz(datos, analisis.f0);
  progreso?.(0.2);
  await respirar();
  return pegarVoz(datos, analisis.f0, marcas, n, (t) => t, veces, progreso, 0.2);
}
