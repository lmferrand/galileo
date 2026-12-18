// Las invitaciones personales a un equipo: «ver» (sin cuenta: de quién es y para qué equipo)
// y «aceptar» (con tu sesión, o creando tu cuenta con el propio enlace: nombre, correo y
// contraseña, sin correos de confirmación). Cada enlace vale para una sola persona. Para aceptar hay que
// aceptar también las condiciones y la privacidad de ahora (`acepto`: su versión), y con ellas el permiso
// de compartir con el equipo: queda apuntado en la cuenta (lib/cuenta/servidor).

import { asegurarBucket, falloServidor, respuesta, supabaseAdmin, usuarioDe } from "@/lib/nube/servidor";
import { anadirMiembro, caducada, cancionesDelEquipo, escribirJson, leerJson, miembroDe, nombreDe, ruta, textoCorto, tokenValido, type Invitacion, type Proyecto } from "@/lib/proyectos/servidor";
import type { User } from "@supabase/supabase-js";
import { aceptarCondiciones, galileoNuevo } from "@/lib/cuenta/servidor";
import { VERSION_CONDICIONES } from "@/lib/legal";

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
      });
    }
    if (c.accion !== "aceptar") return respuesta({ error: "No entiendo qué quieres hacer." }, 400);
    if (caducada(inv)) return respuesta({ error: "Esta invitación ha caducado: pide otra a quien te invitó." }, 410);
    if (c.acepto !== VERSION_CONDICIONES) return respuesta({ error: "Para entrar tienes que aceptar las condiciones de uso y la privacidad." }, 400);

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

    if (!(await miembroDe(proyecto.id, usuario.id))) {
      await anadirMiembro(proyecto, { uid: usuario.id, nombre: nombre || nombreDe(usuario), rol: "musico", desde: Date.now() });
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
