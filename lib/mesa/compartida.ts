// La Mesa compartida de un proyecto: los efectos de los canales de la canción (pistas y voces) y la
// sección general (volumen general, MASTER, REV y DELAY MASTER) son de todos: lo que uno mueve suena
// igual en todos los aparatos (por la sesión: lib/proyectos/sala) y queda guardado en el proyecto
// (mezcla.json) para el que entre después.
//
// Lo de cada uno no viaja: las dos entradas (su micro, con su TRIM y sus efectos), su ampli y su
// pedalera y MONITOR (lo que oye en sus cascos).

import { AJUSTES_PISTA, conMaestros, EVENTO_AJUSTES, generalCancion, guardarAjustesMesa, guardarAjustesPistas, leerAjustesMesa, leerAjustesPistas, TIPOS_SALA, type AjustesCanal } from "./ajustes";

/** La sección general que se comparte (MONITOR no: es lo que oye cada uno de lo que toca) */
export interface MaestrosCompartidos {
  cancion: number;
  reverb: number;
  delay: number;
}

/**
 * El canal de cada pista de músico de un equipo (lib/pistas/musicos), por su clave: sus efectos y, como en
 * las entradas, su volumen (multiplicador) y su silencio dentro. Son de la canción, no del aparato.
 */
export type MusicosMesa = Record<string, AjustesCanal>;
/** Más de las que caben en una canción (MAX_VOCES): las de una pista borrada se guardan, por si vuelve */
const MAX_MUSICOS = 32;

export interface MezclaMesa {
  /** Los efectos de cada canal de la canción, en el orden de PISTAS */
  pistas: AjustesCanal[];
  general: number;
  maestros: MaestrosCompartidos;
  /** El volumen y el silencio de cada pista (solo en la mezcla guardada en el proyecto) */
  volumen?: number[];
  silencio?: boolean[];
  /** El canal de cada músico (en un equipo; las mezclas de antes de la v208 no lo llevan) */
  musicos?: MusicosMesa;
}

/** Lo que llega de otro aparato tiene que parecerse a lo de aquí: cada número, número; lo que falte, de serie */
function limpiar<T>(x: unknown, plantilla: T): T {
  if (typeof plantilla === "number") return (typeof x === "number" && Number.isFinite(x) ? Math.max(-1e5, Math.min(1e5, x)) : plantilla) as T;
  if (typeof plantilla === "boolean") return (typeof x === "boolean" ? x : plantilla) as T;
  if (typeof plantilla === "string") return (TIPOS_SALA.some((t) => t.id === x) ? x : plantilla) as T;
  if (plantilla && typeof plantilla === "object") {
    const o = (x && typeof x === "object" && !Array.isArray(x) ? x : {}) as Record<string, unknown>;
    const r: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(plantilla)) r[k] = limpiar(o[k], v);
    return r as T;
  }
  return plantilla;
}

export const sanearCanal = (x: unknown): AjustesCanal | null => (x && typeof x === "object" && !Array.isArray(x) ? limpiar(x, AJUSTES_PISTA) : null);

/** El canal de un músico que llega de otro aparato (su volumen, de nada a +12 dB) */
export function sanearMusico(x: unknown): AjustesCanal | null {
  const a = sanearCanal(x);
  return a && { ...a, volumen: Math.max(0, Math.min(4, a.volumen)) };
}
/** «cuenta:instrumento:número» (claveMusico) */
export const claveMusicoValida = (k: unknown): k is string => typeof k === "string" && /^[A-Za-z0-9-]{1,64}:[a-z]{1,12}:\d{1,3}$/.test(k);

/** Los canales de los músicos, revisados y siempre en el mismo orden (para compararlos como texto) */
export function sanearMusicos(x: unknown): MusicosMesa {
  const r: MusicosMesa = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return r;
  for (const k of Object.keys(x).filter(claveMusicoValida).sort().slice(0, MAX_MUSICOS)) {
    const a = sanearMusico((x as Record<string, unknown>)[k]);
    if (a) r[k] = a;
  }
  return r;
}

const dbMaestro = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-12, Math.min(12, v)) : 0);
const general = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(4, v)) : null);

export function sanearGeneral(x: { general?: unknown; maestros?: unknown }): { general: number; maestros: MaestrosCompartidos } | null {
  const g = general(x.general);
  const m = (x.maestros && typeof x.maestros === "object" ? x.maestros : null) as Record<string, unknown> | null;
  if (g === null || !m) return null;
  return { general: g, maestros: { cancion: dbMaestro(m.cancion), reverb: dbMaestro(m.reverb), delay: dbMaestro(m.delay) } };
}

export function sanearMezcla(x: unknown, n: number): MezclaMesa | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const g = sanearGeneral(o);
  if (!g || !Array.isArray(o.pistas)) return null;
  const pistas = Array.from({ length: n }, (_, i) => sanearCanal(o.pistas && (o.pistas as unknown[])[i]) ?? structuredClone(AJUSTES_PISTA));
  const volumen = Array.isArray(o.volumen) && o.volumen.length === n && o.volumen.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 2) ? (o.volumen as number[]) : undefined;
  const silencio = Array.isArray(o.silencio) && o.silencio.length === n && o.silencio.every((v) => typeof v === "boolean") ? (o.silencio as boolean[]) : undefined;
  const musicos = sanearMusicos(o.musicos);
  return { pistas, ...g, ...(volumen ? { volumen } : {}), ...(silencio ? { silencio } : {}), ...(Object.keys(musicos).length ? { musicos } : {}) };
}

/**
 * ¿Suenan igual dos mezclas? Los canales de músicos que solo están en una de las dos no cuentan: una
 * mezcla guardada antes de que otro grabara su pista (o de antes de la v208) no dice nada de ella.
 */
export function mismaMezcla(a: unknown, b: unknown, n: number): boolean {
  const x = sanearMezcla(a, n);
  const y = sanearMezcla(b, n);
  if (!x || !y) return false;
  const { musicos: mx = {}, ...rx } = x;
  const { musicos: my = {}, ...ry } = y;
  if (JSON.stringify(rx) !== JSON.stringify(ry)) return false;
  return Object.keys(mx).every((k) => !my[k] || JSON.stringify(mx[k]) === JSON.stringify(my[k]));
}

/** La mezcla de la Mesa de este aparato ahora (lo que oye) */
export function mezclaMesaAhora(n: number): MezclaMesa {
  const a = leerAjustesMesa();
  return { pistas: leerAjustesPistas(n), general: a.general, maestros: { cancion: a.maestros.cancion, reverb: a.maestros.reverb, delay: a.maestros.delay } };
}

/** Lo que suena: el reproductor de la canción */
interface Sonido {
  aplicarPista: (i: number, a: AjustesCanal) => void;
  volumenGeneral: (v: number) => void;
}

const avisarMesa = () => window.dispatchEvent(new Event(EVENTO_AJUSTES));

/** Los efectos de un canal de la canción que ha movido otro: se guardan, suenan y la Mesa se entera */
export function ponerCanalMesa(i: number, a: AjustesCanal, n: number, sonido: Sonido | null) {
  const lista = leerAjustesPistas(n);
  lista[i] = a;
  guardarAjustesPistas(lista);
  sonido?.aplicarPista(i, conMaestros(a, leerAjustesMesa().maestros));
  avisarMesa();
}

/** La sección general que ha movido otro (MONITOR se queda como estaba) */
export function ponerGeneralMesa(g: { general: number; maestros: MaestrosCompartidos }, n: number, sonido: Sonido | null) {
  const antes = leerAjustesMesa();
  const a = { ...antes, general: g.general, maestros: { ...antes.maestros, ...g.maestros } };
  guardarAjustesMesa(a);
  sonido?.volumenGeneral(generalCancion(a));
  // (REV y DELAY MASTER tocan los efectos de todos los canales)
  if (a.maestros.reverb !== antes.maestros.reverb || a.maestros.delay !== antes.maestros.delay) leerAjustesPistas(n).forEach((c, i) => sonido?.aplicarPista(i, conMaestros(c, a.maestros)));
  avisarMesa();
}

/** Una mezcla entera (al entrar: la del proyecto o la de quien ya estaba) */
export function ponerMezclaMesa(m: MezclaMesa, n: number, sonido: Sonido | null) {
  guardarAjustesPistas(m.pistas.slice(0, n));
  const antes = leerAjustesMesa();
  const a = { ...antes, general: m.general, maestros: { ...antes.maestros, ...m.maestros } };
  guardarAjustesMesa(a);
  sonido?.volumenGeneral(generalCancion(a));
  m.pistas.slice(0, n).forEach((c, i) => sonido?.aplicarPista(i, conMaestros(c, a.maestros)));
  avisarMesa();
}

/** Otro ha movido algo de la Mesa: su inicial sale un momento junto a ello (components/ConsolaMesa) */
export const EVENTO_AJENO = "galileo:mesa-ajena";
export interface Ajeno {
  /** El canal de la Mesa (0 a 7, como en la foto), la sección general o la pista de un músico («m:» y su clave) */
  donde: number | "general" | `m:${string}`;
  texto: string;
  color: string;
}
export const avisarAjeno = (a: Ajeno) => window.dispatchEvent(new CustomEvent<Ajeno>(EVENTO_AJENO, { detail: a }));
