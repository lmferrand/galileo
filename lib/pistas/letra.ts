// La letra de la canción: sus líneas en orden y, de cada una, el segundo en que empieza (null: aún
// sin marcar). La escribe uno (components/EditorLetra), se marca cada línea mientras suena, y avanza
// sola con la canción en la Mesa (components/LetraKaraoke) y en la vista de pistas (su fila «Letra»).
// En un proyecto va en la edición compartida (lib/proyectos/edicionPiezas, pieza «letra»).

export interface LineaLetra {
  texto: string;
  /** Segundo de la canción en que empieza; null: sin marcar */
  segundo: number | null;
}

export const MAX_LINEAS = 300;
export const MAX_TEXTO = 140;

const redondo = (s: number) => Math.round(s * 100) / 100;

/** Las líneas válidas de algo guardado o llegado de fuera */
export function limpiarLetra(x: unknown): LineaLetra[] {
  if (!Array.isArray(x)) return [];
  const fuera: LineaLetra[] = [];
  for (const y of x) {
    if (fuera.length >= MAX_LINEAS) break;
    if (!y || typeof y !== "object") continue;
    const o = y as Record<string, unknown>;
    if (typeof o.texto !== "string") continue;
    const texto = o.texto.replace(/\s+/g, " ").trim().slice(0, MAX_TEXTO);
    if (!texto) continue;
    const s = typeof o.segundo === "number" && Number.isFinite(o.segundo) && o.segundo >= 0 && o.segundo < 6 * 3600 ? redondo(o.segundo) : null;
    fuera.push({ texto, segundo: s });
  }
  return fuera;
}

/** El texto para escribirlo (una línea por renglón) */
export const letraATexto = (l: LineaLetra[]) => l.map((x) => x.texto).join("\n");

/**
 * Las líneas de un texto nuevo. Las que siguen igual que antes conservan su momento: primero la del
 * mismo sitio y, si no, la primera igual que quede libre (por si se ha añadido o quitado alguna).
 */
export function textoALetra(texto: string, antes: LineaLetra[]): LineaLetra[] {
  const lineas = texto
    .split(/\r?\n/)
    .map((t) => t.replace(/\s+/g, " ").trim().slice(0, MAX_TEXTO))
    .filter(Boolean)
    .slice(0, MAX_LINEAS);
  const usadas = new Set<number>();
  const previa = lineas.map((t, i) => (antes[i]?.texto === t ? i : -1));
  previa.forEach((j) => j >= 0 && usadas.add(j));
  return lineas.map((t, i) => {
    let j = previa[i];
    if (j < 0) {
      j = antes.findIndex((x, k) => !usadas.has(k) && x.texto === t);
      if (j >= 0) usadas.add(j);
    }
    return { texto: t, segundo: j >= 0 ? antes[j].segundo : null };
  });
}

/** ¿Tiene alguna línea marcada? (si no, no hay nada que enseñar al tocar) */
export const conMomentos = (l: LineaLetra[]) => l.some((x) => x.segundo !== null);

/**
 * La línea que suena en el segundo `s`: la marcada que empezó la última (−1: aún no ha empezado
 * ninguna). Si dos empiezan a la vez, la que va después en la letra.
 */
export function lineaEn(l: LineaLetra[], s: number): number {
  let mejor = -1;
  let desde = -Infinity;
  for (let i = 0; i < l.length; i++) {
    const x = l[i].segundo;
    if (x !== null && x <= s + 0.02 && x >= desde) {
      mejor = i;
      desde = x;
    }
  }
  return mejor;
}

/** La línea que viene después de la `i` (−1: la primera marcada; null: ninguna) */
export function siguienteDe(l: LineaLetra[], i: number): number | null {
  if (i < 0) {
    const desde = l.reduce<number | null>((m, x, k) => (x.segundo !== null && (m === null || x.segundo < l[m].segundo!) ? k : m), null);
    return desde;
  }
  return i + 1 < l.length ? i + 1 : null;
}

/** Hasta dónde llega la línea `i` (para su trozo en la vista): donde empieza la siguiente marcada, o 4 s */
export function finDe(l: LineaLetra[], i: number, duracion: number): number {
  const s = l[i].segundo ?? 0;
  let fin = Infinity;
  for (const x of l) if (x.segundo !== null && x.segundo > s + 0.01 && x.segundo < fin) fin = x.segundo;
  return Math.min(fin === Infinity ? s + 4 : fin, Math.max(s + 0.5, duracion));
}
