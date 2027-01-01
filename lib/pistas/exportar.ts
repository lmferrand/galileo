// Guardar tu backing track: mezcla las 6 pistas con el volumen que tengas puesto en cada una (y tus
// tomas añadidas), como suenan en la Mesa (sus efectos, el MASTER y el limitador), y lo convierte en
// un archivo para llevártelo: MP3 (pesa unas 9 veces menos, para mandarlo) o WAV (sin comprimir); lo
// eliges tú (lib/pistas/formato).
// El MP3 lo hace un worker (public/codificador.worker.js, el mismo que comprime para la nube) que
// carga el codificador de internet: sin conexión no se puede y el archivo sale en WAV.

import { leerPistasDeCancion } from "./cargar";
import { leerCancion, leerFotoCaratula, leerSonidoUnido } from "./almacen";
import { abrirImagen, AJUSTE_INICIAL, aBlob, bytesDeDataUrl, etiquetaId3, LADO_MP3, pintarCaratula } from "./caratula";
import { BORDE_CLIP, clipsDeCancion, largoConClips, sumarClips } from "./clips";
import { encimaDe, sumarPieza, type Pieza } from "./fundidos";
import { lectorDe, limpiarAutomatizacion } from "./automatizacion";
import { gananciaDeToma, leerTomasDeCancion } from "./tomas";
import { FRECUENCIA, PISTAS, vozDe, type Cancion } from "./tipos";
import { crearWav, leerWav } from "./wav";
import { tomaInt16, wavDeToma, type Toma } from "../mesa/toma";
import type { Formato } from "./formato";
import { ajustarVolumen, leerVolumenFinal, type Medida, type VolumenFinal } from "./volumenFinal";
import { Canal } from "../mesa/mesa";
import { conMaestros, generalCancion, leerAjustesMesa, leerAjustesPistas, paraPista, type AjustesCanal } from "../mesa/ajustes";

const IDS = PISTAS.map((p) => p.id);
/** Calidad del MP3 (kilobits por segundo): 1,2 MB por minuto; el WAV, 10,6 */
const KBPS = 160;
/** Lo más que se deja sonar la reverb o el eco después del final (fotogramas): luego se apaga */
const COLA = 6 * FRECUENCIA;
/** Por debajo de esto (−80 dB) la cola ya no se oye: ahí acaba el archivo */
const UMBRAL_COLA = 1e-4;
/** La rampa de los bordes de un trozo exportado (5 ms): sin golpes al cortar en mitad de un sonido */
const RAMPA_TRAMO = Math.round(FRECUENCIA * 0.005);

/** Un archivo listo para llevarse: si se pidió MP3 y no se ha podido, viene en WAV y `aviso` lo dice. */
export interface Archivo {
  blob: Blob;
  formato: Formato;
  aviso?: string;
  /** Una mezcla: su volumen medido antes y después del volumen final elegido */
  medida?: { antes: Medida; despues: Medida; volumen: VolumenFinal };
}

/** Por dónde va el MP3 (de 0 a 1): tarda unos segundos en un ordenador y hasta un minuto en un móvil */
export type AlProgreso = (hecho: number) => void;

/** Comprime a MP3 (Int16 estéreo intercalado a 44,1 kHz). Las muestras se transfieren al worker. */
export function aMp3(datos: Int16Array, alProgreso?: AlProgreso): Promise<Blob> {
  return new Promise((ok, mal) => {
    let w: Worker;
    try {
      w = new Worker("/codificador.worker.js", { type: "module" });
    } catch (e) {
      mal(e);
      return;
    }
    const acabar = () => {
      clearTimeout(tope);
      w.terminate();
    };
    // Una canción larga en un móvil lento puede tardar más de un minuto
    const tope = setTimeout(() => {
      acabar();
      mal(new Error("El MP3 tarda demasiado."));
    }, 240_000);
    w.onmessage = (e: MessageEvent) => {
      if (e.data?.tipo === "progreso") return alProgreso?.(Number(e.data.hecho) || 0);
      acabar();
      if (e.data?.tipo === "hecho") ok(new Blob([e.data.mp3], { type: "audio/mpeg" }));
      else mal(new Error(e.data?.mensaje || "No se ha podido hacer el MP3."));
    };
    w.onerror = (e) => {
      acabar();
      mal(new Error(e.message || "No se ha podido hacer el MP3."));
    };
    w.postMessage({ datos, kbps: KBPS, progreso: !!alProgreso }, [datos.buffer]);
  });
}

/** El audio (Int16 estéreo intercalado a FRECUENCIA) en el formato pedido. */
export async function empaquetar(datos: Int16Array, formato: Formato, alProgreso?: AlProgreso): Promise<Archivo> {
  if (formato === "mp3") {
    try {
      // Una copia para el worker: si falla, el WAV sale de las muestras de aquí
      return { blob: await aMp3(datos.slice(), alProgreso), formato: "mp3" };
    } catch {
      return { blob: crearWav(datos, FRECUENCIA), formato: "wav", aviso: "No se ha podido hacer el MP3 (hace falta conexión): va en WAV." };
    }
  }
  return { blob: crearWav(datos, FRECUENCIA), formato: "wav" };
}

/** Solo la toma, en el formato pedido. */
export async function archivoDeToma(t: Toma, formato: Formato, alProgreso?: AlProgreso): Promise<Archivo> {
  if (formato === "wav") return { blob: wavDeToma(t), formato: "wav" };
  return empaquetar(tomaInt16(t, FRECUENCIA), "mp3", alProgreso);
}

/** ¿Cambia algo el canal? Si no, su pista se suma tal cual (gasta mucha menos memoria). */
const conEfectos = (a: AjustesCanal) =>
  a.compresor.activo || a.distorsion.activo || a.ecualizador.activo || a.chorus.activo || a.delay.activo || a.reverb.activo || Math.abs(a.ganancia) > 0.01 || Math.abs(a.panorama) > 0.01;

type CtxOffline = typeof OfflineAudioContext;

/**
 * La canción como suena: sus pistas con su volumen y tus tomas añadidas (lib/pistas/tomas) con el suyo
 * y el de su voz. Como en la Mesa: cada pista por su canal (con sus efectos), cada voz con canal propio
 * por el suyo, el MASTER y el limitador del final. `encima`: lo que grabaste en la Mesa (intercalado,
 * −1 a 1, ya a FRECUENCIA), que se suma a la canción desde el fotograma `desde`.
 */
export async function mezclarCancion(
  cancion: Cancion,
  ganancias: number[],
  encima?: { muestras: Float32Array; desde: number },
  formato: Formato = "wav",
  alProgreso?: AlProgreso,
  /** Cuánto suena cada voz y a qué lado (como al escucharla: mezclaVoces) */
  voces?: { g: number; p: number }[],
  /** El canal (el de una pista libre o, en un equipo, el de cada músico) por el que va cada voz; −1: con las demás tomas */
  canalesVoces?: number[],
  /** Solo un trozo (fotogramas de la canción: un rango, el ciclo, lo elegido); sin él, la canción entera */
  tramo?: { desde: number; hasta: number },
  /** El volumen final (lib/pistas/volumenFinal): sin él, el elegido en este aparato */
  volumen: VolumenFinal = leerVolumenFinal(),
  /** Los canales de los músicos, detrás de los de las pistas (sus volúmenes van en `ganancias`, en el mismo orden) */
  musicos: AjustesCanal[] = [],
  /** Los efectos de las voces que van por el canal de una pista libre, en vez de los de la pista (en el orden de PISTAS) */
  deVoces: (AjustesCanal | null)[] = [],
): Promise<Archivo> {
  const pistas = await leerPistasDeCancion(cancion);
  if (!pistas) throw new Error("No se han podido leer las pistas de la canción.");
  // Los clips de las pistas como estén guardados ahora (movidos, recortados, copiados…): suena lo mismo que se ve
  const guardada = await leerCancion(cancion.id).catch(() => null);
  const clips = clipsDeCancion({ frames: cancion.frames, vacias: cancion.vacias, clipsPistas: guardada?.clipsPistas ?? cancion.clipsPistas });
  const clipsDe = (s: number) => clips.filter((c) => c.pista === s);
  // (donde dos trozos de una fila se pisan: suena el de encima, o los dos si la canción lo dice)
  const juntos = guardada ? !!guardada.juntos : !!cancion.juntos;
  // La automatización de volumen de cada fila y de cada voz (sobre su fader), como al escucharla
  const auto = limpiarAutomatizacion(guardada ? guardada.automatizacion : cancion.automatizacion);
  const autoFila = (s: number) => lectorDe(auto[`p:${s}`]);
  // (los sonidos unidos, detrás de las pistas: el clip con fuente PISTAS.length + i lee del i-ésimo)
  const sonidos: (Int16Array | null)[] = [...pistas];
  const unidas = guardada?.fuentesClips ?? [];
  for (let i = 0; i < unidas.length; i++) {
    const clave = unidas[i];
    if (!clave || !clips.some((c) => c.fuente === PISTAS.length + i)) continue;
    const blob = await leerSonidoUnido(cancion.id, clave).catch(() => null);
    sonidos[PISTAS.length + i] = blob ? await leerWav(blob) : null;
  }
  const mesaGuardada = leerAjustesMesa();
  const ajustes = [...leerAjustesPistas(PISTAS.length).map((a, i) => deVoces[i] ?? a), ...musicos].map((a) => paraPista(conMaestros(a, mesaGuardada.maestros)));
  const canalDe = (v: number) => {
    const c = canalesVoces?.[v] ?? -1;
    return c >= 0 && c < ajustes.length ? c : -1;
  };
  // Tus tomas: cada una con su volumen y el de su voz (y, si su voz tiene canal, con el fader de ese canal)
  const tomas = ((await leerTomasDeCancion(cancion.id).catch(() => null))?.suenan ?? [])
    .map(({ ficha, datos }) => {
      const v = vozDe(ficha);
      const vz = voces?.[v] ?? { g: 1, p: 0 };
      const canal = canalDe(v);
      const g = gananciaDeToma(ficha) * vz.g * (canal >= 0 ? (ganancias[canal] ?? 0) : 1);
      const desde = Math.max(0, Math.round(ficha.desde));
      return {
        id: ficha.id,
        v,
        datos,
        desde,
        canal,
        gl: g * (vz.p > 0 ? 1 - vz.p : 1),
        gr: g * (vz.p < 0 ? 1 + vz.p : 1),
        pieza: { inicio: desde, largo: datos.length >> 1, fe: ficha.fe, fs: ficha.fs, ce: ficha.ce, cs: ficha.cs },
      };
    })
    .filter((t) => t.gl >= 0.0001 || t.gr >= 0.0001);
  // Lo que pisa a cada toma: las de su voz que empiezan después (a la par, por su id), como al escucharlas
  const encimaToma = new Map<string, Pieza[]>();
  for (const v of new Set(tomas.map((t) => t.v))) {
    const deVoz = tomas.filter((t) => t.v === v).sort((a, b) => a.desde - b.desde || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const en = encimaDe(
      deVoz.map((t) => t.pieza),
      juntos,
    );
    deVoz.forEach((t, i) =>
      encimaToma.set(
        t.id,
        en[i].map((k) => deVoz[k].pieza),
      ),
    );
  }
  const sumarToma = (L: Float32Array, R: Float32Array, t: (typeof tomas)[number], desde: number) =>
    sumarPieza(L, R, { ...t.pieza, datos: t.datos, lectura: 0 }, encimaToma.get(t.id) ?? [], t.gl, t.gr, BORDE_CLIP, desde, lectorDe(auto[`v:${t.v}`]));
  // (hasta donde acabe lo último que suena: la canción, o más si un clip o una toma acaba después)
  const frames = Math.max(
    1,
    largoConClips(
      cancion.frames,
      clips,
      tomas.map((t) => ({ desde: t.desde, frames: t.datos.length >> 1 })),
    ),
  );

  // Lo que se lleva: la canción entera o un trozo (de `ini` a `fin`). Lo de fuera no suena; los efectos sí
  // siguen sonando después del final (la cola de la reverb o del eco), hasta que se apagan
  const ini = tramo ? Math.max(0, Math.min(frames - 1, Math.round(tramo.desde))) : 0;
  const fin = tramo ? Math.max(ini + 1, Math.min(frames, Math.round(tramo.hasta))) : frames;
  const conSonido = (s: number) => (ganancias[s] ?? 0) >= 0.0001 && (clipsDe(s).length > 0 || tomas.some((t) => t.canal === s));
  const conCola = ajustes.some((_, s) => conSonido(s) && conEfectos(ajustes[s]) && (ajustes[s].reverb.activo || ajustes[s].delay.activo));
  const cola = conCola ? COLA : 0;
  const largo = fin - ini + cola;

  // Sin altavoces: la mezcla pasa por los mismos efectos que se oyen, más rápido que tocándola
  const Ctor: CtxOffline | undefined = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: CtxOffline }).webkitOfflineAudioContext;
  let ctx: OfflineAudioContext | null = null;
  try {
    ctx = Ctor ? new Ctor(2, largo, FRECUENCIA) : null;
  } catch {
    ctx = null;
  }
  // Por su canal solo va lo que tiene efectos; lo demás se suma tal cual
  const porCanal = ajustes.map((_, s) => !!ctx && conSonido(s) && conEfectos(ajustes[s]));
  /** Lo de fuera del trozo, en silencio (con 5 ms de rampa en cada borde: sin golpes). `desde`: dónde empieza `d` en la canción */
  const soloTramo = (d: Float32Array, desde: number) => {
    if (!tramo) return;
    const a = Math.max(0, Math.min(d.length, ini - desde));
    const z = Math.max(0, Math.min(d.length, fin - desde));
    d.fill(0, 0, a);
    d.fill(0, z);
    if (ini > 0) for (let i = a; i < Math.min(z, ini - desde + RAMPA_TRAMO); i++) d[i] *= (desde + i - ini) / RAMPA_TRAMO;
    if (fin < frames) for (let i = Math.max(a, fin - desde - RAMPA_TRAMO); i < z; i++) d[i] *= (fin - desde - i) / RAMPA_TRAMO;
  };

  // Lo que va derecho al general (separado por oídos: L y R)
  const directo = ctx ? ctx.createBuffer(2, frames, FRECUENCIA) : null;
  const L = directo ? directo.getChannelData(0) : new Float32Array(frames);
  const R = directo ? directo.getChannelData(1) : new Float32Array(frames);
  for (let s = 0; s < IDS.length; s++) {
    const g = ganancias[s] ?? 0;
    if (g < 0.0001 || porCanal[s] || !clipsDe(s).length) continue;
    sumarClips(L, R, clipsDe(s), sonidos, g, juntos, autoFila(s));
  }
  for (const t of tomas) if (!(t.canal >= 0 && porCanal[t.canal])) sumarToma(L, R, t, 0);
  if (encima) {
    const ini = Math.max(0, Math.round(encima.desde));
    const m = encima.muestras;
    const n = Math.min(m.length >> 1, frames - ini);
    for (let i = 0; i < n; i++) {
      L[ini + i] += m[2 * i];
      R[ini + i] += m[2 * i + 1];
    }
  }

  // Los canales con efectos: su pista y las tomas de su voz, cada cosa desde su sitio
  const fuentes: { canal: number; buffer: AudioBuffer; desde: number }[] = [];
  if (ctx) {
    for (let s = 0; s < ajustes.length; s++) {
      if (!porCanal[s]) continue;
      if (clipsDe(s).length) {
        const b = ctx.createBuffer(2, frames, FRECUENCIA);
        sumarClips(b.getChannelData(0), b.getChannelData(1), clipsDe(s), sonidos, ganancias[s], juntos, autoFila(s));
        fuentes.push({ canal: s, buffer: b, desde: 0 });
      }
      for (const t of tomas) {
        if (t.canal !== s) continue;
        const largo = Math.min(t.datos.length >> 1, frames - t.desde);
        if (largo <= 0) continue;
        const b = ctx.createBuffer(2, largo, FRECUENCIA);
        sumarToma(b.getChannelData(0), b.getChannelData(1), t, t.desde);
        fuentes.push({ canal: s, buffer: b, desde: t.desde });
      }
    }
  }

  // Lo que ocupa cada parte de la barra: hacer la mezcla y, si es MP3, comprimirla
  const parte = formato === "mp3" ? 0.5 : 0.95;
  /** La mezcla en coma flotante (los dos lados y cuánto mide), antes de pasarla a 16 bits */
  let lado: { a: Float32Array; b: Float32Array; n: number } | null = null;
  let aviso: string | undefined;
  if (ctx && directo) {
    try {
      const general = ctx.createGain();
      general.gain.value = generalCancion(mesaGuardada);
      // El mismo limitador que al escucharla: nunca satura
      const limitador = ctx.createDynamicsCompressor();
      limitador.threshold.value = -1;
      limitador.ratio.value = 20;
      limitador.knee.value = 0;
      limitador.attack.value = 0.002;
      limitador.release.value = 0.12;
      general.connect(limitador).connect(ctx.destination);
      const fuente = (b: AudioBuffer, hacia: AudioNode, desde: number) => {
        // (solo lo que cae dentro del trozo: empieza donde toque, o a medias si empezaba antes)
        if (desde >= fin || desde + b.length <= ini) return;
        for (let c = 0; c < b.numberOfChannels; c++) soloTramo(b.getChannelData(c), desde);
        const f = ctx!.createBufferSource();
        f.buffer = b;
        f.connect(hacia);
        f.start(Math.max(0, desde - ini) / FRECUENCIA, Math.max(0, ini - desde) / FRECUENCIA);
      };
      fuente(directo, general, 0);
      const canales: Canal[] = [];
      for (let s = 0; s < ajustes.length; s++) {
        if (!porCanal[s]) continue;
        const c = new Canal(ctx, false);
        c.aplicar(ajustes[s]);
        c.salida.connect(general);
        canales.push(c);
        for (const f of fuentes) if (f.canal === s) fuente(f.buffer, c.entrada, f.desde);
      }
      // Cómo va (donde se pueda parar un momento a mirarlo)
      const dura = largo / FRECUENCIA;
      if (alProgreso) {
        for (let k = 1; k < 10; k++) {
          try {
            const c = ctx;
            c.suspend((dura * k) / 10)
              .then(() => {
                alProgreso((k / 10) * parte);
                return c.resume();
              })
              .catch(() => undefined);
          } catch {
            /* sin poder pararse: sin barra */
          }
        }
      }
      const hecho = await ctx.startRendering();
      canales.forEach((c) => c.parar());
      const a = hecho.getChannelData(0);
      const b = hecho.numberOfChannels > 1 ? hecho.getChannelData(1) : a;
      // (la cola, hasta que se apaga: lo que queda por debajo de −80 dB al final, fuera)
      let n = largo;
      while (n > fin - ini && Math.abs(a[n - 1]) < UMBRAL_COLA && Math.abs(b[n - 1]) < UMBRAL_COLA) n--;
      // (si aún sonaba al acabarse la cola, se apaga en 50 ms: sin golpe al final)
      const apagar = n === largo && cola > 0 ? Math.round(FRECUENCIA * 0.05) : 0;
      for (let i = 0; i < apagar; i++) {
        const k = (apagar - i) / apagar;
        a[n - apagar + i] *= k;
        if (b !== a) b[n - apagar + i] *= k;
      }
      lado = { a, b, n };
    } catch {
      lado = null;
    }
  }
  if (!lado) {
    // Sin poder pasar por los efectos: todo sumado tal cual, con el MASTER
    for (const f of fuentes) {
      const fl = f.buffer.getChannelData(0);
      const fr = f.buffer.getChannelData(1);
      const n = Math.min(fl.length, frames - f.desde);
      for (let i = 0; i < n; i++) {
        L[f.desde + i] += fl[i];
        R[f.desde + i] += fr[i];
      }
    }
    if (fuentes.length) aviso = "La mezcla va sin los efectos de la Mesa: este aparato no ha podido hacerlos.";
    const gen = generalCancion(mesaGuardada);
    const n = fin - ini;
    const a = L.subarray(ini, fin);
    const b = R.subarray(ini, fin);
    for (let i = 0; i < n; i++) {
      // (un trozo: con 5 ms de rampa en cada borde, como con efectos)
      const k = gen * (tramo && ini > 0 && i < RAMPA_TRAMO ? i / RAMPA_TRAMO : 1) * (tramo && fin < frames && n - i <= RAMPA_TRAMO ? (n - i) / RAMPA_TRAMO : 1);
      a[i] *= k;
      b[i] *= k;
    }
    lado = { a, b, n };
  }
  // El volumen final: medirlo y, si se ha pedido, dejarlo a la sonoridad de las plataformas o más fuerte
  // (lib/pistas/volumenFinal). Si los dos lados son el mismo (mono), se ajusta una vez.
  const medida = ajustarVolumen(lado.b === lado.a ? [lado.a] : [lado.a, lado.b], lado.n, volumen);
  const salida = new Int16Array(lado.n * 2);
  for (let i = 0; i < lado.n; i++) {
    const l = Math.round(lado.a[i] * 32767);
    const r = Math.round(lado.b[i] * 32767);
    salida[2 * i] = l > 32767 ? 32767 : l < -32768 ? -32768 : l;
    salida[2 * i + 1] = r > 32767 ? 32767 : r < -32768 ? -32768 : r;
  }
  alProgreso?.(parte);
  const empaquetado = await empaquetar(salida, formato, alProgreso && ((p) => alProgreso(parte + p * (1 - parte))));
  const archivo = empaquetado.formato === "mp3" ? await conEtiqueta(empaquetado, guardada ?? cancion) : empaquetado;
  const conMedida = medida ? { ...archivo, medida: { ...medida, volumen } } : archivo;
  return aviso && !archivo.aviso ? { ...conMedida, aviso } : conMedida;
}

/** La carátula grande para el MP3: de su foto si está en el aparato; si no, la guardada */
async function caratulaMp3(c: Cancion): Promise<Uint8Array | undefined> {
  if (!c.caratula) return undefined;
  try {
    const foto = c.ajusteCaratula ? await leerFotoCaratula(c.id) : null;
    if (foto) return new Uint8Array(await (await aBlob(await pintarCaratula(await abrirImagen(foto), c.ajusteCaratula ?? AJUSTE_INICIAL, c.nombre, LADO_MP3))).arrayBuffer());
  } catch {
    /* con la pequeña */
  }
  return bytesDeDataUrl(c.caratula);
}

/** El MP3 con su título y su carátula dentro (el móvil o el ordenador los enseñan al escucharlo) */
async function conEtiqueta(a: Archivo, c: Cancion): Promise<Archivo> {
  try {
    const etiqueta = etiquetaId3(c.nombre, await caratulaMp3(c));
    return { ...a, blob: new Blob([etiqueta as BlobPart, a.blob], { type: "audio/mpeg" }) };
  } catch {
    return a;
  }
}

/** «sin guitarra», «sin guitarra ni voz», «solo bajo»… para el nombre del archivo. `musicos`: las pistas de músicos de un equipo que suenan */
export function describirMezcla(ganancias: number[], musicos: string[] = []): string {
  const fuera = PISTAS.filter((_, i) => ganancias[i] < 0.0001).map((p) => p.nombre.toLowerCase());
  const dentro = PISTAS.filter((_, i) => ganancias[i] >= 0.0001).map((p) => p.nombre.toLowerCase());
  if (fuera.length === 0) return "mezcla";
  // (como mucho dos nombres: con más, «los músicos»)
  const suenan = [...dentro, ...(musicos.length > 2 ? ["los músicos"] : musicos)];
  if (suenan.length === 0) return "silencio";
  const lista = (xs: string[], y: string) => (xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(", ")} ${y} ${xs[xs.length - 1]}`);
  if (dentro.length <= 2) return `solo ${lista(suenan, "y")}`;
  return `sin ${lista(fuera, "ni")}`;
}

export function nombreArchivo(cancion: Cancion, ganancias: number[], formato: Formato = "wav", tramo?: { desde: number; hasta: number } | null, musicos?: string[]): string {
  const limpio = cancion.nombre.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Canción";
  // (un trozo: «de 0m12s a 0m45s», sin dos puntos, que Windows no deja en un nombre)
  const mmss = (x: number) => `${Math.floor(x / 60)}m${String(Math.floor(x % 60)).padStart(2, "0")}s`;
  return `${limpio} (${describirMezcla(ganancias, musicos)}${tramo ? `, de ${mmss(tramo.desde)} a ${mmss(tramo.hasta)}` : ""}).${formato}`;
}

export type ResultadoGuardar = "compartido" | "descargado" | "cancelado";

/** En el móvil abre el menú de compartir (Archivos, WhatsApp…); en el ordenador, descarga. */
export async function guardarArchivo(blob: Blob, nombre: string): Promise<ResultadoGuardar> {
  const archivo = new File([blob], nombre, { type: /\.pdf$/i.test(nombre) ? "application/pdf" : /\.mp3$/i.test(nombre) ? "audio/mpeg" : "audio/wav" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const esMovil = /iPhone|iPad|Android/i.test(navigator.userAgent);
  if (esMovil && nav.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo], title: nombre });
      return "compartido";
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return "cancelado";
      // Si el navegador no deja compartir, se descarga.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "descargado";
}
