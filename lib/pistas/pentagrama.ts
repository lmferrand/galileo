// De las notas escritas (lib/pistas/partitura) al pentagrama: cada nota con su nombre según la armadura
// (Fa♯ o Sol♭), partida en figuras que se leen bien (ligadas si cruzan el compás o la mitad del compás),
// los silencios de los huecos, las alteraciones que hacen falta en cada compás, las corcheas y
// semicorcheas unidas por tiempos y el sitio de cada cosa. Y la tablatura: en qué cuerda y en qué traste.
//
// Las medidas van en «espacios» (lo que hay entre dos líneas del pentagrama): el dibujo las multiplica por
// los píxeles que toquen, así al acercar crece todo. El «paso» de una nota es su línea o espacio contando
// desde la línea de abajo (0), de uno en uno (8: la línea de arriba).

import type { Notacion } from "@/lib/notas";
import type { Tonalidad } from "./afinarVoz";
import { conBemoles, DIVISIONES, REGISTROS, type InstrumentoPartitura, type NotaEscrita } from "./partitura";

// ——— Los nombres de las notas y la armadura ———

/** Semitonos de Do, Re, Mi, Fa, Sol, La y Si sin alterar */
const NATURALES = [0, 2, 4, 5, 7, 9, 11];
const LETRAS: Record<Notacion, string[]> = {
  latina: ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si"],
  letras: ["C", "D", "E", "F", "G", "A", "B"],
};
const SIGNO: Record<number, string> = { [-2]: "♭♭", [-1]: "♭", 0: "", 1: "♯", 2: "♯♯" };
/** El orden en que entran los sostenidos y los bemoles de la armadura (letras) */
const ORDEN_SOSTENIDOS = [3, 0, 4, 1, 5, 2, 6];
const ORDEN_BEMOLES = [6, 2, 5, 1, 4, 0, 3];
/** Su sitio en la clave de sol (pasos); en la de fa, dos más abajo */
const PASOS_SOSTENIDOS = [8, 5, 9, 6, 3, 7, 4];
const PASOS_BEMOLES = [4, 7, 3, 6, 2, 5, 1];

const mod = (x: number, n: number) => ((x % n) + n) % n;

/** Cuántos sostenidos (positivo) o bemoles (negativo) lleva la armadura */
export function armadura(t: Tonalidad): number {
  if (t.modo === "cromatica") return 0;
  const mayor = mod(t.modo === "menor" ? t.tonica + 3 : t.tonica, 12);
  // Quintas desde Do: 0 a 6 con sostenidos; con bemoles, de −1 a −6
  const sostenidos = mod(mayor * 7, 12);
  return sostenidos > 6 || (sostenidos >= 5 && conBemoles(t)) ? sostenidos - 12 : sostenidos;
}

/** La alteración de cada letra (Do…Si) en la armadura */
function alteraciones(f: number): number[] {
  const alt = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < Math.abs(f); i++) alt[(f > 0 ? ORDEN_SOSTENIDOS : ORDEN_BEMOLES)[i]] = Math.sign(f);
  return alt;
}

/** Los signos de la armadura, con su sitio en la clave */
export function signosArmadura(t: Tonalidad, clave: "sol" | "fa"): { paso: number; alt: 1 | -1 }[] {
  const f = armadura(t);
  const pasos = f > 0 ? PASOS_SOSTENIDOS : PASOS_BEMOLES;
  return pasos.slice(0, Math.abs(f)).map((p) => ({ paso: p - (clave === "fa" ? 2 : 0), alt: f > 0 ? 1 : -1 }));
}

/** Una nota con su letra (0 = Do … 6 = Si), su octava y su alteración */
export interface NotaConNombre {
  letra: number;
  octava: number;
  alt: number;
}

/** Cómo se escribe una altura en una tonalidad: las de la escala, con la armadura; las demás, con su alteración */
export function deletrear(midi: number, t: Tonalidad): NotaConNombre {
  const f = armadura(t);
  const deArmadura = alteraciones(f);
  const pc = mod(midi, 12);
  let letra = NATURALES.findIndex((n, l) => mod(n + deArmadura[l], 12) === pc);
  let alt = letra >= 0 ? deArmadura[letra] : 0;
  if (letra < 0 && t.modo === "menor" && pc === mod(t.tonica + 11, 12)) {
    // La sensible de un tono menor (el Do♯ de Re menor): la letra de antes de la tónica, subida
    const tonica = NATURALES.findIndex((n, l) => mod(n + deArmadura[l], 12) === mod(t.tonica, 12));
    letra = mod(tonica - 1, 7);
    alt = mod(pc - NATURALES[letra] + 6, 12) - 6;
  } else if (letra < 0) {
    letra = NATURALES.indexOf(pc);
    if (letra < 0) {
      alt = f >= 0 ? 1 : -1;
      letra = NATURALES.indexOf(mod(pc - alt, 12));
    }
  }
  return { letra, octava: Math.floor((midi - alt) / 12) - 1, alt };
}

/** «Fa♯2» */
export const nombreDe = (midi: number, t: Tonalidad, notacion: Notacion) => {
  const n = deletrear(midi, t);
  return `${LETRAS[notacion][n.letra]}${SIGNO[n.alt] ?? ""}${n.octava}`;
};

/** La línea de abajo de cada clave (Mi4 en la de sol, Sol2 en la de fa), contando letras desde Do0 */
const LINEA_BAJA = { sol: 4 * 7 + 2, fa: 2 * 7 + 4 };

/** La altura escrita (la guitarra y el bajo se escriben una octava más arriba de como suenan) */
const escrita = (midi: number, i: InstrumentoPartitura) => midi + (REGISTROS[i].octavaArriba ? 12 : 0);

/** El paso (línea o espacio) de una nota en su pentagrama */
export function pasoDe(midi: number, i: InstrumentoPartitura, t: Tonalidad): number {
  const n = deletrear(escrita(midi, i), t);
  return n.octava * 7 + n.letra - LINEA_BAJA[REGISTROS[i].clave];
}

/** La nota (como suena) que hay en un paso, con la alteración de la armadura */
export function midiDePaso(paso: number, i: InstrumentoPartitura, t: Tonalidad): number {
  const d = paso + LINEA_BAJA[REGISTROS[i].clave];
  const letra = mod(d, 7);
  const oct = Math.floor(d / 7);
  return (oct + 1) * 12 + NATURALES[letra] + alteraciones(armadura(t))[letra] - (REGISTROS[i].octavaArriba ? 12 : 0);
}

// ——— Cambiar las notas ———

/**
 * Deja las notas sin pisarse (una cada vez) y en orden. Manda la nota `pref` (la que se acaba de tocar): las
 * que empiezan antes acaban donde empieza ella; las que empiezan dentro de ella pierden ese trozo, y si no
 * queda nada, se van. Devuelve también dónde queda ella.
 */
export function ordenar(notas: NotaEscrita[], pref: number | null = null): { notas: NotaEscrita[]; pref: number | null } {
  const la = pref !== null ? { ...notas[pref] } : null;
  const otras: NotaEscrita[] = [];
  notas.forEach((n, i) => {
    if (i === pref) return;
    const x = { ...n };
    if (la) {
      if (x.q < la.q) x.d = Math.min(x.d, la.q - x.q);
      else if (x.q < la.q + la.d) {
        const fin = x.q + x.d;
        x.q = la.q + la.d;
        x.d = fin - x.q;
      }
    }
    if (x.d > 0) otras.push(x);
  });
  otras.sort((a, b) => a.q - b.q);
  const limpias: NotaEscrita[] = [];
  for (const x of otras) {
    const prev = limpias[limpias.length - 1];
    if (prev && prev.q === x.q) continue;
    if (prev && prev.q + prev.d > x.q) prev.d = x.q - prev.q;
    limpias.push(x);
  }
  if (!la) return { notas: limpias, pref: null };
  const donde = limpias.findIndex((x) => x.q > la.q);
  const i = donde < 0 ? limpias.length : donde;
  limpias.splice(i, 0, la);
  return { notas: limpias, pref: i };
}

// ——— Las figuras de cada compás ———

/** Un trozo escrito: una figura (redonda 16, blanca 8, negra 4, corchea 2, semicorchea 1) de una nota o un silencio */
export interface Evento {
  /** Qué nota de la lista (−1: silencio) */
  nota: number;
  /** La semicorchea en que empieza y las que dura */
  q: number;
  d: number;
  fig: 1 | 2 | 4 | 8 | 16;
  puntillo: boolean;
  /** Se une con una ligadura al trozo siguiente de la misma nota */
  ligada: boolean;
  /** Viene unida del trozo anterior */
  viene: boolean;
  paso: number;
  /** La alteración que hay que escribir (null: ninguna) */
  alt: number | null;
  /** Silencio de todo el compás (va en el centro) */
  entero: boolean;
  /** Dónde va (espacios; lo pone maquetar) */
  x: number;
}

export interface CompasEscrito {
  /** Su número (1 = el del primer «1» de la canción) */
  c: number;
  q: number;
  eventos: Evento[];
  /** Las figuras que van unidas por una barra (índices de eventos) */
  grupos: number[][];
  x: number;
  ancho: number;
}

/** Si una figura de `v` semicorcheas puede empezar en la semicorchea `pos` de un compás de `L` */
function cabe(v: number, pos: number, L: number, silencio: boolean): boolean {
  const cruzaMitad = L === 16 && pos < 8 && pos + v > 8;
  switch (v) {
    case 16:
      return pos === 0 && L === 16;
    case 12:
      return !silencio && (pos === 0 || (L === 16 && pos === 4));
    case 8:
      return pos % 8 === 0 || (!silencio && pos % 4 === 0);
    case 6:
      return !silencio && pos % 2 === 0 && !cruzaMitad;
    case 4:
      return pos % 4 === 0 || (!silencio && pos % 2 === 0 && !cruzaMitad);
    case 3:
      return !silencio && pos % 4 <= 1;
    case 2:
      return pos % 2 === 0 || (!silencio && pos % 4 === 1);
    default:
      return true;
  }
}
const FIGURAS: { v: number; fig: Evento["fig"]; puntillo: boolean }[] = [
  { v: 16, fig: 16, puntillo: false },
  { v: 12, fig: 8, puntillo: true },
  { v: 8, fig: 8, puntillo: false },
  { v: 6, fig: 4, puntillo: true },
  { v: 4, fig: 4, puntillo: false },
  { v: 3, fig: 2, puntillo: true },
  { v: 2, fig: 2, puntillo: false },
  { v: 1, fig: 1, puntillo: false },
];
function partir(pos: number, d: number, L: number, silencio: boolean) {
  const trozos: (typeof FIGURAS)[number][] = [];
  while (d > 0) {
    const f = FIGURAS.find((x) => x.v <= d && cabe(x.v, pos, L, silencio)) as (typeof FIGURAS)[number];
    trozos.push(f);
    pos += f.v;
    d -= f.v;
  }
  return trozos;
}

export interface Maqueta {
  compases: CompasEscrito[];
  /** Lo que ocupa todo (espacios) */
  ancho: number;
  /** Cada principio de nota o silencio, con su x (para la línea y para añadir notas) */
  mapa: { q: number; x: number }[];
  /** Los pasos de la nota más alta y de la más baja */
  alto: number;
  bajo: number;
}

/** Lo que ocupa cada figura (espacios) */
const anchoFigura = (d: number) => 1.9 + 1.5 * Math.log2(Math.max(1, d));
/** Sitio antes de la primera nota del compás, de una alteración y de un corchete suelto */
const MARGEN = 1.5;
const ALTERACION = 1.15;
const CORCHETE = 0.8;

/** Todo el pentagrama: los compases desde el de la primera nota hasta el de la última, con su sitio */
export function maquetar(notas: NotaEscrita[], compas: number, uno: number, instrumento: InstrumentoPartitura, t: Tonalidad): Maqueta {
  const L = compas * DIVISIONES;
  const q0 = uno * DIVISIONES;
  const deArmadura = alteraciones(armadura(t));
  const compases: CompasEscrito[] = [];
  const mapa: Maqueta["mapa"] = [];
  let alto = 8;
  let bajo = 0;
  if (!notas.length) return { compases, ancho: 0, mapa, alto, bajo };
  const nombres = notas.map((n) => deletrear(escrita(n.midi, instrumento), t));
  const pasos = nombres.map((n) => n.octava * 7 + n.letra - LINEA_BAJA[REGISTROS[instrumento].clave]);
  const primero = Math.floor((notas[0].q - q0) / L);
  const ultima = notas[notas.length - 1];
  const final = Math.floor((ultima.q + ultima.d - 1 - q0) / L);
  let i = 0;
  let x = 0;
  for (let k = primero; k <= final; k++) {
    const qc = q0 + k * L;
    const fin = qc + L;
    const eventos: Evento[] = [];
    const poner = (nota: number, q: number, d: number, viene: boolean, sigue: boolean) => {
      const trozos = partir(q - qc, d, L, nota < 0);
      let a = q;
      trozos.forEach((f, j) => {
        eventos.push({
          nota,
          q: a,
          d: f.v,
          fig: f.fig,
          puntillo: f.puntillo,
          ligada: nota >= 0 && (j < trozos.length - 1 || sigue),
          viene: nota >= 0 && (j > 0 || viene),
          paso: nota >= 0 ? pasos[nota] : 4,
          alt: null,
          entero: false,
          x: 0,
        });
        a += f.v;
      });
    };
    let q = qc;
    // (las que llegan de antes o empiezan aquí)
    while (i < notas.length && notas[i].q + notas[i].d <= qc) i++;
    for (let j = i; j < notas.length && notas[j].q < fin; j++) {
      const n = notas[j];
      const a = Math.max(qc, n.q);
      const b = Math.min(fin, n.q + n.d);
      if (b <= a) continue;
      if (a > q) poner(-1, q, a - q, false, false);
      poner(j, a, b - a, n.q < qc, n.q + n.d > fin);
      q = b;
    }
    if (!eventos.length) eventos.push({ nota: -1, q: qc, d: L, fig: 16, puntillo: false, ligada: false, viene: false, paso: 4, alt: null, entero: true, x: 0 });
    else if (q < fin) poner(-1, q, fin - q, false, false);

    // Las alteraciones: valen hasta el final del compás
    const estado = new Map<number, number>();
    for (const e of eventos) {
      if (e.nota < 0) continue;
      alto = Math.max(alto, e.paso);
      bajo = Math.min(bajo, e.paso);
      const n = nombres[e.nota];
      const d = n.octava * 7 + n.letra;
      const ahora = estado.get(d) ?? deArmadura[n.letra];
      if (n.alt !== ahora && !e.viene) {
        e.alt = n.alt;
        estado.set(d, n.alt);
      }
    }

    // Corcheas y semicorcheas seguidas del mismo tiempo, unidas
    const grupos: number[][] = [];
    let g: number[] = [];
    eventos.forEach((e, j) => {
      const prev = g.length ? eventos[g[g.length - 1]] : null;
      const junto = prev && Math.floor((prev.q - qc) / DIVISIONES) === Math.floor((e.q - qc) / DIVISIONES);
      if (e.nota < 0 || e.fig > 2 || !junto) {
        if (g.length > 1) grupos.push(g);
        g = [];
      }
      if (e.nota >= 0 && e.fig <= 2) g.push(j);
    });
    if (g.length > 1) grupos.push(g);

    // El sitio de cada cosa
    let dentro = MARGEN;
    const unidas = new Set(grupos.flat());
    eventos.forEach((e, j) => {
      if (e.alt !== null) dentro += ALTERACION;
      e.x = x + dentro;
      mapa.push({ q: e.q, x: e.x });
      dentro += anchoFigura(e.d) + (e.puntillo ? 0.4 : 0) + (e.nota >= 0 && e.fig <= 2 && !unidas.has(j) ? CORCHETE : 0);
    });
    const ancho = Math.max(dentro, 7);
    if (eventos[0].entero) eventos[0].x = x + ancho / 2;
    compases.push({ c: k + 1, q: qc, eventos, grupos, x, ancho });
    x += ancho;
  }
  mapa.push({ q: q0 + (final + 1) * L, x });
  return { compases, ancho: x, mapa, alto, bajo };
}

/** La x de una semicorchea (con decimales), entre las notas de al lado */
export function xDeQ(m: Maqueta, q: number): number {
  return interpolar(m.mapa, "q", "x", q);
}
/** La semicorchea que hay en una x */
export function qDeX(m: Maqueta, x: number): number {
  return interpolar(m.mapa, "x", "q", x);
}
function interpolar(mapa: Maqueta["mapa"], de: "q" | "x", a: "q" | "x", v: number): number {
  if (!mapa.length) return 0;
  if (mapa.length === 1 || v <= mapa[0][de]) return mapa[0][a] + (v - mapa[0][de]) * (a === "x" ? 2 : 0.5);
  let i = 0;
  let j = mapa.length - 1;
  if (v >= mapa[j][de]) return mapa[j][a];
  while (j - i > 1) {
    const k = (i + j) >> 1;
    if (mapa[k][de] <= v) i = k;
    else j = k;
  }
  const p = mapa[i];
  const s = mapa[i + 1];
  return p[a] + ((v - p[de]) / Math.max(1e-6, s[de] - p[de])) * (s[a] - p[a]);
}

// ——— La tablatura ———

/** Las cuerdas al aire, de la más aguda (arriba) a la más grave */
export const AFINACION: Partial<Record<InstrumentoPartitura, number[]>> = {
  guitarra: [64, 59, 55, 50, 45, 40],
  bajo: [43, 38, 33, 28],
};
const TRASTES = 22;

/** En qué cuerda y en qué traste se toca cada nota, moviendo la mano lo menos posible (null: no se puede tocar) */
export function trastes(midis: number[], cuerdas: number[]): ({ cuerda: number; traste: number } | null)[] {
  // (la mano: el traste en que está; las cuerdas al aire no la mueven)
  let mano = 2;
  return midis.map((m) => {
    let mejor: { cuerda: number; traste: number } | null = null;
    let coste = Infinity;
    cuerdas.forEach((c, cuerda) => {
      const traste = m - c;
      if (traste < 0 || traste > TRASTES) return;
      const v = (traste === 0 ? 0.5 : Math.max(0, Math.abs(traste - mano) - 2)) + traste * 0.12;
      if (v < coste) {
        coste = v;
        mejor = { cuerda, traste };
      }
    });
    const r = mejor as { cuerda: number; traste: number } | null;
    if (r && r.traste > 0) mano = r.traste > mano + 2 ? r.traste - 2 : r.traste < mano - 2 ? r.traste + 2 : mano;
    return r;
  });
}
