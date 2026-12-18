// Solo servidor: los proyectos compartidos, guardados como archivos JSON en el mismo almacén privado
// de la nube, un archivo por cosa.
//
// EQUIPOS (18-dic-2026): un proyecto con músicos es un EQUIPO, con su primera canción (la de
// proyecto.json) y las que su dueño añade después. Cada canción añadida es otro proyecto con
// `equipo` = el del equipo y SIN músicos propios: sus músicos son los del equipo (miembroDe), y su
// canal en directo cambia con la sal del equipo. Así cada canción guarda lo suyo (base, tomas,
// partituras, propuestas, mezcla, edición) con todo lo de siempre, y una invitación vale para todas.
//   proyectos/<equipo>/canciones/<pid>.json   las canciones añadidas al equipo (para listarlas)
//
// Los archivos de cada proyecto:
//   proyectos/<pid>/proyecto.json             el proyecto y su canción base
//   proyectos/<pid>/base/<pista>.mp3          las 6 pistas de la base (copiadas de la nube del dueño)
//   proyectos/<pid>/miembros/<uid>.json       cada músico
//   proyectos/<pid>/invitaciones/<token>.json las invitaciones (para listarlas)
//   invitaciones/<token>.json                 la misma invitación (para buscarla por su enlace)
//   usuarios/<uid>/proyectos/<pid>.json       los proyectos de cada uno (para su lista)
//   usuarios/<uid>/sonidos/<pid>.<clave>.<n>.json  los sonidos de la edición que subió (para borrarlos con su cuenta)
//   proyectos/<pid>/partituras/<id>.json|.pdf|.jpg…  las partituras (su ficha y el archivo)
//   proyectos/<pid>/propuestas/<id>.json      lo que propone cada uno en un punto de la canción
//   proyectos/<pid>/tomas/<id>.json|.mp3      las tomas que comparte cada uno (su ficha y el sonido)
// Nadie llega a estos archivos desde el navegador: todo pasa por /api/proyectos/* y
// /api/invitacion/*, que miran quién es y si es del proyecto.

import { VERSION_DONACION } from "@/lib/legal";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { User } from "@supabase/supabase-js";
import { BUCKET, PISTAS_NUBE, supabaseAdmin } from "@/lib/nube/servidor";

export interface CancionBase {
  nombre: string;
  duracion: number;
  frames: number;
  creada: number;
  /** Con qué se separó, o «propias» si son las pistas de alguien (sin separar) */
  motor?: string;
  /** Si son sus pistas: el nombre de cada una y los canales sin nada */
  nombres?: Record<string, string>;
  vacias?: string[];
  /** Su carátula (JPEG pequeño en un data URL) */
  caratula?: string;
}
export interface Proyecto {
  id: string;
  nombre: string;
  creado: number;
  dueno: string;
  cancion: CancionBase;
  /** Cambia cuando alguien se va del proyecto: su canal en directo pasa a ser otro (canalDe) */
  sal?: string;
  /** Si es una canción añadida a un equipo: el proyecto del equipo (sus músicos y su sal) */
  equipo?: string;
  /** El dueño quitó la primera canción del equipo (el equipo sigue con las demás) */
  sinCancion?: boolean;
  /**
   * Solo en el equipo: obra voluntaria (lib/legal: DONACION). Lo que se graba y se crea en él se dona; cada
   * músico lo acepta (Miembro.donacion) para entrar o para seguir dentro.
   */
  obra?: { desde: number; version: string };
  /** Solo en el equipo: cuándo lo dio por terminado su dueño. Ya no se cambia nada (y, si es obra, queda cedido) */
  terminado?: number;
}

/** Lo que se apunta de cada canción añadida a un equipo */
export interface CancionDelEquipo {
  pid: string;
  creada: number;
}
/** Las canciones que puede tener un equipo */
export const MAX_CANCIONES_EQUIPO = 40;

/**
 * El nombre del canal en directo del proyecto (lib/proyectos/sala): secreto, sacado con la clave del
 * servidor, y solo se lo damos a sus miembros («ver»). Sin él, nadie de fuera puede escuchar la sesión
 * (quién está, las señales de la videollamada con sus direcciones) ni mandarle órdenes. Cambia cuando
 * alguien se va (`sal`), para que quien ya no es del proyecto deje de oírlo.
 */
export function canalDe(p: Proyecto): string {
  return secretoDe(`${p.id}:${p.sal ?? ""}`);
}
/**
 * El canal del EQUIPO entero (quién está en qué canción y las señales de la videollamada, que es del
 * equipo y no se corta al pasar de una canción a otra): otro secreto, que cambia igual con `sal`.
 */
export function canalDelEquipo(equipo: Proyecto): string {
  return secretoDe(`equipo:${equipo.id}:${equipo.sal ?? ""}`);
}
function secretoDe(texto: string): string {
  const clave = process.env.GALILEO_CANAL_SECRETO || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!clave) throw new Error("Falta la clave del servidor.");
  return createHmac("sha256", `galileo-canal:${clave}`).update(texto).digest("hex").slice(0, 40);
}
export type Rol = "dueno" | "musico";
export interface Miembro {
  uid: string;
  nombre: string;
  rol: Rol;
  desde: number;
  /** Aceptó la donación del equipo de obra voluntaria: qué texto (VERSION_DONACION) y cuándo */
  donacion?: { version: string; fecha: string };
}
export interface Invitacion {
  token: string;
  pid: string;
  proyecto: string;
  /** Quién invita */
  de: string;
  /** Para quién es (lo escribe quien invita; puede ir vacío) */
  para: string;
  creada: number;
  caduca: number;
  usada?: { uid: string; cuando: number };
}

/** Lo que sube cada uno al proyecto: siempre con quién y cuándo */
interface DeAlguien {
  id: string;
  autor: string;
  autorNombre: string;
  creada: number;
}
export interface Partitura extends DeAlguien {
  nombre: string;
  ext: string;
  mime: string;
  bytes: number;
}
/** Un comentario en un punto de la canción (en el código, «propuesta», como se llamaban al principio) */
export interface Propuesta extends DeAlguien {
  /** En qué punto de la canción (segundos) */
  segundo: number;
  texto: string;
  /** Cuándo se dio por resuelto (cualquiera del equipo; sin apuntar quién) */
  resuelta?: number;
}
/** Una respuesta a un comentario: va aparte (cada una en su archivo), así dos que responden a la vez no se pisan */
export interface Respuesta extends DeAlguien {
  /** El comentario al que responde */
  propuesta: string;
  texto: string;
}
export interface TomaProyecto extends DeAlguien {
  nombre: string;
  /** Dónde empieza en la canción (segundos, contados sobre la base sin el retraso del MP3) */
  desde: number;
  frames: number;
  bytes: number;
}
/** Un mensaje del chat del equipo */
export interface MensajeChat extends DeAlguien {
  /** El equipo (para que cada aparato sepa de cuál es al llegarle) */
  equipo: string;
  texto: string;
}
/** La hora de un mensaje por el nombre de su archivo (null si no es de un mensaje) */
export const horaDeMensaje = (nombre: string): number | null => {
  const h = /^(\d{13})-[\w-]+\.json$/.exec(nombre);
  return h ? Number(h[1]) : null;
};

/** Una versión guardada de la mezcla de la Mesa («Mezcla 1», «Más voz»…), para compararlas (A/B) */
export interface VersionMezcla extends DeAlguien {
  nombre: string;
  /** La mezcla tal cual (cada aparato la revisa al ponerla: lib/mesa/compartida) */
  mezcla: Record<string, unknown>;
}
export type TipoCosa = "partitura" | "propuesta" | "toma" | "respuesta" | "mezcla";
export const CARPETA_COSA: Record<TipoCosa, string> = { partitura: "partituras", propuesta: "propuestas", toma: "tomas", respuesta: "respuestas", mezcla: "mezclas" };

/** Las invitaciones valen dos semanas */
export const DURA_INVITACION = 14 * 24 * 3600 * 1000;

export const ruta = {
  proyecto: (pid: string) => `proyectos/${pid}/proyecto.json`,
  base: (pid: string, pista: string) => `proyectos/${pid}/base/${pista}.mp3`,
  miembros: (pid: string) => `proyectos/${pid}/miembros`,
  miembro: (pid: string, uid: string) => `proyectos/${pid}/miembros/${uid}.json`,
  invitacionesDe: (pid: string) => `proyectos/${pid}/invitaciones`,
  invitacionDe: (pid: string, token: string) => `proyectos/${pid}/invitaciones/${token}.json`,
  invitacion: (token: string) => `invitaciones/${token}.json`,
  indices: (uid: string) => `usuarios/${uid}/proyectos`,
  indice: (uid: string, pid: string) => `usuarios/${uid}/proyectos/${pid}.json`,
  cosas: (pid: string, tipo: TipoCosa) => `proyectos/${pid}/${CARPETA_COSA[tipo]}`,
  cosa: (pid: string, tipo: TipoCosa, id: string, ext = "json") => `proyectos/${pid}/${CARPETA_COSA[tipo]}/${id}.${ext}`,
  /** La mezcla de la Mesa del proyecto (la última que alguien dejó: ver lib/mesa/compartida) */
  mezcla: (pid: string) => `proyectos/${pid}/mezcla.json`,
  /** El chat del equipo: un archivo por mensaje, con la hora delante (se ordenan por nombre) */
  chat: (eid: string) => `proyectos/${eid}/chat`,
  mensaje: (eid: string, m: { id: string; creada: number }) => `proyectos/${eid}/chat/${String(m.creada).padStart(13, "0")}-${m.id}.json`,
  /** La edición de la canción del proyecto (las piezas de la vista de pistas: ver lib/proyectos/edicion) */
  edicion: (pid: string) => `proyectos/${pid}/edicion.json`,
  /** Los sonidos de las tomas y de lo editado (cada uno con su clave y su largo en el nombre) */
  fuentes: (pid: string) => `proyectos/${pid}/fuentes`,
  fuente: (pid: string, clave: string, frames: number) => `proyectos/${pid}/fuentes/${clave}.${frames}.mp3`,
  /** Las canciones añadidas a un equipo (una ficha por canción) */
  canciones: (equipo: string) => `proyectos/${equipo}/canciones`,
  cancion: (equipo: string, pid: string) => `proyectos/${equipo}/canciones/${pid}.json`,
  /** Los sonidos de la edición que subió cada uno (lib/cuenta/servidor los borra con su cuenta) */
  sonidosDe: (uid: string) => `usuarios/${uid}/sonidos`,
  sonidoDe: (uid: string, pid: string, clave: string, frames: number) => `usuarios/${uid}/sonidos/${pid}.${clave}.${frames}.json`,
};

/** La clave de un sonido de la edición (la de su audio en el aparato) */
export const claveFuenteValida = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(x);
/** «clave.frames.mp3» → su clave y su largo */
export function fuenteDeNombre(nombre: string): { clave: string; frames: number } | null {
  const m = /^([A-Za-z0-9_-]{4,64})\.(\d{1,10})\.mp3$/.exec(nombre);
  return m ? { clave: m[1], frames: Number(m[2]) } : null;
}

export const pidValido = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
export const tokenValido = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{24,64}$/.test(x);
export const nuevoPid = () => randomUUID();
export const nuevoToken = () => randomBytes(24).toString("base64url");
/** Para partituras, propuestas y tomas */
export const nuevoId = () => randomBytes(9).toString("base64url");
export const idCosaValido = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{12}$/.test(x);

/** Un texto corto y limpio (nombres de personas y proyectos) */
export function textoCorto(x: unknown, max = 60): string {
  return typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** El nombre con el que se ve a alguien en los proyectos */
export function nombreDe(u: User): string {
  const n = textoCorto((u.user_metadata as { nombre?: unknown } | null)?.nombre);
  // (nunca un trozo del correo: lo verían los demás del proyecto)
  return n || "Músico";
}

const almacen = () => supabaseAdmin().storage.from(BUCKET);

export async function leerJson<T>(path: string): Promise<T | null> {
  const { data } = await almacen().download(path);
  if (!data) return null;
  try {
    return JSON.parse(await data.text()) as T;
  } catch {
    return null;
  }
}

export async function escribirJson(path: string, datos: unknown) {
  const { error } = await almacen().upload(path, new Blob([JSON.stringify(datos)], { type: "application/json" }), {
    upsert: true,
    contentType: "application/json",
  });
  if (error) throw error;
}

/** Los .json de una carpeta (uno por cosa) */
export async function listarJson<T>(carpeta: string): Promise<T[]> {
  const { data, error } = await almacen().list(carpeta, { limit: 1000 });
  if (error) throw error;
  const nombres = (data ?? []).filter((f) => f.id && f.name.endsWith(".json")).map((f) => f.name);
  const todos = await Promise.all(nombres.map((n) => leerJson<T>(`${carpeta}/${n}`)));
  return todos.filter((x): x is Awaited<T> => x !== null) as T[];
}

export async function borrar(rutas: string[]) {
  if (rutas.length === 0) return;
  const { error } = await almacen().remove(rutas);
  if (error) throw error;
}

export async function copiar(desde: string, hasta: string) {
  // Por si ya estaba (al repetir): se quita antes, porque copiar no sobrescribe
  await almacen().remove([hasta]);
  const { error } = await almacen().copy(desde, hasta);
  if (error) throw error;
}

/** Si es del proyecto: en una canción de un equipo, si es del equipo */
export async function miembroDe(pid: string, uid: string): Promise<Miembro | null> {
  const m = await leerJson<Miembro>(ruta.miembro(pid, uid));
  if (m) return m;
  const p = await leerJson<Proyecto>(ruta.proyecto(pid));
  return p?.equipo && pidValido(p.equipo) ? leerJson<Miembro>(ruta.miembro(p.equipo, uid)) : null;
}

/** Si tiene que aceptar la donación para entrar o seguir en el equipo (quien lo creó, no: es quien dona) */
export const faltaDonacion = (equipo: Proyecto, yo: Miembro) => !!equipo.obra && yo.rol !== "dueno" && yo.donacion?.version !== VERSION_DONACION;

/**
 * Lo que impide trabajar en un equipo (null = nada): sin aceptar la donación no se ve ni se cambia nada;
 * terminado, se ve y se oye, pero no se cambia.
 */
export function bloqueoDe(equipo: Proyecto, yo: Miembro, cambia: boolean): { error: string; estado: number; motivo: "donacion" | "terminado" } | null {
  if (faltaDonacion(equipo, yo)) {
    return { error: "Este equipo es una obra voluntaria: para entrar tienes que aceptar la donación.", estado: 403, motivo: "donacion" };
  }
  if (cambia && equipo.terminado) {
    return { error: "Este equipo está terminado: ya no se puede grabar, editar, añadir ni quitar nada.", estado: 423, motivo: "terminado" };
  }
  return null;
}

/** El equipo de un proyecto: él mismo, o el equipo al que se añadió la canción */
export async function equipoDe(p: Proyecto): Promise<Proyecto | null> {
  return p.equipo && pidValido(p.equipo) ? leerJson<Proyecto>(ruta.proyecto(p.equipo)) : p;
}

/** El canal en directo de una canción: el de una canción añadida cambia con la sal de su equipo */
export async function canalDeCancion(p: Proyecto, equipo?: Proyecto | null): Promise<string> {
  if (!p.equipo) return canalDe(p);
  const e = equipo === undefined ? await equipoDe(p) : equipo;
  return canalDe({ ...p, sal: e?.sal ?? "" });
}

/** Las canciones de un equipo, en el orden en que se añadieron (la primera, la suya, si no se quitó) */
export async function cancionesDelEquipo(equipo: Proyecto): Promise<Proyecto[]> {
  const fichas = await listarJson<CancionDelEquipo>(ruta.canciones(equipo.id));
  const anadidas = await Promise.all(
    fichas
      .filter((f) => pidValido(f.pid))
      .sort((a, b) => a.creada - b.creada)
      .map((f) => leerJson<Proyecto>(ruta.proyecto(f.pid))),
  );
  return [...(equipo.sinCancion ? [] : [equipo]), ...anadidas.filter((x): x is Proyecto => !!x && x.equipo === equipo.id)];
}

/** Borra todo lo de la canción de un proyecto (base, tomas, partituras, propuestas, mezcla, edición y sus sonidos), no sus músicos */
export async function borrarLaCancion(pid: string) {
  for (const carpeta of [...(Object.keys(CARPETA_COSA) as TipoCosa[]).map((t) => ruta.cosas(pid, t)), ruta.fuentes(pid)]) {
    const archivos = await archivosDe(carpeta);
    for (let i = 0; i < archivos.length; i += 100) await borrar(archivos.slice(i, i + 100).map((a) => `${carpeta}/${a.nombre}`));
  }
  await borrar([...PISTAS_NUBE.map((x) => ruta.base(pid, x)), ruta.mezcla(pid), ruta.edicion(pid)]);
}

/** Borra un equipo entero: sus canciones con todo lo suyo, sus músicos, sus invitaciones y la lista de cada uno */
export async function borrarEquipoEntero(p: Proyecto) {
  // Las canciones añadidas al equipo, con todo lo suyo
  for (const s of await cancionesDelEquipo(p)) {
    if (s.id === p.id) continue;
    await borrarLaCancion(s.id);
    await borrar([ruta.proyecto(s.id), ruta.cancion(p.id, s.id)]);
  }
  const fichas = await archivosDe(ruta.canciones(p.id));
  if (fichas.length) await borrar(fichas.map((f) => `${ruta.canciones(p.id)}/${f.nombre}`));
  const miembros = await listarJson<Miembro>(ruta.miembros(p.id));
  const invitaciones = await listarJson<Invitacion>(ruta.invitacionesDe(p.id));
  // La primera canción: base, partituras, propuestas, tomas, mezcla, edición y sus sonidos
  await borrarLaCancion(p.id);
  // El chat
  for (let mensajes = await archivosDe(ruta.chat(p.id)); mensajes.length; mensajes = await archivosDe(ruta.chat(p.id))) await borrar(mensajes.slice(0, 1000).map((a) => `${ruta.chat(p.id)}/${a.nombre}`));
  await borrar([
    ...miembros.flatMap((m) => [ruta.indice(m.uid, p.id), ruta.miembro(p.id, m.uid)]),
    ...invitaciones.flatMap((i) => [ruta.invitacion(i.token), ruta.invitacionDe(p.id, i.token)]),
    ruta.proyecto(p.id),
  ]);
}

/** Mete a alguien en un proyecto (y en su lista de proyectos) */
export async function anadirMiembro(p: Proyecto, m: Miembro) {
  await escribirJson(ruta.miembro(p.id, m.uid), m);
  await escribirJson(ruta.indice(m.uid, p.id), { pid: p.id, desde: m.desde });
}

/** Enlaces de una hora para bajar las 6 pistas de la base */
export async function enlacesBase(pid: string): Promise<Record<string, string>> {
  const rutas = PISTAS_NUBE.map((p) => ruta.base(pid, p));
  const { data, error } = await almacen().createSignedUrls(rutas, 3600);
  if (error || !data) throw error ?? new Error("Sin enlaces.");
  const urls: Record<string, string> = {};
  data.forEach((d, i) => {
    if (d.signedUrl) urls[PISTAS_NUBE[i]] = d.signedUrl;
  });
  return urls;
}

export const caducada = (i: Invitacion) => Date.now() > i.caduca;

/** Los últimos `cuantos` archivos de una carpeta por nombre (de último a primero) */
export async function ultimosDe(carpeta: string, cuantos: number): Promise<string[]> {
  const { data, error } = await almacen().list(carpeta, { limit: cuantos, sortBy: { column: "name", order: "desc" } });
  if (error) throw error;
  return (data ?? []).filter((f) => f.id).map((f) => f.name);
}

/** Los nombres de los archivos de una carpeta (sin subcarpetas) */
export async function archivosDe(carpeta: string): Promise<{ nombre: string; bytes: number }[]> {
  const { data, error } = await almacen().list(carpeta, { limit: 1000 });
  if (error) throw error;
  return (data ?? []).filter((f) => f.id).map((f) => ({ nombre: f.name, bytes: Number((f.metadata as { size?: number } | null)?.size) || 0 }));
}

/** Los archivos de una carpeta con cuándo se subieron (para quitar los que ya no usa nadie) */
export async function archivosConFecha(carpeta: string): Promise<{ nombre: string; bytes: number; creado: number }[]> {
  const fuera: { nombre: string; bytes: number; creado: number }[] = [];
  for (let desde = 0; desde < 5000; desde += 1000) {
    const { data, error } = await almacen().list(carpeta, { limit: 1000, offset: desde });
    if (error) throw error;
    const lista = (data ?? []).filter((f) => f.id);
    for (const f of lista)
      fuera.push({ nombre: f.name, bytes: Number((f.metadata as { size?: number } | null)?.size) || 0, creado: Date.parse(f.created_at ?? "") || 0 });
    if ((data ?? []).length < 1000) break;
  }
  return fuera;
}

/** Permiso de un solo uso para que el navegador suba un archivo directo al almacén */
export async function permisoSubida(path: string): Promise<{ path: string; token: string }> {
  const { data, error } = await almacen().createSignedUploadUrl(path, { upsert: true });
  if (error || !data) throw error ?? new Error("No se ha podido preparar la subida.");
  return { path: data.path, token: data.token };
}

/** Enlaces de una hora para bajar varios archivos (en el mismo orden; null si alguno falta) */
export async function enlaces(rutas: string[]): Promise<(string | null)[]> {
  if (rutas.length === 0) return [];
  const { data, error } = await almacen().createSignedUrls(rutas, 3600);
  if (error || !data) throw error ?? new Error("Sin enlaces.");
  return data.map((d) => d.signedUrl || null);
}
