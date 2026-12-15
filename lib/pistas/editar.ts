// Editar una toma como en un estudio: recortar sus bordes, cortarla en trozos (en la línea que
// avanza) y borrar el trozo que sobra. Todo en fotogramas desde el principio de la toma.
//
// - Recortar: se queda con [ini, fin); la toma empieza más tarde o acaba antes.
// - Cortar: solo apunta dónde (`cortes` de la ficha); el sonido no cambia.
// - Borrar un trozo: si toca un borde, es recortar; si está en medio, ese trozo se calla.
// - Mover un trozo: va entero (sin estirarlo) a otro sitio; donde estaba queda silencio y, si pisa lo
//   de al lado, va encima. Si se sale por un lado, la toma crece por ese lado.
// Cada borde nuevo lleva un fundido de 5 ms para que no chasquee.

import { FRECUENCIA, type TomaCancion } from "./tipos";

/** Lo más corto que puede quedar una toma o un trozo (50 ms) */
export const MINIMO = Math.round(FRECUENCIA * 0.05);
const FUNDIDO = Math.round(FRECUENCIA * 0.005);

export type Edicion =
  | { tipo: "recortar"; ini: number; fin: number }
  | { tipo: "cortar"; en: number }
  | { tipo: "borrar"; ini: number; fin: number }
  /** `d`: cuántos fotogramas se mueve (negativo: antes) */
  | { tipo: "mover"; ini: number; fin: number; d: number };

/** Los trozos de una toma entre sus cortes (fotogramas desde su principio) */
export function piezasDe(t: Pick<TomaCancion, "frames" | "cortes">): { ini: number; fin: number }[] {
  const puntos = [0, ...(t.cortes ?? []).filter((c) => c > 0 && c < t.frames), t.frames];
  return puntos.slice(1).map((fin, i) => ({ ini: puntos[i], fin }));
}

const entre = (v: number, a: number, b: number) => Math.max(a, Math.min(b, Math.round(v)));

/** Un fundido de entrada (sube) o de salida (baja) en [de, a) fotogramas, intercalado estéreo */
function fundir(d: Int16Array, de: number, a: number, entrada: boolean) {
  const n = a - de;
  for (let i = 0; i < n; i++) {
    const g = entrada ? (i + 1) / (n + 1) : 1 - (i + 1) / (n + 1);
    d[(de + i) * 2] = Math.round(d[(de + i) * 2] * g);
    d[(de + i) * 2 + 1] = Math.round(d[(de + i) * 2 + 1] * g);
  }
}

/** El sonido de [ini, fin), con fundidos en los bordes nuevos */
export function recortarSonido(d: Int16Array, ini: number, fin: number): Int16Array {
  const frames = d.length >> 1;
  const a = entre(ini, 0, frames);
  const b = entre(fin, a, frames);
  const out = d.slice(a * 2, b * 2);
  const n = b - a;
  if (a > 0) fundir(out, 0, Math.min(FUNDIDO, n), true);
  if (b < frames) fundir(out, n - Math.min(FUNDIDO, n), n, false);
  return out;
}

/** El sonido con [ini, fin) callado, con fundidos a cada lado */
export function callarSonido(d: Int16Array, ini: number, fin: number): Int16Array {
  const frames = d.length >> 1;
  const a = entre(ini, 0, frames);
  const b = entre(fin, a, frames);
  const out = d.slice();
  out.fill(0, a * 2, b * 2);
  fundir(out, a - Math.min(FUNDIDO, a), a, false);
  fundir(out, b, b + Math.min(FUNDIDO, frames - b), true);
  return out;
}

/** La ficha tras quedarse con [ini, fin): empieza más tarde, dura menos y sus cortes se corren */
export function fichaRecortada(t: TomaCancion, ini: number, fin: number, ver: string): TomaCancion {
  const frames = fin - ini;
  const cortes = (t.cortes ?? []).map((c) => c - ini).filter((c) => c >= MINIMO && c <= frames - MINIMO);
  return { ...t, desde: t.desde + ini, frames, cortes: cortes.length ? cortes : undefined, ver };
}

/** La ficha con un corte más en `en`, o null si cae muy cerca de un borde o de otro corte */
export function conCorte(t: TomaCancion, en: number): TomaCancion | null {
  const c = Math.round(en);
  if (c < MINIMO || c > t.frames - MINIMO) return null;
  const ya = t.cortes ?? [];
  if (ya.some((x) => Math.abs(x - c) < MINIMO)) return null;
  return { ...t, cortes: [...ya, c].sort((a, b) => a - b) };
}

/** Lo que hay que hacer para borrar el trozo [ini, fin): recortar (si toca un borde) o callarlo */
export function comoBorrar(t: Pick<TomaCancion, "frames">, ini: number, fin: number): { tipo: "recortar"; ini: number; fin: number } | { tipo: "callar"; ini: number; fin: number } | null {
  const a = entre(ini, 0, t.frames);
  const b = entre(fin, a, t.frames);
  const alPrincipio = a <= MINIMO;
  const alFinal = b >= t.frames - MINIMO;
  if (alPrincipio && alFinal) return null;
  if (alPrincipio) return { tipo: "recortar", ini: b, fin: t.frames };
  if (alFinal) return { tipo: "recortar", ini: 0, fin: a };
  return { tipo: "callar", ini: a, fin: b };
}

/**
 * El sonido con el trozo [ini, fin) movido `paso` fotogramas, entero: donde estaba queda silencio y,
 * donde va, suena él (encima de lo que hubiera, con un fundido de 5 ms en sus bordes). Si se sale por
 * delante, la toma empieza antes: `empieza` (0 o negativo, en fotogramas de la toma de antes).
 */
export function moverTrozo(d: Int16Array, ini: number, fin: number, paso: number): { datos: Int16Array; empieza: number } {
  const frames = d.length >> 1;
  const a0 = entre(ini, 0, frames);
  const b0 = entre(fin, a0, frames);
  const n = b0 - a0;
  const trozo = d.slice(a0 * 2, b0 * 2);
  const hueco = callarSonido(d, a0, b0);
  const a = a0 + Math.round(paso);
  const empieza = Math.min(0, a);
  const total = Math.max(frames, a + n) - empieza;
  const out = new Int16Array(total * 2);
  out.set(hueco, -empieza * 2);
  const A = a - empieza;
  const f = Math.min(FUNDIDO, n >> 1);
  for (let i = 0; i < n; i++) {
    const g = i < f ? (i + 1) / (f + 1) : i >= n - f ? (n - i) / (f + 1) : 1;
    const k = (A + i) * 2;
    out[k] = Math.round(out[k] * (1 - g) + trozo[i * 2] * g);
    out[k + 1] = Math.round(out[k + 1] * (1 - g) + trozo[i * 2 + 1] * g);
  }
  return { datos: out, empieza };
}

/** Dónde queda el trozo [ini, fin) movido `paso` fotogramas (fotogramas de la toma nueva, que dura `total`) */
export function trozoMovido(ini: number, fin: number, paso: number, total: number): { ini: number; fin: number } {
  const a = Math.max(0, ini + Math.round(paso));
  const b = a + (fin - ini);
  return { ini: a < MINIMO ? 0 : a, fin: b > total - MINIMO ? total : b };
}

/** La ficha tras mover un trozo: empieza antes si se salió por delante, dura lo nuevo y sus cortes son los bordes del trozo movido y los de antes que no lo pisan */
export function fichaMovida(t: TomaCancion, ini: number, fin: number, paso: number, empieza: number, total: number, ver: string): TomaCancion {
  const a = ini + Math.round(paso) - empieza;
  const b = a + (fin - ini);
  const lejos = (c: number) => Math.abs(c - a) >= MINIMO && Math.abs(c - b) >= MINIMO && !(c > a && c < b);
  const antes = [ini, fin, ...(t.cortes ?? [])].map((c) => c - empieza).filter(lejos);
  const todos = [...antes, a, b].filter((c) => c >= MINIMO && c <= total - MINIMO).sort((x, y) => x - y);
  const cortes: number[] = [];
  for (const c of todos) if (!cortes.length || c - cortes[cortes.length - 1] >= MINIMO) cortes.push(c);
  return { ...t, desde: t.desde + empieza, frames: total, cortes: cortes.length ? cortes : undefined, ver };
}
