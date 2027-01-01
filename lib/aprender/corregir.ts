// Las lecciones sacadas de una canción del Estudio se pueden corregir: cambiar un acorde, partirlo en dos,
// quitarlo o moverlo de tiempo. Aquí se hace la cuenta; los compases y las secciones se vuelven a montar con
// lo que queda. Nada toca la lección de antes: cada cambio da una nueva (así se puede deshacer).

import { leerAjustesCancion } from "@/lib/pistas/ajustesCancion";
import { PISTAS } from "@/lib/pistas/tipos";
import { leerAcorde } from "./acordes";
import { posturaDe } from "./mastil";
import type { Leccion } from "./leccion";

type Acordes = Leccion["acordes"];
type Secciones = Leccion["secciones"];

/** Compases de cada sección si la canción no tiene sus partes marcadas en el Estudio */
const DE_OCHO = 8;
/** Lo que se deja de margen para decir que algo cae en un compás (s) */
const JUSTO = 0.08;

/** Las horas de los compases. Sin pulso, cada acorde es un compás */
function compasesDe(acordes: Acordes, l: Pick<Leccion, "pulsos" | "compas" | "fin">): number[] {
  if (!l.pulsos?.length) return acordes.map((a) => a.t);
  const h = l.pulsos.filter((_, i) => i % l.compas === 0);
  // (lo que suena antes del primer 1)
  if (acordes[0].t < h[0] - JUSTO) h.unshift(acordes[0].t);
  const primero = h.findLastIndex((t) => t <= acordes[0].t + JUSTO);
  const ultimo = h.findLastIndex((t) => t <= acordes[acordes.length - 1].t + JUSTO);
  // (el último acorde se queda sonando: con tres compases más basta)
  return h.slice(Math.max(0, primero), ultimo + 4).filter((t) => t < l.fin - 0.3);
}

export function montarSecciones(acordes: Acordes, l: Pick<Leccion, "pulsos" | "compas" | "fin" | "marcas">): Secciones {
  const horas = compasesDe(acordes, l);
  const compases = horas.map((h, i) => ({ h, suyos: acordes.flatMap((a, k) => (a.t >= h - JUSTO && (i + 1 === horas.length || a.t < horas[i + 1] - JUSTO) ? [k] : [])) }));
  // Dónde empieza cada sección (en qué compás)
  const cortes = new Map<number, string>();
  for (const m of l.marcas ?? []) {
    let cerca = 0;
    horas.forEach((h, i) => Math.abs(h - m.t) < Math.abs(horas[cerca] - m.t) && (cerca = i));
    if (m.t < l.fin && !cortes.has(cerca)) cortes.set(cerca, m.nombre);
  }
  if (cortes.size) {
    if (!cortes.has(0)) cortes.set(0, "Principio");
  } else {
    for (let i = 0; i < horas.length; i += DE_OCHO) if (!i || horas.length - i > 2) cortes.set(i, "");
  }
  const orden = [...cortes].sort((x, y) => x[0] - y[0]);
  return orden.map(([de, nombre], n) => {
    const a = orden[n + 1]?.[0] ?? horas.length;
    const suyos = compases.slice(de, a);
    return { nombre: nombre || (a - de > 1 ? `Compases ${de + 1} a ${a}` : `Compás ${de + 1}`), t: n ? suyos[0].h : Math.min(suyos[0].h, acordes[0].t), compases: suyos.map((c) => c.suyos), horas: suyos.map((c) => c.h) };
  });
}

/** La lección con otros acordes: sus posturas y sus compases, al día */
export function conAcordes(l: Leccion, acordes: Acordes): Leccion {
  const nombres = [...new Set(acordes.map((a) => a.c))];
  const formas = Object.fromEntries(
    nombres.map((c) => {
      const a = leerAcorde(c);
      return [c, l.formas[c] ?? (a ? posturaDe(a) : "xxxxxx")];
    }),
  );
  return { ...l, acordes, formas, rasgueos: nombres, secciones: montarSecciones(acordes, l) };
}

/** El id de la lección de una canción del Estudio */
export const idDelEstudio = (cancion: string) => `estudio-${cancion}`;

/** Con las partes que la canción tenga marcadas ahora en el Estudio (si ya no está, se quedan las que había) */
export function conMarcasAlDia(l: Leccion): Leccion {
  if (!l.estudio) return l;
  const marcas = leerAjustesCancion(l.estudio, PISTAS.length).marcas.map((m) => ({ t: m.segundo, nombre: m.nombre }));
  return marcas.length && JSON.stringify(marcas) !== JSON.stringify(l.marcas) ? conAcordes({ ...l, marcas }, l.acordes) : l;
}

const finDe = (l: Leccion, k: number) => l.acordes[k + 1]?.t ?? l.fin;

/** Otro acorde en el puesto `k` */
export const cambiar = (l: Leccion, k: number, c: string): Leccion => conAcordes(l, l.acordes.map((a, i) => (i === k ? { ...a, c } : a)));

/** Y en todos los que se llamaban igual */
export const cambiarTodos = (l: Leccion, de: string, a: string): Leccion => conAcordes(l, l.acordes.map((x) => (x.c === de ? { ...x, c: a } : x)));

/** ¿Se puede partir? Hace falta un tiempo del compás dentro (o medio segundo, sin pulso) */
function dondePartir(l: Leccion, k: number): number | null {
  const de = l.acordes[k].t;
  const a = finDe(l, k);
  const dentro = (l.pulsos ?? []).filter((t) => t > de + 0.2 && t < a - 0.2);
  const medio = (de + a) / 2;
  if (!dentro.length) return a - de >= 0.8 ? medio : null;
  // (si hay un principio de compás casi en medio, ahí; si no, el tiempo más cerca de la mitad)
  return dentro.reduce((m, t) => (Math.abs(t - medio) < Math.abs(m - medio) - 0.01 ? t : m));
}
export const sePuedePartir = (l: Leccion, k: number) => dondePartir(l, k) !== null;

/** Parte el acorde `k`: el trozo nuevo lleva el mismo nombre, para cambiarlo. `en`: a esa hora (un compás vacío) */
export function partir(l: Leccion, k: number, en = dondePartir(l, k)): Leccion {
  if (en === null || en <= l.acordes[k].t + 0.05 || en >= finDe(l, k) - 0.05) return l;
  return conAcordes(l, [...l.acordes.slice(0, k + 1), { t: en, c: l.acordes[k].c }, ...l.acordes.slice(k + 1)]);
}

/** Quita el acorde `k`: el de antes sigue sonando en su sitio (o, si es el primero, el siguiente empieza ahí) */
export function quitar(l: Leccion, k: number): Leccion {
  if (l.acordes.length < 2) return l;
  const quedan = l.acordes.filter((_, i) => i !== k);
  if (!k) quedan[0] = { ...quedan[0], t: l.acordes[0].t };
  return conAcordes(l, quedan);
}

/** El tiempo del compás al que se puede mover el cambio, antes (−1) o después (1); null si no hay sitio */
export function aDondeMover(l: Leccion, k: number, paso: -1 | 1): number | null {
  const t = l.acordes[k].t;
  const antes = k ? l.acordes[k - 1].t : -1;
  const despues = finDe(l, k);
  const sitios = l.pulsos?.length ? l.pulsos : Array.from({ length: Math.floor(l.fin * 4) }, (_, i) => i / 4);
  const r = paso > 0 ? sitios.find((x) => x > t + 0.05) : sitios.findLast((x) => x < t - 0.05);
  return r !== undefined && r > antes + 0.1 && r < despues - 0.1 ? r : null;
}
export function mover(l: Leccion, k: number, paso: -1 | 1): Leccion {
  const t = aDondeMover(l, k, paso);
  return t === null ? l : conAcordes(l, l.acordes.map((a, i) => (i === k ? { ...a, t } : a)));
}

/** Los acordes seguidos que se llaman igual pasan a ser uno (al acabar de corregir) */
export function unirIguales(l: Leccion): Leccion {
  const a = l.acordes.filter((x, i) => !i || x.c !== l.acordes[i - 1].c);
  return a.length === l.acordes.length ? l : conAcordes(l, a);
}
