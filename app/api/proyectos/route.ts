// Los proyectos compartidos (lib/proyectos/servidor): todo por POST con { accion, … } y la sesión
// de la nube en la cabecera. Solo los músicos de un proyecto lo ven; solo su dueño invita y lo borra.

import { asegurarBucket, idValido, PISTAS_NUBE, respuesta, supabaseAdmin, usuarioDe } from "@/lib/nube/servidor";
import {
  anadirMiembro,
  borrar,
  caducada,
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
  type Invitacion,
  type Miembro,
  type Proyecto,
} from "@/lib/proyectos/servidor";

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
      case "minombre":
        return await miNombre(usuario.id, cuerpo);
      default:
        return respuesta({ error: "No entiendo qué quieres hacer." }, 400);
    }
  } catch (e) {
    return respuesta({ error: (e as Error).message || "Los proyectos no responden. Vuelve a probar en un momento." }, 500);
  }
}

/** Mis proyectos, con su canción y cuántos músicos tienen */
async function lista(uid: string) {
  const indices = await listarJson<{ pid: string; desde: number }>(ruta.indices(uid));
  const proyectos = await Promise.all(
    indices.map(async ({ pid }) => {
      const p = await leerJson<Proyecto>(ruta.proyecto(pid));
      if (!p) return null;
      const miembros = await listarJson<Miembro>(ruta.miembros(pid));
      return { ...p, musicos: miembros.length, rol: p.dueno === uid ? "dueno" : "musico" };
    }),
  );
  return proyectos.filter(Boolean).sort((a, b) => b!.creado - a!.creado);
}

/** Un proyecto nuevo con una canción de la nube del dueño como base */
async function crear(uid: string, nombreCuenta: string, c: Cuerpo) {
  const nombre = textoCorto(c.nombre, 80);
  const cancionId = c.cancionId;
  if (!nombre) return respuesta({ error: "Ponle un nombre al proyecto." }, 400);
  if (!idValido(cancionId)) return respuesta({ error: "Elige la canción base." }, 400);
  const info = await leerJson<{ nombre: string; duracion: number; frames: number; creada: number }>(`${uid}/${cancionId}/info.json`);
  if (!info) return respuesta({ error: "Esa canción no está en tu nube: súbela primero." }, 404);
  const pid = nuevoPid();
  for (const p of PISTAS_NUBE) await copiar(`${uid}/${cancionId}/${p}.mp3`, ruta.base(pid, p));
  const proyecto: Proyecto = {
    id: pid,
    nombre,
    creado: Date.now(),
    dueno: uid,
    cancion: { nombre: textoCorto(info.nombre, 120) || nombre, duracion: info.duracion, frames: info.frames, creada: info.creada },
  };
  await escribirJson(ruta.proyecto(pid), proyecto);
  const miNombre = textoCorto(c.miNombre) || nombreCuenta;
  if (miNombre !== nombreCuenta) await guardarNombre(uid, miNombre);
  await anadirMiembro(proyecto, { uid, nombre: miNombre, rol: "dueno", desde: Date.now() });
  return respuesta({ proyecto });
}

/** El proyecto, sus músicos y (para el dueño) las invitaciones sin usar */
async function ver(uid: string, c: Cuerpo) {
  if (!pidValido(c.pid)) return respuesta({ error: "Proyecto no válido." }, 400);
  const proyecto = await leerJson<Proyecto>(ruta.proyecto(c.pid));
  if (!proyecto || !(await miembroDe(c.pid, uid))) return respuesta({ error: "Este proyecto no existe o ya no estás en él." }, 404);
  const miembros = (await listarJson<Miembro>(ruta.miembros(c.pid))).sort((a, b) => a.desde - b.desde);
  const invitaciones =
    proyecto.dueno === uid
      ? (await listarJson<Invitacion>(ruta.invitacionesDe(c.pid)))
          .filter((i) => !i.usada)
          .sort((a, b) => b.creada - a.creada)
          .map((i) => ({ ...i, caducada: caducada(i) }))
      : [];
  return respuesta({ proyecto, miembros, invitaciones });
}

async function deDueno(uid: string, pid: unknown): Promise<Proyecto | Response> {
  if (!pidValido(pid)) return respuesta({ error: "Proyecto no válido." }, 400);
  const p = await leerJson<Proyecto>(ruta.proyecto(pid));
  if (!p) return respuesta({ error: "Este proyecto ya no existe." }, 404);
  if (p.dueno !== uid) return respuesta({ error: "Solo quien creó el proyecto puede hacer esto." }, 403);
  return p;
}

/** Una invitación personal (un enlace para una persona) */
async function invitar(uid: string, c: Cuerpo) {
  const p = await deDueno(uid, c.pid);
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
  if (!(await miembroDe(c.pid, uid))) return respuesta({ error: "No estás en este proyecto." }, 403);
  const urls = await enlacesBase(c.pid);
  if (Object.keys(urls).length !== PISTAS_NUBE.length) return respuesta({ error: "A la canción base le faltan pistas." }, 404);
  return respuesta({ urls });
}

/** Un músico se va del proyecto (el dueño no: él lo borra) */
async function salir(uid: string, c: Cuerpo) {
  if (!pidValido(c.pid)) return respuesta({ error: "Proyecto no válido." }, 400);
  const p = await leerJson<Proyecto>(ruta.proyecto(c.pid));
  if (p?.dueno === uid) return respuesta({ error: "Eres quien lo creó: para quitarlo, bórralo." }, 400);
  await borrar([ruta.miembro(c.pid, uid), ruta.indice(uid, c.pid)]);
  return respuesta({ ok: true });
}

/** El dueño borra el proyecto entero: base, músicos, invitaciones y la lista de cada uno */
async function borrarProyecto(uid: string, c: Cuerpo) {
  const p = await deDueno(uid, c.pid);
  if (p instanceof Response) return p;
  const miembros = await listarJson<Miembro>(ruta.miembros(p.id));
  const invitaciones = await listarJson<Invitacion>(ruta.invitacionesDe(p.id));
  await borrar([
    ...miembros.flatMap((m) => [ruta.indice(m.uid, p.id), ruta.miembro(p.id, m.uid)]),
    ...invitaciones.flatMap((i) => [ruta.invitacion(i.token), ruta.invitacionDe(p.id, i.token)]),
    ...PISTAS_NUBE.map((x) => ruta.base(p.id, x)),
    ruta.proyecto(p.id),
  ]);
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
