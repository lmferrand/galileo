// Las cuerdas con que se toca una parte de guitarra o de bajo: su afinación (las del afinador, las propias y el
// bajo de 5 cuerdas) y su cejilla. De ellas salen los números de la tablatura y qué notas se le pueden oír. Se
// eligen en la partitura y se recuerdan en este aparato, para cada pista o toma de cada canción.

import { afinacionesDe, estandarDe, NOMBRE_GRUPO, ORDEN_GRUPOS, type Afinacion } from "../afinaciones";
import { nombreNota, type Notacion } from "../notas";
import { leerPreferencias } from "../preferencias";
import type { FuentePartitura, InstrumentoPartitura } from "./partitura";

export type ConCuerdas = "guitarra" | "bajo";
export const tieneCuerdas = (i: InstrumentoPartitura): i is ConCuerdas => i === "guitarra" || i === "bajo";

/** Lo elegido: qué afinación (su id) y en qué traste va la cejilla (0: sin ella) */
export interface Cuerdas {
  afinacion: string;
  cejilla: number;
}
/** Hasta qué traste se puede poner la cejilla */
export const CEJILLA_MAX = 9;
/** Los trastes del mástil */
const TRASTES = 22;

/** (solo en la partitura: la pala del afinador es de cuatro cuerdas) */
const BAJO_DE_CINCO: Afinacion = { id: "bajo-cinco", nombre: "5 cuerdas", grupo: "otras", familia: "bajo", notas: [23, 28, 33, 38, 43], nota: "Con una cuerda más, en Si" };

/** Todas las que se pueden elegir, en sus grupos */
export function afinacionesPara(i: ConCuerdas): { grupo: string; lista: Afinacion[] }[] {
  const propias = leerPreferencias().propias.filter((a) => (a.familia ?? "guitarra") === i);
  const todas = [...propias, ...afinacionesDe(i), ...(i === "bajo" ? [BAJO_DE_CINCO] : [])];
  return ORDEN_GRUPOS.map((g) => ({ grupo: NOMBRE_GRUPO[g], lista: todas.filter((a) => a.grupo === g) })).filter((g) => g.lista.length > 0);
}

/** La afinación elegida (la estándar, si era una propia que ya no está) */
export const afinacionDe = (i: ConCuerdas, c: Cuerdas): Afinacion =>
  afinacionesPara(i)
    .flatMap((g) => g.lista)
    .find((a) => a.id === c.afinacion) ?? estandarDe(i);

/** El mástil que ve la tablatura: cada cuerda al aire (con la cejilla puesta), de arriba (la 1.ª) abajo, y cuántos trastes quedan */
export interface Mastil {
  aire: number[];
  trastes: number;
}
export const mastilDe = (i: ConCuerdas, c: Cuerdas): Mastil => ({
  aire: afinacionDe(i, c)
    .notas.map((n) => n + c.cejilla)
    .reverse(),
  trastes: TRASTES - c.cejilla,
});

/** «Afinación: Drop D (Re La Re Sol Si Mi) · Cejilla en el 2», para el PDF (null: la estándar y sin cejilla, no hace falta decirlo) */
export function textoCuerdas(i: ConCuerdas, c: Cuerdas, notacion: Notacion): string | null {
  const a = afinacionDe(i, c);
  const partes: string[] = [];
  if (a.id !== estandarDe(i).id) partes.push(`Afinación: ${a.nombre} (${a.notas.map((n) => nombreNota(n, notacion, a.bemoles)).join(" ")})`);
  if (c.cejilla) partes.push(`Cejilla en el ${c.cejilla}`);
  return partes.length ? partes.join(" · ") : null;
}

// ——— Lo que se recuerda ———

const PREFIJO = "galileo:cuerdas:";
const clave = (cancion: string, f: FuentePartitura, i: ConCuerdas) => `${PREFIJO}${cancion}:${"toma" in f ? `t:${f.toma}` : `p:${f.pista}`}:${i}`;

export function leerCuerdas(cancion: string, f: FuentePartitura, i: ConCuerdas): Cuerdas {
  const normal: Cuerdas = { afinacion: estandarDe(i).id, cejilla: 0 };
  try {
    const g = JSON.parse(localStorage.getItem(clave(cancion, f, i)) ?? "null") as Partial<Cuerdas> | null;
    if (!g) return normal;
    return {
      afinacion: typeof g.afinacion === "string" ? g.afinacion : normal.afinacion,
      cejilla: Number.isInteger(g.cejilla) && g.cejilla! >= 0 && g.cejilla! <= CEJILLA_MAX ? g.cejilla! : 0,
    };
  } catch {
    return normal;
  }
}

export function guardarCuerdas(cancion: string, f: FuentePartitura, i: ConCuerdas, c: Cuerdas) {
  try {
    if (c.afinacion === estandarDe(i).id && !c.cejilla) localStorage.removeItem(clave(cancion, f, i));
    else localStorage.setItem(clave(cancion, f, i), JSON.stringify(c));
  } catch {
    /* sin almacenamiento: vale hasta que se cierre */
  }
}

/** Al borrar una canción, sus afinaciones también */
export function olvidarCuerdas(cancion: string) {
  try {
    const suyas = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k?.startsWith(`${PREFIJO}${cancion}:`));
    for (const k of suyas) if (k) localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento */
  }
}
