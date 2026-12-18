// Tu cuenta y tus datos (siempre con tu sesión):
// POST { accion: "aceptar", version }              aceptar las condiciones y la privacidad de ahora
// POST { accion: "permiso", permiso, dar }         dar o retirar un permiso (nube, equipo, cámara)
// POST { accion: "datos" }                         todo lo tuyo, para descargarlo
// POST { accion: "borrar", confirmar: "BORRAR" }   borrar la cuenta con todo lo suyo

import { asegurarBucket, falloServidor, respuesta, sinPermiso, usuarioDe } from "@/lib/nube/servidor";
import { aceptarCondiciones, borrarCuenta, cambiarCuenta, datosDe } from "@/lib/cuenta/servidor";
import { esPermiso, VERSION_CONDICIONES } from "@/lib/legal";

export async function POST(req: Request) {
  const usuario = await usuarioDe(req);
  if (!usuario) return sinPermiso();
  const c = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  try {
    switch (c.accion) {
      case "aceptar": {
        if (c.version !== VERSION_CONDICIONES) return respuesta({ error: "Las condiciones han cambiado: vuelve a abrir la app para leer las de ahora." }, 409);
        return respuesta({ cuenta: await aceptarCondiciones(usuario.id) });
      }
      case "permiso": {
        if (!esPermiso(c.permiso)) return respuesta({ error: "Ese permiso no existe." }, 400);
        const permiso = c.permiso;
        const dar = c.dar === true;
        const cuenta = await cambiarCuenta(usuario.id, (x) => {
          const permisos = { ...(x.permisos ?? {}) };
          if (dar) permisos[permiso] ??= new Date().toISOString();
          else delete permisos[permiso];
          return { ...x, permisos };
        });
        return respuesta({ cuenta });
      }
      case "datos": {
        await asegurarBucket();
        return respuesta({ datos: await datosDe(usuario) });
      }
      case "borrar": {
        if (c.confirmar !== "BORRAR") return respuesta({ error: "Falta confirmar que quieres borrar tu cuenta." }, 400);
        await asegurarBucket();
        await borrarCuenta(usuario.id);
        return respuesta({ ok: true });
      }
      default:
        return respuesta({ error: "No entiendo qué quieres hacer." }, 400);
    }
  } catch (e) {
    return falloServidor(e, c.accion === "borrar" ? "No se ha podido borrar todo. Vuelve a probar: lo que falte se borrará entonces." : "Tu cuenta no responde. Vuelve a probar en un momento.");
  }
}
