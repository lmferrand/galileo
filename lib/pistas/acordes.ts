// Las notas de una guitarra o de un piano, aunque suenen varias a la vez: las escucha un modelo dentro del
// aparato (Basic Pitch, de Spotify, licencia Apache 2.0; public/acordes.worker.js) y aquí se sacan de lo que
// oye: en qué momento empieza cada una, hasta cuándo suena y cuánta fuerza tiene. Después,
// lib/pistas/partitura las coloca en los compases.

import { FOTOGRAMAS, hastaElPedal, type NotasPiano } from "../piano/notas";
import { mono, tonalidadDe } from "./afinarVoz";
import type { ClickCancion } from "./ajustesCancion";
import { FRECUENCIA } from "./tipos";
import type { NotaEscrita, NotaOida, Partitura } from "./partitura";
import { cuadrar, DIVISIONES, oirRejilla, pasoEn, SEMI, TERCIO, type Rejilla } from "./rejilla";
import { soloTocadas } from "./oidoPiano";
import { repartirManos } from "./manos";
import { AFINACION, digitar, ordenar } from "./pentagrama";

/** Lo que oye el modelo: en cada momento (cada 11,6 ms), cuánto suena cada tecla del piano y si empieza ahí (de 0 a 1) */
export interface Oido {
  suena: Float32Array;
  empieza: Float32Array;
  /** El segundo de cada momento */
  tiempos: Float32Array;
  /** Solo los graves del sonido (con pocas muestras por segundo), para las notas que el modelo no oye bien */
  graves: Float32Array;
  muestrasGraves: number;
}

const TECLAS = 88;
/** Cuántas muestras seguidas se juntan en una para quedarse con los graves */
const JUNTAR = 8;
/** Los graves de un sonido */
export function soloGraves(x: Float32Array): Float32Array {
  const r = new Float32Array(Math.floor(x.length / JUNTAR));
  for (let i = 0; i < r.length; i++) {
    let s = 0;
    for (let k = 0; k < JUNTAR; k++) s += x[i * JUNTAR + k];
    r[i] = s / JUNTAR;
  }
  return r;
}
/** La0, la primera tecla del piano */
const PRIMERA = 21;

/** Cómo se escucha cada instrumento (las fuerzas, de 0 a 1) */
interface Oreja {
  /** Su nota más grave y la más aguda (MIDI) */
  min: number;
  max: number;
  /** Cuántas notas puede tocar a la vez */
  aLaVez: number;
  /** Lo claro que tiene que oírse el principio de una nota, y lo que tiene que seguir sonando */
  ataque: number;
  suena: number;
  /** Lo que dura como poco (momentos) */
  corta: number;
}
export const OREJAS: Record<"guitarra" | "piano", Oreja> = {
  guitarra: { min: 40, max: 88, aLaVez: 6, ataque: 0.55, suena: 0.3, corta: 4 },
  piano: { min: 21, max: 108, aLaVez: 10, ataque: 0.55, suena: 0.3, corta: 4 },
};

/** Una nota oída, con su fuerza y lo claro que se oye su principio (de 0 a 1) */
export type NotaFuerte = NotaOida & { fuerza: number; ataque: number };

/** Momentos seguidos por debajo que puede haber en medio de una nota */
const HUECO = 11;
/** Notas que empiezan con menos diferencia de esto (s) son del mismo golpe: un rasgueo no toca todas las cuerdas a la vez */
export const RASGUEO = 0.055;

let trabajador: Worker | null = null;
let turno: Promise<unknown> = Promise.resolve();

/** Escucha un sonido entero (de una en una: cada una espera a la de antes). `progreso`: de 0 a 1 */
export function escucharAcordes(datos: Int16Array, progreso?: (p: number) => void): Promise<Oido> {
  const una = () =>
    new Promise<Oido>((ok, mal) => {
      trabajador ??= new Worker("/acordes.worker.js", { type: "module" });
      const w = trabajador;
      const roto = (m: string) => {
        w.terminate();
        if (trabajador === w) trabajador = null;
        mal(new Error(m));
      };
      w.onmessage = (e) => {
        const m = e.data;
        if (m.tipo === "progreso") progreso?.(m.p);
        else if (m.tipo === "hecho") ok({ suena: m.suena, empieza: m.empieza, tiempos: m.tiempos, graves, muestrasGraves: FRECUENCIA / JUNTAR });
        else if (m.tipo === "error") roto(/fetch|import|modelo/i.test(m.mensaje) ? "Para leer acordes por primera vez hace falta conexión (son unos 3 MB). Después ya funciona sin ella." : "No se han podido leer los acordes de esa pista.");
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        roto("No se han podido leer los acordes de esa pista.");
      };
      const m = mono(datos);
      const graves = soloGraves(m);
      w.postMessage({ tipo: "escuchar", sonido: m }, [m.buffer]);
    });
  const esta = turno.then(una, una);
  turno = esta.catch(() => undefined);
  return esta;
}

/** De lo que oye el modelo a las notas (como las saca Basic Pitch: cada principio claro, hasta que deja de sonar) */
export function notasDeAcordes(o: Oido, instrumento: "guitarra" | "piano", empieza = 0, la4 = 440, oreja: Oreja = OREJAS[instrumento]): NotaFuerte[] {
  const n = o.tiempos.length;
  // (con otra afinación de base, el modelo, que cuenta con La = 440, puede oír otra tecla)
  const corre = Math.round(12 * Math.log2(440 / la4));
  const t0 = Math.max(0, oreja.min - PRIMERA - corre);
  const t1 = Math.min(TECLAS - 1, oreja.max - PRIMERA - corre);
  const s = (k: number, t: number) => o.suena[k * TECLAS + t];
  // Los principios: los que ve el modelo y, además, donde una nota sube de golpe
  let maxE = 0;
  let maxD = 0;
  const sube = new Float32Array(n * TECLAS);
  for (let k = 0; k < n; k++)
    for (let t = t0; t <= t1; t++) {
      maxE = Math.max(maxE, o.empieza[k * TECLAS + t]);
      if (k < 2) continue;
      const d = Math.min(s(k, t) - s(k - 1, t), s(k, t) - s(k - 2, t));
      if (d <= 0) continue;
      sube[k * TECLAS + t] = d;
      maxD = Math.max(maxD, d);
    }
  const factor = maxD > 0 ? maxE / maxD : 0;
  const ataque = (k: number, t: number) => Math.max(o.empieza[k * TECLAS + t], sube[k * TECLAS + t] * factor);

  const queda = new Float32Array(o.suena);
  const borrar = (a: number, b: number, t: number) => {
    for (let k = a; k < b; k++) for (let j = Math.max(0, t - 1); j <= Math.min(TECLAS - 1, t + 1); j++) queda[k * TECLAS + j] = 0;
  };
  const notas: { a: number; b: number; t: number; fuerza: number; ataque: number }[] = [];
  // (de atrás hacia delante: una nota acaba donde empieza la siguiente igual)
  for (let k = n - 2; k > 0; k--)
    for (let t = t1; t >= t0; t--) {
      const v = ataque(k, t);
      if (v < oreja.ataque || v <= ataque(k - 1, t) || v <= ataque(k + 1, t)) continue;
      let i = k + 1;
      let baja = 0;
      while (i < n - 1 && baja < HUECO) {
        baja = queda[i * TECLAS + t] < oreja.suena ? baja + 1 : 0;
        i++;
      }
      i -= baja;
      if (i - k <= oreja.corta) continue;
      let f = 0;
      for (let j = k; j < i; j++) f += s(j, t);
      borrar(k, i, t);
      notas.push({ a: k, b: i, t, fuerza: f / (i - k), ataque: o.empieza[k * TECLAS + t] });
    }
  return notas
    .map((x) => ({ ini: empieza + o.tiempos[x.a], fin: empieza + o.tiempos[x.b], midi: x.t + PRIMERA + corre, fuerza: x.fuerza, ataque: x.ataque }))
    .sort((a, b) => a.ini - b.ini || a.midi - b.midi);
}

/** Los graves del piano se oyen flojos (el modelo casi no los nota): por debajo del Mi2 se escuchan con el listón más bajo */
export const GRAVES: Oreja = { min: 21, max: 40, aLaVez: 10, ataque: 0.3, suena: 0.16, corta: 4 };

/** Todo lo que puede ser una nota de un piano, también los fantasmas (los quita soloTocadas) */
export function candidatasPiano(o: Oido, empieza = 0, la4 = 440): NotaFuerte[] {
  const medias = notasDeAcordes(o, "piano", empieza, la4, { ...OREJAS.piano, min: GRAVES.max + 1 });
  return [...medias, ...notasDeAcordes(o, "piano", empieza, la4, GRAVES)].sort((a, b) => a.ini - b.ini || a.midi - b.midi);
}
/** Las notas que se han tocado en un piano */
export const oirPiano = (o: Oido, empieza = 0, la4 = 440) => soloTocadas(candidatasPiano(o, empieza, la4), o, empieza, la4, RASGUEO);

/**
 * Los ecos de una nota (sus armónicos) que el modelo puede oír como otra: a cuántos semitonos por encima caen (más arriba hay tantos que vale cualquiera). Es
 * un eco si suena bastante más flojo que la de abajo y, además, no se oye claro que empiece ahí: las octavas de
 * verdad también suenan flojas al lado del bajo, pero se oye cuándo se tocan.
 */
const ECOS = [12, 19, 24];
const ECO = { fuerza: 0.6, ataque: 0.65 };
/** Lo que se complica la postura de la guitarra para que una nota dudosa no valga la pena */
const LEJOS = 1.5;

/** Las que se tocan de un golpe (a la vez o en el mismo rasgueo), y cuándo: cada una, cerca de la de antes, y todas cerca de la primera */
function juntas(oidas: NotaFuerte[]): { ini: number; notas: NotaFuerte[] }[] {
  const golpesOidos: NotaFuerte[][] = [];
  for (const n of oidas) {
    const g = golpesOidos[golpesOidos.length - 1];
    if (g && n.ini - g[g.length - 1].ini < RASGUEO && n.ini - g[0].ini < 2 * RASGUEO) g.push(n);
    else golpesOidos.push([n]);
  }
  return golpesOidos.map((notas) => {
    const total = notas.reduce((a, n) => a + n.fuerza, 0);
    return { ini: notas.reduce((a, n) => a + n.ini * n.fuerza, 0) / total, notas };
  });
}
/** En qué tiempos van en tresillo, y si llegan tarde */
const rejillaDe = (oidas: NotaFuerte[], golpes: number[]) =>
  oirRejilla(
    juntas(oidas).map((g) => g.ini),
    golpes,
  );

/**
 * Las notas oídas, en acordes: las que empiezan a la vez (o en el mismo rasgueo) van juntas, sin los ecos, sin más
 * notas de las que se pueden tocar a la vez y, en la guitarra, solo las que caben en una mano (manda la más fuerte).
 */
export function acordesDe(oidas: NotaFuerte[], golpes: number[], instrumento: "guitarra" | "piano", rejilla = rejillaDe(oidas, golpes), cuerdas = AFINACION[instrumento]): { q: number; notas: NotaFuerte[] }[] {
  const por = new Map<number, NotaFuerte[]>();
  for (const { ini, notas } of juntas(oidas)) {
    const q = cuadrar(rejilla, golpes, ini);
    por.set(q, [...(por.get(q) ?? []), ...notas]);
  }
  // (las notas del golpe de antes)
  let antes = new Set<number>();
  return [...por.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([q, todas]) => {
      const una = new Map<number, NotaFuerte>();
      for (const n of todas) {
        const ya = una.get(n.midi);
        una.set(n.midi, ya ? { ...n, ini: Math.min(ya.ini, n.ini), fin: Math.max(ya.fin, n.fin), fuerza: Math.max(ya.fuerza, n.fuerza), ataque: Math.max(ya.ataque, n.ataque) } : n);
      }
      const eco = (n: NotaFuerte) => [...una.values()].some((x) => (ECOS.includes(n.midi - x.midi) || n.midi - x.midi > 24) && x.fuerza * ECO.fuerza > n.fuerza);
      /** Ya sonaba justo antes */
      const sigue = (n: NotaFuerte) => oidas.some((x) => x.midi === n.midi && x.ini < n.ini - 0.03 && Math.abs(x.fin - n.ini) < 0.04);
      // (la que seguía sonando y apenas se oye empezar, no empieza)
      // (en el piano ya se ha hecho: lib/pistas/oidoPiano)
      const yaLimpias = instrumento === "piano";
      let quedan = [...una.values()].filter((n) => yaLimpias || n.ataque >= 0.3 || !sigue(n));
      // Un arpegio: la nota de antes sigue sonando y, al tocar la siguiente, parece que empieza otra vez
      const nuevas = quedan.filter((n) => !sigue(n) && !eco(n));
      if (!yaLimpias && nuevas.length && quedan.filter((n) => !eco(n)).length <= 3 && !nuevas.some((n) => antes.has(n.midi))) {
        const clara = Math.max(...nuevas.map((n) => n.ataque));
        quedan = quedan.filter((n) => !sigue(n) || n.ataque >= Math.max(0.85, clara));
      }
      // Los ecos (con una nota suelta, el eco se oye tan claro como ella; en un acorde, la octava puede ser suya)
      const suelta = quedan.filter((n) => !eco(n)).length === 1 && quedan.length <= 2;
      if (!yaLimpias) quedan = quedan.filter((n) => !eco(n) || (!suelta && n.ataque >= ECO.ataque));
      antes = new Set(quedan.map((n) => n.midi));
      const fuertes = quedan.sort((a, b) => b.fuerza - a.fuerza);
      const notas: NotaFuerte[] = [];
      for (const n of fuertes) {
        if (notas.length >= OREJAS[instrumento].aLaVez) break;
        if (cuerdas && notas.length) {
          const sin = digitar(notas.map((x) => x.midi), cuerdas);
          const con = digitar([...notas, n].map((x) => x.midi), cuerdas);
          // (no cabe en la mano; o es una octava dudosa y por ella habría que tocar el acorde en otro sitio del mástil)
          if (con.dedos.some((x) => !x) || (eco(n) && con.coste - sin.coste > LEJOS)) continue;
        }
        notas.push(n);
      }
      return { q, notas: notas.sort((a, b) => a.midi - b.midi) };
    })
    .filter((a) => a.notas.length > 0);
}

/** Cómo de cerca (en partes: un compás) y de parecidos tienen que ser dos acordes para ser el mismo, tocado otra vez */
const REPASO = { cerca: 4 * DIVISIONES, parecido: 0.5, casiTodos: 0.5, seOye: 0.3 };

/**
 * El mismo acorde tocado varias veces seguidas (un rasgueo detrás de otro) casi nunca sale igual de bien todas: a
 * una le falta una cuerda, a otra le sobra un eco. Cada uno se repasa con los de su alrededor que se le parecen:
 * la nota que está en la mitad o más, si aquí también se oye empezar un poco, se pone; la que no está en ninguno y es floja, se quita.
 */
export function repasar(acordes: { q: number; notas: NotaFuerte[] }[], o: Oido, instrumento: "guitarra" | "piano", empieza = 0, la4 = 440, cuerdas = AFINACION[instrumento]): { q: number; notas: NotaFuerte[] }[] {
  const corre = Math.round(12 * Math.log2(440 / la4));
  const n = o.tiempos.length;
  /** Lo más claro que se oye empezar esa nota alrededor de ese momento */
  const seOye = (midi: number, s: number) => {
    const t = midi - corre - PRIMERA;
    if (t < 0 || t >= TECLAS || n < 2) return 0;
    const k = Math.round((s - empieza) / (o.tiempos[n - 1] / (n - 1)));
    let m = 0;
    for (let j = Math.max(0, k - 3); j < Math.min(n, k + 8); j++) m = Math.max(m, o.empieza[j * TECLAS + t]);
    return m;
  };
  const alturas = acordes.map((a) => new Set(a.notas.map((x) => x.midi)));
  return acordes.map((a, i) => {
    if (a.notas.length < 3) return a;
    const iguales: number[] = [];
    for (const paso of [-1, 1])
      for (let j = i + paso; j >= 0 && j < acordes.length && Math.abs(acordes[j].q - a.q) <= REPASO.cerca; j += paso) {
        if (alturas[j].size < 3) continue;
        let comunes = 0;
        for (const m of alturas[i]) if (alturas[j].has(m)) comunes++;
        if (comunes / (alturas[i].size + alturas[j].size - comunes) >= REPASO.parecido) iguales.push(j);
      }
    if (iguales.length < 2) return a;
    const veces = new Map<number, number>();
    for (const j of iguales) for (const m of alturas[j]) veces.set(m, (veces.get(m) ?? 0) + 1);
    const ini = Math.min(...a.notas.map((x) => x.ini));
    const fin = [...a.notas].sort((x, y) => x.fin - y.fin)[a.notas.length >> 1].fin;
    let notas = a.notas.filter((x) => veces.has(x.midi) || x.ataque >= ECO.ataque || x.fuerza >= 0.45);
    for (const [m, v] of [...veces].sort((x, y) => y[1] - x[1])) {
      if (alturas[i].has(m) || v / iguales.length < REPASO.casiTodos || notas.length >= OREJAS[instrumento].aLaVez) continue;
      const f = seOye(m, ini);
      if (f < REPASO.seOye || (cuerdas && digitar([...notas.map((x) => x.midi), m], cuerdas).dedos.some((x) => !x))) continue;
      notas = [...notas, { ini, fin, midi: m, fuerza: f, ataque: f }];
    }
    return { q: a.q, notas: notas.sort((x, y) => x.midi - y.midi) };
  });
}

/**
 * Los acordes, escritos en la rejilla: cada uno dura hasta el siguiente o, si hay hueco, lo que suena: hasta que se
 * apaga la mitad de sus notas o, en el piano (`masLarga`), la última (las agudas se dejan de oír antes de soltarlas)
 */
export function escribirAcordes(acordes: { q: number; notas: NotaFuerte[] }[], golpes: number[], rejilla: Rejilla, masLarga = false): NotaEscrita[] {
  const escritas: NotaEscrita[] = [];
  acordes.forEach((a, i) => {
    const fines = a.notas.map((n) => n.fin).sort((x, y) => x - y);
    const fin = Math.max(a.q + pasoEn(rejilla, a.q), cuadrar(rejilla, golpes, masLarga ? fines[fines.length - 1] : fines[fines.length >> 1]));
    const sig = acordes[i + 1]?.q ?? Infinity;
    let hasta = Math.min(fin, sig);
    if (sig - hasta <= DIVISIONES) hasta = sig;
    else {
      const golpe = Math.ceil(hasta / DIVISIONES) * DIVISIONES;
      if (golpe - hasta <= 2 * SEMI && golpe <= sig) hasta = golpe;
      // (una semicorchea o un tercio de más después del golpe es que aún se estaba apagando)
      else if (golpe - hasta >= 2 * TERCIO && hasta - a.q > DIVISIONES) hasta = golpe - DIVISIONES;
    }
    for (const n of a.notas) escritas.push({ midi: n.midi, q: a.q, d: hasta - a.q });
  });
  return escritas;
}

/** Todo junto: de lo que oye el modelo a la partitura con sus acordes, con el pulso de la canción */
export function partituraDeAcordes(o: Oido, instrumento: "guitarra" | "piano", empieza: number, pulso: ClickCancion, la4 = 440, cuerdas = AFINACION.guitarra!): Partitura {
  if (instrumento === "piano") return partituraDePiano(oirPiano(o, empieza, la4), pulso);
  // (de su cuerda más grave al aire al traste 24 de la más aguda: con otra afinación o con cejilla, otras notas)
  const oidas = notasDeAcordes(o, instrumento, empieza, la4, { ...OREJAS.guitarra, min: Math.min(...cuerdas), max: Math.max(...cuerdas) + 24 });
  const rejilla = rejillaDe(oidas, pulso.golpes);
  return montar(oidas, escribirAcordes(repasar(acordesDe(oidas, pulso.golpes, instrumento, rejilla, cuerdas), o, instrumento, empieza, la4, cuerdas), pulso.golpes, rejilla), instrumento, pulso);
}

/** La partitura de un piano, en sus dos pentagramas, de las notas que se han oído (o de las que se sabe que se tocaron) */
export function partituraDePiano(oidas: NotaFuerte[], pulso: ClickCancion): Partitura {
  const rejilla = rejillaDe(oidas, pulso.golpes);
  const acordes = acordesDe(oidas, pulso.golpes, "piano", rejilla);
  // Cada mano, por su lado: con sus notas y con lo que duran las suyas
  const cuantas = repartirManos(acordes.map((a) => ({ q: a.q, midis: a.notas.map((n) => n.midi) })));
  const deUna = (izq: boolean) =>
    escribirAcordes(
      acordes.map((a, i) => ({ q: a.q, notas: izq ? a.notas.slice(0, cuantas[i]) : a.notas.slice(cuantas[i]) })).filter((a) => a.notas.length),
      pulso.golpes,
      rejilla,
      true,
    );
  return montar(oidas, ordenar([...deUna(true).map((n) => ({ ...n, izq: true })), ...deUna(false)]).notas, "piano", pulso);
}

/**
 * La partitura de una toma tocada en el piano de Galileo: sus notas se saben (lib/piano/notas), no hay que
 * escucharlas. `empieza`: dónde empieza la toma en la canción (s). Cada una dura hasta que se suelta la
 * tecla o, con el pedal pisado, hasta que se levanta.
 */
export function partituraTocada(x: NotasPiano, empieza: number, pulso: ClickCancion): Partitura {
  const s = (f: number) => empieza + f / FOTOGRAMAS;
  return partituraDePiano(
    hastaElPedal(x).map((n) => ({ ini: s(n.ini), fin: s(n.fin), midi: n.midi, fuerza: n.fuerza / 127, ataque: 1 })),
    pulso,
  );
}

function montar(oidas: NotaFuerte[], notas: NotaEscrita[], instrumento: "guitarra" | "piano", pulso: ClickCancion): Partitura {
  // La tonalidad, con lo que dura cada nota (como si se oyera una cada 10 ms)
  const f0: number[] = [];
  for (const n of oidas) for (let k = 0; k < (n.fin - n.ini) * 100; k++) f0.push(440 * 2 ** ((n.midi - 69) / 12));
  return {
    instrumento,
    notas,
    compas: Math.max(1, Math.round(pulso.compas)),
    uno: pulso.uno,
    golpes: pulso.golpes,
    bpm: pulso.bpm,
    tonalidad: tonalidadDe({ f0: Float32Array.from(f0) }),
  };
}
