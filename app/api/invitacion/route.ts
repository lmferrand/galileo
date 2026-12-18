// Las invitaciones personales a un equipo: «ver» (sin cuenta: de quién es y para qué equipo)
// y «aceptar» (con tu sesión, o creando tu cuenta con el propio enlace: nombre, correo y
// contraseña, sin correos de confirmación). Cada enlace vale para una sola persona. Para aceptar hay que
// aceptar también las condiciones y la privacidad de ahora (`acepto`: su versión), y con ellas el permiso
// de compartir con el equipo: queda apuntado en la cuenta (lib/cuenta/servidor). En un equipo de obra
// voluntaria, además, la donación (`donacion`: su versión; queda en su ficha de músico). A un equipo
// terminado ya no entra nadie.

import { asegurarBucket, falloServidor, respuesta, supabaseAdmin, usuarioDe } from "@/lib/nube/servidor";
import { anadirMiembro, caducada, cancionesDelEquipo, escribirJson, leerJson, miembroDe, nombreDe, ruta, textoCorto, tokenValido, type Invitacion, type Miembro, type Proyecto } from "@/lib/proyectos/servidor";
import type { User } from "@supabase/supabase-js";
import { aceptarCondiciones, galileoNuevo } from "@/lib/cuenta/servidor";
import { VERSION_CONDICIONES, VERSION_DONACION } from "@/lib/legal";

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const c = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (!tokenValido(c.token)) return respuesta({ error: "Este enlace de invitación no es válido." }, 400);
  try {
    await asegurarBucket();
    const inv = await leerJson<Invitacion>(ruta.invitacion(c.token));
    if (!inv) return respuesta({ error: "Esta invitación no existe o se ha anulado." }, 404);
    const proyecto = await leerJson<Proyecto>(ruta.proyecto(inv.pid));
    if (!proyecto) return respuesta({ error: "El equipo de esta invitación ya no existe." }, 404);

    if (c.accion === "ver") {
      return respuesta({
        proyecto: proyecto.nombre,
        cancion: proyecto.cancion.nombre,
        canciones: (await cancionesDelEquipo(proyecto)).length,
        de: inv.de,
        para: inv.para,
        usada: !!inv.usada,
        caducada: caducada(inv),
        obra: !!proyecto.obra,
        terminado: !!proyecto.terminado,
      });
    }
    if (c.accion !== "aceptar") return respuesta({ error: "No entiendo qué quieres hacer." }, 400);
    if (caducada(inv)) return respuesta({ error: "Esta invitación ha caducado: pide otra a quien te invitó." }, 410);
    if (proyecto.terminado) return respuesta({ error: "Este equipo ya está terminado: no entra nadie más." }, 423);
    if (c.acepto !== VERSION_CONDICIONES) return respuesta({ error: "Para entrar tienes que aceptar las condiciones de uso y la privacidad." }, 400);
    if (proyecto.obra && c.donacion !== VERSION_DONACION) return respuesta({ error: "Este equipo es una obra voluntaria: para entrar tienes que aceptar la donación." }, 400);
    const donacion = proyecto.obra ? { version: VERSION_DONACION, fecha: new Date().toISOString() } : undefined;

    // Con sesión: es esa persona. Sin sesión: se crea su cuenta con el enlace.
    let usuario: User | null = await usuarioDe(req);
    let cuentaNueva = false;
    const nombre = textoCorto(c.nombre);
    if (!usuario) {
      const correo = textoCorto(c.correo, 200).toLowerCase();
      const contrasena = typeof c.contrasena === "string" ? c.contrasena : "";
      if (!nombre) return respuesta({ error: "Escribe tu nombre: es el que verán los demás." }, 400);
      if (!CORREO.test(correo)) return respuesta({ error: "Ese correo no parece bien escrito." }, 400);
      if (contrasena.length < 8) return respuesta({ error: "La contraseña tiene que tener al menos 8 letras o números." }, 400);
      if (inv.usada) return respuesta({ error: "Esta invitación ya la ha usado otra persona." }, 409);
      const { data, error } = await supabaseAdmin().auth.admin.createUser({
        email: correo,
        password: contrasena,
        email_confirm: true,
        user_metadata: { nombre },
        app_metadata: { galileo: galileoNuevo(["equipo"]) },
      });
      if (error || !data.user) {
        if (/already|registered|exists/i.test(error?.message ?? "")) {
          return respuesta({ error: "Ya hay una cuenta con ese correo: entra con tu contraseña.", existe: true }, 409);
        }
        return respuesta({ error: "No se ha podido crear tu cuenta. Vuelve a probar en un momento." }, 500);
      }
      usuario = data.user;
      cuentaNueva = true;
    }
    if (inv.usada && inv.usada.uid !== usuario.id) return respuesta({ error: "Esta invitación ya la ha usado otra persona." }, 409);
    if (!cuentaNueva) await aceptarCondiciones(usuario.id, ["equipo"]);

    const ya = await miembroDe(proyecto.id, usuario.id);
    if (!ya) {
      const nuevo: Miembro = { uid: usuario.id, nombre: nombre || nombreDe(usuario), rol: "musico", desde: Date.now() };
      if (donacion) nuevo.donacion = donacion;
      await anadirMiembro(proyecto, nuevo);
    } else if (donacion && ya.rol !== "dueno") {
      await escribirJson(ruta.miembro(proyecto.id, usuario.id), { ...ya, donacion });
    }
    if (!inv.usada) {
      const usada: Invitacion = { ...inv, usada: { uid: usuario.id, cuando: Date.now() } };
      await escribirJson(ruta.invitacion(inv.token), usada);
      await escribirJson(ruta.invitacionDe(proyecto.id, inv.token), usada);
    }
    return respuesta({ pid: proyecto.id, cuentaNueva });
  } catch (e) {
    return falloServidor(e, "No se ha podido abrir la invitación. Vuelve a probar en un momento.");
  }
}
