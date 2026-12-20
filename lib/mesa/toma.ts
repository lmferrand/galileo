// Una toma: lo que grabaste con REC en la Mesa (las entradas con sus efectos), en estéreo.
// `desde` es el segundo de la canción en el que empezó (null si no había canción) y `recorte` las
// muestras del principio que sobran: lo que tarda el sonido en salir por los cascos y en volver
// por la interfaz, para que la toma caiga a tiempo con la canción.

import { crearWav } from "../pistas/wav";
import { ventanaNotas, type NotasPiano } from "../piano/notas";

export interface Toma {
  /** Intercalada: izquierda, derecha, izquierda… (−1 a 1) */
  muestras: Float32Array;
  frecuencia: number;
  desde: number | null;
  recorte: number;
  /** Si es de piano, lo que tocaste: contado (a 44,1 kHz) desde la primera de `muestras`, sin recortar */
  notas?: NotasPiano;
}

/** Las notas de un trozo de la toma (de `ini` a `fin`, muestras suyas sin recortar), contadas desde él */
export function notasDeTrozo(t: Toma, ini: number, fin: number): NotasPiano | undefined {
  const k = 44100 / t.frecuencia;
  return t.notas && ventanaNotas(t.notas, Math.round(ini * k), Math.round(fin * k));
}
/** Las notas de la toma ya recortada, como su sonido (tomaInt16) */
export const notasDeToma = (t: Toma) => notasDeTrozo(t, t.recorte, t.muestras.length / 2);

export const duracionToma = (t: Toma) => Math.max(0, t.muestras.length / 2 - t.recorte) / t.frecuencia;

/** Lo más fuerte que suena, desde esa posición (0–1) */
export function picoDeMuestras(m: Float32Array, desde = 0): number {
  let pico = 0;
  for (let i = desde; i < m.length; i++) {
    const v = Math.abs(m[i]);
    if (v > pico) pico = v;
  }
  return pico;
}

/** Por debajo de esto (−60 dB) no ha entrado sonido */
const SIN_SONIDO = 0.001;
/**
 * Una toma que ha entrado baja se sube sola (como el nivel automático de los estudios de bolsillo):
 * su pico a −3 dB, +20 dB como mucho. Si ya entra bien (pico de −6 dB o más) no se toca. Mira desde
 * `desde` (lo de antes es lo que se recorta). Devuelve los dB que se ha subido, o null si no tiene
 * sonido.
 */
export function nivelarToma(m: Float32Array, desde = 0): number | null {
  const pico = picoDeMuestras(m, desde);
  if (pico < SIN_SONIDO) return null;
  if (pico >= 0.5) return 0;
  const veces = Math.min(10, 0.708 / pico);
  for (let i = 0; i < m.length; i++) m[i] *= veces;
  return 20 * Math.log10(veces);
}

/** La toma ya recortada y pasada a otra frecuencia (interpolando), intercalada. */
export function tomaA(t: Toma, frecuencia: number): Float32Array {
  const frames = t.muestras.length / 2 - t.recorte;
  if (frames <= 0) return new Float32Array(0);
  const paso = t.frecuencia / frecuencia;
  const n = Math.floor(frames / paso);
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const p = t.recorte + i * paso;
    const a = Math.floor(p);
    const f = p - a;
    const b = Math.min(a + 1, t.muestras.length / 2 - 1);
    out[i * 2] = t.muestras[a * 2] * (1 - f) + t.muestras[b * 2] * f;
    out[i * 2 + 1] = t.muestras[a * 2 + 1] * (1 - f) + t.muestras[b * 2 + 1] * f;
  }
  return out;
}

/** La toma ya recortada, a otra frecuencia y en Int16 (intercalada): para guardarla o comprimirla. */
export function tomaInt16(t: Toma, frecuencia: number): Int16Array {
  const f = tomaA(t, frecuencia);
  const s = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const v = Math.round(f[i] * 32767);
    s[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
  }
  return s;
}

/** Solo la toma, en WAV */
export function wavDeToma(t: Toma): Blob {
  const frames = t.muestras.length / 2 - t.recorte;
  const s = new Int16Array(Math.max(0, frames) * 2);
  for (let i = 0; i < s.length; i++) {
    const v = Math.round(t.muestras[t.recorte * 2 + i] * 32767);
    s[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
  }
  return crearWav(s, t.frecuencia);
}
