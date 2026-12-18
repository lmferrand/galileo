// Los proyectos compartidos desde el aparato: llamadas a /api/proyectos y /api/invitacion, y la
// canción base de cada proyecto bajada como una canción más (id «p-<proyecto>», en su grupo).
// Un EQUIPO es un proyecto con músicos y varias canciones: la suya y las que su dueño añade, que son
// proyectos con `equipo` (ver lib/proyectos/servidor).

import { esCaratula } from "@/lib/pistas/caratula";
import { asegurarPermiso } from "@/lib/cuenta/cliente";
import { VERSION_CONDICIONES, VERSION_DONACION } from "@/lib/legal";
import { llamar, nube, sesionActual } from "@/lib/nube/cliente";
import { importarPistas } from "@/lib/pistas/importar";
import { listarCanciones } from "@/lib/pistas/almacen";
import type { Cancion, Pista } from "@/lib/pistas/tipos";

export interface CancionBase {
  nombre: string;
  duracion: number;
  frames: number;
  creada: number;
  /** Con qué se separó, o «propias» si son las pistas del dueño (sin separar) */
  motor?: string;
  /** Si son sus pistas: el nombre de cada una y los canales sin nada */
  nombres?: Partial<Record<Pista, string>>;
  vacias?: Pista[];
  /** Su carátula (JPEG pequeño en un data URL) */
  caratula?: string;
}
export interface Proyecto {
  id: string;
  nombre: string;
  creado: number;
  dueno: string;
  cancion: CancionBase;
  /** Si es una canción añadida a un equipo: el proyecto del equipo */
  equipo?: string;
  /** El dueño quitó la primera canción del equipo */
  sinCancion?: boolean;
  /** Solo en el equipo: obra voluntaria (lo grabado se dona: lib/legal DONACION) */
  obra?: { desde: number; version: string };
  /** Solo en el equipo: cuándo se dio por terminado (ya no se cambia nada) */
  terminado?: number;
}
export interface ProyectoEnLista extends Proyecto {
  musicos: number;
  canciones: number;
  rol: "dueno" | "musico";
}
export interface Miembro {
  uid: string;
  nombre: string;
  rol: "dueno" | "musico";
  desde: number;
  /** Aceptó la donación (obra voluntaria) */
  donacion?: { version: string; fecha: string };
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
  /** Cuántas canciones tiene el equipo */
  canciones?: number;
  de: string;
  para: string;
  usada: boolean;
  caducada: boolean;
  /** Obra voluntaria: para entrar hay que aceptar la donación */
  obra?: boolean;
  /** Terminado: ya no entra nadie */
  terminado?: boolean;
}

// Al abrir una canción del equipo, varias partes lo piden a la vez (su sesión, la del equipo, sus
// canciones): las que llegan seguidas comparten una sola llamada
const vistos = new Map<string, { t: number; p: Promise<VistaDeProyecto> }>();
const VISTO_MS = 4000;
const proyectos = async <T>(accion: string, datos: Record<string, unknown> = {}) => {
  // (lo que cambia algo deja sin valor lo último que se vio)
  if (accion !== "ver" && accion !== "lista") vistos.clear();
  // Ver tus equipos no comparte nada; entrar en uno o crearlo, sí: la primera vez, tu permiso
  if (accion !== "lista") await asegurarPermiso("equipo");
  return llamar<T>("/api/proyectos", { accion, ...datos });
};

export const listarProyectos = async () => (await proyectos<{ proyectos: ProyectoEnLista[] }>("lista")).proyectos;
export const crearProyecto = async (nombre: string, cancionId: string, miNombre: string) => (await proyectos<{ proyecto: Proyecto }>("crear", { nombre, cancionId, miNombre })).proyecto;
export interface VistaDeProyecto {
  proyecto: Proyecto;
  equipo?: Proyecto;
  canciones?: Proyecto[];
  miembros: Miembro[];
  invitaciones: Invitacion[];
  /** El canal en directo de la canción y el del equipo (lib/proyectos/sala) */
  canal?: string;
  canalEquipo?: string;
  /** Obra voluntaria sin aceptar la donación: sin canales ni nada más hasta aceptarla */
  donacionPendiente?: boolean;
}

// ---------- La donación de los equipos de obra voluntaria ----------
/** components/AvisosCuenta pinta la pregunta: true = la acepta */
type PedidorDonacion = (equipo: Proyecto) => Promise<boolean>;
let pedidorDonacion: PedidorDonacion | null = null;
export function registrarPedidorDonacion(f: PedidorDonacion | null) {
  pedidorDonacion = f;
}
/** Una sola pregunta aunque varias partes abran el equipo a la vez */
const donacionEnCurso = new Map<string, Promise<void>>();
function pedirDonacion(pid: string, equipo: Proyecto): Promise<void> {
  const ya = donacionEnCurso.get(equipo.id);
  if (ya) return ya;
  const p = (async () => {
    const si = pedidorDonacion ? await pedidorDonacion(equipo) : false;
    if (!si) throw new Error("Este equipo es una obra voluntaria: para entrar tienes que aceptar la donación.");
    await proyectos("aceptarDonacion", { pid, version: VERSION_DONACION });
  })();
  donacionEnCurso.set(equipo.id, p);
  void p.finally(() => donacionEnCurso.delete(equipo.id)).catch(() => undefined);
  return p;
}

export const verProyecto = (pid: string): Promise<VistaDeProyecto> => {
  const ya = vistos.get(pid);
  if (ya && Date.now() - ya.t < VISTO_MS) return ya.p;
  const p = (async () => {
    const v = await proyectos<VistaDeProyecto>("ver", { pid });
    if (!v.donacionPendiente) return v;
    // (obra voluntaria: primero aceptar la donación, y luego ya se ve entero)
    await pedirDonacion(pid, v.equipo ?? v.proyecto);
    return proyectos<VistaDeProyecto>("ver", { pid });
  })();
  vistos.set(pid, { t: Date.now(), p });
  p.catch(() => vistos.delete(pid));
  return p;
};
/** El dueño marca (o desmarca) el equipo como obra voluntaria */
export const marcarObra = async (pid: string, voluntaria: boolean) => (await proyectos<{ equipo: Proyecto }>("obra", { pid, voluntaria })).equipo;
/** El dueño da el equipo por terminado, para siempre (hay que escribir TERMINAR) */
export const terminarEquipo = async (pid: string, confirmar: string) => (await proyectos<{ equipo: Proyecto }>("terminar", { pid, confirmar })).equipo;
/** El dueño añade otra canción de su nube al equipo */
export const anadirCancionAlEquipo = async (pid: string, cancionId: string) => (await proyectos<{ proyecto: Proyecto }>("anadirCancion", { pid, cancionId })).proyecto;
/** El dueño quita una canción del equipo (con sus tomas, partituras, mezcla…) */
export const quitarCancionDelEquipo = (pid: string, cancion: string) => proyectos("quitarCancion", { pid, cancion });
export const invitar = async (pid: string, para: string) => (await proyectos<{ invitacion: Invitacion }>("invitar", { pid, para })).invitacion;
export const anularInvitacion = (pid: string, token: string) => proyectos("anular", { pid, token });
export const salirDelProyecto = (pid: string) => proyectos("salir", { pid });
export const borrarProyecto = (pid: string) => proyectos("borrar", { pid });
/** La mezcla de la Mesa guardada en el proyecto (sin revisar: ver sanearMezcla en lib/mesa/compartida) */
export const leerMezclaProyecto = async (pid: string) => (await proyectos<{ mezcla: unknown }>("mezcla", { pid })).mezcla;
export const guardarMezclaProyecto = (pid: string, mezcla: object) => proyectos("guardarMezcla", { pid, mezcla });
/** La edición compartida de la canción (lib/proyectos/edicionPiezas): las piezas guardadas */
export const leerEdicionProyecto = async (pid: string) => (await proyectos<{ piezas: unknown }>("edicion", { pid })).piezas;
export const guardarEdicionProyecto = (pid: string, piezas: object) => proyectos("guardarEdicion", { pid, piezas });
/** Los sonidos de la edición que ya están en el proyecto (clave → largo en fotogramas) */
export const fuentesDelProyecto = async (pid: string) => (await proyectos<{ fuentes: Record<string, number> }>("fuentes", { pid })).fuentes ?? {};
export const enlacesDeFuentes = async (pid: string, claves: string[]) =>
  (await proyectos<{ urls: Record<string, { url: string; frames: number }> }>("bajarFuentes", { pid, claves })).urls ?? {};
/** Sube un sonido de la edición (MP3) con su clave y su largo */
export async function subirFuenteProyecto(pid: string, clave: string, frames: number, mp3: Blob) {
  const p = await proyectos<{ bucket: string; path: string; token: string }>("subirFuente", { pid, clave, frames, bytes: mp3.size });
  const { error } = await nube().storage.from(p.bucket).uploadToSignedUrl(p.path, p.token, mp3, { contentType: "audio/mpeg", upsert: true });
  if (error) throw new Error("No se ha podido subir. Comprueba la conexión.");
}

// ---------- Lo que sube cada uno: partituras, propuestas y tomas ----------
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
  /** Enlace de una hora para verla */
  url: string | null;
}
/** Un comentario en un punto de la canción (en el código, «propuesta», como se llamaban al principio) */
export interface Propuesta extends DeAlguien {
  segundo: number;
  texto: string;
  /** Cuándo se dio por resuelto */
  resuelta?: number;
  /** Sus respuestas, de la más antigua a la última */
  respuestas?: Respuesta[];
}
export interface Respuesta extends DeAlguien {
  propuesta: string;
  texto: string;
}
export interface TomaProyecto extends DeAlguien {
  nombre: string;
  /** Dónde empieza (segundos, sobre la base sin el retraso del MP3) */
  desde: number;
  frames: number;
  bytes: number;
  url: string | null;
}
/** Una versión guardada de la mezcla de la Mesa (la mezcla sin revisar: ver sanearMezcla en lib/mesa/compartida) */
export interface VersionMezclaEquipo extends DeAlguien {
  nombre: string;
  mezcla: unknown;
}
export type TipoCosa = "partitura" | "propuesta" | "toma" | "respuesta" | "mezcla";
export interface CosasProyecto {
  /** Mi cuenta y la de quien creó el proyecto (pueden quitar: el autor y el dueño) */
  yo: string;
  dueno: string;
  partituras: Partitura[];
  propuestas: Propuesta[];
  tomas: TomaProyecto[];
  /** Las versiones guardadas de la mezcla (falta si el servidor aún no las conoce) */
  mezclas?: VersionMezclaEquipo[];
}

export const cosasDelProyecto = (pid: string) => proyectos<CosasProyecto>("cosas", { pid });
export const proponer = async (pid: string, segundo: number, texto: string) => (await proyectos<{ propuesta: Propuesta }>("proponer", { pid, segundo, texto })).propuesta;
export const quitarDelProyecto = (pid: string, tipo: TipoCosa, id: string) => proyectos("quitar", { pid, tipo, id });
export const responderComentario = async (pid: string, propuesta: string, texto: string) =>
  (await proyectos<{ respuesta: Respuesta }>("responder", { pid, propuesta, texto })).respuesta;
export const resolverComentario = (pid: string, id: string, si: boolean) => proyectos("resolver", { pid, id, si });
/** Un mensaje del chat del equipo */
export interface MensajeChat extends DeAlguien {
  equipo: string;
  texto: string;
}
export const leerChat = async (pid: string) => (await proyectos<{ mensajes: MensajeChat[] }>("chat", { pid })).mensajes;
export const chatNuevos = async (pid: string, desde: number) => (await proyectos<{ nuevos: number }>("chatNuevos", { pid, desde })).nuevos;
export const escribirChat = async (pid: string, texto: string) => (await proyectos<{ mensaje: MensajeChat }>("escribir", { pid, texto })).mensaje;
export const quitarMensajeChat = (pid: string, id: string) => proyectos("quitarMensaje", { pid, id });
export const guardarVersionMezcla = async (pid: string, nombre: string, mezcla: object) =>
  (await proyectos<{ version: VersionMezclaEquipo }>("guardarVersion", { pid, nombre, mezcla })).version;

/** Sube un archivo con el permiso que da el servidor (directo al almacén, sin pasar por él) */
async function subirArchivo(pid: string, tipo: "partitura" | "toma", ext: string, blob: Blob, mime: string): Promise<string> {
  const p = await proyectos<{ id: string; bucket: string; path: string; token: string }>("subir", { pid, tipo, ext, bytes: blob.size });
  const { error } = await nube().storage.from(p.bucket).uploadToSignedUrl(p.path, p.token, blob, { contentType: mime, upsert: true });
  if (error) throw new Error("No se ha podido subir. Comprueba la conexión.");
  return p.id;
}

/** Una foto, lista para subir: si es grande (o HEIC), en JPEG de 2400 px como mucho */
async function prepararFoto(f: File): Promise<{ blob: Blob; ext: string; mime: string }> {
  const tipos: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
  if (tipos[f.type] && f.size <= 4e6) return { blob: f, ext: tipos[f.type], mime: f.type };
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) throw new Error("No se puede abrir esa foto. Prueba con otra o con un PDF.");
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(bmp.width * k));
  lienzo.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("No se puede preparar la foto.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(bmp, 0, 0, lienzo.width, lienzo.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.88));
  if (!blob) throw new Error("No se puede preparar la foto.");
  return { blob, ext: "jpg", mime: "image/jpeg" };
}

/** Sube una partitura (un PDF o una foto) al proyecto */
export async function subirPartitura(pid: string, archivo: File): Promise<Partitura> {
  const esPdf = archivo.type === "application/pdf" || /\.pdf$/i.test(archivo.name);
  const esFoto = archivo.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(archivo.name);
  if (!esPdf && !esFoto) throw new Error("Sube un PDF o una foto de la partitura.");
  const { blob, ext, mime } = esPdf ? { blob: archivo as Blob, ext: "pdf", mime: "application/pdf" } : await prepararFoto(archivo);
  const id = await subirArchivo(pid, "partitura", ext, blob, mime);
  const nombre =
    archivo.name
      .replace(/\.[^.]+$/, "")
      .replace(/[_]+/g, " ")
      .trim()
      .slice(0, 80) || "Partitura";
  return (await proyectos<{ partitura: Partitura }>("guardarPartitura", { pid, id, nombre, ext })).partitura;
}

/** Sube una toma (MP3) al proyecto: `desde` en segundos sobre la base sin el retraso del MP3 */
export async function subirTomaProyecto(pid: string, mp3: Blob, datos: { nombre: string; desde: number; frames: number }): Promise<TomaProyecto> {
  const id = await subirArchivo(pid, "toma", "mp3", mp3, "audio/mpeg");
  return (await proyectos<{ toma: TomaProyecto }>("guardarToma", { pid, id, ...datos })).toma;
}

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
/** Aceptar la invitación es aceptar también las condiciones y la privacidad de ahora (y, en una obra voluntaria, la donación) */
export const aceptarInvitacion = (token: string, cuenta?: { nombre: string; correo: string; contrasena: string }, donacion = false) =>
  invitacion<{ pid: string; cuentaNueva: boolean }>({ accion: "aceptar", token, acepto: VERSION_CONDICIONES, ...(donacion ? { donacion: VERSION_DONACION } : {}), ...cuenta });

// ---------- La canción base en el aparato ----------
export const idLocal = (pid: string) => `p-${pid}`;

export async function baseEnElAparato(pid: string): Promise<Cancion | null> {
  return (await listarCanciones()).find((c) => c.id === idLocal(pid)) ?? null;
}

/** Baja la canción base (si no está ya) y la deja como una canción más, en la carpeta de su equipo */
export async function bajarBase(p: Proyecto, alProgreso: (f: number) => void, equipo?: string): Promise<Cancion> {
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
      ...(p.cancion.motor ? { motor: p.cancion.motor } : {}),
      ...(p.cancion.nombres ? { nombres: p.cancion.nombres } : {}),
      ...(p.cancion.vacias?.length ? { vacias: p.cancion.vacias } : {}),
      ...(esCaratula(p.cancion.caratula) ? { caratula: p.cancion.caratula } : {}),
      grupo: `Equipo · ${equipo ?? p.nombre}`,
      proyecto: p.id,
      // Ya está en la nube (es la del proyecto): que la Nube no proponga subirla
      nube: true,
    },
    alProgreso,
  );
}
