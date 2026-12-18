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

export const VERSION_CONDICIONES = "2026-12-18";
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
