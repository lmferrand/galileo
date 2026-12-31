// Qué clase de audio es un archivo, por lo que lleva dentro y no por su nombre: algunos aparatos y programas
// guardan los mp3 como «Canción.mp3.mpga», sin extensión o con otra que no es, y la gráfica y el PC del
// estudio solo miran la última. Aquí se le deja la suya antes de mandarlo.

/** Lo que puede sobrar al final del nombre de una canción */
const FINALES = /(\.(mp3|mpga|mpeg|mpg|mp2|mpa|m4a|m4b|mp4|aac|adts|wav|wave|flac|ogg|oga|opus|aif|aiff|aifc|caf|webm|weba|bin|dat|tmp|txt))+\s*$/i;
/** Descargas a medias: ahí falta música, así que se quedan como están */
const A_MEDIAS = /\.(crdownload|part|partial|download|opdownload)\s*$/i;

const letras = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

function porCabecera(b: Uint8Array): string | null {
  if (b.length < 12) return null;
  if (letras(b, 0, 4) === "RIFF" && letras(b, 8, 4) === "WAVE") return "wav";
  if (letras(b, 0, 4) === "fLaC") return "flac";
  if (letras(b, 0, 4) === "OggS") return "ogg";
  if (letras(b, 0, 4) === "FORM" && /^AIF[FC]$/.test(letras(b, 8, 4))) return "aif";
  if (letras(b, 0, 4) === "caff") return "caf";
  if (letras(b, 4, 4) === "ftyp") return "m4a";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return "aac";
  // (una trama de MPEG: 11 unos y una capa que exista)
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0) return "mp3";
  return null;
}

/** La extensión que le toca por su contenido, o null si no se reconoce */
export async function extensionDeAudio(archivo: Blob): Promise<string | null> {
  const leer = async (desde: number) => new Uint8Array(await archivo.slice(desde, desde + 16).arrayBuffer());
  const b = await leer(0);
  if (b.length < 12 || letras(b, 0, 3) !== "ID3") return porCabecera(b);
  // Las etiquetas (título, carátula…) van delante: se mira lo que hay detrás. Casi siempre es un mp3
  const largo = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
  return porCabecera(await leer(10 + largo)) ?? "mp3";
}

/** El mismo archivo con un nombre que acaba en su extensión de verdad (o tal cual, si no se reconoce) */
export async function conSuExtension(archivo: File): Promise<File> {
  if (A_MEDIAS.test(archivo.name)) return archivo;
  const ext = await extensionDeAudio(archivo).catch(() => null);
  if (!ext) return archivo;
  const nombre = `${archivo.name.replace(FINALES, "").trim() || "Canción"}.${ext}`;
  return nombre === archivo.name ? archivo : new File([archivo], nombre, { type: archivo.type, lastModified: archivo.lastModified });
}
