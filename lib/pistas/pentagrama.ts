// De las notas escritas (lib/pistas/partitura) al pentagrama: cada nota con su nombre según la armadura
// (Fa♯ o Sol♭), partida en figuras que se leen bien (ligadas si cruzan el compás o la mitad del compás),
// los silencios de los huecos, las alteraciones que hacen falta en cada compás, las corcheas y
// semicorcheas unidas por tiempos, los tresillos con su 3 y el sitio de cada cosa. Y la tablatura: en qué cuerda y en qué traste.
// El piano va en dos pentagramas, uno para cada mano: cada una con sus figuras, y a la misma altura lo que
// suena a la vez.
//
// Las medidas van en «espacios» (lo que hay entre dos líneas del pentagrama): el dibujo las multiplica por
// los píxeles que toquen, así al acercar crece todo. El «paso» de una nota es su línea o espacio contando
// desde la línea de abajo (0), de uno en uno (8: la línea de arriba).

import type { Notacion } from "@/lib/notas";
import type { Tonalidad } from "./afinarVoz";
import { conBemoles, REGISTROS, type InstrumentoPartitura, type NotaEscrita } from "./partitura";
import { DIVISIONES, ponerDeAcuerdo, SEMI, TERCIO, tiempoDe, tiemposEnTres } from "./rejilla";
import { conCruz, golpeDePaso, pasoGolpe } from "./bateria";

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

/** La clave de un pentagrama (el de la mano izquierda del piano, en fa) */
export const claveDe = (i: InstrumentoPartitura, izq = false): "sol" | "fa" => (izq && REGISTROS[i].dosManos ? "fa" : REGISTROS[i].clave);

/** Si una nota va en el pentagrama de abajo */
const abajo = (n: NotaEscrita, i: InstrumentoPartitura) => REGISTROS[i].dosManos && !!n.izq;

/** El paso (línea o espacio) de una nota en su pentagrama */
export function pasoDe(midi: number, i: InstrumentoPartitura, t: Tonalidad, izq = false): number {
  if (i === "bateria") return pasoGolpe(midi);
  const n = deletrear(escrita(midi, i), t);
  return n.octava * 7 + n.letra - LINEA_BAJA[claveDe(i, izq)];
}

/** La nota (como suena) que hay en un paso, con la alteración de la armadura */
export function midiDePaso(paso: number, i: InstrumentoPartitura, t: Tonalidad, izq = false): number {
  if (i === "bateria") return golpeDePaso(paso);
  const d = paso + LINEA_BAJA[claveDe(i, izq)];
  const letra = mod(d, 7);
  const oct = Math.floor(d / 7);
  return (oct + 1) * 12 + NATURALES[letra] + alteraciones(armadura(t))[letra] - (REGISTROS[i].octavaArriba ? 12 : 0);
}

// ——— Cambiar las notas ———

/** Las notas de un acorde: las que empiezan con esa y son de la misma mano (ella incluida) */
export const acordeDe = (notas: NotaEscrita[], i: number): number[] => notas.flatMap((n, k) => (n.q === notas[i].q && !n.izq === !notas[i].izq ? [k] : []));

/** La parte en que se calla la última nota (en el piano, la última en empezar no siempre es la última en acabar) */
export const finDe = (notas: NotaEscrita[]): number => notas.reduce((m, n) => Math.max(m, n.q + n.d), -Infinity);

/**
 * Deja las notas sin pisarse y en orden. Manda la nota `pref` (la que se acaba de tocar) con las de su acorde
 * (`suyas`), que empiezan y duran lo que ella: las que empiezan antes acaban donde empiezan ellas; las que
 * empiezan dentro pierden ese trozo, y si no queda nada, se van. Cada mano del piano va por su lado: una no corta
 * a la otra. Devuelve también dónde queda `pref`.
 */
export function ordenar(notas: NotaEscrita[], pref: number | null = null, suyas: number[] = []): { notas: NotaEscrita[]; pref: number | null } {
  // (en un tiempo de tresillo, todas a los tercios; en los demás, a las semicorcheas)
  notas = ponerDeAcuerdo(notas);
  const la = pref !== null ? { ...notas[pref] } : null;
  const otras: NotaEscrita[] = [];
  const acorde: NotaEscrita[] = la ? [la] : [];
  notas.forEach((n, i) => {
    if (i === pref) return;
    if (la && suyas.includes(i)) {
      if (!acorde.some((x) => x.midi === n.midi)) acorde.push({ ...n, q: la.q, d: la.d });
      return;
    }
    const x = { ...n };
    if (la && !x.izq === !la.izq) {
      if (x.q < la.q) x.d = Math.min(x.d, la.q - x.q);
      else if (x.q < la.q + la.d) {
        const fin = x.q + x.d;
        x.q = la.q + la.d;
        x.d = fin - x.q;
      }
    }
    if (x.d > 0) otras.push(x);
  });
  // (a la vez: primero la mano izquierda y, de cada una, de grave a aguda)
  const limpias = [...otras, ...acorde].sort((a, b) => a.q - b.q || Number(!!b.izq) - Number(!!a.izq) || a.midi - b.midi);
  // (cada acorde acaba, como tarde, donde empieza el siguiente de su mano)
  for (const izq of [false, true]) {
    let este = Infinity;
    let sig = Infinity;
    for (let i = limpias.length - 1; i >= 0; i--) {
      const x = limpias[i];
      if (!!x.izq !== izq) continue;
      if (x.q < este) {
        sig = este;
        este = x.q;
      }
      x.d = Math.min(x.d, sig - x.q);
    }
  }
  const igual = (a: NotaEscrita, b: NotaEscrita) => a.q === b.q && a.midi === b.midi && !a.izq === !b.izq;
  const sinRepetir = limpias.filter((x, i) => !(i && igual(limpias[i - 1], x)));
  return { notas: sinRepetir, pref: la ? sinRepetir.findIndex((x) => igual(x, la)) : null };
}

// ——— Las figuras de cada compás ———

/** La cabeza de una nota (en un acorde hay varias en la misma plica) */
export interface Cabeza {
  /** Qué nota de la lista */
  nota: number;
  paso: number;
  /** La alteración que hay que escribir (null: ninguna) y en qué columna (0: pegada a las cabezas) */
  alt: number | null;
  columna: number;
  /** Va al otro lado de la plica: tiene otra pegada (a una línea o un espacio de ella) */
  aparte: boolean;
  /** Cabeza de x (los platos y el charles de la batería) */
  cruz?: boolean;
}

/** Un trozo escrito: una figura (redonda 16, blanca 8, negra 4, corchea 2, semicorchea 1) de una nota, de un acorde o un silencio */
export interface Evento {
  /** De la más grave a la más aguda (vacío: silencio) */
  cabezas: Cabeza[];
  /** La parte en que empieza y las que dura (doceavos de tiempo: lib/pistas/rejilla) */
  q: number;
  d: number;
  fig: 1 | 2 | 4 | 8 | 16;
  /** Es de un tresillo: su corchea dura un tercio de tiempo y su negra, dos */
  tres: boolean;
  puntillo: boolean;
  /** Se une con una ligadura al trozo siguiente de la misma nota */
  ligada: boolean;
  /** Viene unida del trozo anterior */
  viene: boolean;
  /** Hacia dónde va la plica */
  sube: boolean;
  /** Silencio de todo el compás (va en el centro) */
  entero: boolean;
  /** Va en el pentagrama de abajo (la mano izquierda del piano) */
  izq: boolean;
  /** Dónde va (espacios; lo pone maquetar) */
  x: number;
}

export interface CompasEscrito {
  /** Su número (1 = el del primer «1» de la canción) */
  c: number;
  q: number;
  /** En orden; en el piano, primero todos los de la mano derecha y después todos los de la izquierda */
  eventos: Evento[];
  /** Las figuras que van unidas por una barra (índices de eventos) */
  grupos: number[][];
  /** Las figuras y los silencios de cada tresillo, que llevan un 3 (índices de eventos) */
  tresillos: number[][];
  x: number;
  ancho: number;
}

/** Si una figura de `v` semicorcheas (aquí se cuenta en semicorcheas, que es lo que miden las figuras) puede empezar en la semicorchea `pos` de un compás de `L` */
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
}

/** Lo que ocupa cada figura (espacios) */
const anchoFigura = (d: number) => 1.9 + 1.5 * Math.log2(Math.max(1, d / SEMI));
/** Lo que se abre todo en la tablatura sola, para que quepan sus números, que son más grandes */
const NUMERO = 0.9;
/** Sitio antes de la primera nota del compás, de una alteración y de un corchete suelto */
const MARGEN = 1.5;
const ALTERACION = 1.15;
/** Lo que ocupa cada alteración de más, si en un acorde no caben una encima de otra */
export const COLUMNA = 1.05;
const CORCHETE = 0.8;
/** Lo que se aparta una cabeza que va al otro lado de la plica */
export const APARTE = 1.1;

/** Hacia dónde tira un acorde: por encima de la línea de en medio (positivo), la plica baja */
const peso = (e: Evento) => e.cabezas[0].paso + e.cabezas[e.cabezas.length - 1].paso - 8;

/** Las cabezas pegadas a otra, al otro lado de la plica; y las alteraciones, en columnas para que no se pisen */
function colocarCabezas(e: Evento) {
  const orden = e.sube ? e.cabezas : [...e.cabezas].reverse();
  orden.forEach((c, i) => {
    const prev = orden[i - 1];
    c.aparte = !!prev && !prev.aparte && Math.abs(c.paso - prev.paso) <= 1;
  });
  const puestas: { paso: number; columna: number }[] = [];
  for (const c of [...e.cabezas].reverse()) {
    if (c.alt === null) continue;
    c.columna = 0;
    while (puestas.some((p) => p.columna === c.columna && Math.abs(p.paso - c.paso) < 6)) c.columna++;
    puestas.push(c);
  }
}
/** Lo que ocupan las alteraciones a la izquierda de las cabezas */
const anchoAlteraciones = (e: Evento) => {
  const c = Math.max(-1, ...e.cabezas.map((x) => (x.alt === null ? -1 : x.columna)));
  return c < 0 ? 0 : ALTERACION + c * COLUMNA;
};

/** Las que empiezan a la vez, juntas (de grave a aguda) */
interface Acorde {
  q: number;
  d: number;
  notas: number[];
}

type Trozo = { v: number; fig: Evento["fig"]; puntillo: boolean; tres: boolean };
/** Un trozo dentro de un tiempo de tresillo: un tercio es una corchea y dos, una negra (los silencios del final, sueltos) */
function partirTres(pos: number, d: number, silencio: boolean): Trozo[] {
  const corchea: Trozo = { v: TERCIO, fig: 2, puntillo: false, tres: true };
  if (d === 2 * TERCIO && !(silencio && pos > 0)) return [{ ...corchea, v: d, fig: 4 }];
  const trozos: Trozo[] = [];
  for (let queda = d; queda > 0; queda -= TERCIO) trozos.push({ ...corchea, v: Math.min(TERCIO, queda) });
  return trozos;
}
/** Lo que dura una nota o un silencio, en figuras: en los tiempos de tresillo, tiempo a tiempo; en los demás, las de siempre */
function trocear(pos: number, d: number, L: number, silencio: boolean, qc: number, tres: Set<number>): Trozo[] {
  const trozos: Trozo[] = [];
  while (d > 0) {
    const t = tiempoDe(qc + pos);
    let fin = (t + 1) * DIVISIONES - qc;
    if (tres.has(t)) {
      const suyo = Math.min(d, fin - pos);
      trozos.push(...partirTres(pos % DIVISIONES, suyo, silencio));
      pos += suyo;
      d -= suyo;
      continue;
    }
    while (fin < pos + d && !tres.has(tiempoDe(qc + fin))) fin += DIVISIONES;
    const suyo = Math.min(d, fin - pos);
    trozos.push(...partir(pos / SEMI, suyo / SEMI, L / SEMI, silencio).map((f) => ({ ...f, v: f.v * SEMI, tres: false })));
    pos += suyo;
    d -= suyo;
  }
  return trozos;
}

/** Las figuras de una mano en un compás (de `qc` a `fin`): sus notas, las que llegan de antes y los silencios que falten. `tres`: sus tiempos en tresillo */
function figurasDe(acordes: Acorde[], qc: number, fin: number, izq: boolean, pasos: number[], tres: Set<number>): Evento[] {
  const L = fin - qc;
  const eventos: Evento[] = [];
  const poner = (suyas: number[], q: number, d: number, viene: boolean, sigue: boolean) => {
    const suena = suyas.length > 0;
    const trozos = trocear(q - qc, d, L, !suena, qc, tres);
    let a = q;
    trozos.forEach((f, j) => {
      eventos.push({
        cabezas: suyas.map((nota) => ({ nota, paso: pasos[nota], alt: null, columna: 0, aparte: false })),
        q: a,
        d: f.v,
        fig: f.fig,
        tres: f.tres,
        puntillo: f.puntillo,
        ligada: suena && (j < trozos.length - 1 || sigue),
        viene: suena && (j > 0 || viene),
        sube: false,
        entero: false,
        izq,
        x: 0,
      });
      a += f.v;
    });
  };
  let q = qc;
  for (const n of acordes) {
    const a = Math.max(qc, n.q);
    const b = Math.min(fin, n.q + n.d);
    if (b <= a) continue;
    if (a > q) poner([], q, a - q, false, false);
    poner(n.notas, a, b - a, n.q < qc, n.q + n.d > fin);
    q = b;
  }
  if (!eventos.length) eventos.push({ cabezas: [], q: qc, d: L, fig: 16, tres: false, puntillo: false, ligada: false, viene: false, sube: false, entero: true, izq, x: 0 });
  else if (q < fin) poner([], q, fin - q, false, false);
  return eventos;
}

/** Corcheas y semicorcheas seguidas del mismo tiempo, unidas (índices de eventos) */
function unir(eventos: Evento[], qc: number): number[][] {
  const grupos: number[][] = [];
  let g: number[] = [];
  eventos.forEach((e, j) => {
    const prev = g.length ? eventos[g[g.length - 1]] : null;
    const junto = prev && Math.floor((prev.q - qc) / DIVISIONES) === Math.floor((e.q - qc) / DIVISIONES);
    if (!e.cabezas.length || e.fig > 2 || !junto) {
      if (g.length > 1) grupos.push(g);
      g = [];
    }
    if (e.cabezas.length && e.fig <= 2) g.push(j);
  });
  if (g.length > 1) grupos.push(g);
  return grupos;
}

/** Los tresillos: las figuras y los silencios de cada tiempo que va en tres (índices de eventos) */
function ponerTreses(eventos: Evento[]): number[][] {
  const por = new Map<number, number[]>();
  eventos.forEach((e, j) => e.tres && por.set(tiempoDe(e.q), [...(por.get(tiempoDe(e.q)) ?? []), j]));
  return [...por.values()];
}

/**
 * Todo el pentagrama: los compases desde el de la primera nota hasta el de la última, con su sitio. Con `soloTab`
 * (la tablatura sola), las figuras son solo el ritmo: todas a la misma altura, sin alteraciones y con más sitio para los números.
 */
export function maquetar(notas: NotaEscrita[], compas: number, uno: number, instrumento: InstrumentoPartitura, t: Tonalidad, soloTab = false): Maqueta {
  const L = compas * DIVISIONES;
  const q0 = uno * DIVISIONES;
  const deArmadura = alteraciones(armadura(t));
  const compases: CompasEscrito[] = [];
  const mapa: Maqueta["mapa"] = [];
  if (!notas.length) return { compases, ancho: 0, mapa };
  const perc = instrumento === "bateria";
  const nombres = notas.map((n) => deletrear(escrita(n.midi, instrumento), t));
  // (la batería: cada pieza en su sitio del pentagrama de percusión)
  const pasos = soloTab ? notas.map(() => 4) : perc ? notas.map((n) => pasoGolpe(n.midi)) : nombres.map((n, k) => n.octava * 7 + n.letra - LINEA_BAJA[claveDe(instrumento, abajo(notas[k], instrumento))]);
  // Cada mano, con sus acordes y por cuál va
  const manos = (REGISTROS[instrumento].dosManos ? [false, true] : [false]).map((izq) => {
    const acordes: Acorde[] = [];
    notas.forEach((n, k) => {
      if (abajo(n, instrumento) !== izq) return;
      const u = acordes[acordes.length - 1];
      if (u && u.q === n.q) u.notas.push(k);
      else acordes.push({ q: n.q, d: n.d, notas: [k] });
    });
    for (const a of acordes) a.notas.sort((x, y) => pasos[x] - pasos[y] || notas[x].midi - notas[y].midi);
    return { izq, acordes, i: 0, tres: tiemposEnTres(acordes) };
  });
  const primero = Math.floor((notas[0].q - q0) / L);
  const final = Math.floor((finDe(notas) - 1 - q0) / L);
  let x = 0;
  for (let k = primero; k <= final; k++) {
    const qc = q0 + k * L;
    const fin = qc + L;
    const eventos: Evento[] = [];
    const grupos: number[][] = [];
    const tresillos: number[][] = [];
    for (const m of manos) {
      // (las que llegan de antes o empiezan aquí)
      while (m.i < m.acordes.length && m.acordes[m.i].q + m.acordes[m.i].d <= qc) m.i++;
      let j = m.i;
      while (j < m.acordes.length && m.acordes[j].q < fin) j++;
      const suyos = figurasDe(m.acordes.slice(m.i, j), qc, fin, m.izq, pasos, m.tres);

      // Las alteraciones: valen hasta el final del compás, en su pentagrama
      const estado = new Map<number, number>();
      for (const e of suyos)
        for (const c of e.cabezas) {
          if (soloTab) continue;
          if (perc) {
            c.cruz = conCruz(notas[c.nota].midi);
            continue;
          }
          const n = nombres[c.nota];
          const d = n.octava * 7 + n.letra;
          const ahora = estado.get(d) ?? deArmadura[n.letra];
          if (n.alt !== ahora && !e.viene) {
            c.alt = n.alt;
            estado.set(d, n.alt);
          }
        }

      // Las plicas: las unidas, todas hacia el mismo lado
      const unidos = unir(suyos, qc);
      const treses = ponerTreses(suyos);
      for (const e of suyos) if (e.cabezas.length) e.sube = peso(e) < 0;
      // (y las de un tresillo, también)
      for (const g of [...unidos, ...treses]) {
        const sube = g.reduce((s, h) => s + (suyos[h].cabezas.length ? peso(suyos[h]) : 0), 0) < 0;
        for (const h of g) suyos[h].sube = sube;
      }
      // (la batería, a una sola voz, y el ritmo de la tablatura: todas las plicas arriba)
      if (perc || soloTab) for (const e of suyos) e.sube = true;
      if (!soloTab) for (const e of suyos) colocarCabezas(e);
      grupos.push(...unidos.map((g) => g.map((h) => h + eventos.length)));
      tresillos.push(...treses.map((g) => g.map((h) => h + eventos.length)));
      eventos.push(...suyos);
    }

    // El sitio de cada cosa: lo que empieza a la vez, en la misma x
    let dentro = MARGEN;
    const unidas = new Set(grupos.flat());
    const aparte = (e: Evento) => (e.cabezas.some((c) => c.aparte) ? APARTE : 0);
    const principios = [...new Set(eventos.map((e) => e.q))].sort((a, b) => a - b);
    principios.forEach((q, j) => {
      const suyos = eventos.flatMap((e, h) => (e.q === q ? [{ e, h }] : []));
      dentro += Math.max(...suyos.map(({ e }) => anchoAlteraciones(e) + (e.sube ? 0 : aparte(e))));
      for (const { e } of suyos) e.x = x + dentro;
      mapa.push({ q, x: x + dentro });
      dentro += (soloTab ? NUMERO : 0) + anchoFigura((principios[j + 1] ?? fin) - q) + Math.max(...suyos.map(({ e, h }) => (e.puntillo ? 0.4 : 0) + (e.sube ? aparte(e) : 0) + (e.cabezas.length && e.fig <= 2 && !unidas.has(h) ? CORCHETE : 0)));
    });
    const ancho = Math.max(dentro, 7);
    for (const e of eventos) if (e.entero) e.x = x + ancho / 2;
    compases.push({ c: k + 1, q: qc, eventos, grupos, tresillos, x, ancho });
    x += ancho;
  }
  mapa.push({ q: q0 + (final + 1) * L, x });
  return { compases, ancho: x, mapa };
}

/** La x de una parte (con decimales), entre las notas de al lado */
export function xDeQ(m: Maqueta, q: number): number {
  return interpolar(m.mapa, "q", "x", q);
}
/** La parte que hay en una x */
export function qDeX(m: Maqueta, x: number): number {
  return interpolar(m.mapa, "x", "q", x);
}
function interpolar(mapa: Maqueta["mapa"], de: "q" | "x", a: "q" | "x", v: number): number {
  if (!mapa.length) return 0;
  if (mapa.length === 1 || v <= mapa[0][de]) return mapa[0][a] + (v - mapa[0][de]) * (a === "x" ? 2 / SEMI : SEMI / 2);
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

/** Los trastes que abarca una mano (sin contar las cuerdas al aire) */
const MANO = 4;
/** Cuántas posturas se miran de cada acorde (las más fáciles) */
const POSTURAS = 10;

export interface Dedo {
  cuerda: number;
  traste: number;
}
/** Una forma de tocar un acorde: un dedo por nota (null: no cabe), lo incómoda que es y en qué traste deja la mano (null: todo al aire) */
interface Postura {
  dedos: (Dedo | null)[];
  coste: number;
  mano: number | null;
}

const yaMiradas = new Map<string, Postura[]>();
/**
 * Las formas de tocar un acorde (o una nota sola), de la más fácil a la menos: cada nota en una cuerda distinta,
 * las agudas en las cuerdas agudas y sin abrir la mano más de la cuenta. Mejor cerca de la cejuela. Las que tienen
 * la cuerda puesta a mano (`fijas`), en ella, si así se puede tocar todo.
 */
function posturas(midis: number[], cuerdas: number[], tope = TRASTES, fijas?: (number | undefined)[]): Postura[] {
  const clave = `${cuerdas.join()}:${tope}:${midis.join()}${fijas ? `:${fijas.join()}` : ""}`;
  const ya = yaMiradas.get(clave);
  if (ya) return ya;
  // (en alguna afinación, como la Nashville, las cuerdas de abajo no son las más graves: entonces vale cualquiera libre)
  const enOrden = cuerdas.every((c, i) => !i || c <= cuerdas[i - 1]);
  // (de la más aguda a la más grave, como las cuerdas)
  const orden = midis.map((_, i) => i).sort((x, y) => midis[y] - midis[x]);
  const todas: { p: Postura; fuera: number }[] = [];
  const ahora: (Dedo | null)[] = midis.map(() => null);
  let menos = Infinity;
  const probar = (i: number, desde: number, min: number, max: number, v: number, fuera: number) => {
    if (fuera > menos) return;
    if (i === orden.length) {
      menos = fuera;
      todas.push({ p: { dedos: [...ahora], coste: v + (max > min ? (max - min) * 0.15 : 0), mano: max > 0 ? min : null }, fuera });
      return;
    }
    const fija = fijas?.[orden[i]];
    for (let cuerda = enOrden ? desde : 0; cuerda < cuerdas.length; cuerda++) {
      if (fija !== undefined && cuerda !== fija) continue;
      if (!enOrden && orden.slice(0, i).some((k) => ahora[k]?.cuerda === cuerda)) continue;
      const traste = midis[orden[i]] - cuerdas[cuerda];
      if (traste < 0 || traste > tope) continue;
      const a = traste ? Math.min(min, traste) : min;
      const b = traste ? Math.max(max, traste) : max;
      if (b - a > MANO) continue;
      ahora[orden[i]] = { cuerda, traste };
      probar(i + 1, cuerda + 1, a, b, v + (traste === 0 ? 0.3 : traste * 0.12), fuera);
    }
    // (o esta nota, sin sitio: solo si no hay otra)
    ahora[orden[i]] = null;
    probar(i + 1, desde, min, max, v, fuera + 1);
  };
  probar(0, 0, Infinity, -Infinity, 0, 0);
  // (si con las cuerdas puestas a mano se queda alguna nota sin sitio, como si no lo estuvieran)
  if (fijas && menos > 0) {
    const sin = posturas(midis, cuerdas, tope);
    if (sin[0].dedos.filter((x) => !x).length < menos) return sin;
  }
  const buenas = todas
    .filter((x) => x.fuera === menos)
    .map((x) => x.p)
    .sort((x, y) => x.coste - y.coste)
    .slice(0, POSTURAS);
  if (yaMiradas.size > 4000) yaMiradas.clear();
  yaMiradas.set(clave, buenas);
  return buenas;
}

/** Lo que cuesta llevar la mano de un traste a otro */
const salto = (de: number, a: number) => Math.max(0, Math.abs(a - de) - 2) * 0.35;

/** La forma más fácil de tocar un acorde él solo, y lo que cuesta */
export function digitar(midis: number[], cuerdas: number[], tope = TRASTES, fijas?: (number | undefined)[]): { dedos: (Dedo | null)[]; coste: number } {
  return posturas(midis, cuerdas, tope, fijas)[0];
}

/** Las cuerdas puestas a mano de esas notas (undefined: ninguna) */
const puestas = (notas: NotaEscrita[]) => (notas.some((n) => n.cuerda !== undefined) ? notas.map((n) => n.cuerda) : undefined);

/**
 * En qué cuerda y en qué traste se toca cada nota (en orden; las que empiezan a la vez, en cuerdas distintas): de
 * todas las formas de tocar la canción entera, la que menos obliga a mover la mano y a subir por el mástil.
 */
export function trastes(notas: NotaEscrita[], cuerdas: number[], tope = TRASTES): (Dedo | null)[] {
  const pasos: { formas: Postura[]; coste: number[]; mano: number[]; de: number[] }[] = [];
  for (let i = 0; i < notas.length; ) {
    let j = i + 1;
    while (j < notas.length && notas[j].q === notas[i].q) j++;
    const formas = posturas(
      notas.slice(i, j).map((n) => n.midi),
      cuerdas,
      tope,
      puestas(notas.slice(i, j)),
    );
    const prev = pasos[pasos.length - 1];
    const paso = { formas, coste: [] as number[], mano: [] as number[], de: [] as number[] };
    for (const f of formas) {
      let mejor = Infinity;
      let de = 0;
      // (la primera, con la mano al principio del mástil)
      for (let k = 0; k < (prev ? prev.formas.length : 1); k++) {
        const antes = prev ? prev.mano[k] : 1;
        const v = (prev ? prev.coste[k] : 0) + (f.mano === null ? 0 : salto(antes, f.mano));
        if (v < mejor) {
          mejor = v;
          de = k;
        }
      }
      paso.coste.push(mejor + f.coste);
      paso.mano.push(f.mano ?? (prev ? prev.mano[de] : 1));
      paso.de.push(de);
    }
    pasos.push(paso);
    i = j;
  }
  const elegidas: (Dedo | null)[][] = [];
  let k = pasos.length ? pasos[pasos.length - 1].coste.indexOf(Math.min(...pasos[pasos.length - 1].coste)) : 0;
  for (let i = pasos.length - 1; i >= 0; i--) {
    elegidas.push(pasos[i].formas[k].dedos);
    k = pasos[i].de[k];
  }
  return elegidas.reverse().flat();
}

/** Lo que se escribe de una nota en la tablatura: su cuerda y su traste (null: no cabe en esas cuerdas, va un «?») */
export interface Numero {
  cuerda: number;
  traste: number | null;
}
/** Los números de la tablatura sola: como no hay pentagrama donde verlas, las que no caben también salen, con un «?» en la cuerda libre más cercana */
export function conTodas(notas: NotaEscrita[], dedos: (Dedo | null)[], cuerdas: number[]): Numero[] {
  const cogidas = new Map<number, Set<number>>();
  dedos.forEach((d, i) => d && cogidas.set(notas[i].q, (cogidas.get(notas[i].q) ?? new Set()).add(d.cuerda)));
  return dedos.map((d, i) => {
    if (d) return d;
    const { q, midi } = notas[i];
    const suyas = cogidas.get(q) ?? new Set();
    const cerca = cuerdas.findIndex((c) => c <= midi);
    const ideal = cerca < 0 ? cuerdas.length - 1 : cerca;
    const libres = cuerdas.flatMap((_, c) => (suyas.has(c) ? [] : [c])).sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal));
    const cuerda = libres[0] ?? ideal;
    cogidas.set(q, suyas.add(cuerda));
    return { cuerda, traste: null };
  });
}

/**
 * La nota `i`, en la cuerda siguiente (hacia abajo y, tras la última, otra vez arriba) en la que se puede tocar con
 * las que suenan a la vez. `en`: la cuerda en que está ahora. null: no hay otra. Las notas de su acorde que
 * estorben se sueltan de la cuerda que tuvieran puesta.
 */
export function enOtraCuerda(notas: NotaEscrita[], i: number, en: number, cuerdas: number[], tope = TRASTES): NotaEscrita[] | null {
  const suyas = notas.flatMap((n, k) => (n.q === notas[i].q ? [k] : []));
  const midis = suyas.map((k) => notas[k].midi);
  for (let paso = 1; paso < cuerdas.length; paso++) {
    const cuerda = (en + paso) % cuerdas.length;
    for (const soltar of [false, true]) {
      const fijas = suyas.map((k) => (k === i ? cuerda : soltar ? undefined : notas[k].cuerda));
      const { dedos } = digitar(midis, cuerdas, tope, fijas);
      if (dedos.every((d, j) => d && (fijas[j] === undefined || d.cuerda === fijas[j]))) return notas.map((n, k) => (suyas.includes(k) ? { ...n, cuerda: fijas[suyas.indexOf(k)] } : n));
    }
  }
  return null;
}
