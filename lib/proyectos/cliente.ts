// Los proyectos compartidos desde el aparato: llamadas a /api/proyectos y /api/invitacion, y la
// canción base de cada proyecto bajada como una canción más (id «p-<proyecto>», en su grupo).

import { llamar, sesionActual } from "@/lib/nube/cliente";
import { importarPistas } from "@/lib/pistas/importar";
import { listarCanciones } from "@/lib/pistas/almacen";
import type { Cancion, Pista } from "@/lib/pistas/tipos";

export interface CancionBase {
  nombre: string;
  duracion: number;
  frames: number;
  creada: number;
}
export interface Proyecto {
  id: string;
  nombre: string;
  creado: number;
  dueno: string;
  cancion: CancionBase;
}
export interface ProyectoEnLista extends Proyecto {
  musicos: number;
  rol: "dueno" | "musico";
}
export interface Miembro {
  uid: string;
  nombre: string;
  rol: "dueno" | "musico";
  desde: number;
}
export interface Invitacion {
  token: string;
  pid: string;
  proyecto: string;
  de: string;
  para: string;
  creada: number;
  caduca: number;
  caducada?: boolean;
}
export interface InfoInvitacion {
  proyecto: string;
  cancion: string;
  de: string;
  para: string;
  usada: boolean;
  caducada: boolean;
}

const proyectos = <T>(accion: string, datos: Record<string, unknown> = {}) => llamar<T>("/api/proyectos", { accion, ...datos });

export const listarProyectos = async () => (await proyectos<{ proyectos: ProyectoEnLista[] }>("lista")).proyectos;
export const crearProyecto = async (nombre: string, cancionId: string, miNombre: string) =>
  (await proyectos<{ proyecto: Proyecto }>("crear", { nombre, cancionId, miNombre })).proyecto;
export const verProyecto = (pid: string) => proyectos<{ proyecto: Proyecto; miembros: Miembro[]; invitaciones: Invitacion[] }>("ver", { pid });
export const invitar = async (pid: string, para: string) => (await proyectos<{ invitacion: Invitacion }>("invitar", { pid, para })).invitacion;
export const anularInvitacion = (pid: string, token: string) => proyectos("anular", { pid, token });
export const salirDelProyecto = (pid: string) => proyectos("salir", { pid });
export const borrarProyecto = (pid: string) => proyectos("borrar", { pid });

/** El enlace que se manda a cada músico */
export const enlaceDe = (token: string) => `${location.origin}/invitacion?t=${token}`;

/** La invitación, sin cuenta (o con la sesión si la hay) */
async function invitacion<T>(datos: Record<string, unknown>): Promise<T> {
  const sesion = await sesionActual();
  const res = await fetch("/api/invitacion", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(sesion ? { Authorization: `Bearer ${sesion.access_token}` } : {}) },
    body: JSON.stringify(datos),
  }).catch(() => null);
  if (!res) throw new Error("No hay conexión. Vuelve a probar en un momento.");
  const r = (await res.json().catch(() => ({}))) as T & { error?: string; existe?: boolean };
  if (!res.ok) {
    const e = new Error(r.error || "No se ha podido abrir la invitación.") as Error & { existe?: boolean };
    e.existe = r.existe;
    throw e;
  }
  return r;
}
export const verInvitacion = (token: string) => invitacion<InfoInvitacion>({ accion: "ver", token });
export const aceptarInvitacion = (token: string, cuenta?: { nombre: string; correo: string; contrasena: string }) =>
  invitacion<{ pid: string; cuentaNueva: boolean }>({ accion: "aceptar", token, ...cuenta });

// ---------- La canción base en el aparato ----------
export const idLocal = (pid: string) => `p-${pid}`;

export async function baseEnElAparato(pid: string): Promise<Cancion | null> {
  return (await listarCanciones()).find((c) => c.id === idLocal(pid)) ?? null;
}

/** Baja la canción base (si no está ya) y la deja como una canción más, en el grupo del proyecto */
export async function bajarBase(p: Proyecto, alProgreso: (f: number) => void): Promise<Cancion> {
  const ya = await baseEnElAparato(p.id);
  if (ya) return ya;
  const { urls } = await proyectos<{ urls: Record<Pista, string> }>("base", { pid: p.id });
  return importarPistas(
    urls,
    {
      id: idLocal(p.id),
      nombre: p.cancion.nombre,
      creada: p.creado,
      duracion: p.cancion.duracion,
      frames: p.cancion.frames,
      grupo: `Proyecto · ${p.nombre}`,
      proyecto: p.id,
      // Ya está en la nube (es la del proyecto): que la Nube no proponga subirla
      nube: true,
    },
    alProgreso,
  );
}
