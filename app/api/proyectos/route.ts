// Los proyectos compartidos (lib/proyectos/servidor): todo por POST con { accion, … } y la sesión
// de la nube en la cabecera. Solo los músicos de un proyecto lo ven; solo su dueño invita y lo borra.

import { randomUUID } from "node:crypto";
import { asegurarBucket, BUCKET, falloServidor, idValido, PISTAS_NUBE, respuesta, supabaseAdmin, usuarioDe } from "@/lib/nube/servidor";
import { claveValida, entradaValida, fuentesDePiezas, gana, limpiarPiezas, type Piezas } from "@/lib/proyectos/edicionPiezas";
import {
  anadirMiembro,
  archivosConFecha,
  bloqueoDe,
  faltaDonacion,
  archivosDe,
  horaDeMensaje,
  ultimosDe,
  claveFuenteValida,
  fuenteDeNombre,
  borrar,
  borrarEquipoEntero,
  borrarLaCancion,
  caducada,
  canalDeCancion,
  canalDelEquipo,
  cancionesDelEquipo,
  equipoDe,
  MAX_CANCIONES_EQUIPO,
  enlaces,
  idCosaValido,
  nuevoId,
  permisoSubida,
  type Partitura,
  type Propuesta,
  type MensajeChat,
  type Respuesta,
  type VersionMezcla,
  type TipoCosa,
  type TomaProyecto,
  copiar,
  DURA_INVITACION,
  enlacesBase,
  escribirJson,
  leerJson,
  listarJson,
  miembroDe,
  nombreDe,
  nuevoPid,
  nuevoToken,
  pidValido,
  ruta,
  textoCorto,
  tokenValido,
  type CancionBase,
  type Invitacion,
  type Miembro,
  type Proyecto,
} from "@/lib/proyectos/servidor";
import { VERSION_DONACION } from "@/lib/legal";

type Cuerpo = Record<string, unknown>;

export async function POST(req: Request) {
  const usuario = await usuarioDe(req);
  if (!usuario) return respuesta({ error: "Entra con tu cuenta de Galileo para ver tus proyectos." }, 401);
  const cuerpo = ((await req.json().catch(() => ({}))) ?? {}) as Cuerpo;
  try {
    await asegurarBucket();
    switch (cuerpo.accion) {
      case "lista":
        return respuesta({ proyectos: await lista(usuario.id) });
      case "crear":
        return await crear(usuario.id, nombreDe(usuario), cuerpo);
      case "ver":
        return await ver(usuario.id, cuerpo);
      case "invitar":
        return await invitar(usuario.id, cuerpo);
      case "anular":
        return await anular(usuario.id, cuerpo);
      case "base":
        return await base(usuario.id, cuerpo);
      case "salir":
        return await salir(usuario.id, cuerpo);
      case "borrar":
        return await borrarProyecto(usuario.id, cuerpo);
      case "anadirCancion":
        return await anadirCancion(usuario.id, cuerpo);
      case "quitarCancion":
        return await quitarCancion(usuario.id, cuerpo);
      case "minombre":
        return await miNombre(usuario.id, cuerpo);
      case "cosas":
        return await cosas(usuario.id, cuerpo);
      case "subir":
        return await subir(usuario.id, cuerpo);
      case "guardarPartitura":
        return await guardarPartitura(usuario.id, cuerpo);
      case "guardarToma":
        return await guardarToma(usuario.id, cuerpo);
      case "proponer":
        return await proponer(usuario.id, cuerpo);
      case "responder":
        return await responder(usuario.id, cuerpo);
      case "resolver":
        return await resolver(usuario.id, cuerpo);
      case "guardarVersion":
        return await guardarVersion(usuario.id, cuerpo);
      case "chat":
        return await leerChat(usuario.id, cuerpo);
      case "chatNuevos":
        return await chatNuevos(usuario.id, cuerpo);
      case "escribir":
        return await escribir(usuario.id, cuerpo);
      case "quitarMensaje":
        return await quitarMensaje(usuario.id, cuerpo);
      case "quitar":
        return await quitar(usuario.id, cuerpo);
      case "mezcla":
        return await mezcla(usuario.id, cuerpo);
      case "guardarMezcla":
        return await guardarMezcla(usuario.id, cuerpo);
      case "edicion":
        return await edicion(usuario.id, cuerpo);
      case "guardarEdicion":
        return await guardarEdicion(usuario.id, cuerpo);
      case "fuentes":
        return await fuentes(usuario.id, cuerpo);
      case "subirFuente":
        return await subirFuente(usuario.id, cuerpo);
      case "bajarFuentes":
        return await bajarFuentes(usuario.id, cuerpo);
      case "obra":
        return await obra(usuario.id, cuerpo);
      case "aceptarDonacion":
        return await aceptarDonacion(usuario.id, cuerpo);
      case "terminar":
        return await terminar(usuario.id, cuerpo);
      default:
        return respuesta({ error: "No entiendo qué quieres hacer." }, 400);
    }
  } catch (e) {
    return falloServidor(e, "Los proyectos no responden. Vuelve a probar en un momento.");
  }
}

/** Mis equipos, con cuántas canciones y cuántos músicos tienen */
async function lista(uid: string) {
  const indices = await listarJson<{ pid: string; desde: number }>(ruta.indices(uid));
  const proyectos = await Promise.all(
    indices.map(async ({ pid }) => {
      const p = await leerJson<Proyecto>(ruta.proyecto(pid));
      if (!p) return null;
      const [miembros, anadidas] = await Promise.all([listarJson<Miembro>(ruta.miembros(pid)), archivosDe(ruta.canciones(pid))]);
      const publico: Proyecto = { ...p };
      delete publico.sal;
      return { ...publico, musicos: miembros.length, canciones: anadidas.length + (p.sinCancion ? 0 : 1), rol: p.dueno === uid ? "dueno" : "musico" };
    }),
  );
  return proyectos.filter(Boolean).sort((a, b) => b!.creado - a!.creado);
}

type InfoNube = { nombre: string; duracion: number; frames: number; creada: number; motor?: unknown; nombres?: unknown; vacias?: unknown; caratula?: unknown };

/** Copia una canción de la nube del dueño como base de un proyecto nuevo (sus 6 pistas) */
async function baseDeLaNube(uid: string, cancionId: unknown, pid: string): Promise<CancionBase | Response> {
  if (!idValido(cancionId)) return respuesta({ error: "Elige la canción." }, 400);
  const info = await leerJson<InfoNube>(`${uid}/${cancionId}/info.json`);
  if (!info) return respuesta({ error: "Esa canción no está en tu nube: súbela primero." }, 404);
  for (const p of PISTAS_NUBE) await copiar(`${uid}/${cancionId}/${p}.mp3`, ruta.base(pid, p));
  return { nombre: textoCorto(info.nombre, 120) || "Canción", duracion: info.duracion, frames: info.frames, creada: info.creada, ...deLaCancion(info) };
}

/** Lo que viaja con la canción base si son las pistas del dueño: con qué se hizo, sus nombres y los canales vacíos */
function deLaCancion(info: { motor?: unknown; nombres?: unknown; vacias?: unknown; caratula?: unknown }): Partial<CancionBase> {
  const esPista = (k: unknown): k is string => typeof k === "string" && (PISTAS_NUBE as readonly string[]).includes(k);
  const fuera: Partial<CancionBase> = {};
  if (typeof info.motor === "string" && /^[a-z]{1,20}$/.test(info.motor)) fuera.motor = info.motor;
  if (info.nombres && typeof info.nombres === "object") {
    const n = Object.entries(info.nombres as Record<string, unknown>).filter(([k, v]) => esPista(k) && typeof v === "string" && v.trim());
    if (n.length) fuera.nombres = Object.fromEntries(n.map(([k, v]) => [k, textoCorto(v, 40)]));
  }
  if (Array.isArray(info.vacias)) {
    const v = info.vacias.filter(esPista);
    if (v.length) fuera.vacias = v;
  }
  // (su carátula: un JPEG pequeño, como los que hace la app)
  if (typeof info.caratula === "string" && info.caratula.startsWith("data:image/jpeg;base64,") && info.caratula.length < 120_000) fuera.caratula = info.caratula;
  return fuera;
}

/** Un proyecto nuevo con una canción de la nube del dueño como base */
async function crear(uid: string, nombreCuenta: string, c: Cuerpo) {
  const nombre = textoCorto(c.nombre, 80);
  if (!nombre) return respuesta({ error: "Ponle un nombre al equipo." }, 400);
  const pid = nuevoPid();
  const cancion = await baseDeLaNube(uid, c.cancionId, pid);
  if (cancion instanceof Response) return cancion;
  const proyecto: Proyecto = { id: pid, nombre, creado: Date.now(), dueno: uid, cancion };
  await escribirJson(ruta.proyecto(pid), proyecto);
  const miNombre = textoCorto(c.miNombre) || nombreCuenta;
  if (miNombre !== nombreCuenta) await guardarNombre(uid, miNombre);
  await anadirMiembro(proyecto, { uid, nombre: miNombre, rol: "dueno", desde: Date.now() });
  return respuesta({ proyecto });
}

/** Sin la sal del canal (no sale del servidor) */
function sinSal(p: Proyecto): Proyecto {
  const publico: Proyecto = { ...p };
  delete publico.sal;
  return publico;
}

/**
 * Un proyecto (el equipo o una de sus canciones): él, su equipo con sus canciones, sus músicos y (para el
 * dueño) las invitaciones sin usar; y el canal en directo de esa canción.
 */
async function ver(uid: string, c: Cuerpo) {
  if (!pidValido(c.pid)) return respuesta({ error: "Proyecto no válido." }, 400);
  const proyecto = await leerJson<Proyecto>(ruta.proyecto(c.pid));
  const equipo = proyecto ? await equipoDe(proyecto) : null;
  const yo = proyecto ? await miembroDe(c.pid, uid) : null;
  if (!proyecto || !equipo || !yo) return respuesta({ error: "Este equipo no existe o ya no estás en él." }, 404);
  // (sin aceptar la donación de una obra voluntaria: qué equipo es y qué se dona, sin sus canales en directo)
  const donacionPendiente = faltaDonacion(equipo, yo);
  const [miembros, canciones] = await Promise.all([listarJson<Miembro>(ruta.miembros(equipo.id)), cancionesDelEquipo(equipo)]);
  const invitaciones =
    equipo.dueno === uid
      ? (await listarJson<Invitacion>(ruta.invitacionesDe(equipo.id)))
          .filter((i) => !i.usada)
          .sort((a, b) => b.creada - a.creada)
          .map((i) => ({ ...i, caducada: caducada(i) }))
      : [];
  return respuesta({
    proyecto: sinSal(proyecto),
    equipo: sinSal(equipo),
    canciones: canciones.map(sinSal),
    miembros: miembros.sort((a, b) => a.desde - b.desde),
    invitaciones,
    ...(donacionPendiente ? { donacionPendiente: true } : { canal: await canalDeCancion(proyecto, equipo), canalEquipo: canalDelEquipo(equipo) }),
  });
}

/** El dueño marca (o desmarca) el equipo como obra voluntaria: lo que se grabe en él se dona */
async function obra(uid: string, c: Cuerpo) {
  const equipo = await deDueno(uid, c.pid, true);
  if (equipo instanceof Response) return equipo;
  const nuevo: Proyecto = { ...equipo };
  if (c.voluntaria === true) nuevo.obra = { desde: Date.now(), version: VERSION_DONACION };
  else delete nuevo.obra;
  await escribirJson(ruta.proyecto(equipo.id), nuevo);
  // (quien lo crea es quien dona: queda apuntado que lo aceptó, como los demás)
  const yo = await miembroDe(equipo.id, uid);
  if (yo && nuevo.obra) await escribirJson(ruta.miembro(equipo.id, uid), { ...yo, donacion: { version: VERSION_DONACION, fecha: new Date().toISOString() } });
  return respuesta({ equipo: sinSal(nuevo) });
}

/** Un músico acepta la donación del equipo de obra voluntaria (para entrar o para seguir dentro) */
async function aceptarDonacion(uid: string, c: Cuerpo) {
  if (!pidValido(c.pid)) return respuesta({ error: "Equipo no válido." }, 400);
  if (c.version !== VERSION_DONACION) return respuesta({ error: "El texto de la donación ha cambiado: vuelve a abrir el equipo." }, 409);
  const leido = await leerJson<Proyecto>(ruta.proyecto(c.pid));
  const equipo = leido ? await equipoDe(leido) : null;
  const yo = equipo ? await miembroDe(equipo.id, uid) : null;
  if (!equipo || !yo) return respuesta({ error: "Este equipo no existe o ya no estás en él." }, 404);
  if (!equipo.obra) return respuesta({ ok: true });
  await escribirJson(ruta.miembro(equipo.id, uid), { ...yo, donacion: { version: VERSION_DONACION, fecha: new Date().toISOString() } });
  return respuesta({ ok: true });
}

/**
 * El dueño da el equipo por terminado, para siempre: ya no se graba, ni se edita, ni se añade ni se quita
 * nada (se sigue viendo y oyendo), las invitaciones sin usar se anulan y, si es obra voluntaria, lo
 * grabado queda cedido.
 */
async function terminar(uid: string, c: Cuerpo) {
  const equipo = await deDueno(uid, c.pid, true);
  if (equipo instanceof Response) return equipo;
  if (c.confirmar !== "TERMINAR") return respuesta({ error: "Escribe TERMINAR para confirmar." }, 400);
  // (en una obra voluntaria, nadie cede lo suyo sin haberlo aceptado)
  if (equipo.obra) {
    const faltan = (await listarJson<Miembro>(ruta.miembros(equipo.id))).filter((m) => faltaDonacion(equipo, m));
    if (faltan.length)
      return respuesta(
        { error: `Falta que acepten la donación: ${faltan.map((m) => m.nombre || "un músico").join(", ")}. Hasta que la acepten o salgan del equipo, no se puede dar por terminado.` },
        409,
      );
  }
  const nuevo: Proyecto = { ...equipo, terminado: Date.now() };
  await escribirJson(ruta.proyecto(equipo.id), nuevo);
  const invitaciones = await listarJson<Invitacion>(ruta.invitacionesDe(equipo.id));
  const sinUsar = invitaciones.filter((i) => !i.usada);
  if (sinUsar.length) await borrar(sinUsar.flatMap((i) => [ruta.invitacion(i.token), ruta.invitacionDe(equipo.id, i.token)]));
  return respuesta({ equipo: sinSal(nuevo) });
}

/**
 * Lo que solo puede hacer quien creó el equipo (si llega una canción del equipo, vale su equipo). Si
 * `cambia` (añadir o quitar canciones, invitar, marcar la obra, terminarlo), no con el equipo terminado.
 */
async function deDueno(uid: string, pid: unknown, cambia = false): Promise<Proyecto | Response> {
  if (!pidValido(pid)) return respuesta({ error: "Equipo no válido." }, 400);
  const leido = await leerJson<Proyecto>(ruta.proyecto(pid));
  const p = leido ? await equipoDe(leido) : null;
  if (!p) return respuesta({ error: "Este equipo ya no existe." }, 404);
  if (p.dueno !== uid) return respuesta({ error: "Solo quien creó el equipo puede hacer esto." }, 403);
  if (cambia && p.terminado) return respuesta({ error: "Este equipo está terminado: ya no se puede cambiar.", motivo: "terminado" }, 423);
  return p;
}

/** El dueño añade al equipo otra de sus canciones (de su nube): una canción más, con todo lo suyo */
async function anadirCancion(uid: string, c: Cuerpo) {
  const equipo = await deDueno(uid, c.pid, true);
  if (equipo instanceof Response) return equipo;
  const ya = await archivosDe(ruta.canciones(equipo.id));
  if (ya.length + 1 >= MAX_CANCIONES_EQUIPO) return respuesta({ error: `Un equipo puede tener hasta ${MAX_CANCIONES_EQUIPO} canciones.` }, 400);
  const pid = nuevoPid();
  const cancion = await baseDeLaNube(uid, c.cancionId, pid);
  if (cancion instanceof Response) return cancion;
  const ahora = Date.now();
  const proyecto: Proyecto = { id: pid, nombre: cancion.nombre, creado: ahora, dueno: equipo.dueno, cancion, equipo: equipo.id };
  await escribirJson(ruta.proyecto(pid), proyecto);
  await escribirJson(ruta.cancion(equipo.id, pid), { pid, creada: ahora });
  return respuesta({ proyecto });
}

/** El dueño quita una canción del equipo (con todo lo suyo: tomas, partituras, mezcla…). La última no: se borra el equipo */
async function quitarCancion(uid: string, c: Cuerpo) {
  const equipo = await deDueno(uid, c.pid, true);
  if (equipo instanceof Response) return equipo;
  if (!pidValido(c.cancion)) return respuesta({ error: "Canción no válida." }, 400);
  const canciones = await cancionesDelEquipo(equipo);
  if (!canciones.some((x) => x.id === c.cancion)) return respuesta({ error: "Esa canción ya no está en el equipo." }, 404);
  if (canciones.length <= 1) return respuesta({ error: "Es la única canción del equipo: para quitarla, borra el equipo." }, 400);
  await borrarLaCancion(c.cancion);
  if (c.cancion === equipo.id) await escribirJson(ruta.proyecto(equipo.id), { ...equipo, sinCancion: true });
  else await borrar([ruta.proyecto(c.cancion), ruta.cancion(equipo.id, c.cancion)]);
  return respuesta({ ok: true });
}

/** Una invitación personal (un enlace para una persona) */
async function invitar(uid: string, c: Cuerpo) {
  const p = await deDueno(uid, c.pid, true);
  if (p instanceof Response) return p;
  const yo = await miembroDe(p.id, uid);
  const token = nuevoToken();
  const ahora = Date.now();
  const inv: Invitacion = {
    token,
    pid: p.id,
    proyecto: p.nombre,
    de: yo?.nombre ?? "Galileo",
    para: textoCorto(c.para),
    creada: ahora,
    caduca: ahora + DURA_INVITACION,
  };
  await escribirJson(ruta.invitacion(token), inv);
  await escribirJson(ruta.invitacionDe(p.id, token), inv);
  return respuesta({ invitacion: inv });
}

async function anular(uid: string, c: Cuerpo) {
  const p = await deDueno(uid, c.pid);
  if (p instanceof Response) return p;
  if (!tokenValido(c.token)) return respuesta({ error: "Invitación no válida." }, 400);
  await borrar([ruta.invitacion(c.token), ruta.invitacionDe(p.id, c.token)]);
  return respuesta({ ok: true });
}

/** Enlaces para bajar la canción base */
async function base(uid: string, c: Cuerpo) {
  if (!pidValido(c.pid)) return respuesta({ error: "Proyecto no válido." }, 400);
  const m = await deMiembro(uid, c.pid);
  if (m instanceof Response) return m;
  const urls = await enlacesBase(c.pid);
  if (Object.keys(urls).length !== PISTAS_NUBE.length) return respuesta({ error: "A la canción base le faltan pistas." }, 404);
  return respuesta({ urls });
}

/** Un músico se va del equipo, de todas sus canciones (el dueño no: él lo borra) */
async function salir(uid: string, c: Cuerpo) {
  if (!pidValido(c.pid)) return respuesta({ error: "Equipo no válido." }, 400);
  const leido = await leerJson<Proyecto>(ruta.proyecto(c.pid));
  const p = leido ? await equipoDe(leido) : null;
  const eid = p?.id ?? c.pid;
  if (p?.dueno === uid) return respuesta({ error: "Eres quien lo creó: para quitarlo, bórralo." }, 400);
  await borrar([ruta.miembro(eid, uid), ruta.indice(uid, eid)]);
  // (el canal en directo de cada canción pasa a ser otro: quien se ha ido deja de oír la sesión)
  if (p) await escribirJson(ruta.proyecto(p.id), { ...p, sal: randomUUID() });
  return respuesta({ ok: true });
}

/** El dueño borra el proyecto entero: base, músicos, invitaciones y la lista de cada uno */
async function borrarProyecto(uid: string, c: Cuerpo) {
  const p = await deDueno(uid, c.pid);
  if (p instanceof Response) return p;
  await borrarEquipoEntero(p);
  return respuesta({ ok: true });
}

/** Cambiar el nombre con el que te ven los demás (en la cuenta y en cada proyecto tuyo) */
async function miNombre(uid: string, c: Cuerpo) {
  const nombre = textoCorto(c.nombre);
  if (!nombre) return respuesta({ error: "Escribe tu nombre." }, 400);
  await guardarNombre(uid, nombre);
  const indices = await listarJson<{ pid: string }>(ruta.indices(uid));
  for (const { pid } of indices) {
    const m = await miembroDe(pid, uid);
    if (m) await escribirJson(ruta.miembro(pid, uid), { ...m, nombre });
  }
  return respuesta({ ok: true });
}

async function guardarNombre(uid: string, nombre: string) {
  const sb = supabaseAdmin();
  const { data } = await sb.auth.admin.getUserById(uid);
  const meta = (data.user?.user_metadata ?? {}) as Record<string, unknown>;
  await sb.auth.admin.updateUserById(uid, { user_metadata: { ...meta, nombre } });
}

// ---------- Lo que sube cada uno: partituras, propuestas y tomas ----------
const TOPE: Record<TipoCosa, number> = { partitura: 60, propuesta: 300, toma: 60, respuesta: 3000, mezcla: 40 };
/** Lo que puede pesar cada archivo (el almacén admite hasta 50 MB) */
const PESO_MAX: Record<string, number> = { pdf: 25e6, jpg: 15e6, png: 15e6, webp: 15e6, mp3: 45e6 };
const MIME: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp", mp3: "audio/mpeg" };

/**
 * Es del proyecto: el proyecto y cómo le llaman en él. Sin aceptar la donación de un equipo de obra
 * voluntaria, nada; si `cambia` y el equipo está terminado, tampoco (solo se ve y se oye).
 */
async function deMiembro(uid: string, pid: unknown, cambia = false): Promise<{ proyecto: Proyecto; yo: Miembro; equipo: Proyecto } | Response> {
  if (!pidValido(pid)) return respuesta({ error: "Proyecto no válido." }, 400);
  const [proyecto, yo] = await Promise.all([leerJson<Proyecto>(ruta.proyecto(pid)), miembroDe(pid, uid)]);
  const equipo = proyecto ? await equipoDe(proyecto) : null;
  if (!proyecto || !yo || !equipo) return respuesta({ error: "Este equipo no existe o ya no estás en él." }, 404);
  const b = bloqueoDe(equipo, yo, cambia);
  if (b) return respuesta({ error: b.error, motivo: b.motivo }, b.estado);
  return { proyecto, yo, equipo };
}

// ---------- El chat del equipo (lib/proyectos/chat): un archivo por mensaje, en el equipo ----------
/** Cuántos mensajes se leen al abrirlo (los últimos) */
const CHAT_LEER = 80;

/** Los últimos mensajes del chat del equipo, del más antiguo al último */
async function leerChat(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid);
  if (m instanceof Response) return m;
  const carpeta = ruta.chat(m.equipo.id);
  const nombres = (await ultimosDe(carpeta, CHAT_LEER)).filter((n) => horaDeMensaje(n) !== null);
  const mensajes = (await Promise.all(nombres.map((n) => leerJson<MensajeChat>(`${carpeta}/${n}`)))).filter((x): x is MensajeChat => !!x);
  return respuesta({ mensajes: mensajes.sort((a, b) => a.creada - b.creada) });
}

/** Cuántos mensajes hay desde `desde` (para los no leídos; como mucho 99) */
async function chatNuevos(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid);
  if (m instanceof Response) return m;
  const desde = typeof c.desde === "number" && Number.isFinite(c.desde) ? c.desde : 0;
  let nuevos = 0;
  for (const n of await ultimosDe(ruta.chat(m.equipo.id), 100)) {
    const h = horaDeMensaje(n);
    if (h === null) continue;
    if (h <= desde) break;
    nuevos++;
  }
  return respuesta({ nuevos });
}

async function escribir(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const texto =
    typeof c.texto === "string"
      ? c.texto
          .replace(/[ \t]+/g, " ")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
          .slice(0, 1000)
      : "";
  if (!texto) return respuesta({ error: "Escribe tu mensaje." }, 400);
  const mensaje: MensajeChat = { id: nuevoId(), equipo: m.equipo.id, texto, autor: uid, autorNombre: m.yo.nombre, creada: Date.now() };
  await escribirJson(ruta.mensaje(m.equipo.id, mensaje), mensaje);
  return respuesta({ mensaje });
}

/** Quitar un mensaje (quien lo escribió o quien creó el equipo) */
async function quitarMensaje(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  if (!idCosaValido(c.id)) return respuesta({ error: "No se sabe qué mensaje." }, 400);
  const carpeta = ruta.chat(m.equipo.id);
  const nombre = (await archivosDe(carpeta)).map((a) => a.nombre).find((n) => n.endsWith(`-${c.id}.json`) && horaDeMensaje(n) !== null);
  const mensaje = nombre ? await leerJson<MensajeChat>(`${carpeta}/${nombre}`) : null;
  if (!nombre || !mensaje) return respuesta({ error: "Ese mensaje ya no está." }, 404);
  if (mensaje.autor !== uid && m.equipo.dueno !== uid) return respuesta({ error: "Solo puede quitarlo quien lo escribió o quien creó el equipo." }, 403);
  await borrar([`${carpeta}/${nombre}`]);
  return respuesta({ ok: true });
}

/** Las partituras, las propuestas y las tomas del proyecto (con enlaces de una hora a sus archivos) */
async function cosas(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid);
  if (m instanceof Response) return m;
  const pid = m.proyecto.id;
  const [partituras, propuestas, tomas, respuestas, mezclas] = await Promise.all([
    listarJson<Partitura>(ruta.cosas(pid, "partitura")),
    listarJson<Propuesta>(ruta.cosas(pid, "propuesta")),
    listarJson<TomaProyecto>(ruta.cosas(pid, "toma")),
    listarJson<Respuesta>(ruta.cosas(pid, "respuesta")),
    listarJson<VersionMezcla>(ruta.cosas(pid, "mezcla")),
  ]);
  // (cada comentario con sus respuestas, de la más antigua a la última; las de un comentario quitado, fuera)
  const porComentario = new Map<string, Respuesta[]>();
  for (const r of respuestas.sort((a, b) => a.creada - b.creada)) {
    const lista = porComentario.get(r.propuesta);
    if (lista) lista.push(r);
    else porComentario.set(r.propuesta, [r]);
  }
  const [urlsPartituras, urlsTomas] = await Promise.all([enlaces(partituras.map((p) => ruta.cosa(pid, "partitura", p.id, p.ext))), enlaces(tomas.map((t) => ruta.cosa(pid, "toma", t.id, "mp3")))]);
  return respuesta({
    yo: uid,
    dueno: m.proyecto.dueno,
    partituras: partituras.map((p, i) => ({ ...p, url: urlsPartituras[i] })).sort((a, b) => a.creada - b.creada),
    propuestas: propuestas.sort((a, b) => a.segundo - b.segundo || a.creada - b.creada).map((p) => ({ ...p, respuestas: porComentario.get(p.id) ?? [] })),
    mezclas: mezclas.sort((a, b) => a.creada - b.creada),
    tomas: tomas.map((t, i) => ({ ...t, url: urlsTomas[i] })).sort((a, b) => a.creada - b.creada),
  });
}

/** Permiso para subir el archivo de una partitura o de una toma (luego se guarda su ficha) */
async function subir(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const tipo = c.tipo === "toma" ? "toma" : c.tipo === "partitura" ? "partitura" : null;
  const ext = tipo === "toma" ? "mp3" : typeof c.ext === "string" ? c.ext : "";
  if (!tipo || !PESO_MAX[ext] || (tipo === "partitura" && ext === "mp3")) return respuesta({ error: "Ese archivo no vale: sube un PDF o una foto." }, 400);
  const bytes = Number(c.bytes);
  if (!(bytes > 0) || bytes > PESO_MAX[ext]) return respuesta({ error: `Es demasiado grande: como mucho ${Math.round(PESO_MAX[ext] / 1e6)} MB.` }, 400);
  const hay = await archivosDe(ruta.cosas(m.proyecto.id, tipo));
  if (hay.filter((a) => a.nombre.endsWith(".json")).length >= TOPE[tipo]) {
    return respuesta({ error: tipo === "toma" ? "El proyecto ya tiene muchas tomas: borrad alguna antes." : "El proyecto ya tiene muchas partituras: borrad alguna antes." }, 400);
  }
  const id = nuevoId();
  const permiso = await permisoSubida(ruta.cosa(m.proyecto.id, tipo, id, ext));
  return respuesta({ id, bucket: BUCKET, ...permiso });
}

/** El archivo ya está subido: ¿cuánto pesa? (null si no está) */
async function pesoDe(pid: string, tipo: TipoCosa, id: string, ext: string): Promise<number | null> {
  const a = (await archivosDe(ruta.cosas(pid, tipo))).find((x) => x.nombre === `${id}.${ext}`);
  return a ? a.bytes : null;
}

async function guardarPartitura(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const ext = typeof c.ext === "string" && PESO_MAX[c.ext] && c.ext !== "mp3" ? c.ext : null;
  if (!idCosaValido(c.id) || !ext) return respuesta({ error: "Partitura no válida." }, 400);
  const bytes = await pesoDe(m.proyecto.id, "partitura", c.id, ext);
  if (bytes === null) return respuesta({ error: "No ha llegado el archivo: vuelve a subirlo." }, 404);
  const partitura: Partitura = {
    id: c.id,
    nombre: textoCorto(c.nombre, 80) || "Partitura",
    ext,
    mime: MIME[ext],
    bytes,
    autor: uid,
    autorNombre: m.yo.nombre,
    creada: Date.now(),
  };
  await escribirJson(ruta.cosa(m.proyecto.id, "partitura", c.id), partitura);
  return respuesta({ partitura });
}

async function guardarToma(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const desde = Number(c.desde);
  const frames = Math.round(Number(c.frames));
  if (!idCosaValido(c.id) || !Number.isFinite(desde) || desde < 0 || !(frames > 0)) return respuesta({ error: "Toma no válida." }, 400);
  const bytes = await pesoDe(m.proyecto.id, "toma", c.id, "mp3");
  if (bytes === null) return respuesta({ error: "No ha llegado la toma: vuelve a subirla." }, 404);
  const toma: TomaProyecto = {
    id: c.id,
    nombre: textoCorto(c.nombre, 40) || "Toma",
    // (al fotograma: con milésimas se movería hasta medio milisegundo)
    desde: Math.round(desde * 1e6) / 1e6,
    frames,
    bytes,
    autor: uid,
    autorNombre: m.yo.nombre,
    creada: Date.now(),
  };
  await escribirJson(ruta.cosa(m.proyecto.id, "toma", c.id), toma);
  return respuesta({ toma });
}

/** Una propuesta en un punto de la canción («aquí, la guitarra entra antes») */
async function proponer(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const texto =
    typeof c.texto === "string"
      ? c.texto
          .replace(/[ \t]+/g, " ")
          .trim()
          .slice(0, 400)
      : "";
  const segundo = Number(c.segundo);
  if (!texto) return respuesta({ error: "Escribe tu comentario." }, 400);
  if (!Number.isFinite(segundo) || segundo < 0) return respuesta({ error: "Elige un punto de la canción." }, 400);
  const hay = await archivosDe(ruta.cosas(m.proyecto.id, "propuesta"));
  if (hay.length >= TOPE.propuesta) return respuesta({ error: "Hay demasiados comentarios: borrad alguno antes." }, 400);
  const propuesta: Propuesta = { id: nuevoId(), segundo: Math.round(segundo * 10) / 10, texto, autor: uid, autorNombre: m.yo.nombre, creada: Date.now() };
  await escribirJson(ruta.cosa(m.proyecto.id, "propuesta", propuesta.id), propuesta);
  return respuesta({ propuesta });
}

/** Responder a un comentario */
async function responder(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const pid = m.proyecto.id;
  if (!idCosaValido(c.propuesta) || !(await leerJson<Propuesta>(ruta.cosa(pid, "propuesta", String(c.propuesta)))))
    return respuesta({ error: "Ese comentario ya no está." }, 404);
  const texto =
    typeof c.texto === "string"
      ? c.texto
          .replace(/[ \t]+/g, " ")
          .trim()
          .slice(0, 400)
      : "";
  if (!texto) return respuesta({ error: "Escribe tu respuesta." }, 400);
  const hay = await archivosDe(ruta.cosas(pid, "respuesta"));
  if (hay.length >= TOPE.respuesta) return respuesta({ error: "Hay demasiadas respuestas: borrad algún comentario antes." }, 400);
  const r: Respuesta = { id: nuevoId(), propuesta: String(c.propuesta), texto, autor: uid, autorNombre: m.yo.nombre, creada: Date.now() };
  await escribirJson(ruta.cosa(pid, "respuesta", r.id), r);
  return respuesta({ respuesta: r });
}

/** Dar un comentario por resuelto, o volver a abrirlo (cualquiera del equipo) */
async function resolver(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  if (!idCosaValido(c.id)) return respuesta({ error: "No se sabe qué comentario." }, 400);
  const donde = ruta.cosa(m.proyecto.id, "propuesta", String(c.id));
  const p = await leerJson<Propuesta>(donde);
  if (!p) return respuesta({ error: "Ese comentario ya no está." }, 404);
  const { resuelta: _antes, ...sin } = p;
  void _antes;
  const nuevo: Propuesta = c.si === false ? sin : { ...sin, resuelta: Date.now() };
  await escribirJson(donde, nuevo);
  return respuesta({ propuesta: nuevo });
}

/** Quitar una partitura, un comentario (con sus respuestas), una respuesta o una toma (quien la subió o quien creó el proyecto) */
async function quitar(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const tipo = c.tipo === "toma" || c.tipo === "partitura" || c.tipo === "propuesta" || c.tipo === "respuesta" || c.tipo === "mezcla" ? (c.tipo as TipoCosa) : null;
  if (!tipo || !idCosaValido(c.id)) return respuesta({ error: "No se sabe qué quitar." }, 400);
  const pid = m.proyecto.id;
  const ficha = await leerJson<{ autor: string; ext?: string }>(ruta.cosa(pid, tipo, c.id));
  if (!ficha) return respuesta({ ok: true });
  if (ficha.autor !== uid && m.proyecto.dueno !== uid) return respuesta({ error: "Solo puede quitarlo quien lo subió (o quien creó el proyecto)." }, 403);
  const archivo = tipo === "toma" ? "mp3" : tipo === "partitura" ? ficha.ext : undefined;
  // (un comentario se va con sus respuestas)
  const suyas = tipo === "propuesta" ? (await listarJson<Respuesta>(ruta.cosas(pid, "respuesta"))).filter((r) => r.propuesta === c.id).map((r) => ruta.cosa(pid, "respuesta", r.id)) : [];
  await borrar([ruta.cosa(pid, tipo, c.id), ...(archivo ? [ruta.cosa(pid, tipo, c.id, archivo)] : []), ...suyas]);
  return respuesta({ ok: true });
}

/** La mezcla de la Mesa que dejó el último que la tocó (null si nadie la ha tocado aún) */
async function mezcla(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid);
  if (m instanceof Response) return m;
  return respuesta({ mezcla: (await leerJson<Record<string, unknown>>(ruta.mezcla(m.proyecto.id))) ?? null });
}

/** La mezcla tiene forma de mezcla y es pequeña (cada aparato la revisa al ponerla: lib/mesa/compartida) */
const mezclaValida = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x) && Array.isArray((x as { pistas?: unknown }).pistas) && (x as { pistas: unknown[] }).pistas.length <= 12 && JSON.stringify(x).length <= 40000;

/** Guarda una versión de la mezcla de la Mesa con su nombre (para compararlas: A/B) */
async function guardarVersion(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  if (!mezclaValida(c.mezcla)) return respuesta({ error: "Mezcla no válida." }, 400);
  const nombre =
    (typeof c.nombre === "string"
      ? c.nombre
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 40)
      : "") || "Mezcla";
  const pid = m.proyecto.id;
  const hay = await archivosDe(ruta.cosas(pid, "mezcla"));
  if (hay.length >= TOPE.mezcla) return respuesta({ error: `Ya hay ${TOPE.mezcla} mezclas guardadas: quita alguna antes.` }, 400);
  const { por: _p, porNombre: _n, cuando: _c, ...limpia } = c.mezcla;
  void _p;
  void _n;
  void _c;
  const v: VersionMezcla = { id: nuevoId(), nombre, mezcla: limpia, autor: uid, autorNombre: m.yo.nombre, creada: Date.now() };
  await escribirJson(ruta.cosa(pid, "mezcla", v.id), v);
  return respuesta({ version: v });
}

/**
 * Guarda la mezcla de la Mesa (la de quien la acaba de tocar: gana la última). Solo se mira que sea
 * pequeña y tenga forma de mezcla: cada aparato la revisa al leerla (lib/mesa/compartida).
 */
async function guardarMezcla(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const x = c.mezcla;
  if (!mezclaValida(x)) return respuesta({ error: "Mezcla no válida." }, 400);
  await escribirJson(ruta.mezcla(m.proyecto.id), { ...x, por: uid, porNombre: m.yo.nombre, cuando: Date.now() });
  return respuesta({ ok: true });
}

// ---------- La edición compartida de la canción (lib/proyectos/edicionPiezas) ----------
/** Lo que puede ocupar la edición guardada, cada pieza y cuántas piezas */
const EDICION_MAX = 3_000_000;
const PIEZA_MAX = 400_000;
const PIEZAS_MAX = 4000;
/** Las tomas borradas se recuerdan un mes (para que un aparato que vuelve no las resucite) */
const BORRADA_DURA = 30 * 24 * 3600 * 1000;
/** Los sonidos que ya no usa nadie se quitan pasada una hora (pueden hacer falta para deshacer) */
const SONIDO_SUELTO = 3600 * 1000;
const PODAR_CADA = 10 * 60 * 1000;
/** Cuántos sonidos puede tener la edición de un proyecto */
const SONIDOS_MAX = 800;

interface EdicionGuardada {
  piezas: Piezas;
  /** Cuándo se quitaron por última vez los sonidos que nadie usa */
  podado?: number;
}

async function edicion(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid);
  if (m instanceof Response) return m;
  const g = await leerJson<EdicionGuardada>(ruta.edicion(m.proyecto.id));
  return respuesta({ piezas: limpiarPiezas(g?.piezas, PIEZAS_MAX) });
}

/**
 * Junta con lo guardado las piezas que manda un aparato: de cada una se queda la más nueva. Aquí solo se
 * mira que tengan forma de pieza y no sean enormes: cada aparato revisa cada campo al recibirlas.
 */
async function guardarEdicion(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const llegan = c.piezas;
  if (!llegan || typeof llegan !== "object" || Array.isArray(llegan)) return respuesta({ error: "Edición no válida." }, 400);
  const entradas = Object.entries(llegan as Record<string, unknown>);
  if (entradas.length > PIEZAS_MAX) return respuesta({ error: "Demasiados cambios de una vez." }, 400);
  const pid = m.proyecto.id;
  const g = (await leerJson<EdicionGuardada>(ruta.edicion(pid))) ?? { piezas: {} };
  const piezas = limpiarPiezas(g.piezas, PIEZAS_MAX);
  for (const [k, e] of entradas) {
    if (!claveValida(k) || !entradaValida(e)) continue;
    if (JSON.stringify(e.v ?? null).length > PIEZA_MAX) continue;
    if (gana(e, piezas[k])) piezas[k] = { v: e.v ?? null, s: e.s, q: e.q };
  }
  // Las tomas borradas hace mucho, fuera
  const ahora = Date.now();
  for (const [k, e] of Object.entries(piezas)) if (k.startsWith("t:") && e.v === null && ahora - e.s > BORRADA_DURA) delete piezas[k];
  if (Object.keys(piezas).length > PIEZAS_MAX || JSON.stringify(piezas).length > EDICION_MAX)
    return respuesta({ error: "La edición de esta canción ya es demasiado grande: borrad tomas que no uséis." }, 400);
  let podado = g.podado ?? 0;
  if (ahora - podado > PODAR_CADA) {
    podado = ahora;
    await podarSonidos(pid, piezas).catch(() => undefined);
  }
  await escribirJson(ruta.edicion(pid), { piezas, podado } satisfies EdicionGuardada);
  return respuesta({ ok: true });
}

/** Quita los sonidos de la edición que ya no usa ninguna pieza (los de hace más de una hora) */
async function podarSonidos(pid: string, piezas: Piezas) {
  const usados = fuentesDePiezas(Object.entries(piezas).map(([k, e]) => [k, e.v] as [string, unknown]));
  const ahora = Date.now();
  const fuera = (await archivosConFecha(ruta.fuentes(pid)))
    .filter((a) => {
      const f = fuenteDeNombre(a.nombre);
      return !f || (!usados.has(f.clave) && ahora - a.creado > SONIDO_SUELTO);
    })
    .map((a) => `${ruta.fuentes(pid)}/${a.nombre}`);
  for (let i = 0; i < fuera.length; i += 100) await borrar(fuera.slice(i, i + 100));
}

/** Los sonidos de la edición que ya están en el proyecto: su clave y su largo */
async function fuentes(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid);
  if (m instanceof Response) return m;
  const lista: Record<string, number> = {};
  for (const a of await archivosConFecha(ruta.fuentes(m.proyecto.id))) {
    const f = fuenteDeNombre(a.nombre);
    if (f && a.bytes > 0) lista[f.clave] = f.frames;
  }
  return respuesta({ fuentes: lista });
}

/** Permiso para subir el sonido de una toma (o de algo editado) al proyecto */
async function subirFuente(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid, true);
  if (m instanceof Response) return m;
  const frames = Number(c.frames);
  const bytes = Number(c.bytes);
  if (!claveFuenteValida(c.clave) || !Number.isInteger(frames) || frames < 1 || frames > 44100 * 60 * 40) return respuesta({ error: "Sonido no válido." }, 400);
  if (!(bytes > 0) || bytes > PESO_MAX.mp3) return respuesta({ error: `Es demasiado grande: como mucho ${Math.round(PESO_MAX.mp3 / 1e6)} MB.` }, 400);
  const hay = await archivosDe(ruta.fuentes(m.proyecto.id));
  if (hay.length >= SONIDOS_MAX) return respuesta({ error: "El proyecto ya tiene muchos sonidos: borrad tomas que no uséis." }, 400);
  const permiso = await permisoSubida(ruta.fuente(m.proyecto.id, c.clave, frames));
  // (quién lo sube: si borra su cuenta, se borra con ella)
  await escribirJson(ruta.sonidoDe(uid, m.proyecto.id, c.clave, frames), { pid: m.proyecto.id, clave: c.clave, frames });
  return respuesta({ bucket: BUCKET, ...permiso });
}

/** Enlaces de una hora para bajar sonidos de la edición (los que estén) */
async function bajarFuentes(uid: string, c: Cuerpo) {
  const m = await deMiembro(uid, c.pid);
  if (m instanceof Response) return m;
  const pedidas = Array.isArray(c.claves) ? c.claves.filter(claveFuenteValida).slice(0, 40) : [];
  if (!pedidas.length) return respuesta({ urls: {} });
  const hay = new Map<string, { nombre: string; frames: number }>();
  for (const a of await archivosConFecha(ruta.fuentes(m.proyecto.id))) {
    const f = fuenteDeNombre(a.nombre);
    if (f && a.bytes > 0) hay.set(f.clave, { nombre: a.nombre, frames: f.frames });
  }
  const estan = pedidas.filter((k) => hay.has(k));
  const urls = await enlaces(estan.map((k) => `${ruta.fuentes(m.proyecto.id)}/${hay.get(k)!.nombre}`));
  const fuera: Record<string, { url: string; frames: number }> = {};
  estan.forEach((k, i) => {
    if (urls[i]) fuera[k] = { url: urls[i]!, frames: hay.get(k)!.frames };
  });
  return respuesta({ urls: fuera });
}
