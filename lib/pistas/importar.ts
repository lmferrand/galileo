// Canciones que llegan ya separadas, sin pasar por el separador: la de ejemplo,
// las de tu nube y los .zip que prepara el PC (uno por canción, con las 6 pistas
// en MP3 y cancion.json). Las pistas se guardan tal cual, comprimidas: ocupan
// unas diez veces menos que las que separa el aparato (WAV) y se descodifican
// al abrir la canción (leerWav).

import { guardarCancion } from "./almacen";
import { FRECUENCIA, MOTOR_PROPIAS, PISTAS, type Cancion, type Pista } from "./tipos";
import { crearWav, leerWav } from "./wav";
import { nombreBonito } from "./separar";

type Datos = Omit<Cancion, "duracion" | "frames" | "bytes"> & Partial<Pick<Cancion, "duracion" | "frames">>;

async function guardarYaSeparada(audios: Record<Pista, Blob>, datos: Datos): Promise<Cancion> {
  let frames = datos.frames;
  // (tus pistas: la voz puede ser un canal vacío; se mide la más larga)
  if (!frames && datos.vacias?.length) for (const p of PISTAS) if (!datos.vacias.includes(p.id)) frames = Math.max(frames ?? 0, (await leerWav(audios[p.id])).length >> 1);
  if (!frames) frames = (await leerWav(audios.voz)).length >> 1;
  const bytes = Object.values(audios).reduce((s, b) => s + b.size, 0);
  const cancion: Cancion = { ...datos, frames, duracion: datos.duracion ?? frames / FRECUENCIA, bytes };
  await guardarCancion(cancion, audios);
  return cancion;
}

/** Las 6 pistas en MP3 desde internet (la de ejemplo o una de tu nube). */
export async function importarPistas(urls: Record<Pista, string>, datos: Datos, alProgreso: (fraccion: number) => void): Promise<Cancion> {
  const audios = {} as Record<Pista, Blob>;
  for (const [i, p] of PISTAS.entries()) {
    // (sin conexión, fetch no responde: falla con un mensaje del navegador, en inglés)
    const res = await fetch(urls[p.id]).catch(() => null);
    if (!res?.ok) throw new Error("No se han podido descargar las pistas. Comprueba la conexión.");
    audios[p.id] = new Blob([await res.arrayBuffer()], { type: res.headers.get("content-type") || "audio/mpeg" });
    alProgreso((i + 1) / PISTAS.length);
  }
  return guardarYaSeparada(audios, datos);
}

export const esPaquete = (archivo: File) => /\.zip$/i.test(archivo.name) || /zip/i.test(archivo.type);

const EXT_AUDIO = /\.(mp3|m4a|wav|aac|flac|ogg|opus)$/i;
const base = (ruta: string) => ruta.split("/").pop() ?? "";
const sinExtension = (nombre: string) => nombre.replace(/\.[^.]+$/, "");
// Lo que añaden el Mac y otros programas al comprimir (__MACOSX, ._algo, .DS_Store).
const oculto = (ruta: string) => ruta.split("/").some((p) => p.startsWith(".") || p === "__MACOSX");
const tipoAudio = (nombre: string) => {
  const ext = nombre.split(".").pop()?.toLowerCase();
  return ext === "wav" ? "audio/wav" : ext === "m4a" || ext === "aac" ? "audio/mp4" : ext === "flac" ? "audio/flac" : ext === "ogg" || ext === "opus" ? "audio/ogg" : "audio/mpeg";
};

/** Una canción ya separada que viene dentro de un .zip (se abre al añadirla). */
export interface CancionEnZip {
  nombre: string;
  entradas: () => Promise<EntradaZip[]>;
}

/**
 * Lo que trae un .zip: canciones ya separadas (las 6 pistas en una carpeta, o un .zip
 * por canción dentro) y archivos de música sueltos, que se separan como si los eligieras.
 */
export async function contenidoZip(archivo: Blob, nombreZip: string): Promise<{ separadas: CancionEnZip[]; audios: File[] }> {
  const entradas = (await leerZip(archivo)).filter((e) => !oculto(e.nombre));
  const separadas: CancionEnZip[] = [];
  const audios: File[] = [];
  const usadas = new Set<EntradaZip>();

  // Cada carpeta con las 6 pistas es una canción ya separada.
  const porCarpeta = new Map<string, EntradaZip[]>();
  for (const e of entradas) {
    const carpeta = e.nombre.includes("/") ? e.nombre.slice(0, e.nombre.lastIndexOf("/")) : "";
    const lista = porCarpeta.get(carpeta) ?? [];
    lista.push(e);
    porCarpeta.set(carpeta, lista);
  }
  for (const [carpeta, lista] of porCarpeta) {
    const pistas = PISTAS.map((p) => lista.find((e) => EXT_AUDIO.test(e.nombre) && sinExtension(base(e.nombre)).toLowerCase() === p.id));
    if (pistas.some((e) => !e)) continue;
    const json = lista.find((e) => base(e.nombre).toLowerCase() === "cancion.json");
    const suyas = [...(pistas as EntradaZip[]), ...(json ? [json] : [])];
    suyas.forEach((e) => usadas.add(e));
    separadas.push({ nombre: nombreBonito(carpeta ? base(carpeta) : nombreZip), entradas: async () => suyas });
  }

  for (const e of entradas) {
    if (usadas.has(e)) continue;
    const nombre = base(e.nombre);
    if (/\.zip$/i.test(nombre)) {
      // Un .zip dentro: una canción ya separada. Se abre al añadirla, de una en una.
      separadas.push({ nombre: nombreBonito(nombre), entradas: async () => (await leerZip(await abrir(e))).filter((x) => !oculto(x.nombre)) });
    } else if (EXT_AUDIO.test(nombre)) {
      audios.push(new File([await abrir(e)], nombre, { type: tipoAudio(nombre) }));
    }
  }
  return { separadas, audios };
}

/** Una canción ya separada: sus 6 pistas (y cancion.json si lo trae) pasan a la biblioteca. */
export async function importarSeparada(cancion: CancionEnZip, datos: Omit<Datos, "nombre"> & { nombre: string }): Promise<Cancion> {
  const entradas = await cancion.entradas();
  const buscar = (nombre: string) => entradas.find((e) => sinExtension(base(e.nombre)).toLowerCase() === nombre);

  let info: { nombre?: string; frames?: number; duracion?: number; separador?: string; credito?: string } = {};
  const json = buscar("cancion");
  if (json) {
    try {
      info = JSON.parse(await (await abrir(json)).text());
    } catch {
      info = {};
    }
  }

  const audios = {} as Record<Pista, Blob>;
  for (const p of PISTAS) {
    const e = buscar(p.id);
    if (!e || !EXT_AUDIO.test(e.nombre)) throw new Error(`No es una canción separada: le falta la pista «${p.nombre}».`);
    // Copia propia de los datos: así no depende de que el archivo elegido siga ahí.
    const datosPista = await (await abrir(e)).arrayBuffer();
    audios[p.id] = new Blob([datosPista], { type: tipoAudio(e.nombre) });
  }

  return guardarYaSeparada(audios, {
    ...datos,
    nombre: (typeof info.nombre === "string" && info.nombre.trim()) || datos.nombre,
    frames: Number.isFinite(info.frames) && (info.frames as number) > 0 ? Math.round(info.frames as number) : undefined,
    duracion: Number.isFinite(info.duracion) && (info.duracion as number) > 0 ? info.duracion : undefined,
    // Con qué se separó en el PC (p. ej. «roformer») y su crédito (licencia del separador)
    ...(typeof info.separador === "string" ? { motor: info.separador } : {}),
    ...(typeof info.credito === "string" ? { credito: info.credito } : {}),
  });
}

/** Separada en el PC con BS-RoFormer: ya reparte bien los graves (no hace falta limpiar el bajo). */
export const separadaConRoformer = (c: { motor?: string }) => c.motor === "roformer";

/** El bajo no se limpia: separada en el PC con BS-RoFormer, o tus propias pistas (no se tocan) */
export const sinLimpiarBajo = (c: { motor?: string }) => separadaConRoformer(c) || c.motor === MOTOR_PROPIAS;

// ---- Tus propias pistas: varios archivos juntos en una canción, sin separar ----

/** Como mucho, las que caben en la Mesa (canales 3 a 8) */
export const MAX_PROPIAS = PISTAS.length;

const sinAcentos = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** A qué canal va cada archivo por su nombre (la batería, la primera: «bass drum» es batería) */
const POR_NOMBRE: [Pista, RegExp][] = [
  ["bateria", /bater|drum|kick|bombo|snare|caja|hi.?hat|charles|overhead|\btoms?\b|perc/],
  ["voz", /\bvoz\b|voces|vocal|voice|\bvox\b|cant|coro|\blead\b/],
  ["bajo", /bajo|bass/],
  ["guitarra", /guitar|\bgtr|acustica|electrica/],
  ["piano", /piano|keys|teclad|organ|synth|sinte|rhodes/],
];
/** Los que no se reconocen, a los canales libres por este orden (la batería, la última: de ella sale el click) */
const LIBRES: Pista[] = ["resto", "piano", "guitarra", "voz", "bajo", "bateria"];

/** El nombre limpio de un archivo: sin extensión ni guiones bajos */
const limpio = (archivo: string) =>
  archivo
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Lo que se propone al juntar unos archivos: el canal de cada uno y los nombres. Si todos empiezan
 * igual («Mi canción - Voz», «Mi canción - Bajo»), eso es el nombre de la canción y cada pista se
 * queda con lo demás.
 */
export function proponerPistas(archivos: string[]): { cancion: string; pistas: { pista: Pista; nombre: string }[] } {
  const nombres = archivos.map(limpio);
  let comun = "";
  if (nombres.length > 1) {
    const [a, ...otros] = nombres;
    let n = 0;
    while (n < a.length && otros.every((o) => o[n] === a[n])) n++;
    // (hasta un separador: no partir palabras)
    const corte = a.slice(0, n).search(/[\s\-–—.(]+[^\s\-–—.(]*$/);
    comun = corte > 0 ? a.slice(0, corte) : "";
    // («Guitarra 1» y «Guitarra 2» no son la canción «Guitarra»: lo que queda tiene que ser un nombre)
    if (
      nombres.some(
        (x) =>
          x
            .slice(comun.length)
            .replace(/^[\s\-–—.]+/, "")
            .trim().length < 3,
      )
    )
      comun = "";
  }
  const deCadaUna = nombres.map(
    (x) =>
      (comun
        ? x
            .slice(comun.length)
            .replace(/^[\s\-–—.]+/, "")
            .trim()
        : x
      ).slice(0, 40) || "Pista",
  );
  const usadas = new Set<Pista>();
  const pistas: (Pista | null)[] = deCadaUna.map((n) => {
    const p = POR_NOMBRE.find(([pista, re]) => !usadas.has(pista) && re.test(sinAcentos(n)))?.[0] ?? null;
    if (p) usadas.add(p);
    return p;
  });
  // (una sola, tal cual —una base para cantar encima—: al primer canal, junto a tus entradas de la Mesa)
  const libres: Pista[] = nombres.length === 1 ? ["voz", ...LIBRES] : LIBRES;
  const asignadas = pistas.map((p) => {
    if (p) return p;
    const libre = libres.find((x) => !usadas.has(x)) as Pista;
    usadas.add(libre);
    return libre;
  });
  const cancion = (comun.replace(/[\s\-–—.(]+$/, "").trim() || (nombres.length === 1 ? nombres[0] : "")).slice(0, 80);
  return { cancion: cancion || "Mis pistas", pistas: asignadas.map((pista, i) => ({ pista, nombre: deCadaUna[i] })) };
}

/** Un canal vacío: una décima de silencio (al abrir la canción se alarga con silencio) */
const silencio = () => crearWav(new Int16Array((FRECUENCIA / 10) * 2), FRECUENCIA);

/**
 * Tus archivos juntos en una canción, tal cual (sin separar ni limpiar el bajo): cada uno a su
 * canal, con su nombre. Mide lo larga que es (la más larga) leyéndolos de uno en uno.
 */
export async function juntarPistas(
  pistas: { archivo: File; pista: Pista; nombre: string }[],
  datos: { id: string; nombre: string; creada: number },
  alProgreso: (fraccion: number) => void,
): Promise<Cancion> {
  if (!pistas.length) throw new Error("Elige al menos un archivo.");
  if (pistas.length > MAX_PROPIAS) throw new Error(`Como mucho ${MAX_PROPIAS} pistas por canción.`);
  let frames = 0;
  const audios = {} as Record<Pista, Blob>;
  const nombres: Partial<Record<Pista, string>> = {};
  for (const [i, p] of pistas.entries()) {
    let largo: number;
    try {
      largo = (await leerWav(p.archivo)).length >> 1;
    } catch {
      throw new Error(`«${p.archivo.name}» no se puede leer: prueba con WAV o MP3.`);
    }
    if (!largo) throw new Error(`«${p.archivo.name}» está vacío.`);
    frames = Math.max(frames, largo);
    // Copia propia de los datos: así no depende de que el archivo elegido siga ahí
    audios[p.pista] = new Blob([await p.archivo.arrayBuffer()], { type: p.archivo.type || tipoAudio(p.archivo.name) });
    nombres[p.pista] = p.nombre.trim().slice(0, 40) || limpio(p.archivo.name).slice(0, 40) || "Pista";
    alProgreso((i + 1) / (pistas.length + 1));
  }
  const vacias = PISTAS.map((p) => p.id).filter((p) => !audios[p]);
  for (const p of vacias) audios[p] = silencio();
  const c = await guardarYaSeparada(audios, { ...datos, frames, duracion: frames / FRECUENCIA, motor: MOTOR_PROPIAS, nombres, ...(vacias.length ? { vacias } : {}) });
  alProgreso(1);
  return c;
}

// ---- ZIP: se lee el índice del final y cada archivo se corta del original sin cargarlo entero ----

export interface EntradaZip {
  nombre: string;
  metodo: number;
  datos: Blob;
}

const NO_ES_ZIP = "Ese archivo no es un .zip de canción separada.";

async function leerZip(archivo: Blob): Promise<EntradaZip[]> {
  const largoCola = Math.min(archivo.size, 22 + 65535);
  const cola = new DataView(await archivo.slice(archivo.size - largoCola).arrayBuffer());
  let fin = -1;
  for (let i = largoCola - 22; i >= 0; i--) {
    if (cola.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new Error(NO_ES_ZIP);
  const cuantas = cola.getUint16(fin + 10, true);
  const tamIndice = cola.getUint32(fin + 12, true);
  const inicioIndice = cola.getUint32(fin + 16, true);
  const indice = new DataView(await archivo.slice(inicioIndice, inicioIndice + tamIndice).arrayBuffer());
  const texto = new TextDecoder();
  const entradas: EntradaZip[] = [];
  let p = 0;
  for (let k = 0; k < cuantas; k++) {
    if (p + 46 > indice.byteLength || indice.getUint32(p, true) !== 0x02014b50) throw new Error(NO_ES_ZIP);
    const metodo = indice.getUint16(p + 10, true);
    const comprimido = indice.getUint32(p + 20, true);
    const largoNombre = indice.getUint16(p + 28, true);
    const largoExtra = indice.getUint16(p + 30, true);
    const largoComentario = indice.getUint16(p + 32, true);
    const local = indice.getUint32(p + 42, true);
    const nombre = texto.decode(new Uint8Array(indice.buffer, p + 46, largoNombre));
    p += 46 + largoNombre + largoExtra + largoComentario;
    if (nombre.endsWith("/")) continue;
    const cabecera = new DataView(await archivo.slice(local, local + 30).arrayBuffer());
    if (cabecera.getUint32(0, true) !== 0x04034b50) throw new Error(NO_ES_ZIP);
    const inicio = local + 30 + cabecera.getUint16(26, true) + cabecera.getUint16(28, true);
    entradas.push({ nombre, metodo, datos: archivo.slice(inicio, inicio + comprimido) });
  }
  return entradas;
}

async function abrir(e: EntradaZip): Promise<Blob> {
  if (e.metodo === 0) return e.datos;
  if (e.metodo === 8 && typeof DecompressionStream !== "undefined") {
    return new Response(e.datos.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
  }
  throw new Error("Ese .zip viene comprimido de una forma que este aparato no sabe abrir.");
}
