// Quién está detrás de Galileo y qué versión de las condiciones y de la privacidad vale ahora. Lo usan
// las páginas /condiciones y /privacidad, la casilla de la invitación, el aviso para aceptarlas una vez
// (components/AvisosCuenta) y el servidor (app/api/cuenta, app/api/invitacion), que guarda en la cuenta
// qué versión aceptó cada uno y cuándo.
//
// Si cambian los textos de verdad (no una errata), sube VERSION_CONDICIONES: a todos se les pedirá
// aceptarlas otra vez.

export const RESPONSABLE = {
  nombre: "Leonardo Ferrand",
  documento: "NIE X4434005L",
  /** Para pedir los datos, corregirlos, borrarlos o quejarse (vacío: solo «Mis datos» de la app) */
  correo: "ferrandleonardo@gmail.com",
};

export const VERSION_CONDICIONES = "2026-12-18.2";
export const FECHA_CONDICIONES = "18 de diciembre de 2026";

/** Los permisos que se piden antes de que algo tuyo salga de tu aparato (lib/cuenta/permisos) */
export type Permiso = "nube" | "equipo" | "camara";
export const PERMISOS: Permiso[] = ["nube", "equipo", "camara"];

/** Lo que se guarda en la cuenta (app_metadata.galileo: solo lo escribe el servidor) */
export interface CuentaGalileo {
  condiciones?: { version: string; fecha: string };
  permisos?: Partial<Record<Permiso, string>>;
}

export const esPermiso = (x: unknown): x is Permiso => x === "nube" || x === "equipo" || x === "camara";

/**
 * Los equipos de OBRA VOLUNTARIA (los marca quien los crea): lo que se graba y se crea en ellos se dona,
 * sin cobrar, a esta entidad. Cada músico lo acepta para entrar (y los que ya estaban, una vez); queda
 * cedido cuando quien creó el equipo lo da por terminado (y entonces ya no se cambia nada). Si cambia el
 * texto de la donación de verdad, sube VERSION_DONACION: a los músicos de esos equipos se les pedirá otra vez.
 */
export const DONACION = {
  /** Su nombre legal en España (el que figura como responsable de sus datos en jw.org) */
  entidad: "Testigos Cristianos de Jehová",
  /** Cómo la llama todo el mundo */
  comun: "la sucursal de España de los Testigos de Jehová",
  direccion: "Ctra. M-108 Torrejón-Ajalvir, km 5, 28864 Ajalvir (Madrid)",
};
export const VERSION_DONACION = "2026-12-18";
/** La frase de la casilla (la misma en la invitación y al entrar): lo que acepta cada músico */
export const TEXTO_DONACION = `Participo de forma voluntaria y sin cobrar, y dono a ${DONACION.entidad} (${DONACION.comun}) lo que grabe y cree en este equipo, para que lo use sin ánimo de lucro.`;
