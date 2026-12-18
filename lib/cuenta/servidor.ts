// Solo servidor: lo que la cuenta de cada músico guarda de las condiciones y de sus permisos
// (app_metadata.galileo: el navegador no puede cambiarlo, solo leerlo), sus datos para descargarlos y
// el borrado de la cuenta con todo lo suyo.

import type { User } from "@supabase/supabase-js";
import { BUCKET, PISTAS_NUBE, supabaseAdmin } from "@/lib/nube/servidor";
import { DONACION, VERSION_CONDICIONES, type CuentaGalileo, type Permiso } from "@/lib/legal";
import {
  CARPETA_COSA,
  archivosDe,
  borrar,
  borrarEquipoEntero,
  cancionesDelEquipo,
  escribirJson,
  leerJson,
  listarJson,
  ruta,
  type Invitacion,
  type Miembro,
  type Proyecto,
  type TipoCosa,
  type MensajeChat,
} from "@/lib/proyectos/servidor";
import { randomUUID } from "node:crypto";

export const cuentaDe = (u: Pick<User, "app_metadata">): CuentaGalileo => ((u.app_metadata ?? {}) as { galileo?: CuentaGalileo }).galileo ?? {};
export const aceptoCondiciones = (u: Pick<User, "app_metadata">) => cuentaDe(u).condiciones?.version === VERSION_CONDICIONES;

/** Cambia lo de Galileo en la cuenta (lee lo último, para no pisar nada) */
export async function cambiarCuenta(uid: string, cambio: (c: CuentaGalileo) => CuentaGalileo): Promise<CuentaGalileo> {
  const sb = supabaseAdmin();
  const { data, error } = await sb.auth.admin.getUserById(uid);
  if (error || !data.user) throw error ?? new Error("Sin cuenta.");
  const meta = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  const nueva = cambio(cuentaDe(data.user));
  const { error: e2 } = await sb.auth.admin.updateUserById(uid, { app_metadata: { ...meta, galileo: nueva } });
  if (e2) throw e2;
  return nueva;
}

/** Acepta las condiciones de ahora (y, si hace falta, da permisos a la vez) */
export const aceptarCondiciones = (uid: string, permisos: Permiso[] = []) =>
  cambiarCuenta(uid, (c) => {
    const ahora = new Date().toISOString();
    const dados = { ...(c.permisos ?? {}) };
    for (const p of permisos) dados[p] ??= ahora;
    return { ...c, condiciones: { version: VERSION_CONDICIONES, fecha: ahora }, permisos: dados };
  });

/** Lo de Galileo de una cuenta nueva que acepta al crearse */
export function galileoNuevo(permisos: Permiso[] = []): CuentaGalileo {
  const ahora = new Date().toISOString();
  return { condiciones: { version: VERSION_CONDICIONES, fecha: ahora }, permisos: Object.fromEntries(permisos.map((p) => [p, ahora])) };
}

const almacen = () => supabaseAdmin().storage.from(BUCKET);

/** Las carpetas (canciones) de tu nube */
async function cancionesDeLaNube(uid: string): Promise<string[]> {
  const { data, error } = await almacen().list(uid, { limit: 1000 });
  if (error) throw error;
  return (data ?? []).filter((f) => !f.id).map((f) => f.name);
}

interface Ficha {
  id: string;
  autor: string;
  ext?: string;
  [k: string]: unknown;
}
const archivoDeCosa = (tipo: TipoCosa, f: Ficha) => (tipo === "toma" ? "mp3" : tipo === "partitura" ? f.ext : undefined);

/** Lo tuyo dentro de las canciones de un equipo (lo que subiste o escribiste) */
async function loMioEnElEquipo(equipo: Proyecto, uid: string) {
  const fuera: { cancion: Proyecto; tipo: TipoCosa; ficha: Ficha }[] = [];
  for (const s of await cancionesDelEquipo(equipo)) {
    for (const tipo of Object.keys(CARPETA_COSA) as TipoCosa[]) {
      for (const f of await listarJson<Ficha>(ruta.cosas(s.id, tipo))) if (f.autor === uid) fuera.push({ cancion: s, tipo, ficha: f });
    }
  }
  return fuera;
}

/** Todo lo tuyo, para descargarlo: un resumen y enlaces de un día para bajar cada archivo */
export async function datosDe(u: User) {
  const uid = u.id;
  const archivos: { que: string; ruta: string }[] = [];

  const nube = [];
  for (const id of await cancionesDeLaNube(uid)) {
    const info = await leerJson<Record<string, unknown>>(`${uid}/${id}/info.json`);
    const nombre = typeof info?.nombre === "string" ? info.nombre : id;
    for (const a of await archivosDe(`${uid}/${id}`)) archivos.push({ que: `Tu nube · ${nombre} · ${a.nombre}`, ruta: `${uid}/${id}/${a.nombre}` });
    nube.push({ id, ...info });
  }

  const equipos = [];
  for (const { pid } of await listarJson<{ pid: string }>(ruta.indices(uid))) {
    const p = await leerJson<Proyecto>(ruta.proyecto(pid));
    if (!p) continue;
    const yo = await leerJson<Miembro>(ruta.miembro(p.id, uid));
    const canciones = await cancionesDelEquipo(p);
    const mio = await loMioEnElEquipo(p, uid);
    for (const { cancion, tipo, ficha } of mio) {
      const ext = archivoDeCosa(tipo, ficha);
      if (ext) archivos.push({ que: `${p.nombre} · ${cancion.cancion.nombre} · ${tipo} «${String(ficha.nombre ?? ficha.id)}»`, ruta: ruta.cosa(cancion.id, tipo, ficha.id, ext) });
    }
    const esDueno = p.dueno === uid;
    if (esDueno) for (const x of PISTAS_NUBE) archivos.push({ que: `${p.nombre} · ${p.cancion.nombre} · base ${x}`, ruta: ruta.base(p.id, x) });
    const invitaciones = esDueno ? await listarJson<Invitacion>(ruta.invitacionesDe(p.id)) : [];
    equipos.push({
      equipo: p.nombre,
      creadoPorTi: esDueno,
      tuNombreEnElEquipo: yo?.nombre ?? null,
      desde: yo?.desde ? new Date(yo.desde).toISOString() : null,
      obraVoluntaria: p.obra ? { seDonaA: DONACION.entidad, aceptasteLaDonacion: yo?.donacion ?? null } : null,
      terminado: p.terminado ? new Date(p.terminado).toISOString() : null,
      canciones: canciones.map((s) => s.cancion.nombre),
      loQueSubisteOEscribiste: mio.map(({ cancion, tipo, ficha }) => {
        const { autor: _a, autorNombre: _n, ...resto } = ficha;
        void _a;
        void _n;
        return { cancion: cancion.cancion.nombre, tipo, ...resto };
      }),
      invitacionesQueHiciste: invitaciones.map((i) => ({ para: i.para, creada: new Date(i.creada).toISOString(), usada: !!i.usada })),
      tusMensajesEnElChat: (await listarJson<MensajeChat>(ruta.chat(p.id)))
        .filter((x) => x.autor === uid)
        .sort((a, b) => a.creada - b.creada)
        .map((x) => ({ texto: x.texto, cuando: new Date(x.creada).toISOString() })),
    });
  }

  // Enlaces de un día (los que falten se quedan sin enlace)
  const enlaces: (string | null)[] = [];
  for (let i = 0; i < archivos.length; i += 200) {
    const { data } = await almacen().createSignedUrls(
      archivos.slice(i, i + 200).map((a) => a.ruta),
      86400,
    );
    for (let j = 0; j < Math.min(200, archivos.length - i); j++) enlaces.push(data?.[j]?.signedUrl || null);
  }

  const c = cuentaDe(u);
  return {
    generado: new Date().toISOString(),
    nota: "Tus datos en Galileo. Los enlaces de «archivos» sirven para bajar cada archivo durante 24 horas.",
    cuenta: {
      nombre: (u.user_metadata as { nombre?: string } | null)?.nombre ?? null,
      correo: u.email ?? null,
      creada: u.created_at ?? null,
      ultimaEntrada: u.last_sign_in_at ?? null,
      instrumento: (u.user_metadata as { instrumento?: string } | null)?.instrumento ?? null,
      condicionesAceptadas: c.condiciones ?? null,
      permisos: c.permisos ?? {},
    },
    nube,
    equipos,
    archivos: archivos.map((a, i) => ({ que: a.que, enlace: enlaces[i] })),
  };
}

/** Borra la cuenta y todo lo suyo: su nube, los equipos que creó y lo suyo en los equipos de otros */
export async function borrarCuenta(uid: string) {
  /** Las canciones de obras voluntarias terminadas: lo suyo en ellas está cedido y se queda */
  const cancionesCedidas = new Set<string>();
  // Los equipos
  for (const { pid } of await listarJson<{ pid: string }>(ruta.indices(uid))) {
    const p = await leerJson<Proyecto>(ruta.proyecto(pid));
    if (!p) {
      await borrar([ruta.indice(uid, pid)]);
      continue;
    }
    if (p.dueno === uid) {
      await borrarEquipoEntero(p);
      continue;
    }
    // En una obra voluntaria ya terminada lo suyo está donado y cedido: se queda, sin decir de quién.
    // En las demás, se borra.
    const cedido = !!p.obra && !!p.terminado;
    if (cedido) for (const s of await cancionesDelEquipo(p)) cancionesCedidas.add(s.id);
    for (const { cancion, tipo, ficha } of await loMioEnElEquipo(p, uid)) {
      if (cedido) {
        await escribirJson(ruta.cosa(cancion.id, tipo, ficha.id), { ...ficha, autor: "", autorNombre: "Músico (cuenta borrada)" });
        continue;
      }
      const ext = archivoDeCosa(tipo, ficha);
      await borrar([ruta.cosa(cancion.id, tipo, ficha.id), ...(ext ? [ruta.cosa(cancion.id, tipo, ficha.id, ext)] : [])]);
    }
    // Sus mensajes del chat (también en una obra terminada: no son parte de lo cedido)
    await borrar((await listarJson<MensajeChat>(ruta.chat(p.id))).filter((x) => x.autor === uid).map((x) => ruta.mensaje(p.id, x)));
    await borrar([ruta.miembro(p.id, uid), ruta.indice(uid, p.id)]);
    // La invitación que usó sigue usada, pero sin decir quién
    for (const i of await listarJson<Invitacion>(ruta.invitacionesDe(p.id))) {
      if (i.usada?.uid !== uid) continue;
      const anonima: Invitacion = { ...i, usada: { uid: "", cuando: i.usada.cuando } };
      await escribirJson(ruta.invitacion(i.token), anonima);
      await escribirJson(ruta.invitacionDe(p.id, i.token), anonima);
    }
    // (su canal en directo pasa a ser otro: ya no oye la sesión)
    await escribirJson(ruta.proyecto(p.id), { ...p, sal: randomUUID() });
  }
  // Los sonidos de la edición que subió (en los equipos de otros)
  const sonidos = await listarJson<{ pid: string; clave: string; frames: number }>(ruta.sonidosDe(uid));
  const fichasSonidos = await archivosDe(ruta.sonidosDe(uid));
  const rutas = sonidos
    .filter((x) => !cancionesCedidas.has(x.pid))
    .map((x) => ruta.fuente(x.pid, x.clave, x.frames))
    .concat(fichasSonidos.map((f) => `${ruta.sonidosDe(uid)}/${f.nombre}`));
  for (let i = 0; i < rutas.length; i += 100) await borrar(rutas.slice(i, i + 100));
  // Su nube
  for (const id of await cancionesDeLaNube(uid)) {
    const a = await archivosDe(`${uid}/${id}`);
    for (let i = 0; i < a.length; i += 100) await borrar(a.slice(i, i + 100).map((x) => `${uid}/${id}/${x.nombre}`));
  }
  // Y la cuenta
  const { error } = await supabaseAdmin().auth.admin.deleteUser(uid);
  if (error) throw error;
}
