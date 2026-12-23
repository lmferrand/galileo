// La partitura de una pista o de una toma: se escucha nota a nota (la nota más clara de cada momento,
// con YIN, lib/yin, en el registro del instrumento) y cada nota se coloca en los compases de la canción
// con su pulso (los golpes de lib/pistas/pulso): su principio y su final van a la semicorchea más
// cercana, contando entre golpe y golpe (así sigue a la canción aunque el tempo se mueva un poco).
//
// Una nota que se repite (el bajo tocando la misma nota en corcheas) no cambia de altura: se parte por
// su ataque (el golpe de sonido al pulsar la cuerda o la tecla). Todo en el aparato, sin conexión.
//
// Lee bien una sola nota cada vez (voz, bajo, una melodía). La guitarra y el piano, que tocan varias a la vez, tienen su
// propio lector: lib/pistas/acordes.

import { detectarTono } from "@/lib/yin";
import { nombreNota, octava, type Notacion } from "@/lib/notas";
import { mono, respirar, tonalidadDe, type Tonalidad } from "./afinarVoz";
import type { ClickCancion } from "./ajustesCancion";
import { FRECUENCIA } from "./tipos";

/** De dónde sale la partitura: una toma o una pista de la canción (su número en PISTAS) */
export type FuentePartitura = { toma: string } | { pista: number };

/** Los instrumentos que se escuchan (cada uno en su registro y con su clave) */
export type InstrumentoPartitura = "voz" | "bajo" | "guitarra" | "piano" | "bateria";

interface Registro {
  nombre: string;
  /** Hz */
  min: number;
  max: number;
  /** A cuántas muestras se baja la señal antes de escuchar (cuanto más grave, más se puede bajar) */
  bajar: number;
  /** Lo que se escucha cada vez (muestras bajadas) */
  ventana: number;
  /** La clave en la que se escribe */
  clave: "sol" | "fa";
  /** Se escribe una octava más alta de como suena (como la guitarra y el bajo) */
  octavaArriba: boolean;
  /** Lo que tiene que subir el sonido de golpe para que sea una nota nueva (veces) */
  ataque: number;
  /** Se pulsa y se apaga solo (cuerda, tecla): la nota se escribe hasta la siguiente, no hasta que deja de oírse */
  pulsada: boolean;
  /** Puede tocar varias notas a la vez */
  acordes: boolean;
  /** Se escribe en dos pentagramas, uno para cada mano (el de la izquierda, en clave de fa) */
  dosManos: boolean;
  /** Lo que dura como poco una nota de verdad (s): lo más corto, pegado a otra parecida, es el paso de una a otra */
  corta: number;
}

export const REGISTROS: Record<InstrumentoPartitura, Registro> = {
  voz: { nombre: "Voz", min: 70, max: 1000, bajar: 4, ventana: 512, clave: "sol", octavaArriba: false, ataque: 3.2, pulsada: false, acordes: false, dosManos: false, corta: 0.11 },
  bajo: { nombre: "Bajo", min: 30, max: 400, bajar: 16, ventana: 256, clave: "fa", octavaArriba: true, ataque: 2.2, pulsada: true, acordes: false, dosManos: false, corta: 0.06 },
  guitarra: { nombre: "Guitarra", min: 75, max: 1400, bajar: 4, ventana: 512, clave: "sol", octavaArriba: true, ataque: 2.2, pulsada: true, acordes: true, dosManos: false, corta: 0.06 },
  piano: { nombre: "Piano", min: 55, max: 1800, bajar: 4, ventana: 512, clave: "sol", octavaArriba: false, ataque: 2.4, pulsada: true, acordes: true, dosManos: true, corta: 0.06 },
  // (la batería no se escucha en el aparato: la lee la gráfica; su pentagrama es el de percusión, lib/pistas/bateria)
  bateria: { nombre: "Batería", min: 30, max: 400, bajar: 16, ventana: 256, clave: "sol", octavaArriba: false, ataque: 2.2, pulsada: true, acordes: true, dosManos: false, corta: 0.06 },
};

/** Cada cuánto se mira la nota: 10 ms */
const PASO = 441;
const SEG_PUNTO = PASO / FRECUENCIA;
/** Una nota dura al menos esto (puntos de 10 ms) */
const MIN_NOTA = 5;
/** Cuánto (semitonos) y cuánto rato (puntos) tiene que cambiar la altura para que sea otra nota */
const SALTO = 0.7;
const SALTO_PUNTOS = 4;
/** En lo pulsado (el bajo), la altura se reconoce tarde (la cuerda grave tarda varias vueltas en dar su nota),
 * pero el golpe del dedo o la púa se oye a tiempo: si hay un golpe hasta esto antes (puntos), la nota empieza en él */
const ESPERA_ALTURA = 10;
/** Entre dos notas, un hueco de menos de esto (s) es que se tocaron ligadas: la primera llega a la segunda */
const LIGADO = 0.09;
/** Semicorcheas en cada golpe (negra) */
export const DIVISIONES = 4;

/** Una nota oída: de qué segundo a qué segundo (de la canción) y su altura (MIDI con decimales) */
export interface NotaOida {
  ini: number;
  fin: number;
  midi: number;
}

/** Una nota escrita: su altura (MIDI), en qué semicorchea empieza (contando desde el primer golpe de la canción) y cuántas dura */
export interface NotaEscrita {
  midi: number;
  q: number;
  d: number;
  /** En el piano: la toca la mano izquierda (va en el pentagrama de abajo) */
  izq?: boolean;
}

export interface Partitura {
  instrumento: InstrumentoPartitura;
  /** En orden; las de un acorde, seguidas (de grave a aguda), con el mismo principio y la misma duración. En el piano, cada mano lleva las suyas: las de la izquierda, antes */
  notas: NotaEscrita[];
  /** Golpes por compás */
  compas: number;
  /** El primer golpe que es un 1 de compás (índice en los golpes) */
  uno: number;
  /** Los golpes de la canción (s), para volver de semicorcheas a segundos */
  golpes: number[];
  bpm: number;
  tonalidad: Tonalidad;
  /** Corregida a mano (viene de lo guardado, no de escuchar) */
  corregida?: boolean;
  /** Leída en la gráfica gratis (no por el oído del aparato): el crédito del lector, que hay que enseñar */
  lector?: string;
  /** Se iba a leer en la gráfica y no se ha podido: por qué (sale debajo, para que se sepa) */
  porQueAqui?: string;
}

/** La nota más clara cada 10 ms (Hz; 0 donde no hay) y la fuerza del ataque en cada punto */
export async function escuchar(datos: Int16Array, instrumento: InstrumentoPartitura, progreso?: (p: number) => void): Promise<{ f0: Float32Array; ataques: Float32Array }> {
  const r = REGISTROS[instrumento];
  const x = mono(datos);
  const n = x.length;
  const nb = Math.floor(n / r.bajar);
  const baja = new Float32Array(nb);
  for (let i = 0; i < nb; i++) {
    let s = 0;
    for (let k = 0; k < r.bajar; k++) s += x[i * r.bajar + k];
    baja[i] = s / r.bajar;
  }
  const fs = FRECUENCIA / r.bajar;
  // Lo flojo que puede ser algo para contar como nota: la décima parte de lo fuerte de la pista
  const fuerzas: number[] = [];
  for (let i = 0; i + r.ventana <= nb; i += r.ventana) {
    let s = 0;
    for (let k = 0; k < r.ventana; k++) s += baja[i + k] * baja[i + k];
    fuerzas.push(Math.sqrt(s / r.ventana));
  }
  fuerzas.sort((a, b) => a - b);
  const fuerte = fuerzas.length ? fuerzas[Math.floor(fuerzas.length * 0.9)] : 0;
  const minimo = Math.max(0.0015, fuerte * 0.08);

  const puntos = Math.ceil(n / PASO);
  const f0 = new Float32Array(puntos);
  const trozo = new Float32Array(r.ventana);
  let reloj = performance.now();
  for (let k = 0; k < puntos; k++) {
    const centro = Math.round((k * PASO) / r.bajar);
    const ini = centro - r.ventana / 2;
    for (let i = 0; i < r.ventana; i++) {
      const j = ini + i;
      trozo[i] = j >= 0 && j < nb ? baja[j] : 0;
    }
    const l = detectarTono(trozo, fs, { frecuenciaMin: r.min, frecuenciaMax: r.max, umbral: 0.2, volumenMin: minimo });
    f0[k] = l && l.claridad > 0.55 ? l.frecuencia : 0;
    if (performance.now() - reloj > 30) {
      progreso?.((k / puntos) * 0.9);
      await respirar();
      reloj = performance.now();
    }
  }
  // Los ataques: lo que sube de golpe la parte aguda del sonido (el golpe de la púa, la tecla, la consonante)
  const energia = new Float32Array(puntos);
  for (let k = 0; k < puntos; k++) {
    const a = k * PASO;
    const b = Math.min(n, a + PASO * 2);
    let s = 0;
    for (let i = Math.max(1, a); i < b; i++) {
      const d = x[i] - x[i - 1];
      s += d * d;
    }
    energia[k] = s / Math.max(1, b - a);
  }
  const ataques = new Float32Array(puntos);
  const suelo = 1e-9;
  for (let k = 3; k < puntos; k++) {
    const antes = (energia[k - 1] + energia[k - 2] + energia[k - 3]) / 3;
    ataques[k] = (energia[k] + suelo) / (antes + suelo);
  }
  progreso?.(1);
  return { f0, ataques };
}

function mediana(v: number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const h = o.length >> 1;
  return o.length % 2 ? o[h] : (o[h - 1] + o[h]) / 2;
}

/**
 * Parte lo oído en notas: cada tramo con nota; dentro, donde la altura se va a otro semitono y se queda,
 * o donde hay un ataque (la misma nota tocada otra vez). `empieza`: el segundo de la canción del primer punto.
 */
export function notasOidas(f0: Float32Array, ataques: Float32Array, instrumento: InstrumentoPartitura, empieza: number, la4 = 440): NotaOida[] {
  const r = REGISTROS[instrumento];
  const m = new Float32Array(f0.length);
  for (let k = 0; k < f0.length; k++) m[k] = f0[k] > 0 ? 69 + 12 * Math.log2(f0[k] / la4) : NaN;
  // (los saltos de octava sueltos se arreglan con la mediana de 5 puntos)
  const s = new Float32Array(m.length).fill(NaN);
  for (let k = 0; k < m.length; k++) {
    if (Number.isNaN(m[k])) continue;
    const v: number[] = [];
    for (let j = Math.max(0, k - 2); j <= Math.min(m.length - 1, k + 2); j++) if (!Number.isNaN(m[j])) v.push(m[j]);
    s[k] = mediana(v);
  }
  // Los ataques de verdad: picos (más que sus vecinos) que suben de golpe, separados al menos 60 ms
  const golpe = new Uint8Array(m.length);
  let ultimo = -100;
  for (let k = 1; k < ataques.length - 1; k++) {
    if (ataques[k] < r.ataque || ataques[k] < ataques[k - 1] || ataques[k] < ataques[k + 1] || k - ultimo < 6) continue;
    golpe[k] = 1;
    ultimo = k;
  }
  const notas: NotaOida[] = [];
  // (desde: el punto desde el que se mide la altura; antes puede estar el golpe, con la nota de antes sonando)
  let finAnterior = -1;
  const cerrar = (ini: number, fin: number, desde = ini) => {
    if (fin - ini < MIN_NOTA) return;
    const v: number[] = [];
    for (let k = Math.min(desde, fin - 1); k < fin; k++) if (!Number.isNaN(s[k])) v.push(s[k]);
    if (!v.length) return;
    notas.push({ ini: empieza + ini * SEG_PUNTO, fin: empieza + fin * SEG_PUNTO, midi: mediana(v) });
    finAnterior = fin;
  };
  let k = 0;
  while (k < s.length) {
    if (Number.isNaN(s[k])) {
      k++;
      continue;
    }
    let ini = k;
    let desde = k;
    if (r.pulsada) {
      // El golpe que la empezó, si llegó un poco antes de oírse la altura
      let fuerza = 0;
      for (let g = Math.max(0, finAnterior, k - ESPERA_ALTURA); g < k; g++)
        if (golpe[g] && ataques[g] > fuerza) {
          fuerza = ataques[g];
          ini = g;
        }
    }
    let ref = Math.round(s[k]);
    let fuera = 0;
    let j = k + 1;
    while (j < s.length && !Number.isNaN(s[j])) {
      if (golpe[j] && j - ini >= MIN_NOTA) {
        // La misma nota (u otra), tocada otra vez
        cerrar(ini, j, desde);
        ini = j;
        desde = j;
        ref = Math.round(s[j]);
        fuera = 0;
      } else if (Math.abs(s[j] - ref) > SALTO) {
        fuera++;
        if (fuera >= SALTO_PUNTOS) {
          const corte = j - fuera + 1;
          if (r.pulsada && golpe[ini] && corte - ini <= ESPERA_ALTURA) {
            // La nota nueva empezó en el golpe: lo de antes era la anterior apagándose mientras se oía la altura
            desde = corte;
          } else {
            cerrar(ini, corte, desde);
            ini = corte;
            desde = corte;
          }
          ref = Math.round(s[j]);
          fuera = 0;
        }
      } else fuera = 0;
      j++;
    }
    cerrar(ini, j, desde);
    k = j;
  }
  // Huecos muy cortos entre notas: se tocaron ligadas (el detector pierde la nota un momento al cambiar)
  for (let i = 0; i + 1 < notas.length; i++) if (notas[i + 1].ini - notas[i].fin < LIGADO) notas[i].fin = notas[i + 1].ini;
  return limpiarNotas(notas, r.corta);
}

/**
 * Lo que el oído no escribiría: una nota suelta una octava arriba o abajo de las de su alrededor (el
 * detector se equivoca de octava) va a la octava de las demás; y una nota cortísima pegada a otra
 * parecida (el paso de una nota a la siguiente al cantar o deslizar) se junta con ella.
 */
export function limpiarNotas(notas: NotaOida[], corta: number): NotaOida[] {
  const n = notas.map((x) => ({ ...x }));
  // Octavas sueltas
  for (let i = 0; i < n.length; i++) {
    const vecinas: number[] = [];
    for (let j = Math.max(0, i - 4); j <= Math.min(n.length - 1, i + 4); j++) if (j !== i && Math.abs(n[j].ini - n[i].ini) < 3) vecinas.push(n[j].midi);
    if (vecinas.length < 2) continue;
    const med = mediana(vecinas);
    const d = n[i].midi - med;
    const k = Math.round(d / 12);
    if (Math.abs(d) > 8 && k !== 0 && Math.abs(d - 12 * k) < Math.abs(d) - 4) n[i].midi -= 12 * k;
  }
  // Notas cortísimas pegadas a otra parecida (a menos de 2 semitonos): se las queda la más larga de al lado
  const fuera = new Set<number>();
  for (let i = 0; i < n.length; i++) {
    const x = n[i];
    if (x.fin - x.ini >= corta) continue;
    const prev = i > 0 && !fuera.has(i - 1) ? n[i - 1] : null;
    const sig = i + 1 < n.length ? n[i + 1] : null;
    const pegadaPrev = prev && x.ini - prev.fin < LIGADO && Math.abs(Math.round(prev.midi) - Math.round(x.midi)) <= 2 ? prev : null;
    const pegadaSig = sig && sig.ini - x.fin < LIGADO && Math.abs(Math.round(sig.midi) - Math.round(x.midi)) <= 2 ? sig : null;
    const quien = pegadaPrev && pegadaSig ? (pegadaPrev.fin - pegadaPrev.ini >= pegadaSig.fin - pegadaSig.ini ? pegadaPrev : pegadaSig) : (pegadaPrev ?? pegadaSig);
    if (!quien) continue;
    if (quien === pegadaPrev) quien.fin = Math.max(quien.fin, x.fin);
    else quien.ini = Math.min(quien.ini, x.ini);
    fuera.add(i);
  }
  return n.filter((_, i) => !fuera.has(i));
}

/** En qué golpe cae un segundo (con decimales: 2,5 = a mitad entre el golpe 2 y el 3) */
export function golpeDe(golpes: number[], s: number): number {
  const n = golpes.length;
  if (n < 2) return 0;
  if (s <= golpes[0]) return (s - golpes[0]) / (golpes[1] - golpes[0]);
  if (s >= golpes[n - 1]) return n - 1 + (s - golpes[n - 1]) / (golpes[n - 1] - golpes[n - 2]);
  let a = 0;
  let b = n - 1;
  while (b - a > 1) {
    const c = (a + b) >> 1;
    if (golpes[c] <= s) a = c;
    else b = c;
  }
  return a + (s - golpes[a]) / (golpes[a + 1] - golpes[a]);
}

/** El segundo en que cae un golpe (con decimales) */
export function segundoDe(golpes: number[], g: number): number {
  const n = golpes.length;
  if (n < 2) return 0;
  if (g <= 0) return golpes[0] + g * (golpes[1] - golpes[0]);
  if (g >= n - 1) return golpes[n - 1] + (g - (n - 1)) * (golpes[n - 1] - golpes[n - 2]);
  const a = Math.floor(g);
  return golpes[a] + (g - a) * (golpes[a + 1] - golpes[a]);
}

/**
 * Coloca las notas oídas en semicorcheas: cada principio y cada final, a la más cercana. `pulsada`: la
 * nota se apaga sola, así que llega hasta la siguiente si está cerca (a menos de un golpe) o, si no, al
 * golpe siguiente si le falta poco.
 */
export function escribir(oidas: NotaOida[], golpes: number[], pulsada = false): NotaEscrita[] {
  const q = (s: number) => golpeDe(golpes, s) * DIVISIONES;
  const escritas: (NotaEscrita & { fuerza: number })[] = [];
  for (const o of oidas) {
    const a = q(o.ini);
    const b = q(o.fin);
    let qa = Math.round(a);
    let qb = Math.round(b);
    if (qb <= qa) {
      // Más corta que una semicorchea: si dura al menos casi media, una semicorchea; si no, fuera
      if (b - a < 0.4) continue;
      qa = Math.floor(a + 0.5);
      qb = qa + 1;
    }
    escritas.push({ midi: Math.round(o.midi), q: qa, d: qb - qa, fuerza: b - a });
  }
  escritas.sort((x, y) => x.q - y.q || y.fuerza - x.fuerza);
  const notas: NotaEscrita[] = [];
  for (const e of escritas) {
    const prev = notas[notas.length - 1];
    // (dos en la misma semicorchea: se queda la que más duraba)
    if (prev && prev.q === e.q) continue;
    if (prev && prev.q + prev.d > e.q) prev.d = e.q - prev.q;
    notas.push({ midi: e.midi, q: e.q, d: e.d });
  }
  if (pulsada)
    for (let i = 0; i < notas.length; i++) {
      const n = notas[i];
      const fin = n.q + n.d;
      const sig = notas[i + 1];
      if (sig && sig.q > fin && sig.q - fin <= DIVISIONES) n.d = sig.q - n.q;
      else {
        const golpe = Math.ceil(fin / DIVISIONES) * DIVISIONES;
        if (golpe - fin <= 2 && (!sig || sig.q >= golpe)) n.d = golpe - n.q;
      }
    }
  return notas;
}

/** Todo junto: de lo oído a la partitura, con el pulso de la canción */
export function partituraDe(f0: Float32Array, ataques: Float32Array, instrumento: InstrumentoPartitura, empieza: number, pulso: ClickCancion, la4 = 440): Partitura {
  const oidas = notasOidas(f0, ataques, instrumento, empieza, la4);
  return {
    instrumento,
    notas: escribir(oidas, pulso.golpes, REGISTROS[instrumento].pulsada),
    compas: Math.max(1, Math.round(pulso.compas)),
    uno: pulso.uno,
    golpes: pulso.golpes,
    bpm: pulso.bpm,
    tonalidad: tonalidadDe({ f0 }, la4),
  };
}

/** Semicorcheas en un compás */
export const semisCompas = (p: Partitura) => p.compas * DIVISIONES;
/** La semicorchea en que empieza el compás 1 (el del primer «1») */
export const qUno = (p: Partitura) => p.uno * DIVISIONES;
/** El número de compás en que cae una semicorchea (1 = el del primer «1»; antes, 0, −1…) */
export const compasDe = (p: Partitura, q: number) => Math.floor((q - qUno(p)) / semisCompas(p)) + 1;
/** La semicorchea en que empieza un compás */
export const inicioCompas = (p: Partitura, c: number) => qUno(p) + (c - 1) * semisCompas(p);
/** El segundo de la canción en que suena una semicorchea */
export const segundoDeQ = (p: Partitura, q: number) => segundoDe(p.golpes, q / DIVISIONES);
/** La semicorchea en que cae un segundo de la canción (con decimales) */
export const qDeSegundo = (p: Partitura, s: number) => golpeDe(p.golpes, s) * DIVISIONES;

/** Con bemoles o con sostenidos, según la tonalidad */
export function conBemoles(t: Tonalidad): boolean {
  if (t.modo === "cromatica") return false;
  return t.modo === "mayor" ? [1, 3, 5, 8, 10].includes(t.tonica) : [0, 2, 3, 5, 7, 10].includes(t.tonica);
}

/** «Do4», «Fa♯2»… */
export const nombreEscrito = (midi: number, notacion: Notacion, bemoles: boolean) => `${nombreNota(midi, notacion, bemoles)}${octava(midi)}`;

/** Cómo se llama lo que dura una nota (en semicorcheas) */
export function figura(d: number): string {
  const nombres: Record<number, string> = { 1: "semicorchea", 2: "corchea", 3: "corchea con puntillo", 4: "negra", 6: "negra con puntillo", 8: "blanca", 12: "blanca con puntillo", 16: "redonda" };
  return nombres[d] ?? `${d} semicorcheas`;
}

/** Qué instrumento es, por el nombre de la pista o el del músico */
export function instrumentoDe(texto: string): InstrumentoPartitura | null {
  const t = texto.toLowerCase();
  if (/bater|drum|percu/.test(t)) return "bateria";
  if (/bajo|bass/.test(t)) return "bajo";
  if (/piano|teclad|pno/.test(t)) return "piano";
  if (/guitar|acust|ac[uú]stica|el[eé]ctrica|electr/.test(t)) return "guitarra";
  return "voz";
}
