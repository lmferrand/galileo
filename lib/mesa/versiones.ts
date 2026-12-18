// Las versiones guardadas de la mezcla de la Mesa («Mezcla 1», «Más voz»…), para compararlas (A/B)
// sin parar la canción. Cada versión es la mezcla entera de los canales de la canción: volumen,
// silencio y efectos de cada uno, y la sección general (lib/mesa/compartida).
//
// En una canción tuya se guardan en este aparato, con la canción; en la de un equipo, en el equipo
// (las ven y las ponen todos: app/api/proyectos, «guardarVersion»).

import { sanearMezcla } from "./compartida";

export interface VersionMezcla {
  id: string;
  nombre: string;
  creada: number;
  /** Quién la guardó (en un equipo) */
  autor?: string;
  autorNombre?: string;
  /** La mezcla tal cual (se revisa al ponerla) */
  mezcla: unknown;
}

/** Cuántas caben por canción (en un equipo lo mira también el servidor) */
export const MAX_VERSIONES = 40;

const clave = (cancion: string) => `galileo:mezclas:${cancion}`;

export function leerVersionesLocales(cancion: string): VersionMezcla[] {
  try {
    const x = JSON.parse(localStorage.getItem(clave(cancion)) ?? "[]");
    if (!Array.isArray(x)) return [];
    return x.filter((v): v is VersionMezcla => !!v && typeof v === "object" && typeof v.id === "string" && typeof v.nombre === "string" && typeof v.creada === "number");
  } catch {
    return [];
  }
}

/** Devuelve false si no cabe (sin espacio en el aparato) */
export function guardarVersionesLocales(cancion: string, lista: VersionMezcla[]): boolean {
  try {
    if (lista.length === 0) localStorage.removeItem(clave(cancion));
    else localStorage.setItem(clave(cancion), JSON.stringify(lista));
    return true;
  } catch {
    return false;
  }
}

/** Una versión nueva (de este aparato) */
export const nuevaVersion = (nombre: string, mezcla: unknown): VersionMezcla => ({
  id: `${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`,
  nombre,
  creada: Date.now(),
  mezcla,
});

/** Al borrar la canción, sus versiones también */
export function olvidarVersiones(cancion: string) {
  try {
    localStorage.removeItem(clave(cancion));
  } catch {
    /* sin almacenamiento */
  }
}

/** Para saber si dos mezclas suenan igual (null: no es una mezcla) */
export function huellaMezcla(m: unknown, canales: number): string | null {
  const s = sanearMezcla(m, canales);
  return s ? JSON.stringify(s) : null;
}

/** «Mezcla N» con el primer número libre */
export function nombreLibre(lista: { nombre: string }[]): string {
  const usados = new Set(lista.map((v) => v.nombre.trim().toLowerCase()));
  let n = lista.length + 1;
  while (usados.has(`mezcla ${n}`)) n++;
  return `Mezcla ${n}`;
}
