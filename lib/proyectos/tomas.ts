// Las tomas compartidas de un proyecto: la tuya sube en MP3 y las de los demás bajan solas y se
// quedan en la canción como tus tomas añadidas (lib/pistas/tomas), con «de Marta».
//
// El MP3 mete un poco de silencio al principio (lo del codificador más lo del descodificador del
// aparato: unos 25 ms, y no es igual en todos los navegadores). La canción base del proyecto llega
// en MP3, así que en cada aparato suena ya con ese retraso. Para que una toma caiga igual de clavada
// en el aparato de otro, su sitio se guarda sobre la base SIN ese retraso: al subir se le resta el
// de este aparato y, al bajarla, se le quita su silencio del principio y se le suma el del aparato
// que la recibe. El retraso de cada aparato se mide una vez: se codifica un trozo de ruido conocido,
// se descodifica y se busca dónde ha caído.

import { leerAudios } from "@/lib/pistas/almacen";
import { sonidoDeToma, type TomaLista } from "@/lib/pistas/tomas";
import { FRECUENCIA, PISTAS, type TomaCancion } from "@/lib/pistas/tipos";
import { leerWav } from "@/lib/pistas/wav";
import { codificar } from "@/lib/nube/subir";
import { subirTomaProyecto, type TomaProyecto } from "./cliente";

const CLAVE = "galileo-retraso-mp3";
const VERSION = 1;

let medida: Promise<number> | null = null;

/** Fotogramas de silencio que mete el MP3 (codificar aquí + descodificar en este aparato) */
export function retrasoMp3(): Promise<number> {
  medida ??= medirRetraso().catch(() => {
    medida = null;
    return 0;
  });
  return medida;
}

async function medirRetraso(): Promise<number> {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as { v: number; ua: string; d: number } | null;
    // (un navegador nuevo puede descodificar de otra manera: se vuelve a medir)
    if (g && g.v === VERSION && g.ua === navigator.userAgent && Number.isInteger(g.d)) return g.d;
  } catch {
    /* se mide */
  }
  const total = FRECUENCIA;
  const inicio = 11025;
  const largo = 4096;
  const ruido = new Float32Array(largo);
  let semilla = 12345;
  for (let k = 0; k < largo; k++) {
    semilla = (semilla * 1103515245 + 12345) >>> 0;
    ruido[k] = (semilla / 0xffffffff - 0.5) * 0.9;
  }
  const datos = new Int16Array(total * 2);
  for (let k = 0; k < largo; k++) {
    const v = Math.round(ruido[k] * 32767);
    datos[2 * (inicio + k)] = v;
    datos[2 * (inicio + k) + 1] = v;
  }
  const mp3 = await codificar(datos);
  const salida = await leerWav(new Blob([mp3], { type: "audio/mpeg" }));
  // Dónde se parece más lo que sale al ruido que entró (de 2048 antes a 4096 después)
  let mejor = 0;
  let pico = -Infinity;
  for (let d = -2048; d <= 4096; d++) {
    let suma = 0;
    const o = inicio + d;
    for (let k = 0; k < largo; k++) {
      const i = 2 * (o + k);
      if (i >= 0 && i < salida.length) suma += ruido[k] * salida[i];
    }
    if (suma > pico) {
      pico = suma;
      mejor = d;
    }
  }
  // Con un pico flojo la medida no vale: sin retraso, y se vuelve a medir la próxima vez
  let energia = 0;
  for (let k = 0; k < largo; k++) energia += ruido[k] * ruido[k] * 32767;
  if (!(pico > energia * 0.5)) throw new Error("Medida dudosa");
  localStorage.setItem(CLAVE, JSON.stringify({ v: VERSION, ua: navigator.userAgent, d: mejor }));
  return mejor;
}

/** ¿Suena la base de esta canción ya con el retraso del MP3? (las que separa el aparato van en WAV) */
export async function retrasoDeLaBase(cancionId: string): Promise<number> {
  const pista = PISTAS[0].id;
  const blob = (await leerAudios(cancionId, [pista]))[pista];
  const cabeza = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const texto = (o: number) => String.fromCharCode(cabeza[o], cabeza[o + 1], cabeza[o + 2], cabeza[o + 3]);
  return texto(0) === "RIFF" && texto(8) === "WAVE" ? 0 : retrasoMp3();
}

/** Sube al proyecto una toma tuya añadida a la canción */
export async function compartirToma(pid: string, cancionId: string, ficha: TomaCancion): Promise<TomaProyecto> {
  // (lo que suena de ella: su ventana en su archivo, como un clip)
  const datos = await sonidoDeToma(cancionId, ficha).catch(() => {
    throw new Error("Esta toma ya no está en el aparato.");
  });
  let desde = ficha.desde - (await retrasoDeLaBase(cancionId));
  // Grabada desde el principio: lo de antes del principio de la base se queda fuera
  const recorte = desde < 0 ? -desde : 0;
  desde = Math.max(0, desde);
  // (una copia: el codificador se queda las muestras)
  const muestras = datos.slice(recorte * 2);
  if (muestras.length < 2) throw new Error("La toma está vacía.");
  const frames = muestras.length >> 1;
  const mp3 = await codificar(muestras);
  return subirTomaProyecto(pid, new Blob([mp3], { type: "audio/mpeg" }), { nombre: ficha.nombre, desde: desde / FRECUENCIA, frames });
}

/** Baja la toma de otro y la deja lista para añadirla a la canción (aún sin guardar) */
export async function bajarToma(cancionId: string, t: TomaProyecto): Promise<TomaLista> {
  if (!t.url) throw new Error("La toma aún no está lista.");
  const res = await fetch(t.url).catch(() => null);
  if (!res?.ok) throw new Error("No se ha podido bajar la toma. Comprueba la conexión.");
  const leida = await leerWav(new Blob([await res.arrayBuffer()], { type: "audio/mpeg" }));
  const retraso = await retrasoMp3();
  // Sin el silencio que mete el MP3 al principio, y del largo que tenía (si este aparato se come
  // de más al descodificar, lo que falta del principio se compensa empezando eso más tarde)
  const ini = Math.max(0, retraso);
  const falta = Math.max(0, -retraso);
  const datos = leida.slice(ini * 2, (ini + t.frames - falta) * 2);
  if (datos.length < 2) throw new Error("La toma está vacía.");
  const ficha: TomaCancion = {
    id: t.id,
    nombre: t.nombre,
    desde: Math.max(0, Math.round(t.desde * FRECUENCIA) + falta + (await retrasoDeLaBase(cancionId))),
    frames: datos.length >> 1,
    volumen: 1,
    silencio: false,
    creada: t.creada,
    proyecto: { id: t.id, autor: t.autor, autorNombre: t.autorNombre, creada: t.creada },
  };
  return { ficha, datos };
}
