// Subir a la nube una canción separada en este aparato: cada pista se
// comprime a MP3 (en un worker) y se sube directa a Supabase con un permiso
// de un solo uso que da el servidor. Al final va el info.json.

import { actualizarCancion, leerAudios, leerCancion } from "@/lib/pistas/almacen";
import { asegurarPermiso } from "@/lib/cuenta/cliente";
import { leerWav } from "@/lib/pistas/wav";
import { PISTAS, type Cancion } from "@/lib/pistas/tipos";
import { listarNube, nube, permisosSubida, type InfoNube } from "./cliente";

export const KBPS = 112;

/** A MP3 en otro hilo (public/codificador.worker.js). El worker se queda las muestras: pásale una copia. */
export function codificar(datos: Int16Array): Promise<ArrayBuffer> {
  return new Promise((ok, mal) => {
    const w = new Worker("/codificador.worker.js", { type: "module" });
    w.onmessage = (e: MessageEvent) => {
      w.terminate();
      if (e.data.tipo === "hecho") ok(e.data.mp3);
      else mal(new Error(e.data.mensaje || "No se ha podido comprimir la pista."));
    };
    w.onerror = (e) => {
      w.terminate();
      mal(new Error(e.message || "No se ha podido comprimir la pista."));
    };
    w.postMessage({ datos, kbps: KBPS }, [datos.buffer]);
  });
}

export async function subirCancion(cancion: Cancion, alProgreso: (fraccion: number) => void) {
  // (la primera vez, tu permiso para guardar tus canciones en tu nube)
  await asegurarPermiso("nube");
  const ids = PISTAS.map((p) => p.id);
  const { bucket, permisos } = await permisosSubida(cancion.id);
  const audios = await leerAudios(cancion.id, ids);
  // (la ficha al día: la carátula puede haber cambiado desde que se puso en la cola)
  const guardada = await leerCancion(cancion.id).catch(() => null);
  const almacen = nube().storage.from(bucket);
  let bytesMp3 = 0;
  const pasos = ids.length * 2 + 1;
  let hecho = 0;

  for (const id of ids) {
    // Copia propia de las muestras: el worker se las queda.
    const datos = (await leerWav(audios[id])).slice();
    const mp3 = await codificar(datos);
    alProgreso(++hecho / pasos);
    const p = permisos[`${id}.mp3`];
    const { error } = await almacen.uploadToSignedUrl(p.path, p.token, new Blob([mp3], { type: "audio/mpeg" }), { contentType: "audio/mpeg", upsert: true });
    if (error) throw new Error("No se ha podido subir a la nube. Comprueba la conexión.");
    bytesMp3 += mp3.byteLength;
    alProgreso(++hecho / pasos);
  }

  const info: InfoNube = {
    id: cancion.id,
    nombre: cancion.nombre,
    duracion: cancion.duracion,
    frames: cancion.frames,
    creada: cancion.creada,
    bytesMp3,
    // Con qué se hizo (separada en el PC, o tus pistas: así no se limpia el bajo al bajarla) y,
    // si son tus pistas, sus nombres y los canales sin nada
    ...(cancion.motor ? { motor: cancion.motor } : {}),
    ...(cancion.nombres ? { nombres: cancion.nombres } : {}),
    ...(cancion.vacias?.length ? { vacias: cancion.vacias } : {}),
    // (su carátula, la pequeña: viaja con ella a los otros aparatos y a los proyectos)
    ...(guardada?.caratula ? { caratula: guardada.caratula } : {}),
  };
  const pi = permisos["info.json"];
  const { error } = await almacen.uploadToSignedUrl(pi.path, pi.token, new Blob([JSON.stringify(info)], { type: "application/json" }), {
    contentType: "application/json",
    upsert: true,
  });
  if (error) throw new Error("No se ha podido subir a la nube. Comprueba la conexión.");
  alProgreso(1);
  await actualizarCancion(cancion.id, { nube: true });
}

/**
 * La canción ya está en tu nube y le has cambiado la carátula: se cambia también allí (solo su info.json).
 * Si no hay sesión o no está, no hace nada.
 */
export async function caratulaEnNube(id: string, caratula: string | undefined) {
  const actual = (await listarNube()).find((i) => i.id === id);
  if (!actual) return;
  const { caratula: _antes, ...resto } = actual;
  void _antes;
  const info: InfoNube = { ...resto, ...(caratula ? { caratula } : {}) };
  const { bucket, permisos } = await permisosSubida(id);
  const pi = permisos["info.json"];
  const { error } = await nube()
    .storage.from(bucket)
    .uploadToSignedUrl(pi.path, pi.token, new Blob([JSON.stringify(info)], { type: "application/json" }), { contentType: "application/json", upsert: true });
  if (error) throw new Error("No se ha podido cambiar la carátula en la nube.");
}
