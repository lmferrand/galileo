// El instrumento de cada músico: lo elige la primera vez que abre Galileo (en la foto del estudio) y
// desde entonces Galileo abre con él. Se guarda con su cuenta, si ha entrado (en sus datos de Supabase:
// vale en todos sus aparatos), y en este aparato. Sin cuenta, solo en este aparato.
//
// Las guitarras y el bajo abren el afinador con su pala; el piano, la voz y la batería no se afinan:
// Galileo abre en el Estudio (solo al abrir la app, no al tocar «Afinar» después).

import { INSTRUMENTOS, type InstrumentoId } from "./instrumentos";

export type OtroInstrumento = "piano" | "microfono" | "bateria";
export type MiInstrumento = InstrumentoId | OtroInstrumento;

const OTROS: string[] = ["piano", "microfono", "bateria"];

/** Para elegirlo en Ajustes, en el orden de la foto */
export const MIS_INSTRUMENTOS: { id: MiInstrumento; nombre: string }[] = [
  { id: "acustica", nombre: "Guitarra acústica" },
  { id: "electrica", nombre: "Guitarra eléctrica" },
  { id: "bajo", nombre: "Bajo" },
  { id: "piano", nombre: "Piano o teclado" },
  { id: "microfono", nombre: "Voz" },
  { id: "bateria", nombre: "Batería" },
];
const CLAVE = "galileo:mi-instrumento";
/** Donde la nube guarda la sesión en el aparato (lib/nube/cliente) */
const CLAVE_SESION = "clavija-sesion";

const valido = (v: unknown): v is MiInstrumento => typeof v === "string" && (INSTRUMENTOS.some((i) => i.id === v) || OTROS.includes(v));
export const esOtro = (v: MiInstrumento): v is OtroInstrumento => OTROS.includes(v);

/** La cuenta con la que se ha entrado en este aparato (sin pedir nada a la red) */
function cuenta(): { id: string; instrumento: unknown } | null {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE_SESION) ?? "null") as { user?: { id?: unknown; user_metadata?: { instrumento?: unknown } } } | null;
    const u = s?.user;
    return u && typeof u.id === "string" ? { id: u.id, instrumento: u.user_metadata?.instrumento } : null;
  } catch {
    return null;
  }
}

function guardados(): Record<string, unknown> {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE) ?? "{}") as unknown;
    return x && typeof x === "object" ? (x as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** El instrumento de quien usa el aparato ahora (el de su cuenta, si ha entrado); null = aún no lo ha elegido */
export function leerMiInstrumento(): MiInstrumento | null {
  const c = cuenta();
  if (c && valido(c.instrumento)) return c.instrumento;
  const g = guardados()[c ? c.id : "aparato"];
  return valido(g) ? g : null;
}

export function guardarMiInstrumento(id: MiInstrumento) {
  const c = cuenta();
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ ...guardados(), [c ? c.id : "aparato"]: id }));
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
  // (con su cuenta, para sus otros aparatos; si no hay red, se queda en este)
  if (c) void import("@/lib/nube/cliente").then(({ nube }) => nube().auth.updateUser({ data: { instrumento: id } })).catch(() => undefined);
}

let decidido = false;
/**
 * ¿Es esta la pantalla con la que se ha abierto la app («/»)? Solo la primera vez que se pregunta en la
 * visita: así, a quien toca el piano se le lleva al Estudio al abrir, pero «Afinar» sigue abriendo el afinador.
 */
export function abiertaPorElInicio(): boolean {
  if (decidido) return false;
  decidido = true;
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return !!nav && new URL(nav.name).pathname === "/";
  } catch {
    return false;
  }
}
