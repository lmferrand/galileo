// Separar en la gráfica gratis de Hugging Face (ZeroGPU), directamente desde este aparato.
// El Space es herramientas/separador-nube: recibe la canción y devuelve un .zip con las 6
// pistas (el mismo formato que las tandas del PC), que Pistas importa como cualquier .zip.
//
// El tiempo de gráfica se descuenta de los minutos gratis de cada persona (por eso se llama
// desde el aparato y no desde el servidor). Si se acaban, o el Space no responde, Pistas manda
// la canción a la cola del PC del estudio.

/** Dirección del Space, p. ej. "https://usuario-separador.hf.space". Vacía = no se usa. */
export const SPACE = "https://galileomusic-separador.hf.space";
/** El lector de notas (herramientas/lector-nube: MuScriptor). Gasta de los mismos minutos gratis de cada persona. */
export const LECTOR = "https://galileomusic-lector.hf.space";

const RECUERDO_CUPO = "clavija-nube-sin-cupo";
const ESPERA_MAX_MS = 8 * 60 * 1000;
const DESPERTAR_MAX_MS = 150 * 1000;
/** Para leer una partitura no se espera tanto: si la gráfica no despierta, se escucha en el aparato */
const DESPERTAR_LECTOR_MS = 60 * 1000;

export type FaseNube = "despertando" | "subiendo" | "separando" | "bajando";
export type MotivoFallo = "cupo" | "dormido" | "error";

export class ErrorNube extends Error {
  constructor(
    public motivo: MotivoFallo,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/** Si hay Space y a este aparato no se le han acabado hoy los minutos. */
export function nubeDisponible(): boolean {
  if (!SPACE) return false;
  const hasta = Number(localStorage.getItem(RECUERDO_CUPO) ?? 0);
  return !(hasta > Date.now());
}

function recordarSinCupo(mensaje: string) {
  // ZeroGPU dice cuánto falta («Try again in 13:45:12»); si no, se vuelve a probar en una hora.
  const m = /(\d+):(\d{2}):(\d{2})/.exec(mensaje);
  const espera = m ? (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000 : 3600 * 1000;
  localStorage.setItem(RECUERDO_CUPO, String(Date.now() + Math.min(espera, 24 * 3600 * 1000)));
}

const esperar = (ms: number, senal: AbortSignal) =>
  new Promise<void>((ok, mal) => {
    const t = setTimeout(ok, ms);
    senal.addEventListener("abort", () => (clearTimeout(t), mal(senal.reason)), { once: true });
  });

/** Un Space que nadie usa en dos días se duerme; la primera visita lo despierta (1–2 min). */
async function despierto(senal: AbortSignal, alAvanzar: (f: "despertando") => void, space = SPACE, maxMs = DESPERTAR_MAX_MS) {
  const fin = Date.now() + maxMs;
  let primera = true;
  for (;;) {
    try {
      const r = await fetch(`${space}/gradio_api/info`, { cache: "no-store", signal: senal });
      // Dormido, Hugging Face contesta con su página (HTML), no con lo de Gradio
      if (r.ok && (r.headers.get("content-type") ?? "").includes("json")) return;
    } catch (e) {
      if (senal.aborted) throw e;
    }
    if (Date.now() > fin) throw new ErrorNube("dormido", "La gráfica no se ha despertado a tiempo.");
    if (primera) alAvanzar("despertando");
    primera = false;
    await esperar(5000, senal);
  }
}

/** El error de Gradio, en palabras de la app. ZeroGPU avisa así cuando a alguien se le acaba lo de hoy:
 * «You have exceeded your ZeroGPU runs limit…» o «…your GPU quota… Try again in 13:45:12» (título
 * «ZeroGPU quota exceeded»). */
function errorDeGradio(texto: string, titulo = ""): ErrorNube {
  if (/quota|cuota|runs limit/i.test(`${titulo} ${texto}`)) {
    recordarSinCupo(texto);
    return new ErrorNube("cupo", "Se han acabado tus minutos gratis de hoy en la gráfica.");
  }
  if (/invalid file type/i.test(texto)) return new ErrorNube("error", "ese archivo no parece una canción que se pueda leer");
  return new ErrorNube("error", texto || titulo || "La gráfica ha fallado.");
}

/** El número de una función del Space («separar», «leer»…): lo dice su /config. */
async function funcionDe(nombre: string, senal: AbortSignal, space = SPACE): Promise<number> {
  const r = await fetch(`${space}/config`, { cache: "no-store", signal: senal });
  if (!r.ok) throw new ErrorNube("error", `La gráfica no responde (${r.status}).`);
  const c = (await r.json()) as { dependencies?: { id?: number; api_name?: string | null }[] };
  const i = c.dependencies?.findIndex((d) => d.api_name === nombre) ?? -1;
  if (i < 0) throw new ErrorNube("error", `La gráfica no sabe «${nombre}».`);
  return c.dependencies?.[i].id ?? i;
}

/**
 * Lee los avisos (SSE) de la cola de Gradio hasta que termina: devuelve el resultado o lanza el error.
 * (Es la cola que usa el cliente oficial; la de /call no cuenta por qué falla, y así la app no
 * sabía cuándo se le habían acabado a alguien los minutos de hoy.)
 */
async function resultado(url: string, senal: AbortSignal): Promise<unknown[]> {
  const res = await fetch(url, { cache: "no-store", signal: senal, headers: { Accept: "text/event-stream" } });
  if (!res.ok || !res.body) throw new ErrorNube("error", `La gráfica no responde (${res.status}).`);
  const lector = res.body.getReader();
  const texto = new TextDecoder();
  let resto = "";
  for (;;) {
    const { value, done } = await lector.read();
    if (done) break;
    resto += texto.decode(value, { stream: true });
    let fin: number;
    while ((fin = resto.indexOf("\n")) >= 0) {
      const linea = resto.slice(0, fin).replace(/\r$/, "");
      resto = resto.slice(fin + 1);
      if (!linea.startsWith("data:")) continue;
      let m: AvisoCola;
      try {
        m = JSON.parse(linea.slice(5).trim()) as AvisoCola;
      } catch {
        continue;
      }
      if (m.msg === "process_completed") {
        void lector.cancel();
        if (m.success && m.output?.data) return m.output.data;
        throw errorDeGradio(m.output?.error ?? "", m.output?.title ?? m.title ?? "");
      }
      if (m.msg === "unexpected_error") {
        void lector.cancel();
        throw errorDeGradio(m.message ?? "", m.title ?? "");
      }
    }
  }
  throw new ErrorNube("error", "La gráfica ha cortado la conexión.");
}

interface AvisoCola {
  msg?: string;
  success?: boolean;
  message?: string;
  title?: string;
  output?: { data?: unknown[]; error?: string | null; title?: string };
}

/**
 * Manda la canción al Space y devuelve el .zip con sus 6 pistas. Lanza ErrorNube con
 * motivo «cupo» si a esta persona se le han acabado los minutos de hoy.
 */
export async function separarEnLaNube(archivo: File, nombre: string, alAvanzar: (f: FaseNube) => void): Promise<File> {
  if (!SPACE) throw new ErrorNube("error", "No hay gráfica configurada.");
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(new ErrorNube("error", "La gráfica tarda demasiado.")), ESPERA_MAX_MS);
  const senal = control.signal;
  try {
    await despierto(senal, alAvanzar);

    alAvanzar("subiendo");
    const formulario = new FormData();
    formulario.append("files", archivo, archivo.name || `${nombre}.mp3`);
    const subida = await fetch(`${SPACE}/gradio_api/upload`, { method: "POST", body: formulario, signal: senal });
    if (!subida.ok) throw new ErrorNube(subida.status === 503 ? "dormido" : "error", `No se ha podido subir la canción (${subida.status}).`);
    const [ruta] = (await subida.json()) as string[];
    if (!ruta) throw new ErrorNube("error", "No se ha podido subir la canción.");

    alAvanzar("separando");
    const sesion = Math.random().toString(36).slice(2, 12);
    const llamada = await fetch(`${SPACE}/gradio_api/queue/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: [{ path: ruta, orig_name: archivo.name, meta: { _type: "gradio.FileData" } }, nombre],
        fn_index: await funcionDe("separar", senal),
        session_hash: sesion,
        event_data: null,
        trigger_id: null,
      }),
      signal: senal,
    });
    if (!llamada.ok) throw new ErrorNube("error", `La gráfica no acepta la canción (${llamada.status}).`);
    const [fichero] = (await resultado(`${SPACE}/gradio_api/queue/data?session_hash=${sesion}`, senal)) as { url?: string; path?: string }[];
    const url = fichero?.url ?? (fichero?.path ? `${SPACE}/gradio_api/file=${fichero.path}` : "");
    if (!url) throw new ErrorNube("error", "La gráfica no ha devuelto las pistas.");

    alAvanzar("bajando");
    const zip = await fetch(url, { cache: "no-store", signal: senal });
    if (!zip.ok) throw new ErrorNube("error", `No se han podido bajar las pistas (${zip.status}).`);
    return new File([await zip.blob()], `${nombre}.zip`, { type: "application/zip" });
  } catch (e) {
    if (e instanceof ErrorNube) throw e;
    if (senal.aborted && senal.reason instanceof ErrorNube) throw senal.reason;
    throw new ErrorNube("error", (e as Error).message || "La gráfica no responde.");
  } finally {
    clearTimeout(reloj);
  }
}

export type FaseLector = "despertando" | "subiendo" | "leyendo";
/** Una nota del lector: [empieza (s), acaba (s), altura MIDI, instrumento (índice en «instrumentos»)] */
export type NotaNube = [number, number, number, number];

/**
 * Manda un audio (mejor un wav mono a 16 kHz: pesa poco) al lector de notas y devuelve lo que ha
 * escrito. `instrumentos`: los grupos de MuScriptor que puede escribir, separados por comas (con
 * una pista ya separada, solo el suyo). Lanza ErrorNube («cupo» si se han acabado los minutos).
 */
export async function leerNotasEnLaNube(audio: Blob, instrumentos: string, alAvanzar: (f: FaseLector) => void): Promise<{ notas: NotaNube[]; instrumentos: string[]; credito: string }> {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(new ErrorNube("error", "La gráfica tarda demasiado.")), ESPERA_MAX_MS);
  const senal = control.signal;
  try {
    await despierto(senal, alAvanzar, LECTOR, DESPERTAR_LECTOR_MS);
    alAvanzar("subiendo");
    const formulario = new FormData();
    formulario.append("files", audio, "pista.wav");
    const subida = await fetch(`${LECTOR}/gradio_api/upload`, { method: "POST", body: formulario, signal: senal });
    if (!subida.ok) throw new ErrorNube(subida.status === 503 ? "dormido" : "error", `No se ha podido subir la pista (${subida.status}).`);
    const [ruta] = (await subida.json()) as string[];
    if (!ruta) throw new ErrorNube("error", "No se ha podido subir la pista.");
    alAvanzar("leyendo");
    const sesion = Math.random().toString(36).slice(2, 12);
    const llamada = await fetch(`${LECTOR}/gradio_api/queue/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: [{ path: ruta, orig_name: "pista.wav", meta: { _type: "gradio.FileData" } }, "medium", instrumentos],
        fn_index: await funcionDe("leer", senal, LECTOR),
        session_hash: sesion,
        event_data: null,
        trigger_id: null,
      }),
      signal: senal,
    });
    if (!llamada.ok) throw new ErrorNube("error", `La gráfica no acepta la pista (${llamada.status}).`);
    const [r] = (await resultado(`${LECTOR}/gradio_api/queue/data?session_hash=${sesion}`, senal)) as { notas?: NotaNube[]; instrumentos?: string[]; credito?: string }[];
    if (!r || !Array.isArray(r.notas)) throw new ErrorNube("error", "La gráfica no ha devuelto las notas.");
    return { notas: r.notas, instrumentos: r.instrumentos ?? [], credito: r.credito ?? "Notas leídas con MuScriptor (Mirelo × Kyutai)." };
  } catch (e) {
    if (e instanceof ErrorNube) throw e;
    if (senal.aborted && senal.reason instanceof ErrorNube) throw senal.reason;
    throw new ErrorNube("error", (e as Error).message || "La gráfica no responde.");
  } finally {
    clearTimeout(reloj);
  }
}
