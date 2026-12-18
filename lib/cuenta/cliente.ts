// Tu cuenta en el aparato: si has aceptado las condiciones de ahora, tus permisos (nube, equipo, cámara)
// y «Mis datos». Lo que vale es lo que guarda el servidor en la cuenta (app/api/cuenta): aquí se lee de la
// sesión y, tras cada cambio, se refresca.
//
// asegurarPermiso(): antes de que algo tuyo salga del aparato (subir a la nube, entrar en un equipo,
// encender la cámara o el micro en la llamada). La primera vez pregunta (components/AvisosCuenta pinta la
// pregunta); si dices que no, no sale nada.

import type { User } from "@supabase/supabase-js";
import { llamar, nube, sesionActual } from "@/lib/nube/cliente";
import { VERSION_CONDICIONES, type CuentaGalileo, type Permiso } from "@/lib/legal";

export const cuentaDeUsuario = (u: Pick<User, "app_metadata"> | null | undefined): CuentaGalileo =>
  ((u?.app_metadata ?? {}) as { galileo?: CuentaGalileo }).galileo ?? {};
export const haAceptado = (u: Pick<User, "app_metadata"> | null | undefined) => cuentaDeUsuario(u).condiciones?.version === VERSION_CONDICIONES;

/** Vuelve a leer la cuenta (lo que acaba de cambiar el servidor) */
async function refrescar() {
  await nube()
    .auth.refreshSession()
    .catch(() => undefined);
}

const cuenta = <T>(cuerpo: Record<string, unknown>) => llamar<T>("/api/cuenta", cuerpo);

export async function aceptarCondiciones() {
  await cuenta({ accion: "aceptar", version: VERSION_CONDICIONES });
  await refrescar();
}

export async function cambiarPermiso(permiso: Permiso, dar: boolean) {
  await cuenta({ accion: "permiso", permiso, dar });
  await refrescar();
}

export const misDatos = async () => (await cuenta<{ datos: unknown }>({ accion: "datos" })).datos;

export async function borrarMiCuenta() {
  await cuenta({ accion: "borrar", confirmar: "BORRAR" });
  // (la cuenta ya no existe: la sesión de este aparato se cierra sin preguntar al servidor)
  await nube()
    .auth.signOut({ scope: "local" })
    .catch(() => undefined);
}

// ---------- Pedir un permiso la primera vez ----------
type Pedidor = (p: Permiso) => Promise<boolean>;
let pedidor: Pedidor | null = null;
const enCurso = new Map<Permiso, Promise<void>>();

/** components/AvisosCuenta se apunta aquí para pintar la pregunta */
export function registrarPedidor(f: Pedidor | null) {
  pedidor = f;
}

export const SIN_PERMISO: Record<Permiso, string> = {
  nube: "No se ha subido: Galileo necesita tu permiso para guardar tus canciones en tu nube.",
  equipo: "Para trabajar en un equipo, Galileo necesita tu permiso para compartir con sus músicos lo que hagas en él.",
  camara: "Sin tu permiso, tu cámara y tu micro siguen apagados en la llamada.",
};

/** Sigue si ya diste el permiso; si no, lo pregunta. Si dices que no (o no hay sesión), lanza un error. */
export function asegurarPermiso(permiso: Permiso): Promise<void> {
  const ya = enCurso.get(permiso);
  if (ya) return ya;
  const p = (async () => {
    const s = await sesionActual();
    if (!s) return; // (sin cuenta no sale nada: lo que venga detrás pedirá entrar)
    if (cuentaDeUsuario(s.user).permisos?.[permiso]) return;
    if (!pedidor || !(await pedidor(permiso))) throw new Error(SIN_PERMISO[permiso]);
    await cambiarPermiso(permiso, true);
  })();
  enCurso.set(permiso, p);
  void p.finally(() => enCurso.delete(permiso)).catch(() => undefined);
  return p;
}
