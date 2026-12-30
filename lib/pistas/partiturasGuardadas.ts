// Las partituras corregidas a mano, guardadas en este aparato: una por canción, por pista o toma y por
// instrumento. Solo se guardan al cambiar algo; las demás se vuelven a escuchar (tarda un segundo).

import { ponerManos } from "./manos";
import { DIVISIONES, REGISTROS, type FuentePartitura, type InstrumentoPartitura, type NotaEscrita, type Partitura } from "./partitura";

const PREFIJO = "galileo:partitura:";
export const claveFuente = (f: FuentePartitura) => ("toma" in f ? `t:${f.toma}` : `p:${f.pista}`);
const clave = (cancion: string, f: FuentePartitura, i: InstrumentoPartitura) => `${PREFIJO}${cancion}:${claveFuente(f)}:${i}`;

/** La guardada (null: no hay, o no se entiende) */
export function leerPartitura(cancion: string, f: FuentePartitura, i: InstrumentoPartitura): Partitura | null {
  try {
    const g = JSON.parse(localStorage.getItem(clave(cancion, f, i)) ?? "null") as (Omit<Partitura, "notas"> & { n: number[]; izq?: string; cu?: string; partes?: number }) | null;
    if (!g || !Array.isArray(g.n) || !Array.isArray(g.golpes) || g.golpes.length < 2 || g.instrumento !== i) return null;
    let notas: NotaEscrita[] = [];
    // (las de antes de los tresillos contaban en semicorcheas: cuatro por tiempo)
    const k3 = DIVISIONES / (g.partes ?? 4);
    for (let k = 0; k + 2 < g.n.length; k += 3) notas.push({ midi: g.n[k], q: g.n[k + 1] * k3, d: g.n[k + 2] * k3, ...(g.izq?.[k / 3] === "1" ? { izq: true } : {}), ...(/\d/.test(g.cu?.[k / 3] ?? "") ? { cuerda: Number(g.cu![k / 3]) } : {}) });
    // (las de piano de antes de los dos pentagramas no decían de qué mano es cada nota)
    if (REGISTROS[i].dosManos && typeof g.izq !== "string") notas = ponerManos(notas);
    return { instrumento: i, notas, compas: g.compas, uno: g.uno, golpes: g.golpes, bpm: g.bpm, tonalidad: g.tonalidad, corregida: true };
  } catch {
    return null;
  }
}

/** Guarda la corregida. false: no cabe (memoria del navegador llena) */
export function guardarPartitura(cancion: string, f: FuentePartitura, p: Partitura): boolean {
  try {
    // (las notas, en una sola fila de números; los golpes, a la décima de milisegundo: ocupa poco)
    const { notas, golpes, compas, uno, bpm, tonalidad, instrumento } = p;
    const n = notas.flatMap((x) => [x.midi, x.q, x.d]);
    // (en el piano, de qué mano es cada una: un 1 las de la izquierda)
    const izq = REGISTROS[instrumento].dosManos ? notas.map((x) => (x.izq ? "1" : "0")).join("") : undefined;
    // (en guitarra y bajo, las cuerdas puestas a mano: una cifra por nota, «-» las que elige Galileo)
    const cu = notas.some((x) => x.cuerda !== undefined) ? notas.map((x) => x.cuerda ?? "-").join("") : undefined;
    localStorage.setItem(clave(cancion, f, instrumento), JSON.stringify({ instrumento, n, izq, cu, partes: DIVISIONES, compas, uno, golpes: golpes.map((s) => Math.round(s * 1e4) / 1e4), bpm, tonalidad }));
    return true;
  } catch {
    return false;
  }
}

/** Al borrar una canción, sus partituras también */
export function olvidarPartituras(cancion: string) {
  try {
    const suyas = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k?.startsWith(`${PREFIJO}${cancion}:`));
    for (const k of suyas) if (k) localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento */
  }
}
