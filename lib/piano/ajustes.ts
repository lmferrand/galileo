// El sonido del piano: cuál de los pianos de cola y sus efectos (lib/piano/efectos). Se recuerda en el
// aparato, y cada toma guarda el suyo con sus notas para poder volver a sacar su sonido (o cambiarlo).
// De serie todo está a cero: el piano suena tal como se grabó.

import { TIPOS_SALA, type TipoSala } from "../mesa/ajustes";
import { esPiano, type PianoId } from "./pianos";

export interface AjustesPiano {
  piano: PianoId;
  /** La tapa: 1, abierta del todo (tal como se grabó); 0, cerrada */
  tapa: number;
  /** Con el pedal pisado, lo que responden las demás cuerdas (0 a 1) */
  resonancia: number;
  /** Lo ancho que suena: 0, en el centro; 1, tal cual; hasta 1,6 */
  ancho: number;
  /** En dB (0 = tal cual) */
  eq: { graves: number; cuerpo: number; presencia: number; aire: number };
  /** 0 (nada) a 1 */
  compresor: number;
  sala: { tipo: TipoSala; mezcla: number };
}

export const ANCHO_MAX = 1.6;
export const EQ_MAX = 12;

export type EfectosPiano = Omit<AjustesPiano, "piano">;
const TAL_CUAL: EfectosPiano = { tapa: 1, resonancia: 0, ancho: 1, eq: { graves: 0, cuerpo: 0, presencia: 0, aire: 0 }, compresor: 0, sala: { tipo: "sala", mezcla: 0 } };
export const PIANO_DE_SERIE: AjustesPiano = { piano: "concierto", ...TAL_CUAL };

/** Puntos de partida: ponen los efectos, no cambian de piano */
export const SONIDOS_PIANO: readonly { nombre: string; efectos: EfectosPiano }[] = [
  { nombre: "Tal cual", efectos: TAL_CUAL },
  { nombre: "Sala de conciertos", efectos: { tapa: 1, resonancia: 0.5, ancho: 1.1, eq: { graves: 0.5, cuerpo: 0, presencia: 0, aire: 0.5 }, compresor: 0, sala: { tipo: "sala", mezcla: 0.3 } } },
  { nombre: "Balada", efectos: { tapa: 0.6, resonancia: 0.6, ancho: 1, eq: { graves: 1, cuerpo: 0.5, presencia: -1, aire: 0.5 }, compresor: 0.25, sala: { tipo: "sala", mezcla: 0.28 } } },
  { nombre: "Pop brillante", efectos: { tapa: 1, resonancia: 0.2, ancho: 1.2, eq: { graves: -2, cuerpo: -2, presencia: 3, aire: 3 }, compresor: 0.5, sala: { tipo: "placa", mezcla: 0.14 } } },
  { nombre: "Club de jazz", efectos: { tapa: 0.7, resonancia: 0.3, ancho: 0.8, eq: { graves: 1.5, cuerpo: 1, presencia: 0.5, aire: -2 }, compresor: 0.3, sala: { tipo: "habitacion", mezcla: 0.22 } } },
  { nombre: "Película", efectos: { tapa: 0.35, resonancia: 0.9, ancho: 1.4, eq: { graves: 3, cuerpo: 0, presencia: -2, aire: 0 }, compresor: 0.35, sala: { tipo: "catedral", mezcla: 0.42 } } },
];

const igual = (a: number, b: number) => Math.abs(a - b) < 0.005;
/** ¿Los efectos son justo los de este punto de partida? */
export const esSonido = (a: AjustesPiano, e: EfectosPiano) =>
  igual(a.tapa, e.tapa) &&
  igual(a.resonancia, e.resonancia) &&
  igual(a.ancho, e.ancho) &&
  (["graves", "cuerpo", "presencia", "aire"] as const).every((k) => igual(a.eq[k], e.eq[k])) &&
  igual(a.compresor, e.compresor) &&
  igual(a.sala.mezcla, e.sala.mezcla) &&
  (a.sala.mezcla === 0 || a.sala.tipo === e.sala.tipo);

const num = (v: unknown, min: number, max: number, si: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : si);
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

/** Unos ajustes guardados o que vienen de otro aparato, revisados mando a mando */
export function sanearPiano(x: unknown): AjustesPiano {
  const o = obj(x);
  const eq = obj(o.eq);
  const sala = obj(o.sala);
  const s = PIANO_DE_SERIE;
  return {
    piano: esPiano(o.piano) ? o.piano : s.piano,
    tapa: num(o.tapa, 0, 1, s.tapa),
    resonancia: num(o.resonancia, 0, 1, s.resonancia),
    ancho: num(o.ancho, 0, ANCHO_MAX, s.ancho),
    eq: {
      graves: num(eq.graves, -EQ_MAX, EQ_MAX, 0),
      cuerpo: num(eq.cuerpo, -EQ_MAX, EQ_MAX, 0),
      presencia: num(eq.presencia, -EQ_MAX, EQ_MAX, 0),
      aire: num(eq.aire, -EQ_MAX, EQ_MAX, 0),
    },
    compresor: num(o.compresor, 0, 1, s.compresor),
    sala: { tipo: TIPOS_SALA.some((t) => t.id === sala.tipo) ? (sala.tipo as TipoSala) : s.sala.tipo, mezcla: num(sala.mezcla, 0, 1, s.sala.mezcla) },
  };
}

const CLAVE = "clavija:piano:v1";
export function leerAjustesPiano(): AjustesPiano {
  try {
    return sanearPiano(JSON.parse(localStorage.getItem(CLAVE) ?? "null"));
  } catch {
    return sanearPiano(null);
  }
}
export function guardarAjustesPiano(a: AjustesPiano) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(a));
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
}
