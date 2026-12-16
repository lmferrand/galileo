// Clips, como en un estudio: lo que suena en cada fila es una ventana sobre un sonido que no se toca.
//
// - Las pistas de la canción (la base, o las separadas): cada fila tiene sus clips (`ClipPista`); sin
//   tocar nada, uno por pista, entero, en su fila. Moverlo, recortarlo o copiarlo solo cambia su ficha.
// - Tus tomas: cada toma es ya un clip de su archivo (`fuente`, `lectura`, `frames`, `total`).
//
// Recortar por la izquierda cambia dónde empieza en la canción y dónde lee en su sonido (lo que queda
// sigue clavado en su sitio); por la derecha, dónde acaba. Sacar el borde otra vez recupera lo que había,
// hasta el principio o el final de su sonido. Nada dura menos de MINIMO_CLIP.

import { FRECUENCIA, lecturaDeToma, PISTAS, pistaVacia, totalDeToma, type Cancion, type ClipPista, type TomaCancion } from "./tipos";

/** Cuántos sonidos unidos puede tener una canción (Cancion.fuentesClips) */
export const MAX_FUENTES_UNIDAS = 64;
/** Lo más corto que puede quedar un clip (50 ms) */
export const MINIMO_CLIP = Math.round(FRECUENCIA * 0.05);
/** El fundido corto de cada borde cortado, para que no chasquee (5 ms): el mismo al escuchar y al exportar */
export const BORDE_CLIP = Math.round(FRECUENCIA * 0.005);

/** Los clips de las pistas de una canción: los guardados o, si nunca se tocaron, cada pista entera en su fila */
export function clipsDeCancion(c: Pick<Cancion, "frames" | "vacias" | "clipsPistas">): ClipPista[] {
  if (Array.isArray(c.clipsPistas)) return c.clipsPistas.filter(clipValido);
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

/** ¿Siguen como al abrir la canción (cada pista entera en su fila)? Entonces no hace falta guardarlos */
export function sonDeFabrica(clips: ClipPista[], c: Pick<Cancion, "frames" | "vacias">): boolean {
  const fabrica = clipsDeCancion({ frames: c.frames, vacias: c.vacias });
  return clips.length === fabrica.length && fabrica.every((f) => clips.some((x) => x.pista === f.pista && x.fuente === f.fuente && x.inicio === 0 && x.lectura === 0 && x.largo === f.largo));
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
export function limitarBorde(lado: "izq" | "der", d: number, v: { inicio: number; lectura: number; largo: number; total: number }): number {
  const r = Math.round(d);
  if (lado === "izq") return Math.max(-Math.min(v.lectura, v.inicio), Math.min(v.largo - MINIMO_CLIP, r));
  return Math.max(MINIMO_CLIP - v.largo, Math.min(v.total - v.lectura - v.largo, r));
}

/** El clip con un borde movido `d` fotogramas (ya limitado) */
export function clipRecortado(c: ClipPista, lado: "izq" | "der", d: number, total: number): ClipPista {
  const k = limitarBorde(lado, d, { ...c, total });
  return lado === "izq" ? { ...c, inicio: c.inicio + k, lectura: c.lectura + k, largo: c.largo - k } : { ...c, largo: c.largo + k };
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
export function escondido(v: { lectura: number; largo: number; total: number }): { izq: number; der: number } {
  return { izq: Math.max(0, v.lectura), der: Math.max(0, v.total - v.lectura - v.largo) };
}

/**
 * Qué bordes de cada clip siguen sin corte en otro clip de su fila: el mismo sonido, justo a continuación y
 * leyendo justo donde acaba (un clip partido con la tijera que no se ha movido). Esos bordes no llevan
 * fundido: suenan seguidos, como antes de cortar.
 */
export function pegados(fila: Pick<ClipPista, "fuente" | "inicio" | "lectura" | "largo">[]): { izq: boolean; der: boolean }[] {
  return fila.map((c) => ({
    izq: fila.some((o) => o !== c && o.fuente === c.fuente && o.inicio + o.largo === c.inicio && o.lectura + o.largo === c.lectura),
    der: fila.some((o) => o !== c && o.fuente === c.fuente && o.inicio === c.inicio + c.largo && o.lectura === c.lectura + c.largo),
  }));
}

/** Los clips de cada fila (orden de PISTAS), como los quiere el mezclador: con sus bordes pegados marcados */
export function clipsPorFila(clips: ClipPista[]) {
  return PISTAS.map((_, s) => {
    const fila = clips.filter((c) => c.pista === s);
    const p = pegados(fila);
    return fila.map(({ inicio, lectura, largo, fuente }, i) => ({ inicio, lectura, largo, fuente, pi: p[i].izq, pd: p[i].der }));
  });
}

/**
 * Suma a L y R (desde el fotograma 0 de la canción) los clips de una fila, leyendo cada uno de su pista
 * (`fuentes`, Int16 estéreo intercalado; desde PISTAS.length, los sonidos unidos), por `g`. Los bordes
 * cortados llevan su fundido corto, como al escucharlos (public/mezclador.worklet.js); los pegados a otro
 * clip que sigue su sonido, no.
 */
export function sumarClips(L: Float32Array, R: Float32Array, clips: ClipPista[], fuentes: (Int16Array | null | undefined)[], g: number) {
  const k = g / 32768;
  const n = L.length;
  const p = pegados(clips);
  for (let j = 0; j < clips.length; j++) {
    const c = clips[j];
    const d = fuentes[c.fuente];
    if (!d) continue;
    const total = d.length >> 1;
    const entra = c.lectura > 0 && !p[j].izq;
    const sale = c.lectura + c.largo < total && !p[j].der;
    const hasta = Math.min(c.largo, total - c.lectura, n - c.inicio);
    for (let q = Math.max(0, -c.inicio); q < hasta; q++) {
      let e = 1;
      if (entra && q < BORDE_CLIP) e = (q + 1) / (BORDE_CLIP + 1);
      if (sale && c.largo - q <= BORDE_CLIP) e = Math.min(e, (c.largo - q) / (BORDE_CLIP + 1));
      const a = (c.lectura + q) * 2;
      L[c.inicio + q] += d[a] * k * e;
      R[c.inicio + q] += d[a + 1] * k * e;
    }
  }
}
