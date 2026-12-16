// Tijeras y rango, como en un estudio: partir clips, y quitar, mover o copiar un trozo de tiempo en
// varias filas a la vez. Todo son cambios de fichas: el sonido no se toca (lib/pistas/clips).
//
// - Partir un clip: dos clips del mismo sonido, el de la derecha leyendo justo donde acaba el de la
//   izquierda (suenan seguidos, sin fundido: clips.pegados). En un borde no se parte (nada vacío).
// - Un rango (de `ini` a `fin`, en unas filas): se aíslan sus trozos partiendo lo que cruza sus bordes,
//   y luego se quitan (queda el hueco), se mueven o se copian. «Cerrar el hueco» además corre lo que
//   viene después, exactamente lo que dura el rango, en las filas elegidas.
//
// Tus tomas en un rango: las que caen enteras dentro, enteras (si están en una carpeta, la carpeta
// entera); una toma suelta que cruza un borde se parte en dos tomas del mismo archivo; una carpeta o
// «Lo mejor» que cruza un borde no se puede partir (se dice por qué).

import { desdeDentro, normalizarBucle, sinFundidos } from "./fundidos";
import { grupoDeToma, lecturaDeToma, totalDeToma, vozDe, type ClipPista, type TomaCancion } from "./tipos";

/** Lo más corto que deja la tijera (≈1,5 ms): cortar justo en un borde no crea trozos vacíos */
export const MIN_TROZO = 64;

/** Un trozo de tiempo (fotogramas de la canción) en unas filas: de pistas (índice de PISTAS) y de voces (0 = Voz 1) */
export interface Rango {
  ini: number;
  fin: number;
  pistas: number[];
  voces: number[];
}

/** El clip partido en `en` (fotograma de la canción): los dos, o null si `en` no cae dentro (o en un borde) */
export function partirClip(c: ClipPista, en: number, idDerecha: string): [ClipPista, ClipPista] | null {
  const k = Math.round(en - c.inicio);
  if (k < MIN_TROZO || c.largo - k < MIN_TROZO) return null;
  // (el fundido de entrada se queda en el de la izquierda y el de salida en el de la derecha)
  // (con bucle, la de la derecha sigue en la vuelta en que se cortó, leyendo justo donde iba)
  return [normalizarBucle({ ...sinFundidos(c, "fs"), largo: k }), { ...desdeDentro(sinFundidos(c, "fe"), k), id: idDerecha }];
}

/** Parte en `en` los clips que lo cruzan y cumplen `cual`; devuelve la lista nueva y cuántos se partieron */
export function partirClipsEn(clips: ClipPista[], en: number, cual: (c: ClipPista) => boolean, nuevoId: () => string): { clips: ClipPista[]; partidos: number } {
  let partidos = 0;
  const lista = clips.flatMap((c) => {
    if (!cual(c)) return [c];
    const p = partirClip(c, en, nuevoId());
    if (!p) return [c];
    partidos++;
    return p;
  });
  return { clips: lista, partidos };
}

/**
 * Parte un clip en trozos iguales: el primero dura `largo` (desde su principio) y los demás igual; lo que
 * sobra al final queda como último trozo, más corto.
 */
export function partesIguales(c: ClipPista, largo: number, nuevoId: () => string): ClipPista[] {
  const L = Math.round(largo);
  if (L < MIN_TROZO) return [c];
  const trozos: ClipPista[] = [];
  let resto: ClipPista = c;
  while (resto.largo - L >= MIN_TROZO) {
    const p = partirClip(resto, resto.inicio + L, nuevoId());
    if (!p) break;
    trozos.push(p[0]);
    resto = p[1];
  }
  trozos.push(resto);
  return trozos;
}

/** Los fotogramas (desde su principio) en que hay que cortar una toma para partirla en trozos iguales de `largo` */
export function cortesIguales(frames: number, largo: number): number[] {
  const L = Math.round(largo);
  const cortes: number[] = [];
  if (L < MIN_TROZO) return cortes;
  for (let k = L; frames - k >= MIN_TROZO; k += L) cortes.push(k);
  return cortes;
}

const cruza = (ini: number, fin: number, a: number, b: number) => a < fin && b > ini;

/**
 * Aísla un rango en los clips de sus filas: parte lo que cruza sus bordes. Devuelve la lista nueva y los
 * ids de los clips que quedan dentro.
 */
export function aislarClips(clips: ClipPista[], r: Pick<Rango, "ini" | "fin" | "pistas">, nuevoId: () => string): { clips: ClipPista[]; dentro: Set<string> } {
  const filas = new Set(r.pistas);
  const en = (c: ClipPista) => filas.has(c.pista) && cruza(r.ini, r.fin, c.inicio, c.inicio + c.largo);
  let lista = partirClipsEn(clips, r.ini, en, nuevoId).clips;
  lista = partirClipsEn(lista, r.fin, en, nuevoId).clips;
  const dentro = new Set(
    lista.filter((c) => filas.has(c.pista) && c.inicio >= r.ini - MIN_TROZO && c.inicio + c.largo <= r.fin + MIN_TROZO && cruza(r.ini, r.fin, c.inicio, c.inicio + c.largo)).map((c) => c.id),
  );
  return { clips: lista, dentro };
}

/** Una toma partida en `k` (fotogramas desde su principio): las dos son ventanas de su mismo archivo */
export function partirToma(t: TomaCancion, k: number, idDerecha: string): [TomaCancion, TomaCancion] | null {
  const q = Math.round(k);
  if (q < MIN_TROZO || t.frames - q < MIN_TROZO) return null;
  const lectura = lecturaDeToma(t);
  const total = totalDeToma(t);
  const cortesIzq = (t.cortes ?? []).filter((c) => c < q - MIN_TROZO);
  const cortesDer = (t.cortes ?? []).filter((c) => c > q + MIN_TROZO).map((c) => c - q);
  const { proyecto: _p, grupo: _g, ...resto } = t;
  void [_p, _g];
  return [
    { ...sinFundidos(t, "fs"), frames: q, total, lectura, cortes: cortesIzq.length ? cortesIzq : undefined },
    {
      ...sinFundidos(resto, "fe"),
      id: idDerecha,
      nombre: `${t.nombre} · 2`.slice(0, 40),
      desde: t.desde + q,
      lectura: lectura + q,
      frames: t.frames - q,
      total,
      fuente: t.fuente ?? t.id,
      cortes: cortesDer.length ? cortesDer : undefined,
      movida: undefined,
      creada: t.creada + 1,
    },
  ];
}

/** Las tomas que suenan en un rango, agrupadas como se ven: cada carpeta (o toma suelta) con su principio y su final */
function unidadesDeTomas(tomas: TomaCancion[], voces: Set<number>) {
  const grupos = new Map<string, TomaCancion[]>();
  for (const t of tomas) {
    if (!voces.has(vozDe(t))) continue;
    const g = grupoDeToma(t);
    grupos.set(g, [...(grupos.get(g) ?? []), t]);
  }
  return [...grupos.values()].map((ts) => ({
    ts,
    suelta: ts.length === 1 && !ts[0].trozos,
    ini: Math.min(...ts.filter((t) => !t.aparte).map((t) => t.desde), ...ts.map((t) => t.desde)),
    fin: Math.max(...ts.map((t) => t.desde + t.frames)),
  }));
}

/**
 * Aísla un rango en tus tomas: las sueltas que cruzan un borde se parten. Devuelve la lista nueva, los ids
 * de las que quedan dentro (carpetas enteras incluidas) y, si algo no se puede partir, por qué.
 */
export function aislarTomas(tomas: TomaCancion[], r: Pick<Rango, "ini" | "fin" | "voces">, nuevoId: () => string): { tomas: TomaCancion[]; dentro: Set<string>; motivo: string | null } {
  const voces = new Set(r.voces);
  let lista = tomas;
  for (const borde of [r.ini, r.fin]) {
    lista = lista.flatMap((t) => {
      if (!voces.has(vozDe(t)) || t.aparte || t.trozos || tomas.some((o) => o.id !== t.id && grupoDeToma(o) === grupoDeToma(t))) return [t];
      if (!(t.desde < borde && t.desde + t.frames > borde)) return [t];
      return partirToma(t, borde - t.desde, nuevoId()) ?? [t];
    });
  }
  const dentro = new Set<string>();
  let motivo: string | null = null;
  for (const u of unidadesDeTomas(lista, voces)) {
    if (!cruza(r.ini, r.fin, u.ini, u.fin)) continue;
    if (u.ini >= r.ini - MIN_TROZO && u.fin <= r.fin + MIN_TROZO) u.ts.forEach((t) => dentro.add(t.id));
    else
      motivo ??= `«${u.ts.find((t) => !t.aparte)?.nombre ?? u.ts[0].nombre}» es ${u.ts.length > 1 ? "una carpeta de tomas" : "«Lo mejor»"} y cruza el borde del rango: ajusta el rango para que la coja entera o la deje fuera.`;
  }
  return { tomas: lista, dentro, motivo };
}

/** Corre `d` fotogramas (y, si se pide, a otra voz) una toma, con sus trozos de «Lo mejor» */
export function tomaCorrida(t: TomaCancion, d: number, voz?: number): TomaCancion {
  return {
    ...t,
    desde: Math.max(0, t.desde + d),
    ...(voz !== undefined ? { voz } : {}),
    ...(t.trozos ? { trozos: t.trozos.map((z) => ({ ...z, desde: z.desde + d, hasta: z.hasta + d })) } : {}),
  };
}

/**
 * Quita lo que hay en un rango (en sus filas): queda el hueco o, con `cerrar`, lo que viene después se corre
 * hacia atrás exactamente lo que dura el rango (solo en esas filas). Devuelve el motivo si no se puede.
 */
export function quitarRango(clips: ClipPista[], tomas: TomaCancion[], r: Rango, cerrar: boolean, nuevoId: () => string): { clips: ClipPista[]; tomas: TomaCancion[]; quitados: number } | string {
  const a = aislarClips(clips, r, nuevoId);
  const b = aislarTomas(tomas, r, nuevoId);
  if (b.motivo) return b.motivo;
  const largo = r.fin - r.ini;
  const filas = new Set(r.pistas);
  const voces = new Set(r.voces);
  let cs = a.clips.filter((c) => !a.dentro.has(c.id));
  let ts = b.tomas.filter((t) => !b.dentro.has(t.id));
  if (cerrar) {
    cs = cs.map((c) => (filas.has(c.pista) && c.inicio >= r.fin - MIN_TROZO ? { ...c, inicio: Math.max(0, c.inicio - largo) } : c));
    const correr = new Set(
      unidadesDeTomas(ts, voces)
        .filter((u) => u.ini >= r.fin - MIN_TROZO)
        .flatMap((u) => u.ts.map((t) => t.id)),
    );
    ts = ts.map((t) => (correr.has(t.id) ? tomaCorrida(t, -largo) : t));
  }
  return { clips: cs, tomas: ts, quitados: a.dentro.size + b.dentro.size };
}

/**
 * Mueve (o, con `copia`, copia) lo que hay en un rango `d` fotogramas: aísla sus trozos y los corre. Las
 * copias de tomas son tomas nuevas del mismo archivo, sueltas. Devuelve los ids de lo movido o copiado.
 */
export function moverRango(
  clips: ClipPista[],
  tomas: TomaCancion[],
  r: Rango,
  d: number,
  copia: boolean,
  nuevoId: () => string,
  ahora: number,
): { clips: ClipPista[]; tomas: TomaCancion[]; nuevos: string[] } | string {
  const a = aislarClips(clips, r, nuevoId);
  const b = aislarTomas(tomas, r, nuevoId);
  if (b.motivo) return b.motivo;
  const nuevos: string[] = [];
  let cs: ClipPista[];
  let ts: TomaCancion[];
  if (copia) {
    const copiasC = a.clips.filter((c) => a.dentro.has(c.id)).map((c) => ({ ...c, id: nuevoId(), inicio: Math.max(0, c.inicio + d) }));
    nuevos.push(...copiasC.map((c) => `p:${c.id}`));
    cs = [...a.clips, ...copiasC];
    const copiasT = b.tomas.filter((t) => b.dentro.has(t.id) && !t.aparte && !t.trozos).map((t, k) => copiaDeToma(t, d, nuevoId(), ahora + k));
    nuevos.push(...copiasT.map((t) => `t:${t.id}`));
    ts = [...b.tomas, ...copiasT];
  } else {
    cs = a.clips.map((c) => (a.dentro.has(c.id) ? { ...c, inicio: Math.max(0, c.inicio + d) } : c));
    ts = b.tomas.map((t) => (b.dentro.has(t.id) ? tomaCorrida(t, d) : t));
    nuevos.push(...[...a.dentro].map((id) => `p:${id}`));
  }
  return { clips: cs, tomas: ts, nuevos };
}

/** Una copia de una toma: suelta, del mismo archivo, sin «Lo mejor» ni proyecto, corrida `d` fotogramas */
export function copiaDeToma(t: TomaCancion, d: number, id: string, creada: number, voz?: number): TomaCancion {
  const { proyecto: _p, trozos: _z, grupo: _g, igualado: _i, movida: _m, aparte: _a, ...resto } = t;
  void [_p, _z, _g, _i, _m, _a];
  return {
    ...resto,
    id,
    nombre: `${t.nombre} copia`.slice(0, 40),
    fuente: t.fuente ?? t.id,
    lectura: lecturaDeToma(t),
    total: totalDeToma(t),
    desde: Math.max(0, t.desde + d),
    voz: voz ?? vozDe(t),
    creada,
  };
}

/**
 * ¿Se pueden juntar estos clips en uno sin tocar el sonido? Si son de la misma fila y el mismo sonido, y
 * cada uno sigue al anterior leyendo justo donde toca (sin huecos): el clip junto; si no, null.
 */
export function juntarClips(cs: ClipPista[]): ClipPista | null {
  if (cs.length < 2) return null;
  // (los que tienen bucle no: se unen mezclando, como los de sonidos distintos)
  if (cs.some((c) => c.semilla)) return null;
  // (ni los de ganancia distinta o callados: se unen mezclando, con su ganancia dentro)
  if (cs.some((c) => c.callado || (c.ganancia ?? 0) !== (cs[0].ganancia ?? 0))) return null;
  const o = [...cs].sort((a, b) => a.inicio - b.inicio);
  const desfase = o[0].inicio - o[0].lectura;
  let fin = o[0].inicio + o[0].largo;
  for (const c of o.slice(1)) {
    if (c.pista !== o[0].pista || c.fuente !== o[0].fuente || c.inicio - c.lectura !== desfase || c.inicio > fin) return null;
    fin = Math.max(fin, c.inicio + c.largo);
  }
  // (entra con el fundido del primero y sale con el del que acaba último)
  const ultimo = o.reduce((a, b) => (b.inicio + b.largo >= a.inicio + a.largo ? b : a));
  return { ...sinFundidos(o[0], "fs"), largo: fin - o[0].inicio, ...(ultimo.fs ? { fs: ultimo.fs, cs: ultimo.cs } : {}) };
}
