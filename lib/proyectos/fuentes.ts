// Los sonidos de la edición compartida (lib/proyectos/edicionPiezas): el de cada toma grabada en la
// canción del proyecto y lo que sale al editar (afinar, «Lo mejor», unir, estirar). Cada uno sube una
// sola vez al proyecto, en MP3, con su clave (la de su audio en el aparato) y su largo; los demás lo
// bajan y lo guardan con la misma clave, así las piezas que lo nombran valen en todos los aparatos.
//
// Al bajarlo se le quita el silencio que mete el MP3 al principio (lib/proyectos/tomas: retrasoMp3) y se
// deja del largo que tenía: así queda clavado, muestra a muestra, como el de quien lo grabó (los cortes y
// las notas del afinador, contados dentro del sonido, caen en el mismo sitio).
//
// Una toma de piano lleva además sus notas (lib/piano/notas), en una etiqueta delante del MP3.

import { guardarAudioSuelto, hayAudioSuelto, leerAudioToma, leerNotasToma, leerSonidoUnido } from "@/lib/pistas/almacen";
import { FRECUENCIA } from "@/lib/pistas/tipos";
import { crearWav, leerWav } from "@/lib/pistas/wav";
import { codificar } from "@/lib/nube/subir";
import { etiquetaDeNotas, leerEtiqueta, type NotasPiano } from "@/lib/piano/notas";
import { enlacesDeFuentes, subirFuenteProyecto } from "./cliente";
import type { TipoFuente } from "./edicionPiezas";
import { retrasoMp3 } from "./tomas";

export const tengoFuente = (cancionId: string, clave: string, tipo: TipoFuente) => hayAudioSuelto(cancionId, tipo, clave).catch(() => false);

/** Sube al proyecto un sonido de este aparato. Devuelve su largo (fotogramas). */
export async function subirFuente(pid: string, cancionId: string, clave: string, tipo: TipoFuente): Promise<number> {
  const blob = tipo === "toma" ? await leerAudioToma(cancionId, clave) : await leerSonidoUnido(cancionId, clave);
  if (!blob) throw new Error("Ese sonido ya no está en el aparato.");
  const datos = await leerWav(blob);
  const frames = datos.length >> 1;
  if (frames < 1) throw new Error("Ese sonido está vacío.");
  const mp3 = await codificar(datos);
  const notas = tipo === "toma" ? await leerNotasToma(cancionId, clave).catch(() => null) : null;
  await subirFuenteProyecto(pid, clave, frames, new Blob(notas ? [etiquetaDeNotas(notas), mp3] : [mp3], { type: "audio/mpeg" }));
  return frames;
}

/** Baja del proyecto esos sonidos y los guarda en el aparato. Devuelve las claves que han llegado. */
export async function bajarFuentes(pid: string, cancionId: string, pedidas: { clave: string; tipo: TipoFuente }[]): Promise<string[]> {
  if (!pedidas.length) return [];
  const urls = await enlacesDeFuentes(
    pid,
    pedidas.map((p) => p.clave),
  );
  const retraso = await retrasoMp3();
  const hechas: string[] = [];
  for (const p of pedidas) {
    const u = urls[p.clave];
    if (!u || !(u.frames > 0)) continue;
    const res = await fetch(u.url).catch(() => null);
    if (!res?.ok) continue;
    let leida: Int16Array;
    let notas: NotasPiano | null;
    try {
      // (se descomprime sin la etiqueta de las notas: así el retraso del MP3 es el medido)
      const bytes = new Uint8Array(await res.arrayBuffer());
      const etiqueta = leerEtiqueta(bytes);
      notas = etiqueta.notas;
      leida = await leerWav(new Blob([bytes.subarray(etiqueta.largo)], { type: "audio/mpeg" }));
    } catch {
      continue;
    }
    // Sin el silencio del principio y del largo que tenía (si este aparato se come de más, lo que falta
    // del principio queda en silencio: lo de después sigue en su sitio)
    const datos = new Int16Array(u.frames * 2);
    const desde = Math.max(0, retraso);
    const hasta = Math.max(0, -retraso);
    const n = Math.min(u.frames - hasta, (leida.length >> 1) - desde);
    if (n > 0) datos.set(leida.subarray(desde * 2, (desde + n) * 2), hasta * 2);
    await guardarAudioSuelto(cancionId, p.tipo, p.clave, crearWav(datos, FRECUENCIA), notas);
    hechas.push(p.clave);
  }
  return hechas;
}
