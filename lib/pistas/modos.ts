// Qué pasa al soltar lo que arrastras (o al pegar, duplicar o recortar) encima de otro trozo de su fila:
//
// - Solapar: nada; los dos se quedan como están y, al sonar, manda el de encima (lib/pistas/fundidos).
// - Sin solapar: el que empieza antes pierde lo que el otro le pisa (se recorta o, si el otro cae dentro, se
//   parte en dos alrededor). Como al sonar, pero de verdad.
// - Fundido cruzado: donde uno acaba pisando el principio del otro, los dos se cruzan con igual potencia en
//   lo que se pisan. Si uno cae entero dentro del otro, se queda como en Solapar.
// - Cerrar hueco: lo que viene detrás se corre (lo hace la vista con correrDesde, en las filas que se elijan).
//
// Las carpetas de tomas y «Lo mejor» no se parten: se quedan como están (al sonar, manda el de encima).

import { MINIMO_CLIP } from "./clips";
import { desdeDentro, normalizarBucle, sinFundidos } from "./fundidos";
import { partirToma, tomaCorrida } from "./rango";
import { grupoDeToma, vozDe, type ClipPista, type TomaCancion } from "./tipos";

export type ModoArrastre = "solapar" | "sin" | "cruzado" | "hueco";

export const MODOS_ARRASTRE: { id: ModoArrastre; nombre: string; ayuda: string }[] = [
  { id: "solapar", nombre: "Solapar", ayuda: "Lo que sueltas se queda encima de lo que pisa: al sonar, manda el de encima. No se recorta nada." },
  { id: "sin", nombre: "Sin solapar", ayuda: "Lo que queda debajo pierde lo pisado: se recorta o se parte alrededor." },
  { id: "cruzado", nombre: "Fundido cruzado", ayuda: "Donde se pisan, los dos se cruzan con un fundido de igual potencia." },
  {
    id: "hueco",
    nombre: "Cerrar hueco",
    ayuda: "Al mover o borrar, lo de detrás se corre para no dejar hueco; al pegar o duplicar, se corre para hacer sitio. La línea de volumen de esas filas se corre con ello.",
  },
];

/** Lo que cuenta de un trozo para ver si pisa a otro: su fila y dónde está (fotogramas de la canción) */
interface Hueco {
  fila: string;
  ini: number;
  fin: number;
}
const deClip = (c: ClipPista): Hueco => ({ fila: `p:${c.pista}`, ini: c.inicio, fin: c.inicio + c.largo });
const deToma = (t: TomaCancion): Hueco => ({ fila: `v:${vozDe(t)}`, ini: t.desde, fin: t.desde + t.frames });

/** ¿Se puede partir o recortar esta toma? (suelta: sin carpeta, sin «Lo mejor» y sonando) */
function tomaSuelta(t: TomaCancion, tomas: TomaCancion[]): boolean {
  return !t.aparte && !t.trozos && !tomas.some((o) => o.id !== t.id && grupoDeToma(o) === grupoDeToma(t));
}

/** El clip sin el tramo [a, b): lo que queda a cada lado (si dura al menos MINIMO_CLIP) */
function clipSinTramo(c: ClipPista, a: number, b: number, nuevoId: () => string): ClipPista[] {
  const fin = c.inicio + c.largo;
  const r: ClipPista[] = [];
  if (a - c.inicio >= MINIMO_CLIP) r.push(normalizarBucle({ ...sinFundidos(c, "fs"), largo: a - c.inicio }));
  if (fin - b >= MINIMO_CLIP) r.push({ ...desdeDentro(sinFundidos(c, "fe"), b - c.inicio), id: r.length ? nuevoId() : c.id });
  return r;
}

/** La toma sin el tramo [a, b): lo que queda a cada lado (la de la derecha, suelta y con id nuevo) */
function tomaSinTramo(t: TomaCancion, a: number, b: number, nuevoId: () => string): TomaCancion[] {
  const fin = t.desde + t.frames;
  let resto: TomaCancion | null = t;
  const r: TomaCancion[] = [];
  if (a - t.desde >= MINIMO_CLIP) {
    const p = partirToma(t, a - t.desde, nuevoId());
    if (p) {
      r.push(p[0]);
      resto = p[1];
    } else resto = null;
  }
  if (resto && fin - b >= MINIMO_CLIP) {
    const p = b > resto.desde ? partirToma(resto, b - resto.desde, nuevoId()) : null;
    // (si lo pisado es tan poco que no se puede partir, se queda como estaba)
    const derecha: TomaCancion = p ? p[1] : resto;
    r.push(r.length || derecha === t ? derecha : { ...derecha, id: t.id });
  }
  return r;
}

/**
 * Resuelve donde lo movido (ids de clips y tomas) pisa a otro trozo de su fila, o donde otro lo pisa a él,
 * según el modo («sin» o «cruzado»; con los demás no cambia nada). Devuelve las listas nuevas y cuántos
 * trozos han cambiado.
 */
export function resolverSolapes(
  clips: ClipPista[],
  tomas: TomaCancion[],
  movidos: Set<string>,
  modo: ModoArrastre,
  nuevoId: () => string,
): { clips: ClipPista[]; tomas: TomaCancion[]; cambiados: number } {
  if (modo !== "sin" && modo !== "cruzado") return { clips, tomas, cambiados: 0 };
  const mov = new Set(movidos);
  let cs = clips;
  let ts = tomas;
  let cambiados = 0;
  // (el de debajo: el que empieza antes; a la par, el que no se ha movido)
  const debajoDe = (x: Hueco, mx: boolean, y: Hueco, my: boolean) => (x.ini < y.ini || (x.ini === y.ini && !mx && my) ? 0 : 1);
  for (let vuelta = 0; vuelta < 200; vuelta++) {
    let hecho = false;
    // Los clips de las pistas
    for (let i = 0; i < cs.length && !hecho; i++)
      for (let j = i + 1; j < cs.length && !hecho; j++) {
        const a = cs[i];
        const b = cs[j];
        if (!mov.has(a.id) && !mov.has(b.id)) continue;
        const ha = deClip(a);
        const hb = deClip(b);
        if (ha.fila !== hb.fila || ha.fin <= hb.ini || hb.fin <= ha.ini) continue;
        const [abajo, arriba] = debajoDe(ha, mov.has(a.id), hb, mov.has(b.id)) === 0 ? [a, b] : [b, a];
        const fa = abajo.inicio + abajo.largo;
        const fb = arriba.inicio + arriba.largo;
        if (modo === "cruzado") {
          // (solo donde uno acaba encima del principio del otro; ya cruzados, no se vuelven a tocar)
          if (fb <= fa || (abajo.fs === fa - arriba.inicio && arriba.fe === fa - arriba.inicio)) continue;
          const ov = fa - arriba.inicio;
          cs = cs.map((c) => (c.id === abajo.id ? { ...c, fs: ov, cs: "potencia" } : c.id === arriba.id ? { ...c, fe: ov, ce: "potencia" } : c));
        } else {
          const quedan = clipSinTramo(abajo, arriba.inicio, fb, nuevoId);
          if (mov.has(abajo.id)) for (const q of quedan) mov.add(q.id);
          cs = cs.flatMap((c) => (c.id === abajo.id ? quedan : [c]));
        }
        cambiados++;
        hecho = true;
      }
    // Las tomas sueltas de cada voz
    for (let i = 0; i < ts.length && !hecho; i++)
      for (let j = i + 1; j < ts.length && !hecho; j++) {
        const a = ts[i];
        const b = ts[j];
        if ((!mov.has(a.id) && !mov.has(b.id)) || a.aparte || b.aparte) continue;
        const ha = deToma(a);
        const hb = deToma(b);
        if (ha.fila !== hb.fila || ha.fin <= hb.ini || hb.fin <= ha.ini) continue;
        const [abajo, arriba] = debajoDe(ha, mov.has(a.id), hb, mov.has(b.id)) === 0 ? [a, b] : [b, a];
        const fa = abajo.desde + abajo.frames;
        const fb = arriba.desde + arriba.frames;
        if (modo === "cruzado") {
          if (fb <= fa || (abajo.fs === fa - arriba.desde && arriba.fe === fa - arriba.desde)) continue;
          const ov = fa - arriba.desde;
          ts = ts.map((t) => (t.id === abajo.id ? { ...t, fs: ov, cs: "potencia" } : t.id === arriba.id ? { ...t, fe: ov, ce: "potencia" } : t));
        } else {
          if (!tomaSuelta(abajo, ts)) continue;
          const quedan = tomaSinTramo(abajo, arriba.desde, fb, nuevoId);
          if (mov.has(abajo.id)) for (const q of quedan) mov.add(q.id);
          ts = ts.flatMap((t) => (t.id === abajo.id ? quedan : [t]));
        }
        cambiados++;
        hecho = true;
      }
    if (!hecho) break;
  }
  return { clips: cs, tomas: ts, cambiados };
}

/** En qué filas se corre lo de detrás: unas filas de pistas y unas voces (null: todas) */
export interface Ambito {
  pistas: Set<number> | null;
  voces: Set<number> | null;
}

/**
 * Corre `d` fotogramas lo que empieza en `desde` o después (en las filas del ámbito, menos lo de `fuera`).
 * Cada carpeta de tomas se corre entera, si su principio cae ahí. Nada antes del principio de la canción.
 */
export function correrDesde(clips: ClipPista[], tomas: TomaCancion[], desde: number, d: number, ambito: Ambito, fuera: Set<string>): { clips: ClipPista[]; tomas: TomaCancion[] } {
  if (!d) return { clips, tomas };
  const cs = clips.map((c) => (!fuera.has(c.id) && c.inicio >= desde && (!ambito.pistas || ambito.pistas.has(c.pista)) ? { ...c, inicio: Math.max(0, c.inicio + d) } : c));
  const principio = new Map<string, number>();
  for (const t of tomas) principio.set(grupoDeToma(t), Math.min(principio.get(grupoDeToma(t)) ?? Infinity, t.desde));
  const ts = tomas.map((t) => (!fuera.has(t.id) && (principio.get(grupoDeToma(t)) ?? t.desde) >= desde && (!ambito.voces || ambito.voces.has(vozDe(t))) ? tomaCorrida(t, d) : t));
  return { clips: cs, tomas: ts };
}

/** Los tramos [ini, fin) juntos donde se tocan o se pisan, de menor a mayor */
export function juntarTramos(tramos: [number, number][]): [number, number][] {
  const o = tramos.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const r: [number, number][] = [];
  for (const [a, b] of o) {
    const u = r[r.length - 1];
    if (u && a <= u[1]) u[1] = Math.max(u[1], b);
    else r.push([a, b]);
  }
  return r;
}

/**
 * Borra y cierra el hueco: quita esos clips y tomas y corre lo de detrás (en el ámbito) lo que ocupaban,
 * tramo a tramo (si dos se pisaban, cuenta una vez lo que ocupan juntos).
 */
export function borrarCerrando(clips: ClipPista[], tomas: TomaCancion[], quitar: Set<string>, ambito: Ambito): { clips: ClipPista[]; tomas: TomaCancion[] } {
  const tramos = juntarTramos([
    ...clips.filter((c) => quitar.has(c.id)).map((c): [number, number] => [c.inicio, c.inicio + c.largo]),
    ...tomas.filter((t) => quitar.has(t.id)).map((t): [number, number] => [t.desde, t.desde + t.frames]),
  ]);
  let r = { clips: clips.filter((c) => !quitar.has(c.id)), tomas: tomas.filter((t) => !quitar.has(t.id)) };
  // (de detrás hacia delante, para que cada tramo se mida donde estaba)
  for (const [a, b] of [...tramos].reverse()) r = correrDesde(r.clips, r.tomas, b, a - b, ambito, new Set());
  return r;
}
