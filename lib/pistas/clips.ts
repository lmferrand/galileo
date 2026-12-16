// Clips, como en un estudio: lo que suena en cada fila es una ventana sobre un sonido que no se toca.
//
// - Las pistas de la canción (la base, o las separadas): cada fila tiene sus clips (`ClipPista`); sin
//   tocar nada, uno por pista, entero, en su fila. Moverlo, recortarlo o copiarlo solo cambia su ficha.
// - Tus tomas: cada toma es ya un clip de su archivo (`fuente`, `lectura`, `frames`, `total`).
//
// Recortar por la izquierda cambia dónde empieza en la canción y dónde lee en su sonido (lo que queda
// sigue clavado en su sitio); por la derecha, dónde acaba. Sacar el borde otra vez recupera lo que había,
// hasta el principio o el final de su sonido. Nada dura menos de MINIMO_CLIP.
//
// Un clip con bucle (`semilla`) repite lo que se repite hasta su largo: por la derecha no se acaba nunca, y
// recortarlo por la izquierda sigue en la vuelta que toca (`desfase`). Un clip estirado lee de un sonido
// nuevo (el estirado) y guarda de dónde salió (`estiro`).

import { desdeDentro, encimaDe, leeEn, normalizarBucle, primeroQueLee, semillaDe, siguienteAlFinal, sumarPieza } from "./fundidos";
import { FRECUENCIA, lecturaDeToma, PISTAS, pistaVacia, totalDeToma, type Cancion, type ClipPista, type TomaCancion } from "./tipos";

/** Cuántos sonidos unidos puede tener una canción (Cancion.fuentesClips) */
export const MAX_FUENTES_UNIDAS = 64;
/** Lo más corto que puede quedar un clip (50 ms) */
export const MINIMO_CLIP = Math.round(FRECUENCIA * 0.05);
/** El fundido corto de cada borde cortado, para que no chasquee (5 ms): el mismo al escuchar y al exportar */
export const BORDE_CLIP = Math.round(FRECUENCIA * 0.005);

/** Los clips de las pistas de una canción: los guardados o, si nunca se tocaron, cada pista entera en su fila */
export function clipsDeCancion(c: Pick<Cancion, "frames" | "vacias" | "clipsPistas">): ClipPista[] {
  if (Array.isArray(c.clipsPistas)) return c.clipsPistas.filter(clipValido).map(limpiarClip);
  return PISTAS.flatMap((p, i) => (pistaVacia(c, p.id) ? [] : [{ id: `p${i}`, pista: i, fuente: i, inicio: 0, lectura: 0, largo: Math.max(1, c.frames) }]));
}

function clipValido(x: ClipPista): boolean {
  return (
    !!x &&
    typeof x.id === "string" &&
    [x.pista, x.fuente, x.inicio, x.lectura, x.largo].every((v) => Number.isFinite(v)) &&
    x.pista >= 0 &&
    x.pista < PISTAS.length &&
    x.fuente >= 0 &&
    x.fuente < PISTAS.length + MAX_FUENTES_UNIDAS &&
    x.largo > 0
  );
}

/** Un clip guardado, con su bucle y su estirado en orden (lo que no tenga sentido, fuera) */
/** La ganancia de un trozo: de −60 a +12 dB */
export const GANANCIA_MIN = -60;
export const GANANCIA_MAX = 12;
/** Por cuánto suena un trozo (su ganancia; 0 si está callado) */
export const gananciaDeClip = (c: Pick<ClipPista, "ganancia" | "callado">) => (c.callado ? 0 : Math.pow(10, (c.ganancia ?? 0) / 20));

function limpiarClip(x: ClipPista): ClipPista {
  let c = x;
  if (c.ganancia !== undefined && !(Number.isFinite(c.ganancia) && c.ganancia !== 0)) {
    c = { ...c };
    delete c.ganancia;
  } else if (c.ganancia !== undefined && (c.ganancia < GANANCIA_MIN || c.ganancia > GANANCIA_MAX)) c = { ...c, ganancia: Math.max(GANANCIA_MIN, Math.min(GANANCIA_MAX, c.ganancia)) };
  if (c.nombre !== undefined && !(typeof c.nombre === "string" && c.nombre.trim())) {
    c = { ...c };
    delete c.nombre;
  } else if (c.nombre !== undefined && (c.nombre.length > 40 || c.nombre !== c.nombre.trim())) c = { ...c, nombre: c.nombre.trim().slice(0, 40) };
  if (c.callado !== undefined && c.callado !== true) {
    c = { ...c };
    delete c.callado;
  }
  if (c.semilla !== undefined && !(Number.isFinite(c.semilla) && c.semilla >= MINIMO_CLIP)) {
    c = { ...c };
    delete c.semilla;
    delete c.desfase;
  }
  const e = c.estiro;
  if (e && !([e.fuente, e.lectura, e.largo, e.factor].every((v) => Number.isFinite(v)) && e.largo > 0 && e.factor > 0 && e.fuente >= 0 && e.fuente < PISTAS.length + MAX_FUENTES_UNIDAS)) {
    c = { ...c };
    delete c.estiro;
  }
  return normalizarBucle(c);
}

/** ¿Siguen como al abrir la canción (cada pista entera en su fila)? Entonces no hace falta guardarlos */
export function sonDeFabrica(clips: ClipPista[], c: Pick<Cancion, "frames" | "vacias">): boolean {
  const fabrica = clipsDeCancion({ frames: c.frames, vacias: c.vacias });
  return (
    clips.length === fabrica.length &&
    fabrica.every((f) =>
      clips.some(
        (x) =>
          x.pista === f.pista &&
          x.fuente === f.fuente &&
          x.inicio === 0 &&
          x.lectura === 0 &&
          x.largo === f.largo &&
          !x.fe &&
          !x.fs &&
          !x.semilla &&
          !x.estiro &&
          !x.ganancia &&
          !x.callado &&
          !x.nombre,
      ),
    )
  );
}

/** Hasta dónde llega lo que suena (fotogramas): la canción, o más si un clip o una toma acaba después */
export function largoConClips(frames: number, clips: ClipPista[], tomas: Pick<TomaCancion, "desde" | "frames" | "aparte">[]): number {
  let n = frames;
  for (const c of clips) n = Math.max(n, c.inicio + c.largo);
  for (const t of tomas) if (!t.aparte) n = Math.max(n, t.desde + t.frames);
  return Math.round(n);
}

/** Un id nuevo para un clip */
export const idClip = () => `c${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;

/**
 * Cuánto se puede mover un borde (fotogramas; positivo: hacia la derecha). Por la izquierda: hasta el
 * principio de su sonido (o de la canción) y hasta dejar MINIMO_CLIP. Por la derecha: hasta el final de
 * su sonido y hasta dejar MINIMO_CLIP.
 */
export function limitarBorde(lado: "izq" | "der", d: number, v: { inicio: number; lectura: number; largo: number; total: number; semilla?: number }): number {
  const r = Math.round(d);
  // (con bucle, el sonido no se acaba: por la izquierda, hasta el principio de la canción; por la derecha, sin tope)
  const bucle = !!v.semilla && v.semilla > 0;
  if (lado === "izq") return Math.max(-(bucle ? v.inicio : Math.min(v.lectura, v.inicio)), Math.min(v.largo - MINIMO_CLIP, r));
  return Math.max(MINIMO_CLIP - v.largo, bucle ? Math.min(MAX_BUCLE, r) : Math.min(v.total - v.lectura - v.largo, r));
}

/** Lo más que puede durar un clip con bucle (una hora) */
export const MAX_BUCLE = FRECUENCIA * 3600;

/** El clip con un borde movido `d` fotogramas (ya limitado) */
export function clipRecortado(c: ClipPista, lado: "izq" | "der", d: number, total: number): ClipPista {
  const k = limitarBorde(lado, d, { ...c, total });
  return lado === "izq" ? desdeDentro(c, k) : normalizarBucle({ ...c, largo: c.largo + k });
}

/**
 * El clip con su bucle hasta `largo` fotogramas: si aún no tenía, lo que se ve pasa a ser lo que se repite.
 * Más corto que una vuelta, ya no se repite (es como recortarlo). Devuelve el clip igual si no cambia nada.
 */
export function clipConBucle(c: ClipPista, largo: number): ClipPista {
  const n = Math.max(MINIMO_CLIP, Math.min(MAX_BUCLE, Math.round(largo)));
  const S = semillaDe(c);
  if (S) return normalizarBucle({ ...c, largo: n });
  if (n <= c.largo) return { ...c, largo: n };
  return normalizarBucle({ ...c, semilla: c.largo, largo: n });
}

/** Las vueltas de un clip, cada una su propio clip (lo que se repite queda como clips sueltos, uno tras otro) */
export function vueltasSueltas(c: ClipPista, nuevoId: () => string): ClipPista[] {
  const S = semillaDe(c);
  if (!S) return [c];
  const r: ClipPista[] = [];
  let q = 0;
  while (q < c.largo) {
    const k = leeEn(c, q) - c.lectura;
    const n = Math.min(S - k, c.largo - q);
    const v: ClipPista = { ...c, id: r.length ? nuevoId() : c.id, inicio: c.inicio + q, lectura: c.lectura + k, largo: n };
    delete v.semilla;
    delete v.desfase;
    delete v.fe;
    delete v.ce;
    delete v.fs;
    delete v.cs;
    r.push(v);
    q += n;
  }
  // (los fundidos del clip, en la primera y la última)
  if (c.fe) Object.assign(r[0], { fe: Math.min(c.fe, r[0].largo), ce: c.ce });
  if (c.fs) Object.assign(r[r.length - 1], { fs: Math.min(c.fs, r[r.length - 1].largo), cs: c.cs });
  return r;
}

/** La toma con un borde movido `d` fotogramas (ya limitado): sus cortes se corren con ella */
export function tomaRecortada(t: TomaCancion, lado: "izq" | "der", d: number): TomaCancion {
  const total = totalDeToma(t);
  const lectura = lecturaDeToma(t);
  const k = limitarBorde(lado, d, { inicio: t.desde, lectura, largo: t.frames, total });
  const frames = lado === "izq" ? t.frames - k : t.frames + k;
  const corridos = (t.cortes ?? []).map((c) => (lado === "izq" ? c - k : c)).filter((c) => c >= MINIMO_CLIP && c <= frames - MINIMO_CLIP);
  return {
    ...t,
    ...(lado === "izq" ? { desde: t.desde + k, lectura: lectura + k } : {}),
    frames,
    total,
    cortes: corridos.length ? corridos : undefined,
  };
}

/** Lo que se puede sacar del borde de una toma o un clip: cuánto sonido queda escondido a cada lado (fotogramas) */
export function escondido(v: { lectura: number; largo: number; total: number; semilla?: number }): { izq: number; der: number } {
  if (v.semilla) return { izq: Infinity, der: Infinity };
  return { izq: Math.max(0, v.lectura), der: Math.max(0, v.total - v.lectura - v.largo) };
}

/**
 * Qué bordes de cada clip siguen sin corte en otro clip de su fila: el mismo sonido, justo a continuación y
 * leyendo justo donde acaba (un clip partido con la tijera que no se ha movido). Esos bordes no llevan
 * fundido: suenan seguidos, como antes de cortar.
 */
export function pegados(fila: Pick<ClipPista, "fuente" | "inicio" | "lectura" | "largo" | "semilla" | "desfase">[]): { izq: boolean; der: boolean }[] {
  return fila.map((c) => ({
    izq: fila.some((o) => o !== c && o.fuente === c.fuente && o.inicio + o.largo === c.inicio && siguienteAlFinal(o) === primeroQueLee(c)),
    der: fila.some((o) => o !== c && o.fuente === c.fuente && o.inicio === c.inicio + c.largo && primeroQueLee(o) === siguienteAlFinal(c)),
  }));
}

/** ¿Sigue su sonido después de lo último que lee? (si no, acaba solo: su final no lleva el fundido corto de un borde cortado) */
export function sigueDespues(c: Pick<ClipPista, "inicio" | "lectura" | "largo" | "semilla" | "desfase">, total: number): boolean {
  const S = semillaDe(c);
  const ultimo = S ? c.lectura + (((((c.desfase ?? 0) + c.largo - 1) % S) + S) % S) : c.lectura + c.largo - 1;
  return ultimo + 1 < total;
}

/** Los clips de cada fila (orden de PISTAS), como los quiere el mezclador: con sus bordes pegados marcados */
export function clipsPorFila(clips: ClipPista[]) {
  return PISTAS.map((_, s) => {
    // (los callados no suenan ni tapan lo de debajo: como si no estuvieran)
    const fila = clips.filter((c) => c.pista === s && !c.callado);
    const p = pegados(fila);
    return fila.map(({ inicio, lectura, largo, fuente, fe, fs, ce, cs, semilla, desfase, ganancia }, i) => ({
      inicio,
      lectura,
      largo,
      fuente,
      pi: p[i].izq,
      pd: p[i].der,
      fe,
      fs,
      ce,
      cs,
      semilla,
      desfase,
      g: gananciaDeClip({ ganancia }),
    }));
  });
}

/**
 * Suma a L y R (desde el fotograma 0 de la canción) los clips de una fila, leyendo cada uno de su pista
 * (`fuentes`, Int16 estéreo intercalado; desde PISTAS.length, los sonidos unidos), por `g`. Los bordes
 * cortados llevan su fundido corto, como al escucharlos (public/mezclador.worklet.js); los pegados a otro
 * clip que sigue su sonido, no.
 */
export function sumarClips(
  L: Float32Array,
  R: Float32Array,
  todos: ClipPista[],
  fuentes: (Int16Array | null | undefined)[],
  g: number,
  juntos = false,
  /** La automatización de volumen de la fila (lib/pistas/automatizacion), si tiene */
  auto: { en(p: number): number } | null = null,
) {
  // (los callados no suenan ni tapan lo de debajo)
  const clips = todos.filter((c) => !c.callado);
  const p = pegados(clips);
  // (con sus fundidos; donde se pisan, suena el de encima: lib/pistas/fundidos)
  const encima = encimaDe(clips, juntos);
  clips.forEach((c, j) => {
    const d = fuentes[c.fuente];
    if (!d) return;
    const total = d.length >> 1;
    const pieza = { ...c, datos: d, entra: primeroQueLee(c) > 0 && !p[j].izq, sale: sigueDespues(c, total) && !p[j].der };
    const gc = g * gananciaDeClip(c);
    sumarPieza(
      L,
      R,
      pieza,
      encima[j].map((k) => clips[k]),
      gc,
      gc,
      BORDE_CLIP,
      0,
      auto,
    );
  });
}
