// Tus tomas guardadas con la canción: lo que grabas con REC en la Mesa con la canción se queda con
// ella. Las que grabas otra vez en la misma parte van juntas, en un grupo: suena una, «la buena», y las
// demás se guardan aparte, sin sonar ni borrarse, hasta que elijas otra (como las tomas de un estudio).
// Las que grabas encima como otra capa (una voz, luego una guitarra…) suenan todas a la vez.
// Cada una se guarda en el aparato (su audio en WAV junto a las pistas de la canción y su ficha en
// la de la canción: lib/pistas/almacen) y suena con la canción desde su sitio, dentro del mismo
// motor de audio que las pistas (public/mezclador.worklet.js): va clavada al pausar, mover la
// canción, repetir un trozo o tocar más lento. Lleva ya los efectos con que se grabó; aquí solo
// tiene volumen y silencio.

import { notasDeToma, notasDeTrozo, tomaInt16, type Toma } from "../mesa/toma";
import { guardarTomaCancion, leerAudioToma, leerCancion } from "./almacen";
import { BORDE_CLIP } from "./clips";
import { fuenteDeToma, FRECUENCIA, grupoDeToma, lecturaDeToma, vozDe, type MusicoToma, type TomaCancion } from "./tipos";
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
      const audio = await leerAudioToma(id, fuenteDeToma(ficha));
      if (!audio) continue;
      const entera = await leerWav(audio);
      const { datos, ficha: puesta } = ventanaDe(entera, ficha);
      const lista = { ficha: puesta, datos };
      fichas.push(lista.ficha);
      suenan.push(lista);
    } catch {
      /* esa toma no se puede leer: la canción suena sin ella */
    }
  }
  return { fichas, suenan };
}

/**
 * Lo que suena de una toma en su archivo entero: de `lectura` a `lectura + frames` (una copia, con un
 * fundido corto en cada borde cortado para que no chasquee) y la ficha con lo que de verdad cabe. Sin
 * recortar, el archivo tal cual (como siempre: así las de antes suenan igual).
 */
export function ventanaDe(entera: Int16Array, ficha: TomaCancion): { datos: Int16Array; ficha: TomaCancion } {
  const total = entera.length >> 1;
  const { a, b } = limitesVentana(total, ficha);
  const puesta: TomaCancion = { ...ficha, frames: b - a, ...(ficha.lectura !== undefined || ficha.total !== undefined ? { total } : {}) };
  if (a === 0 && b === total) return { datos: entera, ficha: puesta };
  const datos = entera.slice(a * 2, b * 2);
  const n = b - a;
  const borde = Math.min(BORDE_CLIP, n >> 1);
  for (let i = 0; i < borde; i++) {
    const g = (i + 1) / (borde + 1);
    if (a > 0) {
      datos[i * 2] = Math.round(datos[i * 2] * g);
      datos[i * 2 + 1] = Math.round(datos[i * 2 + 1] * g);
    }
    if (b < total) {
      const j = n - 1 - i;
      datos[j * 2] = Math.round(datos[j * 2] * g);
      datos[j * 2 + 1] = Math.round(datos[j * 2 + 1] * g);
    }
  }
  return { datos, ficha: puesta };
}

/** De qué fotograma a qué fotograma de su archivo (de `total`) suena una toma */
export function limitesVentana(total: number, ficha: TomaCancion): { a: number; b: number } {
  const a = Math.min(lecturaDeToma(ficha), total);
  const pide = ficha.lectura === undefined && ficha.total === undefined ? total - a : ficha.frames;
  return { a, b: Math.max(a, Math.min(total, a + Math.max(0, Math.round(pide)))) };
}

/** El sonido de una toma guardada: lo que suena de ella (su ventana en su archivo) */
export async function sonidoDeToma(id: string, ficha: TomaCancion): Promise<Int16Array> {
  return ventanaDe(await sonidoEntero(id, ficha), ficha).datos;
}

/** El archivo entero de una toma (lo que se puede recuperar al sacar sus bordes) */
export async function sonidoEntero(id: string, ficha: TomaCancion): Promise<Int16Array> {
  const audio = await leerAudioToma(id, fuenteDeToma(ficha));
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

type Sitio = { desde: number; frames: number };
/** Cuánto se pisan dos tomas (fotogramas) */
export const pisan = (a: Sitio, b: Sitio) => Math.max(0, Math.min(a.desde + a.frames, b.desde + b.frames) - Math.max(a.desde, b.desde));
/** Lo que se tienen que pisar para que la nueva sea otra toma de esa parte (y no una capa al lado) */
const PISAR_MINIMO = Math.round(0.3 * FRECUENCIA);
/** ¿La nueva tapa entera a la de antes? (medio segundo de margen por cada lado) */
const tapa = (nueva: Sitio, antes: Sitio) => nueva.desde <= antes.desde + FRECUENCIA / 2 && nueva.desde + nueva.frames >= antes.desde + antes.frames - FRECUENCIA / 2;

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
 * Guarda con la canción una toma grabada con ella. Como en un estudio, grabar encima de lo tuyo es otra
 * toma de esa parte (salvo `capa`): si se pisa con una tuya que suena (`mia` dice cuáles son tuyas), va a
 * su grupo (la carpeta). Si la tapa entera, pasa a ser «la buena» y las que sonaban se apartan
 * (`apartadas`), sin borrarse. Si solo tapa un trozo (grabaste un verso de una toma más larga), entra
 * aparte y `enTrozo`: quien llama compone «Lo mejor» con la nueva en su trozo y la de antes en lo demás.
 * Con `grupo`, va a ese sin mirar (las vueltas de un bucle, a la de la primera). Devuelve su ficha y su sonido.
 */
export async function guardarTomaGrabada(
  id: string,
  toma: Toma,
  lista: TomaCancion[],
  { capa, mia, grupo: aEse, voz = 0, musico }: { capa: boolean; mia: (t: TomaCancion) => boolean; grupo?: string; voz?: number; musico?: MusicoToma },
): Promise<TomaLista & { apartadas: string[]; enTrozo: boolean }> {
  if (toma.desde === null) throw new Error("Esta toma se grabó sin canción: no se puede guardar con una.");
  const datos = tomaInt16(toma, FRECUENCIA);
  if (datos.length < 2) throw new Error("La toma está vacía.");
  const sitio = { desde: Math.max(0, Math.round(toma.desde * FRECUENCIA)), frames: datos.length >> 1 };
  // La tuya que suena y más se pisa con esta
  let pareja: TomaCancion | null = null;
  // (solo en su voz: grabar en la Voz 2 no es otra toma de la Voz 1, suenan juntas)
  if (!capa && !aEse) for (const t of lista) if (!t.aparte && mia(t) && vozDe(t) === voz && pisan(t, sitio) >= PISAR_MINIMO && (!pareja || pisan(t, sitio) > pisan(pareja, sitio))) pareja = t;
  const grupo = aEse ?? (pareja ? grupoDeToma(pareja) : null);
  // Lo que suena en esa carpeta: ¿lo tapa entera? (en un bucle, las vueltas se sustituyen, salvo si ya
  // suena «Lo mejor»: entonces cada vuelta entra en su trozo)
  const suenan = grupo ? lista.filter((t) => !t.aparte && grupoDeToma(t) === grupo) : [];
  const enTrozo = suenan.some((t) => !tapa(sitio, t)) && (!aEse || suenan.some((t) => t.trozos));
  const ficha: TomaCancion = {
    id: idNuevo(),
    nombre: siguienteNombre(lista),
    ...sitio,
    volumen: 1,
    silencio: false,
    creada: Date.now(),
    ...(grupo ? { grupo } : {}),
    ...(enTrozo ? { aparte: true } : {}),
    ...(voz > 0 ? { voz } : {}),
    ...(musico ? { musico: { ...musico } } : {}),
  };
  const apartar = (t: TomaCancion) => grupo !== null && !enTrozo && !t.aparte && grupoDeToma(t) === grupo;
  const apartadas = lista.filter(apartar).map((t) => t.id);
  await guardarTomaCancion(id, ficha, crearWav(datos, FRECUENCIA), MAX_TOMAS_CANCION, (antes) => antes.map((t) => (apartar(t) ? { ...t, aparte: true } : t)), notasDeToma(toma));
  return { ficha, datos, apartadas, enTrozo };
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
    notas: notasDeTrozo(toma, toma.recorte + ini, toma.recorte + fin),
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

// ---- Importar audio: tus archivos (WAV, MP3…) como tomas de la canción ----

/** Lo que se puede elegir al importar audio */
export const ACEPTA_AUDIO = "audio/*,.wav,.mp3,.m4a,.aif,.aiff,.aac,.flac,.ogg,.caf";
/** ¿Es un archivo de audio? (por su tipo o, si el aparato no lo dice, por su extensión) */
export const esArchivoAudio = (f: File) => /^audio\//.test(f.type) || /\.(wav|mp3|m4a|aif|aiff|aac|flac|ogg|caf)$/i.test(f.name);
/** El nombre de un archivo sin su extensión: el de su toma y el de su voz */
export const nombreDeArchivo = (n: string) =>
  n
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40) || "Audio";
/** Lo más grande que se lee (más, el aparato se quedaría sin memoria al descomprimirlo) */
export const MAX_BYTES_AUDIO = 200 * 1024 * 1024;
/** Lo más largo que entra de un archivo: lo que pase de aquí se corta */
export const MAX_SEGUNDOS_AUDIO = 15 * 60;

/**
 * Un archivo de audio como toma de la canción: se lee como lo demás (44,1 kHz, estéreo; uno mono suena
 * igual por los dos lados), en la voz `voz`, desde el fotograma `desde`. Es otra capa: no se junta con
 * lo que ya suena ahí. Devuelve su ficha y su sonido.
 */
export async function importarAudioComoToma(
  id: string,
  archivo: File,
  { voz, desde, musico, creada }: { voz: number; desde: number; musico?: MusicoToma; creada: number },
): Promise<TomaLista> {
  if (archivo.size > MAX_BYTES_AUDIO) throw new Error(`«${archivo.name}» es demasiado grande: como mucho 200 MB.`);
  let datos: Int16Array;
  try {
    datos = await leerWav(archivo);
  } catch {
    throw new Error(`No se puede leer «${archivo.name}»: prueba con un WAV o un MP3.`);
  }
  if (datos.length < 2) throw new Error(`«${archivo.name}» está vacío.`);
  const tope = MAX_SEGUNDOS_AUDIO * FRECUENCIA * 2;
  if (datos.length > tope) datos = datos.slice(0, tope);
  const ficha: TomaCancion = {
    id: idNuevo(),
    nombre: nombreDeArchivo(archivo.name),
    desde: Math.max(0, Math.round(desde)),
    frames: datos.length >> 1,
    volumen: 1,
    silencio: false,
    creada,
    ...(voz > 0 ? { voz } : {}),
    ...(musico ? { musico: { ...musico } } : {}),
  };
  await guardarTomaCancion(id, ficha, crearWav(datos, FRECUENCIA), MAX_TOMAS_CANCION);
  return { ficha, datos };
}
