// La partitura de la batería: qué pieza es cada golpe (las notas MIDI de batería de siempre), dónde va en el
// pentagrama de percusión (la manera de escribirla más corriente: el bombo abajo, la caja en el tercer espacio,
// los platos con cabeza de x por arriba), cómo se escriben los golpes en compases y con qué suenan al oírlos.

import type { ClickCancion } from "./ajustesCancion";
import type { NotaEscrita, NotaOida, Partitura } from "./partitura";
import { cuadrar, DIVISIONES, oirRejilla } from "./rejilla";

interface Pieza {
  nombre: string;
  /** Paso en el pentagrama (0 = la línea de abajo; 8 = la de arriba) */
  paso: number;
  /** Se escribe con cabeza de x (platos y charles) */
  cruz: boolean;
  /** La nota con que se escribe cuando se pone a mano */
  midi: number;
  /** Las notas de batería que son esta pieza */
  de: number[];
}

/** Las piezas, de abajo arriba en el pentagrama */
export const PIEZAS: Pieza[] = [
  { nombre: "Charles con el pie", paso: -1, cruz: true, midi: 44, de: [44] },
  { nombre: "Bombo", paso: 1, cruz: false, midi: 36, de: [35, 36] },
  { nombre: "Tom de suelo", paso: 3, cruz: false, midi: 43, de: [41, 43] },
  { nombre: "Percusión", paso: 4, cruz: true, midi: 56, de: [] },
  { nombre: "Caja", paso: 5, cruz: false, midi: 38, de: [37, 38, 39, 40] },
  { nombre: "Tom bajo", paso: 6, cruz: false, midi: 47, de: [45, 47] },
  { nombre: "Tom alto", paso: 7, cruz: false, midi: 50, de: [48, 50] },
  { nombre: "Ride", paso: 8, cruz: true, midi: 51, de: [51, 53, 59] },
  { nombre: "Charles", paso: 9, cruz: true, midi: 42, de: [42, 46] },
  { nombre: "Platillo", paso: 10, cruz: true, midi: 49, de: [49, 52, 55, 57] },
];
const PERCUSION = PIEZAS.find((p) => p.de.length === 0) as Pieza;

/** La pieza de un golpe (lo que no es de ninguna, «Percusión») */
export const piezaDe = (midi: number): Pieza => PIEZAS.find((p) => p.de.includes(midi)) ?? PERCUSION;
export const pasoGolpe = (midi: number) => piezaDe(midi).paso;
export const conCruz = (midi: number) => piezaDe(midi).cruz;
export const nombreGolpe = (midi: number) => (midi === 46 ? "Charles abierto" : piezaDe(midi).nombre);

/** El golpe que hay en un paso del pentagrama (el de la pieza más cercana) */
export function golpeDePaso(paso: number): number {
  let mejor = PIEZAS[0];
  for (const p of PIEZAS) if (Math.abs(p.paso - paso) < Math.abs(mejor.paso - paso)) mejor = p;
  return mejor.midi;
}

/** La pieza de encima (`dir` 1) o de debajo (−1), saltando las que ya suenan a la vez */
export function otraPieza(midi: number, dir: 1 | -1, cogidas: Set<number> = new Set()): number {
  let i = PIEZAS.indexOf(piezaDe(midi));
  for (let k = 0; k < PIEZAS.length; k++) {
    i += dir;
    if (i < 0 || i >= PIEZAS.length) return midi;
    if (!cogidas.has(PIEZAS[i].midi)) return PIEZAS[i].midi;
  }
  return midi;
}

/** Dos golpes a menos de esto (s) son a la vez */
const A_LA_VEZ = 0.03;

/**
 * Los golpes oídos, en la rejilla: cada uno a la semicorchea (o al tercio, si el tiempo va en tresillo) más cercana; los de la misma pieza a la vez, uno; y cada
 * golpe dura hasta el siguiente, sin pasar del final de su tiempo (así se escribe la batería: sin ligaduras, y
 * los huecos con silencios).
 */
export function escribirGolpes(oidas: NotaOida[], golpes: number[]): NotaEscrita[] {
  const porQ = new Map<number, Map<number, number>>();
  // (el bombo y el charles a la vez son un solo golpe, para saber si hay tresillos)
  const ataques = oidas.map((o) => o.ini).sort((a, b) => a - b);
  const rejilla = oirRejilla(
    ataques.filter((s, i) => !i || s - ataques[i - 1] > A_LA_VEZ),
    golpes,
  );
  for (const o of oidas) {
    const q = cuadrar(rejilla, golpes, o.ini);
    const pieza = PIEZAS.indexOf(piezaDe(o.midi));
    const suyas = porQ.get(q) ?? new Map<number, number>();
    if (!suyas.has(pieza)) suyas.set(pieza, o.midi);
    porQ.set(q, suyas);
  }
  const qs = [...porQ.keys()].sort((a, b) => a - b);
  const notas: NotaEscrita[] = [];
  qs.forEach((q, k) => {
    const finTiempo = (Math.floor(q / DIVISIONES) + 1) * DIVISIONES;
    const d = Math.min(finTiempo, qs[k + 1] ?? finTiempo) - q;
    const midis = [...(porQ.get(q)?.values() ?? [])].sort((a, b) => pasoGolpe(a) - pasoGolpe(b));
    for (const midi of midis) notas.push({ midi, q, d });
  });
  return notas;
}

/** De los golpes leídos (en segundos desde el principio del sonido) a la partitura, en los compases de la canción */
export function partituraDeGolpes(golpesOidos: NotaOida[], empieza: number, pulso: ClickCancion, credito: string): Partitura {
  const oidas = golpesOidos.map((n) => ({ ini: n.ini + empieza, fin: n.fin + empieza, midi: n.midi }));
  return {
    instrumento: "bateria",
    notas: escribirGolpes(oidas, pulso.golpes),
    compas: Math.max(1, Math.round(pulso.compas)),
    uno: pulso.uno,
    golpes: pulso.golpes,
    bpm: pulso.bpm,
    // (la batería no tiene tonalidad: do mayor, que no pone ningún sostenido ni bemol)
    tonalidad: { tonica: 0, modo: "mayor" },
    lector: credito,
  };
}

/**
 * Una batería sencilla hecha con el sonido del navegador, para «Oír lo escrito» (como el piano de la cola:
 * cargar, tocarNota, parar). Cada pieza, un golpe corto: el bombo y los toms, un tono que cae; la caja, ruido
 * con algo de tono; los platos, ruido agudo que se apaga más o menos despacio.
 */
export class BateriaSintetica {
  readonly salida: GainNode;
  private ruido: AudioBuffer;
  private sonando: AudioScheduledSourceNode[] = [];
  constructor(private ctx: AudioContext) {
    this.salida = ctx.createGain();
    this.salida.gain.value = 0.8;
    const n = Math.round(ctx.sampleRate * 1.5);
    this.ruido = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = this.ruido.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  async cargar() {
    /* nada que bajar */
  }
  private envolvente(desde: number, fuerza: number, dura: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, desde);
    g.gain.exponentialRampToValueAtTime(fuerza, desde + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, desde + dura);
    g.connect(this.salida);
    return g;
  }
  private tono(desde: number, de: number, a: number, dura: number, fuerza: number) {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(de, desde);
    o.frequency.exponentialRampToValueAtTime(a, desde + dura * 0.6);
    o.connect(this.envolvente(desde, fuerza, dura));
    o.start(desde);
    o.stop(desde + dura + 0.05);
    this.sonando.push(o);
  }
  private soplo(desde: number, tipo: BiquadFilterType, f: number, dura: number, fuerza: number) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.ruido;
    const filtro = this.ctx.createBiquadFilter();
    filtro.type = tipo;
    filtro.frequency.value = f;
    s.connect(filtro);
    filtro.connect(this.envolvente(desde, fuerza, dura));
    s.start(desde);
    s.stop(desde + dura + 0.05);
    this.sonando.push(s);
  }
  tocarNota(midi: number, fuerza: number, desde: number) {
    const v = Math.max(0.05, Math.min(1, fuerza / 127));
    const t = Math.max(desde, this.ctx.currentTime);
    const pieza = piezaDe(midi).nombre;
    if (pieza === "Bombo") this.tono(t, 140, 45, 0.32, 0.95 * v);
    else if (pieza === "Caja") {
      this.tono(t, 210, 160, 0.1, 0.35 * v);
      this.soplo(t, "bandpass", 2200, 0.17, 0.6 * v);
    } else if (pieza.startsWith("Tom")) this.tono(t, pieza === "Tom alto" ? 230 : pieza === "Tom bajo" ? 170 : 115, pieza === "Tom alto" ? 160 : pieza === "Tom bajo" ? 115 : 80, 0.3, 0.7 * v);
    else if (pieza === "Platillo") this.soplo(t, "highpass", 5000, 1.1, 0.35 * v);
    else if (pieza === "Ride") this.soplo(t, "highpass", 6500, 0.45, 0.25 * v);
    else if (midi === 46) this.soplo(t, "highpass", 7500, 0.32, 0.3 * v);
    else if (pieza.startsWith("Charles")) this.soplo(t, "highpass", 8000, 0.05, 0.35 * v);
    else this.soplo(t, "bandpass", 3500, 0.08, 0.3 * v);
    if (this.sonando.length > 400) this.sonando = this.sonando.slice(-200);
  }
  parar() {
    for (const s of this.sonando)
      try {
        s.stop();
      } catch {
        /* ya parado */
      }
    this.sonando = [];
  }
}
