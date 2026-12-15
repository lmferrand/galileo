// Tus tomas guardadas con la canción: lo que grabas con REC en la Mesa con la canción se queda con
// ella. Las que grabas otra vez en la misma parte van juntas, en un grupo: suena una, «la buena», y las
// demás se guardan aparte, sin sonar ni borrarse, hasta que elijas otra (como las tomas de un estudio).
// Las que grabas encima como otra capa (una voz, luego una guitarra…) suenan todas a la vez.
// Cada una se guarda en el aparato (su audio en WAV junto a las pistas de la canción y su ficha en
// la de la canción: lib/pistas/almacen) y suena con la canción desde su sitio, dentro del mismo
// motor de audio que las pistas (public/mezclador.worklet.js): va clavada al pausar, mover la
// canción, repetir un trozo o tocar más lento. Lleva ya los efectos con que se grabó; aquí solo
// tiene volumen y silencio.

import { tomaInt16, type Toma } from "../mesa/toma";
import { guardarTomaCancion, leerAudioToma, leerCancion } from "./almacen";
import { FRECUENCIA, grupoDeToma, type TomaCancion } from "./tipos";
import { crearWav, leerWav } from "./wav";

/** Cuántas suenan a la vez (las apartadas de cada grupo no cuentan) */
export const MAX_TOMAS_CANCION = 8;

export const queSuenan = (lista: TomaCancion[]) => lista.filter((t) => !t.aparte);

/** Una toma lista para el reproductor: su ficha y su sonido (Int16 estéreo intercalado, a FRECUENCIA) */
export interface TomaLista {
  ficha: TomaCancion;
  datos: Int16Array;
}

/**
 * Las tomas guardadas con la canción: todas las fichas y el sonido de las que suenan (una que suena
 * y no tiene su audio en el aparato se salta; de las apartadas no se lee nada hasta elegirlas).
 */
export async function leerTomasDeCancion(id: string): Promise<{ fichas: TomaCancion[]; suenan: TomaLista[] }> {
  const cancion = await leerCancion(id);
  const fichas: TomaCancion[] = [];
  const suenan: TomaLista[] = [];
  for (const ficha of cancion?.tomas ?? []) {
    if (ficha.aparte) {
      fichas.push(ficha);
      continue;
    }
    try {
      const audio = await leerAudioToma(id, ficha.id);
      if (!audio) continue;
      const datos = await leerWav(audio);
      const lista = { ficha: { ...ficha, frames: datos.length >> 1 }, datos };
      fichas.push(lista.ficha);
      suenan.push(lista);
    } catch {
      /* esa toma no se puede leer: la canción suena sin ella */
    }
  }
  return { fichas, suenan };
}

/** El sonido de una toma guardada (para ponerla a sonar al elegirla) */
export async function sonidoDeToma(id: string, ficha: TomaCancion): Promise<Int16Array> {
  const audio = await leerAudioToma(id, ficha.id);
  if (!audio) throw new Error("Esa toma ya no está en el aparato.");
  return leerWav(audio);
}

/** Un id para una toma o un grupo */
export const idNuevo = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** Una toma guardada otra vez como las de la Mesa (para exportarla sola) */
export function tomaDeSonido(datos: Int16Array, desde: number): Toma {
  const muestras = new Float32Array(datos.length);
  for (let i = 0; i < datos.length; i++) muestras[i] = datos[i] / 32768;
  return { muestras, frecuencia: FRECUENCIA, desde: desde / FRECUENCIA, recorte: 0 };
}

/** Cuánto se pisan dos tomas (fotogramas) */
const pisan = (a: { desde: number; frames: number }, b: { desde: number; frames: number }) => Math.max(0, Math.min(a.desde + a.frames, b.desde + b.frames) - Math.max(a.desde, b.desde));

/** ¿Es otra toma de la misma parte? Se pisan en al menos el 40 % de la más larga (una capa sobre toda la canción no lo es) */
export const mismaParte = (a: { desde: number; frames: number }, b: { desde: number; frames: number }) => pisan(a, b) >= 0.4 * Math.max(a.frames, b.frames);

/** «Toma N», con el número siguiente al más alto de la canción */
function siguienteNombre(lista: TomaCancion[]) {
  let n = 0;
  for (const t of lista) {
    const m = /^(?:Tu )?[Tt]oma (\d+)$/.exec(t.nombre);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return `Toma ${n + 1}`;
}

/**
 * Guarda con la canción una toma grabada con ella. Si no es otra capa (`capa`) y se pisa con una tuya
 * que suena en la misma parte (`mia` dice cuáles son tuyas), va a su grupo y pasa a ser «la buena»: las
 * que sonaban en ese grupo se apartan (`apartadas`), sin borrarse. Con `grupo`, va a ese sin mirar (las
 * vueltas de un bucle, a la de la primera). Devuelve su ficha y su sonido.
 */
export async function guardarTomaGrabada(
  id: string,
  toma: Toma,
  lista: TomaCancion[],
  { capa, mia, grupo: aEse }: { capa: boolean; mia: (t: TomaCancion) => boolean; grupo?: string },
): Promise<TomaLista & { apartadas: string[] }> {
  if (toma.desde === null) throw new Error("Esta toma se grabó sin canción: no se puede guardar con una.");
  const datos = tomaInt16(toma, FRECUENCIA);
  if (datos.length < 2) throw new Error("La toma está vacía.");
  const sitio = { desde: Math.max(0, Math.round(toma.desde * FRECUENCIA)), frames: datos.length >> 1 };
  // La de la misma parte que más se pisa con esta
  let pareja: TomaCancion | null = null;
  if (!capa && !aEse) for (const t of lista) if (!t.aparte && mia(t) && mismaParte(t, sitio) && (!pareja || pisan(t, sitio) > pisan(pareja, sitio))) pareja = t;
  const grupo = aEse ?? (pareja ? grupoDeToma(pareja) : null);
  const ficha: TomaCancion = {
    id: idNuevo(),
    nombre: siguienteNombre(lista),
    ...sitio,
    volumen: 1,
    silencio: false,
    creada: Date.now(),
    ...(grupo ? { grupo } : {}),
  };
  const apartar = (t: TomaCancion) => grupo !== null && !t.aparte && grupoDeToma(t) === grupo;
  const apartadas = lista.filter(apartar).map((t) => t.id);
  await guardarTomaCancion(id, ficha, crearWav(datos, FRECUENCIA), MAX_TOMAS_CANCION, (antes) => antes.map((t) => (apartar(t) ? { ...t, aparte: true } : t)));
  return { ficha, datos, apartadas };
}

/**
 * Una toma grabada con la canción repitiendo un trozo (de `a` a `b` segundos, a velocidad `v`), partida
 * en sus vueltas: una toma por vuelta, como en un estudio. Todas empiezan en `a` (la primera, si empezaste
 * antes del trozo, donde empezaste). Se quedan las enteras: la que empezaste a medias o cortaste al parar,
 * no. Si no hay ninguna entera, la toma tal cual.
 */
export function vueltasDeToma(toma: Toma, { a, b, v }: { a: number; b: number; v: number }): Toma[] {
  if (toma.desde === null || b - a < 0.5 || v <= 0) return [toma];
  const f = toma.frecuencia;
  const total = toma.muestras.length / 2 - toma.recorte;
  /** Lo que dura una vuelta (fotogramas de la toma) */
  const vuelta = ((b - a) / v) * f;
  const trozo = (ini: number, fin: number, desde: number): Toma => ({
    muestras: toma.muestras.subarray((toma.recorte + ini) * 2, (toma.recorte + fin) * 2),
    frecuencia: f,
    desde,
    recorte: 0,
  });
  const enteras: Toma[] = [];
  // Hasta la primera vuelta al principio del trozo: lo que suena desde donde empezaste
  const primera = Math.max(0, Math.round(((b - toma.desde) / v) * f));
  if (toma.desde < a + 0.25 && primera >= 0.9 * vuelta && primera <= total) enteras.push(trozo(0, primera, toma.desde));
  for (let ini = primera; ini < total; ini += vuelta) {
    const desde = Math.round(ini);
    const hasta = Math.min(total, Math.round(ini + vuelta));
    if (hasta - desde >= 0.9 * vuelta) enteras.push(trozo(desde, hasta, a));
  }
  return enteras.length ? enteras : [toma];
}

/** Lo que suena de una toma: su volumen, o nada si está silenciada o apartada */
export const gananciaDeToma = (t: TomaCancion) => (t.silencio || t.aparte ? 0 : Math.max(0, Math.min(1.5, t.volumen)));

// ---- Al grabar otra vez sobre una toma: ¿otra toma de esa parte o una capa más? (en este aparato) ----
export type GrabarEncima = "toma" | "capa";
const CLAVE_ENCIMA = "galileo:mesa:grabar-encima";
export function leerGrabarEncima(): GrabarEncima {
  try {
    return localStorage.getItem(CLAVE_ENCIMA) === "capa" ? "capa" : "toma";
  } catch {
    return "toma";
  }
}
export function guardarGrabarEncima(m: GrabarEncima) {
  try {
    localStorage.setItem(CLAVE_ENCIMA, m);
  } catch {
    /* sin almacenamiento */
  }
}
