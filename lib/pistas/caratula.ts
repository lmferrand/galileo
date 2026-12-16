// La carátula de una canción, como la funda de un disco: una foto cuadrada, tal cual o con acabado
// vintage (colores de foto antigua, grano, el cerco que deja el disco en la funda y las esquinas
// gastadas) y, si se quiere, el nombre impreso encima.
//  - Cancion.caratula: la carátula hecha, pequeña (JPEG de LADO_GUARDADA px en un data URL). Es la que
//    se ve en la lista y en la canción, la que viaja a la nube (info.json) y a los proyectos.
//  - Cancion.ajusteCaratula + la foto de la que sale (en «audios», clave "<id>:caratula"): solo en este
//    aparato, para volver a encuadrarla o cambiar el acabado sin elegir otra vez la foto.
// En otro aparato (bajada de la nube) no hay foto: se edita partiendo de la carátula misma.

/** Cómo se saca la carátula de la foto */
export interface AjusteCaratula {
  /** El centro del cuadrado, en fracción de la foto (0 a 1) */
  x: number;
  y: number;
  /** 1 = el cuadrado más grande que cabe; 4 = la cuarta parte de ancho */
  zoom: number;
  acabado: "tal" | "vintage";
  conNombre: boolean;
}

export const AJUSTE_INICIAL: AjusteCaratula = { x: 0.5, y: 0.5, zoom: 1, acabado: "tal", conNombre: false };
export const ZOOM_MAX = 4;
/** La que se guarda con la canción (y va a la nube): pequeña, unos 20 KB */
export const LADO_GUARDADA = 320;
/** La que va dentro del MP3 */
export const LADO_MP3 = 600;
/** La foto elegida se guarda como mucho de este lado (para volver a encuadrar) */
const LADO_FOTO = 1600;

type Imagen = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

const medidas = (img: Imagen) => ("naturalWidth" in img ? { w: img.naturalWidth, h: img.naturalHeight } : { w: img.width, h: img.height });

/** El cuadrado de la foto que se ve con este ajuste (en píxeles de la foto) */
export function recorte(img: Imagen, a: Pick<AjusteCaratula, "x" | "y" | "zoom">) {
  const { w, h } = medidas(img);
  const lado = Math.min(w, h) / Math.max(1, a.zoom);
  const x = Math.min(w - lado, Math.max(0, a.x * w - lado / 2));
  const y = Math.min(h - lado, Math.max(0, a.y * h - lado / 2));
  return { x, y, lado };
}

/** El ajuste con su centro dentro de la foto (el cuadrado no se sale) */
export function encajar(img: Imagen, a: AjusteCaratula): AjusteCaratula {
  const zoom = Math.min(ZOOM_MAX, Math.max(1, a.zoom));
  const { w, h } = medidas(img);
  const r = recorte(img, { ...a, zoom });
  return { ...a, zoom, x: (r.x + r.lado / 2) / w, y: (r.y + r.lado / 2) / h };
}

/** Ruido fijo para el grano (siempre el mismo: la carátula no cambia al volver a hacerla) */
function grano(lado: number) {
  let s = 0x2f6b1d;
  const azar = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000) * 2 - 1;
  const g = new Float32Array(lado * lado);
  for (let i = 0; i < g.length; i++) g[i] = azar();
  return g;
}

/** Colores de foto antigua: tonos cálidos y lavados, negros levantados, grano y la luz cae en los bordes */
function vintage(ctx: CanvasRenderingContext2D, lado: number) {
  const img = ctx.getImageData(0, 0, lado, lado);
  const d = img.data;
  const g = grano(lado);
  const c = lado / 2;
  for (let y = 0, i = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++, i += 4) {
      let r = d[i];
      let v = d[i + 1];
      let b = d[i + 2];
      // Menos color
      const gris = 0.3 * r + 0.59 * v + 0.11 * b;
      r = gris + (r - gris) * 0.72;
      v = gris + (v - gris) * 0.72;
      b = gris + (b - gris) * 0.72;
      // Cálido y lavado: negros levantados, blancos apagados
      r = 26 + r * 0.86 * 1.04;
      v = 20 + v * 0.86 * 0.99;
      b = 12 + b * 0.86 * 0.86;
      // Los bordes, más oscuros
      const dx = (x - c) / c;
      const dy = (y - c) / c;
      const borde = 1 - 0.28 * Math.pow(Math.min(1, (dx * dx + dy * dy) / 2), 1.4);
      const n = g[y * lado + x] * 11;
      d[i] = r * borde + n;
      d[i + 1] = v * borde + n;
      d[i + 2] = b * borde + n;
    }
  }
  ctx.putImageData(img, 0, 0);
  // El cerco del disco, que de tanto guardarlo se marca en la funda
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.lineWidth = lado * 0.035;
  ctx.strokeStyle = "rgba(235, 220, 190, 0.075)";
  ctx.beginPath();
  ctx.arc(c, c, lado * 0.445, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = lado * 0.008;
  ctx.strokeStyle = "rgba(240, 228, 200, 0.07)";
  ctx.beginPath();
  ctx.arc(c, c, lado * 0.13, 0, Math.PI * 2);
  ctx.stroke();
  // Esquinas y cantos gastados
  for (const [ex, ey] of [
    [0, 0],
    [lado, 0],
    [0, lado],
    [lado, lado],
  ]) {
    const gr = ctx.createRadialGradient(ex, ey, 0, ex, ey, lado * 0.09);
    gr.addColorStop(0, "rgba(240, 228, 205, 0.55)");
    gr.addColorStop(1, "rgba(240, 228, 205, 0)");
    ctx.fillStyle = gr;
    ctx.fillRect(ex - lado * 0.1, ey - lado * 0.1, lado * 0.2, lado * 0.2);
  }
  ctx.strokeStyle = "rgba(240, 228, 205, 0.16)";
  ctx.lineWidth = lado * 0.012;
  ctx.strokeRect(0, 0, lado, lado);
  ctx.restore();
}

/** La letra de los títulos de la app (Bodoni), ya cargada */
async function letraTitulo(tam: number) {
  const familia = getComputedStyle(document.documentElement).getPropertyValue("--f-display").trim() || "Georgia, serif";
  const fuente = `500 ${tam}px ${familia}`;
  try {
    await document.fonts.load(fuente);
  } catch {
    /* con la de respaldo */
  }
  return familia;
}

/** Parte el nombre en líneas que quepan (como mucho 3) */
function lineas(ctx: CanvasRenderingContext2D, texto: string, ancho: number) {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const fuera: string[] = [];
  let linea = "";
  for (const p of palabras) {
    const prueba = linea ? `${linea} ${p}` : p;
    if (ctx.measureText(prueba).width <= ancho || !linea) linea = prueba;
    else {
      fuera.push(linea);
      linea = p;
    }
  }
  if (linea) fuera.push(linea);
  return fuera;
}

/** El nombre impreso arriba a la izquierda, como en los discos de antes */
async function nombreEncima(ctx: CanvasRenderingContext2D, lado: number, nombre: string, gastado: boolean) {
  const texto = nombre.trim();
  if (!texto) return;
  const margen = lado * 0.075;
  const ancho = lado - margen * 2;
  let tam = lado * 0.13;
  const familia = await letraTitulo(tam);
  let partes: string[] = [];
  for (; tam > lado * 0.05; tam *= 0.92) {
    ctx.font = `500 ${tam}px ${familia}`;
    partes = lineas(ctx, texto, ancho);
    if (partes.length <= 3 && partes.every((l) => ctx.measureText(l).width <= ancho)) break;
  }
  ctx.save();
  // Un velo arriba para que se lea sobre cualquier foto
  const alto = margen + tam * 1.08 * partes.length + margen * 0.8;
  const velo = ctx.createLinearGradient(0, 0, 0, alto * 1.5);
  velo.addColorStop(0, "rgba(10, 6, 2, 0.5)");
  velo.addColorStop(1, "rgba(10, 6, 2, 0)");
  ctx.fillStyle = velo;
  ctx.fillRect(0, 0, lado, alto * 1.5);
  ctx.font = `500 ${tam}px ${familia}`;
  ctx.textBaseline = "top";
  ctx.fillStyle = gastado ? "rgba(246, 233, 205, 0.93)" : "#fbf3e2";
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = lado * 0.012;
  ctx.shadowOffsetY = lado * 0.004;
  partes.forEach((l, i) => ctx.fillText(l, margen, margen + i * tam * 1.08));
  ctx.restore();
}

/** Hace la carátula de este lado (en píxeles) */
export async function pintarCaratula(img: Imagen, a: AjusteCaratula, nombre: string, lado: number): Promise<HTMLCanvasElement> {
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = lado;
  const ctx = lienzo.getContext("2d", { willReadFrequently: a.acabado === "vintage" });
  if (!ctx) throw new Error("Este navegador no puede preparar la carátula.");
  ctx.fillStyle = "#1a120b";
  ctx.fillRect(0, 0, lado, lado);
  const r = recorte(img, a);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, r.x, r.y, r.lado, r.lado, 0, 0, lado, lado);
  if (a.acabado === "vintage") vintage(ctx, lado);
  if (a.conNombre) await nombreEncima(ctx, lado, nombre, a.acabado === "vintage");
  return lienzo;
}

export const aDataUrl = (lienzo: HTMLCanvasElement) => lienzo.toDataURL("image/jpeg", 0.82);

export function aBlob(lienzo: HTMLCanvasElement, calidad = 0.88): Promise<Blob> {
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No se ha podido preparar la carátula."))), "image/jpeg", calidad));
}

/** Abre una imagen (archivo, Blob o data URL) */
export async function abrirImagen(fuente: Blob | string): Promise<HTMLImageElement> {
  const url = typeof fuente === "string" ? fuente : URL.createObjectURL(fuente);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error("No se puede abrir esa imagen. Prueba con una foto en JPG o PNG.");
  } finally {
    if (typeof fuente !== "string") setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** La foto elegida, ya derecha y como mucho de LADO_FOTO px, en JPEG: lo que se guarda para volver a encuadrarla */
export async function prepararFoto(archivo: Blob): Promise<{ foto: Blob; img: HTMLImageElement }> {
  if (archivo.type && !archivo.type.startsWith("image/")) throw new Error("Eso no es una foto. Elige una imagen.");
  const original = await abrirImagen(archivo);
  const { w, h } = medidas(original);
  if (!w || !h) throw new Error("No se puede abrir esa imagen. Prueba con otra.");
  const escala = Math.min(1, LADO_FOTO / Math.max(w, h));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(w * escala);
  lienzo.height = Math.round(h * escala);
  const ctx = lienzo.getContext("2d");
  if (!ctx) throw new Error("Este navegador no puede preparar la carátula.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(original, 0, 0, lienzo.width, lienzo.height);
  const foto = await aBlob(lienzo, 0.9);
  return { foto, img: await abrirImagen(foto) };
}

/** Los bytes de un JPEG en data URL (para meterlo en el MP3) */
export function bytesDeDataUrl(url: string): Uint8Array {
  const base64 = url.slice(url.indexOf(",") + 1);
  const bin = atob(base64);
  const fuera = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) fuera[i] = bin.charCodeAt(i);
  return fuera;
}

/** ¿Es una carátula como las que hace la app? (lo que llega de la nube o de un proyecto) */
export const esCaratula = (v: unknown): v is string => typeof v === "string" && v.startsWith("data:image/jpeg;base64,") && v.length < 120_000;

// ---------- Dentro del MP3 (etiqueta ID3v2.3: título y carátula) ----------

const bytesLatin = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 0xff);

function marco(id: string, datos: Uint8Array): Uint8Array {
  const m = new Uint8Array(10 + datos.length);
  m.set(bytesLatin(id), 0);
  const n = datos.length;
  m[4] = (n >>> 24) & 0xff;
  m[5] = (n >>> 16) & 0xff;
  m[6] = (n >>> 8) & 0xff;
  m[7] = n & 0xff;
  m.set(datos, 10);
  return m;
}

/** El título en UTF-16 con su marca de orden (cabe cualquier letra: ñ, tildes…) */
function textoUtf16(s: string): Uint8Array {
  const d = new Uint8Array(3 + s.length * 2);
  d[0] = 1;
  d[1] = 0xff;
  d[2] = 0xfe;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    d[3 + i * 2] = c & 0xff;
    d[4 + i * 2] = c >>> 8;
  }
  return d;
}

/** La etiqueta ID3 que va delante del MP3: así el móvil o el ordenador enseñan el título y la carátula */
export function etiquetaId3(titulo: string, jpeg?: Uint8Array): Uint8Array {
  const marcos: Uint8Array[] = [];
  if (titulo.trim()) marcos.push(marco("TIT2", textoUtf16(titulo.trim())));
  if (jpeg?.length) {
    const tipo = bytesLatin("image/jpeg");
    // codificación latina, tipo MIME, 0, «portada» (3), descripción vacía (0), la imagen
    const d = new Uint8Array(1 + tipo.length + 1 + 1 + 1 + jpeg.length);
    let i = 0;
    d[i++] = 0;
    d.set(tipo, i);
    i += tipo.length;
    d[i++] = 0;
    d[i++] = 3;
    d[i++] = 0;
    d.set(jpeg, i);
    marcos.push(marco("APIC", d));
  }
  const total = marcos.reduce((s, m) => s + m.length, 0);
  const tag = new Uint8Array(10 + total);
  tag.set(bytesLatin("ID3"), 0);
  tag[3] = 3;
  tag[4] = 0;
  tag[5] = 0;
  // Tamaño «sincronizado»: 7 bits por byte
  tag[6] = (total >>> 21) & 0x7f;
  tag[7] = (total >>> 14) & 0x7f;
  tag[8] = (total >>> 7) & 0x7f;
  tag[9] = total & 0x7f;
  let i = 10;
  for (const m of marcos) {
    tag.set(m, i);
    i += m.length;
  }
  return tag;
}
