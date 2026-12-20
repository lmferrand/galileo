// La Mesa: la interfaz de audio entra por la entrada elegida en Ajustes (lib/entrada), se separa en
// sus dos entradas y cada una pasa por su canal: ganancia → puerta de ruido → compresor →
// distorsión → ecualizador → chorus → delay → reverb → panorama → volumen. Antes de su canal, una
// entrada puede pasar por el ampli y la pedalera de una guitarra (lib/ampli/cadena): como un ampli
// con su micro delante enchufado a la mesa. Así suena con la canción y REC lo graba. Al final, el volumen
// general y un limitador (nunca satura) hacia la salida (los cascos de la interfaz).
// El retraso al oírte en los cascos: lo pone sobre todo el aparato (y mucho más unos cascos
// Bluetooth). La Mesa no le suma nada que se pueda evitar: ni el compresor de las entradas ni el
// limitador esperan a ver venir los picos (public/compresor.worklet.js y limitador.worklet.js; los
// del navegador esperan ~6 ms cada uno) y se le pide al navegador la entrada más rápida que tenga.
// Para cantar a tiempo se puede dejar de oírse en los cascos (lib/mesa/escucha): REC graba igual.
// Vive fuera de la pantalla (un único objeto) para que siga sonando con su hoja cerrada.

import { pedirAudio } from "../entrada";
import { apuntarMicro } from "@/lib/sesionAudio";
import { leerEscucha } from "./escucha";
import { conMaestros, generalEntradas, REVERB_MAX_TIEMPO, type AjustesCanal, type AjustesMesa, type TipoSala } from "./ajustes";
import { CadenaEquipo } from "../ampli/cadena";
import { leerEquipo, type AjustesEquipo, type EquipoId } from "../ampli/ajustes";
import { PianoCola, soltarSonidos } from "../piano/cola";
import { escucharMidi } from "../piano/midi";
import { notasDeEventos, type EventoPiano, type NotasPiano } from "../piano/notas";

export type EstadoMesa = "apagada" | "abriendo" | "encendida" | "denegada" | "error" | "sin-soporte";

const SUAVE = 0.03;
const db = (v: number) => Math.pow(10, v / 20);

function poner(p: AudioParam, v: number, ctx: BaseAudioContext) {
  p.setTargetAtTime(v, ctx.currentTime, SUAVE);
}

/**
 * Un efecto que se puede quitar. «Inserción»: o pasa por el efecto o no (compresor, distorsión,
 * ecualizador). «Mezcla»: el sonido limpio sigue y se le suma el efecto (chorus, delay, reverb).
 * Apagado, el efecto se desenchufa (tras fundirse) y no gasta: con 8 canales importa.
 */
class Bloque {
  readonly entrada: GainNode;
  readonly salida: GainNode;
  private seco: GainNode;
  private mojado: GainNode;
  private enchufado = false;
  private desenchufar: ReturnType<typeof setTimeout> | null = null;
  constructor(
    private ctx: BaseAudioContext,
    private desde: AudioNode,
    hasta: AudioNode,
  ) {
    this.entrada = ctx.createGain();
    this.salida = ctx.createGain();
    this.seco = ctx.createGain();
    this.mojado = ctx.createGain();
    this.mojado.gain.value = 0;
    this.entrada.connect(this.seco).connect(this.salida);
    hasta.connect(this.mojado).connect(this.salida);
  }
  private enchufar(activo: boolean) {
    if (activo) {
      if (this.desenchufar) clearTimeout(this.desenchufar);
      this.desenchufar = null;
      if (!this.enchufado) this.entrada.connect(this.desde);
      this.enchufado = true;
    } else if (this.enchufado && !this.desenchufar) {
      this.desenchufar = setTimeout(() => {
        this.desenchufar = null;
        try {
          this.entrada.disconnect(this.desde);
        } catch {
          /* ya estaba suelto */
        }
        this.enchufado = false;
      }, 300);
    }
  }
  insercion(activo: boolean) {
    this.enchufar(activo);
    poner(this.seco.gain, activo ? 0 : 1, this.ctx);
    poner(this.mojado.gain, activo ? 1 : 0, this.ctx);
  }
  mezcla(activo: boolean, cantidad: number) {
    this.enchufar(activo && cantidad > 0);
    poner(this.seco.gain, 1, this.ctx);
    poner(this.mojado.gain, activo ? cantidad : 0, this.ctx);
  }
}

/** Pico (0–1) de lo que pasa por un medidor. */
/** Dos medidores (izquierda y derecha) colgados de un nodo estéreo, para los VU L y R */
export function medidoresPorLado(ctx: BaseAudioContext, de: AudioNode): [AnalyserNode, AnalyserNode] {
  const separa = ctx.createChannelSplitter(2);
  de.connect(separa);
  const lados = [ctx.createAnalyser(), ctx.createAnalyser()] as [AnalyserNode, AnalyserNode];
  lados.forEach((a, i) => {
    a.fftSize = 1024;
    separa.connect(a, i);
  });
  return lados;
}

export function picoDe(a: AnalyserNode | null, datos: Float32Array<ArrayBuffer>): number {
  if (!a) return 0;
  a.getFloatTimeDomainData(datos);
  let m = 0;
  for (let i = 0; i < datos.length; i++) m = Math.max(m, Math.abs(datos[i]));
  return m;
}

function curvaDistorsion(drive: number): Float32Array<ArrayBuffer> {
  const k = 2 + drive * 60;
  const n = 2048;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    c[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return c;
}

/**
 * Cómo es cada sala: lo que tarda en llenarse (s) y sus primeros rebotes (ms y fuerza, alternando de
 * oído). La habitación rebota pronto y mucho; la sala, algo después; la placa no tiene rebotes (es una
 * chapa: suena densa desde el principio); la catedral rebota lejos y tarda en llenarse.
 */
const SALAS: Record<TipoSala, { llenado: number; rebotes: [number, number][] }> = {
  habitacion: {
    llenado: 0.004,
    rebotes: [
      [3, 0.55],
      [6, 0.45],
      [10, 0.4],
      [15, 0.32],
      [21, 0.25],
      [28, 0.18],
    ],
  },
  sala: {
    llenado: 0.015,
    rebotes: [
      [9, 0.45],
      [16, 0.38],
      [26, 0.32],
      [38, 0.26],
      [53, 0.2],
    ],
  },
  placa: { llenado: 0.001, rebotes: [] },
  catedral: {
    llenado: 0.07,
    rebotes: [
      [24, 0.32],
      [47, 0.28],
      [76, 0.24],
      [108, 0.2],
      [143, 0.16],
    ],
  },
};

/**
 * Una sala hecha a mano: ruido que se apaga poco a poco (−60 dB a los `tiempo` segundos), distinto en
 * cada oído, que se oscurece al apagarse (más o menos según el brillo), con los rebotes de su tipo.
 */
function respuestaSala(ctx: BaseAudioContext, tipo: TipoSala, tiempo: number, brillo: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const forma = SALAS[tipo];
  const largo = Math.max(1, Math.floor(sr * Math.min(REVERB_MAX_TIEMPO * 1.1, tiempo * 1.1 + forma.llenado)));
  const ir = ctx.createBuffer(2, largo, sr);
  // Brillo: lo agudo que es al principio y al apagarse (filtro que se va cerrando)
  const agudoIni = 3000 + brillo * 12000;
  const agudoFin = 700 + brillo * 5300;
  const cae = Math.exp(-6.91 / (tiempo * sr));
  const llena = forma.llenado > 0 ? Math.exp(-1 / (forma.llenado * sr)) : 0;
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let env = 1;
    let subida = 0;
    let filtro = 0;
    let a = 1;
    for (let i = 0; i < largo; i++) {
      if ((i & 63) === 0) {
        const fc = agudoFin + (agudoIni - agudoFin) * Math.exp((-3 * i) / (tiempo * sr));
        a = 1 - Math.exp((-2 * Math.PI * Math.min(fc, sr * 0.45)) / sr);
      }
      filtro += a * (Math.random() * 2 - 1 - filtro);
      subida = 1 - (1 - subida) * llena;
      d[i] = filtro * env * subida;
      env *= cae;
    }
    // Los primeros rebotes, uno a cada lado por turnos
    forma.rebotes.forEach(([ms, g], k) => {
      const j = Math.round((ms / 1000) * sr) + (c === k % 2 ? 0 : Math.round(sr * 0.0011));
      if (j < largo) d[j] += (k % 2 === c ? 1 : 0.6) * g * (c ? -1 : 1);
    });
  }
  return ir;
}

/** Un canal con todos sus efectos. Lo usan las entradas de la Mesa y las pistas del reproductor. */
export class Canal {
  readonly entrada: GainNode;
  readonly salida: GainNode;
  readonly medidor: AnalyserNode;
  /** Lo que sale del canal (tras ecualizador, efectos y fader): para ver si tapa a otro */
  readonly espectro: AnalyserNode;
  private puerta: AudioWorkletNode | null;
  /** El de la Mesa sin espera (AudioWorklet) o, en las pistas del reproductor, el del navegador */
  private compresor: DynamicsCompressorNode | AudioWorkletNode;
  private maquillaje: GainNode;
  private bComp: Bloque;
  private preDist: GainNode;
  private moldeador: WaveShaperNode;
  private tonoDist: BiquadFilterNode;
  private nivelDist: GainNode;
  private bDist: Bloque;
  private graves: BiquadFilterNode;
  private medios: BiquadFilterNode;
  private agudos: BiquadFilterNode;
  private bEq: Bloque;
  private retChorus: DelayNode;
  private lfo: OscillatorNode;
  private hondura: GainNode;
  private bChorus: Bloque;
  private retDelay: DelayNode;
  private realim: GainNode;
  private bDelay: Bloque;
  private sala: ConvolverNode;
  private preRev: DelayNode;
  private bReverb: Bloque;
  /** Con qué tipo, tiempo y brillo está hecha la sala (se rehace al cambiar: cuesta un poco) */
  private salaHecha = "";
  private salaReloj: ReturnType<typeof setTimeout> | null = null;
  private driveHecho = -1;
  private panorama: StereoPannerNode;
  private volumen: GainNode;
  private compActivo = false;
  /** Lo último que ha dicho el compresor sin espera que está bajando (dB) */
  private reduccionWorklet = 0;

  /** `compresorSinEspera`: el compresor que no retrasa (hace falta haber cargado compresor.worklet.js) */
  constructor(
    private ctx: BaseAudioContext,
    conPuerta: boolean,
    compresorSinEspera = false,
  ) {
    const c = ctx;
    this.entrada = c.createGain();
    this.medidor = c.createAnalyser();
    this.medidor.fftSize = 1024;
    this.entrada.connect(this.medidor);

    this.puerta = conPuerta ? new AudioWorkletNode(c, "puerta-ruido", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] }) : null;

    if (compresorSinEspera) {
      // Ataque más corto que el 0,004 del navegador: el suyo cuenta hasta bajar 10 dB. Así comprime lo
      // mismo (medido con notas de prueba: menos de 1 dB de diferencia en cualquier cantidad)
      this.compresor = new AudioWorkletNode(c, "compresor-mesa", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: "explicit",
      });
      this.compresor.parameters.get("rodilla")!.value = 10;
      this.compresor.port.onmessage = (e: MessageEvent<number>) => {
        if (typeof e.data === "number") this.reduccionWorklet = e.data;
      };
    } else {
      const comp = c.createDynamicsCompressor();
      comp.knee.value = 10;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      this.compresor = comp;
    }
    this.maquillaje = c.createGain();
    this.compresor.connect(this.maquillaje);
    this.bComp = new Bloque(c, this.compresor, this.maquillaje);

    this.preDist = c.createGain();
    this.moldeador = c.createWaveShaper();
    this.moldeador.oversample = "4x";
    this.tonoDist = c.createBiquadFilter();
    this.tonoDist.type = "lowpass";
    this.nivelDist = c.createGain();
    this.preDist.connect(this.moldeador).connect(this.tonoDist).connect(this.nivelDist);
    this.bDist = new Bloque(c, this.preDist, this.nivelDist);

    this.graves = c.createBiquadFilter();
    this.graves.type = "lowshelf";
    this.graves.frequency.value = 120;
    this.medios = c.createBiquadFilter();
    this.medios.type = "peaking";
    this.medios.frequency.value = 800;
    this.medios.Q.value = 0.9;
    this.agudos = c.createBiquadFilter();
    this.agudos.type = "highshelf";
    this.agudos.frequency.value = 3500;
    this.graves.connect(this.medios).connect(this.agudos);
    this.bEq = new Bloque(c, this.graves, this.agudos);

    this.retChorus = c.createDelay(0.1);
    this.retChorus.delayTime.value = 0.018;
    this.lfo = c.createOscillator();
    this.hondura = c.createGain();
    this.lfo.connect(this.hondura).connect(this.retChorus.delayTime);
    this.lfo.start();
    this.bChorus = new Bloque(c, this.retChorus, this.retChorus);

    this.retDelay = c.createDelay(2);
    this.realim = c.createGain();
    const oscuro = c.createBiquadFilter();
    oscuro.type = "lowpass";
    oscuro.frequency.value = 3800;
    this.retDelay.connect(oscuro).connect(this.realim).connect(this.retDelay);
    this.bDelay = new Bloque(c, this.retDelay, this.retDelay);

    this.sala = c.createConvolver();
    this.preRev = c.createDelay(0.25);
    this.preRev.connect(this.sala);
    this.bReverb = new Bloque(c, this.preRev, this.sala);

    this.panorama = c.createStereoPanner();
    this.volumen = c.createGain();
    this.salida = this.volumen;
    this.espectro = c.createAnalyser();
    this.espectro.fftSize = 2048;
    this.espectro.smoothingTimeConstant = 0.6;
    this.volumen.connect(this.espectro);

    const tras = this.puerta ?? this.entrada;
    if (this.puerta) this.entrada.connect(this.puerta);
    tras.connect(this.bComp.entrada);
    this.bComp.salida.connect(this.bDist.entrada);
    this.bDist.salida.connect(this.bEq.entrada);
    this.bEq.salida.connect(this.bChorus.entrada);
    this.bChorus.salida.connect(this.bDelay.entrada);
    this.bDelay.salida.connect(this.bReverb.entrada);
    this.bReverb.salida.connect(this.panorama).connect(this.volumen);
  }

  aplicar(a: AjustesCanal) {
    const c = this.ctx;
    poner(this.entrada.gain, db(a.ganancia), c);
    if (this.puerta) {
      poner(this.puerta.parameters.get("activo")!, a.puerta.activo ? 1 : 0, c);
      poner(this.puerta.parameters.get("umbral")!, a.puerta.umbral, c);
    }

    const k = a.compresor;
    if (this.compresor instanceof AudioWorkletNode) {
      const p = this.compresor.parameters;
      poner(p.get("umbral")!, k.umbral, c);
      poner(p.get("razon")!, k.razon, c);
      // (el suyo cuenta hasta bajar del todo; el del navegador, hasta bajar 10 dB: la mitad da lo mismo)
      p.get("ataque")!.value = k.ataque / 2000;
      p.get("suelta")!.value = k.suelta / 1000;
    } else {
      poner(this.compresor.threshold, k.umbral, c);
      poner(this.compresor.ratio, k.razon, c);
      this.compresor.attack.value = Math.min(1, k.ataque / 1000);
      this.compresor.release.value = Math.min(1, k.suelta / 1000);
    }
    poner(this.maquillaje.gain, db(k.ganancia), c);
    this.bComp.insercion(k.activo);
    this.compActivo = k.activo;

    if (Math.abs(a.distorsion.drive - this.driveHecho) > 0.005) {
      this.moldeador.curve = curvaDistorsion(a.distorsion.drive);
      this.driveHecho = a.distorsion.drive;
    }
    poner(this.preDist.gain, 1 + a.distorsion.drive * 8, c);
    poner(this.tonoDist.frequency, 1500 + a.distorsion.tono * 6500, c);
    poner(this.nivelDist.gain, a.distorsion.nivel * 0.5, c);
    this.bDist.insercion(a.distorsion.activo);

    poner(this.graves.gain, a.ecualizador.graves, c);
    poner(this.medios.gain, a.ecualizador.medios, c);
    poner(this.agudos.gain, a.ecualizador.agudos, c);
    this.bEq.insercion(a.ecualizador.activo);

    poner(this.lfo.frequency, 0.2 + a.chorus.velocidad * 3, c);
    poner(this.hondura.gain, 0.0005 + a.chorus.profundidad * 0.006, c);
    this.bChorus.mezcla(a.chorus.activo, a.chorus.mezcla);

    poner(this.retDelay.delayTime, Math.min(1.9, Math.max(0.05, a.delay.tiempo / 1000)), c);
    poner(this.realim.gain, Math.min(0.85, a.delay.repeticiones), c);
    this.bDelay.mezcla(a.delay.activo, a.delay.mezcla);

    // La sala solo se rehace si cambia de verdad (cuesta un poco): la primera vez al momento y, si se
    // está moviendo un mando, al soltarlo un poco
    const rv = a.reverb;
    const clave = `${rv.tipo}|${rv.tiempo.toFixed(1)}|${rv.brillo.toFixed(2)}`;
    if (clave !== this.salaHecha) {
      const hacer = () => {
        this.salaReloj = null;
        this.sala.buffer = respuestaSala(c, rv.tipo, rv.tiempo, rv.brillo);
      };
      if (this.salaReloj) clearTimeout(this.salaReloj);
      if (!this.salaHecha) hacer();
      else this.salaReloj = setTimeout(hacer, 120);
      this.salaHecha = clave;
    }
    poner(this.preRev.delayTime, Math.max(0, Math.min(0.2, rv.predelay / 1000)), c);
    this.bReverb.mezcla(rv.activo, rv.mezcla);

    poner(this.panorama.pan, a.panorama, c);
    poner(this.volumen.gain, a.silencio ? 0 : a.volumen, c);
  }

  /** Lo que está bajando el compresor ahora (dB, 0 o negativo; 0 si está apagado) */
  reduccion(): number {
    if (!this.compActivo) return 0;
    if (this.compresor instanceof AudioWorkletNode) return this.reduccionWorklet;
    const r = this.compresor.reduction as number | AudioParam;
    return typeof r === "number" ? r : (r?.value ?? 0);
  }

  parar() {
    if (this.salaReloj) clearTimeout(this.salaReloj);
    try {
      this.lfo.stop();
    } catch {
      /* ya parado */
    }
  }
}

/** El limitador del navegador (espera ~6 ms a ver venir los picos): solo si no hay AudioWorklet */
function limitadorDelNavegador(ctx: AudioContext): DynamicsCompressorNode {
  const l = ctx.createDynamicsCompressor();
  l.threshold.value = -3;
  l.ratio.value = 20;
  l.knee.value = 0;
  l.attack.value = 0.001;
  l.release.value = 0.1;
  return l;
}

type Oyente = (e: EstadoMesa) => void;

/** Lo que graba una toma: el grabador, lo que lleva y cuándo empezó (reloj de la Mesa, s) */
interface Grabador {
  nodo: AudioWorkletNode;
  trozos: Float32Array[];
  inicio: number | null;
  /** Por dónde le llega el sonido: la salida de la Mesa o, con el piano aparte, su propia copia */
  entrada: AudioNode;
  /** Con el piano aparte: el volumen general y el limitador de esa copia */
  general?: GainNode;
  limitador?: AudioNode;
}
/** Lo grabado: intercalado (izquierda, derecha…) y su frecuencia */
export interface Grabado {
  muestras: Float32Array;
  frecuencia: number;
  /** Cuándo empezó (reloj del sonido de la Mesa, segundos) */
  inicio: number;
}
/** Lo tocado en el piano: su sonido, aparte del de la otra entrada, y sus notas (contadas desde su primera muestra) */
export type GrabadoPiano = Grabado & { notas: NotasPiano };

export class Mesa {
  ctx: AudioContext | null = null;
  estado: EstadoMesa = "apagada";
  /** Cuántas entradas da la interfaz al navegador (1 o 2) */
  entradas = 0;
  /** El nombre de la entrada (lo da el navegador) */
  nombreEntrada = "";
  private flujo: MediaStream | null = null;
  private fuente: MediaStreamAudioSourceNode | null = null;
  private canales: Canal[] = [];
  /** Por dónde sale cada entrada de la interfaz: de aquí va a su equipo o, si no lleva, a su canal */
  private separador: ChannelSplitterNode | null = null;
  /** Los dos lados del aparato juntados en uno (la voz una vez, por INPUT 1): micro USB o del aparato */
  private mono: GainNode | null = null;
  /** Cuántos lados da el aparato (1 o 2) */
  private ladosAparato = 1;
  /** Una sola entrada, porque así se graba (micro USB o del aparato) */
  private unica = false;
  /** Los dos lados traían lo mismo (un micro USB que manda la voz por los dos): se han juntado solos */
  juntadas = false;
  /** Lo que mira si los dos lados traen lo mismo (con interfaz, al encender) */
  private vigia: { reloj: ReturnType<typeof setInterval>; separa: ChannelSplitterNode } | null = null;
  /** El ampli y la pedalera de cada entrada (null: no lleva) */
  private equipos: ({ tipo: EquipoId; cadena: CadenaEquipo } | null)[] = [null, null];
  /**
   * El piano de cola en una entrada: suena por un canal estéreo (como los de las pistas) que ocupa el
   * sitio del de la entrada mientras está enchufado; `mono` es el de la entrada, para volver a él
   */
  private pianos: ({ canal: Canal; mono: Canal; directo: GainNode } | null)[] = [null, null];
  /** El piano de cola (uno para toda la Mesa) y cómo dejar de escuchar al piano USB */
  private piano: PianoCola | null = null;
  private quitarMidi: (() => void) | null = null;
  /** Los procesadores sin espera que se han podido cargar: los usan también los equipos */
  private modulos = { puerta: false, compresor: false };
  private general: GainNode | null = null;
  private medidorGeneral: AnalyserNode | null = null;
  private medidoresLado: [AnalyserNode, AnalyserNode] | null = null;
  /** La salida de la Mesa (ya limitada): de aquí se graba la toma */
  private salida: AudioNode | null = null;
  /** Lo que va a los cascos (después de donde se graba): a 0 para no oírse */
  private escucha: GainNode | null = null;
  private escuchar = true;
  private grabador: Grabador | null = null;
  /** Con el piano enchufado, él va a su propio grabador (y `grabador` se queda con la otra entrada) */
  private grabadorPiano: Grabador | null = null;
  /** Lo que se toca en el piano mientras se graba */
  private tocado: { eventos: EventoPiano[]; pedal: boolean } = { eventos: [], pedal: false };
  /** Si se ha podido cargar el limitador sin espera */
  private sinEspera = false;
  /** Los últimos ajustes puestos: con los del piano se vuelve a sacar su sonido igual */
  private puestos: AjustesMesa | null = null;
  private oyentes = new Set<Oyente>();
  private datos = new Float32Array(1024);

  alCambiar(f: Oyente): () => void {
    this.oyentes.add(f);
    return () => this.oyentes.delete(f);
  }

  private cambiar(e: EstadoMesa) {
    this.estado = e;
    this.oyentes.forEach((f) => f(e));
  }

  /**
   * Hay que llamarlo desde un toque (el iPhone no deja sonar ni escuchar si no). `unaEntrada`: micro USB
   * o del aparato (la voz entra una vez, por INPUT 1).
   */
  async encender(ajustes: AjustesMesa, opciones: { unaEntrada?: boolean } = {}): Promise<EstadoMesa> {
    if (this.estado === "encendida" || this.estado === "abriendo") return this.estado;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined") {
      this.cambiar("sin-soporte");
      return this.estado;
    }
    this.cambiar("abriendo");
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const reanudar = ctx.resume();
    try {
      // En el iPhone: tocar y grabar a la vez (si no, al sonar la canción se corta el micro)
      const sesion = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (sesion) sesion.type = "play-and-record";
    } catch {
      /* navegador sin audioSession */
    }
    try {
      const pedido = pedirAudio();
      const audio = typeof pedido.audio === "object" ? pedido.audio : {};
      // `latency`: la entrada con el búfer más corto que tenga (donde el navegador lo deja elegir)
      this.flujo = await navigator.mediaDevices.getUserMedia({ audio: { ...audio, channelCount: { ideal: 2 }, latency: { ideal: 0 } } as MediaTrackConstraints });
      apuntarMicro(this.flujo);
    } catch (e) {
      const nombre = (e as DOMException)?.name;
      await ctx.close().catch(() => undefined);
      this.cambiar(nombre === "NotAllowedError" || nombre === "SecurityError" ? "denegada" : "error");
      return this.estado;
    }
    await reanudar.catch(() => undefined);

    let conPuerta = true;
    try {
      await ctx.audioWorklet.addModule("/puerta.worklet.js");
    } catch {
      conPuerta = false;
    }
    let sinEspera = true;
    try {
      await ctx.audioWorklet.addModule("/limitador.worklet.js");
    } catch {
      sinEspera = false;
    }
    let compresorSinEspera = true;
    try {
      await ctx.audioWorklet.addModule("/compresor.worklet.js");
    } catch {
      compresorSinEspera = false;
    }

    const pista = this.flujo.getAudioTracks()[0];
    this.nombreEntrada = pista?.label ?? "";
    this.fuente = ctx.createMediaStreamSource(this.flujo);
    this.ladosAparato = Math.min(2, Math.max(1, this.fuente.channelCount, pista?.getSettings().channelCount ?? 1));
    const separador = ctx.createChannelSplitter(2);
    this.separador = separador;
    // Para una sola entrada: los dos lados en uno (la media de los dos), que el separador deja en INPUT 1
    const mono = ctx.createGain();
    mono.channelCount = 1;
    mono.channelCountMode = "explicit";
    mono.channelInterpretation = "speakers";
    mono.connect(separador);
    this.mono = mono;
    this.unica = !!opciones.unaEntrada;
    this.juntadas = false;
    this.conectarFuente();
    this.modulos = { puerta: conPuerta, compresor: compresorSinEspera };
    this.equipos = [null, null];

    this.general = ctx.createGain();
    this.sinEspera = sinEspera;
    const limitador = this.nuevoLimitador(ctx);
    this.medidorGeneral = ctx.createAnalyser();
    this.medidorGeneral.fftSize = 1024;
    // Los cascos, después de donde se graba: sin oírse, REC graba igual
    this.escuchar = leerEscucha();
    this.escucha = ctx.createGain();
    this.escucha.gain.value = this.escuchar ? 1 : 0;
    this.general.connect(limitador).connect(this.medidorGeneral).connect(this.escucha).connect(ctx.destination);
    this.medidoresLado = medidoresPorLado(ctx, limitador);
    this.salida = limitador;

    this.canales = [0, 1].map((i) => {
      const canal = new Canal(ctx, conPuerta, compresorSinEspera);
      separador.connect(canal.entrada, i);
      canal.salida.connect(this.general!);
      return canal;
    });
    this.ctx = ctx;
    this.aplicar(ajustes);
    this.cambiar("encendida");
    this.vigilarIguales();
    return this.estado;
  }

  private nuevoLimitador(ctx: AudioContext): AudioNode {
    return this.sinEspera ? new AudioWorkletNode(ctx, "limitador-mesa", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }) : limitadorDelNavegador(ctx);
  }

  // ---------- Una entrada o dos ----------
  /** Lo que entra va tal cual (dos entradas) o juntado en uno (la voz una vez, por INPUT 1) */
  private conectarFuente() {
    const { fuente, separador, mono } = this;
    if (!fuente || !separador || !mono) return;
    try {
      fuente.disconnect();
    } catch {
      /* ya estaba suelta */
    }
    const una = this.unica || this.juntadas;
    fuente.connect(una ? mono : separador);
    if (this.vigia) fuente.connect(this.vigia.separa);
    this.entradas = una ? 1 : this.ladosAparato;
  }

  /** Micro USB o del aparato: una sola entrada; con interfaz, las dos (salvo que traigan lo mismo) */
  unaEntrada(si: boolean) {
    if (this.unica === si && !(!si && this.juntadas)) return;
    this.unica = si;
    this.juntadas = false;
    this.conectarFuente();
    this.vigilarIguales();
    this.oyentes.forEach((f) => f(this.estado));
  }

  /**
   * Con interfaz y dos lados: si traen exactamente lo mismo durante un par de segundos con sonido (un
   * micro USB que manda la voz por los dos), se juntan en INPUT 1. Si no, la voz entraría dos veces y la
   * copia de INPUT 2, con sus propios efectos, taparía los de INPUT 1. Si traen cosas distintas, se deja.
   */
  private vigilarIguales() {
    this.dejarDeVigilar();
    const { ctx, fuente } = this;
    if (!ctx || !fuente || this.unica || this.juntadas || this.ladosAparato < 2) return;
    const separa = ctx.createChannelSplitter(2);
    const lados = [ctx.createAnalyser(), ctx.createAnalyser()];
    lados.forEach((a, i) => {
      a.fftSize = 2048;
      separa.connect(a, i);
    });
    fuente.connect(separa);
    const a = new Float32Array(2048);
    const b = new Float32Array(2048);
    let iguales = 0;
    let distintas = 0;
    const reloj = setInterval(() => {
      lados[0].getFloatTimeDomainData(a);
      lados[1].getFloatTimeDomainData(b);
      let ea = 0;
      let eb = 0;
      let ed = 0;
      for (let i = 0; i < a.length; i++) {
        ea += a[i] * a[i];
        eb += b[i] * b[i];
        const d = a[i] - b[i];
        ed += d * d;
      }
      // (en silencio, o con un lado callado, no se sabe: se espera)
      const silencio = a.length * 1e-6;
      if (ea < silencio || eb < silencio) return;
      if (ed < 1e-3 * (ea + eb)) {
        iguales++;
        distintas = 0;
      } else if (ed > 0.02 * (ea + eb)) {
        distintas++;
        iguales = 0;
      }
      if (distintas >= 8) return this.dejarDeVigilar();
      // (no a mitad de una toma: cambiaría cómo suena lo que se graba)
      if (iguales >= 8 && !this.grabando) {
        this.dejarDeVigilar();
        this.juntadas = true;
        this.conectarFuente();
        this.oyentes.forEach((f) => f(this.estado));
      }
    }, 250);
    this.vigia = { reloj, separa };
  }

  private dejarDeVigilar() {
    if (!this.vigia) return;
    clearInterval(this.vigia.reloj);
    try {
      this.fuente?.disconnect(this.vigia.separa);
    } catch {
      /* ya estaba suelto */
    }
    this.vigia.separa.disconnect();
    this.vigia = null;
  }

  /** Oírse (o no) en los cascos: lo que tocas sigue entrando, midiéndose y grabándose. */
  oirse(si: boolean) {
    this.escuchar = si;
    if (this.escucha && this.ctx) poner(this.escucha.gain, si ? 1 : 0, this.ctx);
    if (this.ctx) for (const p of this.pianos) if (p) poner(p.directo.gain, si ? 0 : 1, this.ctx);
  }

  /** ¿Te oyes en los cascos? */
  get oyendose() {
    return this.escuchar;
  }

  aplicar(a: AjustesMesa) {
    if (!this.ctx || !this.general) return;
    this.puestos = a;
    // (primero lo enchufado: el piano cambia el canal de su entrada, que luego recibe sus ajustes)
    this.ponerEquipos(a.equipos);
    this.canales.forEach((c, i) => c.aplicar(conMaestros(a.canales[i], a.maestros)));
    poner(this.general.gain, generalEntradas(a), this.ctx);
    // (lo que se graba aparte va al mismo volumen)
    for (const g of [this.grabador, this.grabadorPiano]) if (g?.general) poner(g.general.gain, generalEntradas(a), this.ctx);
  }

  // ---------- El ampli y la pedalera de cada entrada ----------
  /** Enchufa (o quita) el equipo de cada entrada, entre la interfaz y su canal. Solo toca lo que cambia. */
  private ponerEquipos(tipos: AjustesMesa["equipos"]) {
    const ctx = this.ctx;
    const separador = this.separador;
    const general = this.general;
    if (!ctx || !separador || !general) return;
    const antes = this.pianoCola;
    [0, 1].forEach((i) => {
      const quiere = tipos?.[i] ?? null;
      const hay = this.equipos[i];
      const conPiano = this.pianos[i];
      if ((conPiano ? "piano" : (hay?.tipo ?? null)) === quiere) return;
      // Fuera el piano: vuelve el canal de la entrada (la interfaz se le conecta abajo)
      if (conPiano) {
        this.piano?.salida.disconnect(conPiano.canal.entrada);
        conPiano.canal.salida.disconnect();
        conPiano.directo.disconnect();
        conPiano.canal.parar();
        this.canales[i] = conPiano.mono;
        this.pianos[i] = null;
      } else {
        try {
          separador.disconnect(hay ? hay.cadena.entrada : this.canales[i].entrada, i);
        } catch {
          /* ya estaba suelto */
        }
      }
      if (hay) {
        hay.cadena.salida.disconnect();
        hay.cadena.parar();
        this.equipos[i] = null;
      }
      const canal = this.canales[i];
      if (quiere === "piano") {
        // La interfaz no entra por aquí: entra el piano de cola, en estéreo
        const estereo = new Canal(ctx, false, false);
        estereo.salida.connect(general);
        // El piano lo hace la Mesa: se oye siempre, también sin «oírse» (que es para no oír la interfaz)
        const directo = ctx.createGain();
        directo.gain.value = this.escuchar ? 0 : 1;
        estereo.salida.connect(directo).connect(ctx.destination);
        this.pianoDe(ctx).salida.connect(estereo.entrada);
        this.pianos[i] = { canal: estereo, mono: canal, directo };
        this.canales[i] = estereo;
      } else if (quiere) {
        const cadena = new CadenaEquipo(ctx, quiere, this.modulos);
        // Con los mandos como los dejaste (los mismos que en el afinador)
        cadena.aplicar(leerEquipo(quiere));
        separador.connect(cadena.entrada, i);
        cadena.salida.connect(canal.entrada);
        this.equipos[i] = { tipo: quiere, cadena };
      } else {
        separador.connect(canal.entrada, i);
        this.equipos[i] = null;
      }
      // (a mitad de una toma con el piano aparte: lo recién enchufado, a su grabador)
      if (this.grabadorPiano) this.aSuGrabador(i);
    });
    // Sin piano en ninguna entrada: se deja de escuchar al piano USB (lo cargado se queda para la próxima)
    if (!this.pianos.some(Boolean) && this.quitarMidi) {
      this.quitarMidi();
      this.quitarMidi = null;
      this.piano?.silencio();
    }
    // (la pantalla del piano se entera de que hay piano o deja de haberlo)
    if (this.pianoCola !== antes) this.oyentes.forEach((f) => f(this.estado));
  }

  /** El piano de cola de esta Mesa (se crea y empieza a cargar la primera vez que se enchufa) */
  private pianoDe(ctx: AudioContext): PianoCola {
    if (!this.piano) {
      this.piano = new PianoCola(ctx);
      void this.piano.cargar();
    }
    const piano = this.piano;
    this.quitarMidi ??= escucharMidi((d, hora) => piano.recibir(d, hora));
    return piano;
  }

  /** El piano de cola, si hay alguno enchufado (para su pantalla: components/PianoMesa) */
  get pianoCola(): PianoCola | null {
    return this.pianos.some(Boolean) ? this.piano : null;
  }

  /** Los mandos del ampli y de los pedales de una entrada: los mueve su pantalla (components/Equipo) */
  aplicarEquipo(i: number, a: AjustesEquipo) {
    this.equipos[i]?.cadena.aplicar(a);
  }

  /** Lo que llega de la guitarra al equipo de una entrada (pico, 0–1): para la luz del ampli */
  nivelEquipo(i: number): number {
    return picoDe(this.equipos[i]?.cadena.medidor ?? null, this.datos);
  }

  // ---------- Grabar lo que tocas (REC) ----------
  get grabando() {
    return this.grabador !== null;
  }

  /**
   * Empieza a grabar la salida de la Mesa (hace falta tenerla encendida). Con el piano enchufado, se
   * graban a la vez y por separado él y la otra entrada: son dos pistas distintas.
   */
  async empezarToma(): Promise<boolean> {
    const ctx = this.ctx;
    if (!ctx || !this.salida || this.grabador) return false;
    try {
      await ctx.audioWorklet.addModule("/toma.worklet.js");
    } catch {
      return false;
    }
    // (mientras se cargaba se ha podido apagar la Mesa o volver a tocar REC)
    if (this.ctx !== ctx || !this.salida || this.grabador) return false;
    const piano = this.pianoCola;
    if (piano) {
      this.grabador = this.nuevoGrabador(ctx, true);
      this.grabadorPiano = this.nuevoGrabador(ctx, true);
      [0, 1].forEach((i) => this.aSuGrabador(i));
      const tocado = { eventos: [] as EventoPiano[], pedal: piano.pedal };
      this.tocado = tocado;
      piano.alTocar = (e) => tocado.eventos.push(e);
    } else this.grabador = this.nuevoGrabador(ctx, false);
    this.grabador.nodo.port.postMessage("empezar");
    this.grabadorPiano?.nodo.port.postMessage("empezar");
    return true;
  }

  /** Un grabador: de la salida de la Mesa o, `aparte`, de lo que se le enchufe (con el mismo volumen general y limitador) */
  private nuevoGrabador(ctx: AudioContext, aparte: boolean): Grabador {
    const nodo = new AudioWorkletNode(ctx, "clavija-toma", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: "explicit" });
    const g: Grabador = { nodo, trozos: [], inicio: null, entrada: this.salida! };
    if (aparte) {
      g.general = ctx.createGain();
      g.general.gain.value = this.puestos ? generalEntradas(this.puestos) : 1;
      g.limitador = this.nuevoLimitador(ctx);
      g.general.connect(g.limitador).connect(nodo);
      g.entrada = g.general;
    } else this.salida!.connect(nodo);
    nodo.port.onmessage = (e: MessageEvent) => {
      if (e.data instanceof Float32Array) g.trozos.push(e.data);
      else if (typeof e.data?.inicio === "number") g.inicio = e.data.inicio;
    };
    // Sin salida conectada algunos navegadores no lo hacen funcionar (no suena: no escribe nada)
    nodo.connect(ctx.destination);
    return g;
  }

  /** El canal de una entrada, al grabador que le toca: el del piano o el de lo demás */
  private aSuGrabador(i: number) {
    const a = this.pianos[i] ? this.grabadorPiano : this.grabador;
    const otro = this.pianos[i] ? this.grabador : this.grabadorPiano;
    const salida = this.canales[i]?.salida;
    if (!salida || !a || !otro) return;
    try {
      salida.disconnect(otro.entrada);
    } catch {
      /* no estaba en ese */
    }
    salida.connect(a.entrada);
  }

  /** Para de grabar y devuelve lo grabado; con el piano enchufado, él y sus notas, aparte (`piano`). */
  async pararToma(): Promise<(Grabado & { piano?: GrabadoPiano }) | null> {
    const { ctx, grabador, grabadorPiano, tocado } = this;
    if (!grabador || !ctx) return null;
    this.grabador = null;
    this.grabadorPiano = null;
    if (this.piano) this.piano.alTocar = null;
    // Los mandos del canal del piano: con ellos se podrá volver a sacar su sonido
    const i = this.pianos.findIndex(Boolean);
    const a = this.puestos;
    const canal = a && i >= 0 ? { canal: conMaestros(a.canales[i], a.maestros), general: generalEntradas(a) } : undefined;
    const [resto, piano] = await Promise.all([this.recoger(ctx, grabador), grabadorPiano ? this.recoger(ctx, grabadorPiano) : null]);
    if (!piano) return resto;
    const final = piano.inicio + piano.muestras.length / 2 / piano.frecuencia;
    const notas = notasDeEventos(tocado.eventos, piano.inicio, final, tocado.pedal);
    return { ...resto, piano: { ...piano, notas: canal ? { ...notas, canal } : notas } };
  }

  /** Para un grabador y junta lo que llevaba */
  private recoger(ctx: AudioContext, g: Grabador): Promise<Grabado> {
    const { nodo } = g;
    return new Promise((listo) => {
      const acabar = () => {
        nodo.port.onmessage = null;
        nodo.disconnect();
        if (g.general) {
          this.canales.forEach((c) => {
            try {
              c.salida.disconnect(g.entrada);
            } catch {
              /* no estaba en ese */
            }
          });
          g.general.disconnect();
          g.limitador?.disconnect();
        } else {
          try {
            g.entrada.disconnect(nodo);
          } catch {
            /* ya desconectada (la Mesa se apagó) */
          }
        }
        const total = g.trozos.reduce((n, t) => n + t.length, 0);
        const muestras = new Float32Array(total);
        let i = 0;
        for (const t of g.trozos) {
          muestras.set(t, i);
          i += t.length;
        }
        g.trozos = [];
        // (sin su aviso de cuándo empezó —el grabador de antes, aún guardado en el aparato—, a ojo)
        listo({ muestras, frecuencia: ctx.sampleRate, inicio: g.inicio ?? ctx.currentTime - total / 2 / ctx.sampleRate });
      };
      const antes = nodo.port.onmessage;
      nodo.port.onmessage = (e: MessageEvent) => {
        if (e.data === "parado") acabar();
        else antes?.call(nodo.port, e);
      };
      nodo.port.postMessage("parar");
      // Por si el hilo de audio ya no contesta
      setTimeout(() => nodo.port.onmessage && acabar(), 600);
    });
  }

  /** Lo que tarda el sonido de la interfaz en llegar a la Mesa (segundos) */
  retrasoEntrada(): number {
    if (!this.ctx) return 0;
    const entrada = (this.flujo?.getAudioTracks()[0]?.getSettings() as MediaTrackSettings & { latency?: number })?.latency ?? 0;
    return entrada + this.ctx.baseLatency;
  }

  apagar() {
    for (const g of [this.grabador, this.grabadorPiano]) g?.nodo.disconnect();
    this.grabador = null;
    this.grabadorPiano = null;
    this.puestos = null;
    this.salida = null;
    this.escucha = null;
    this.canales.forEach((c) => c.parar());
    this.canales = [];
    this.equipos.forEach((e) => e?.cadena.parar());
    this.equipos = [null, null];
    // (el canal del piano está en `canales`: ya se ha parado; el de la entrada se queda sin usar)
    this.pianos.forEach((p) => p?.mono.parar());
    this.pianos = [null, null];
    this.quitarMidi?.();
    this.quitarMidi = null;
    if (this.piano) {
      this.piano.parar();
      this.piano = null;
      soltarSonidos();
    }
    this.dejarDeVigilar();
    this.separador = null;
    this.mono = null;
    this.juntadas = false;
    this.flujo?.getTracks().forEach((p) => p.stop());
    this.flujo = null;
    this.fuente = null;
    this.general = null;
    this.medidorGeneral = null;
    this.medidoresLado = null;
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.entradas = 0;
    this.cambiar("apagada");
  }

  /** Al volver a la app: el iPhone suspende el audio. */
  async reanudar() {
    if (this.ctx && this.ctx.state !== "running") await this.ctx.resume().catch(() => undefined);
  }

  /** Lo que baja ahora el compresor de cada entrada (dB, 0 o negativo) */
  reducciones(): number[] {
    return this.canales.map((c) => c.reduccion());
  }

  /** Picos (0–1) de cada entrada (ya con su ganancia) y de la salida. */
  niveles(): { canales: number[]; general: number; izq: number; der: number } {
    const [l, r] = this.medidoresLado ?? [null, null];
    return {
      canales: this.canales.map((c) => picoDe(c.medidor, this.datos)),
      general: picoDe(this.medidorGeneral, this.datos),
      izq: picoDe(l, this.datos),
      der: picoDe(r, this.datos),
    };
  }

  /** Lo que tarda en oírse lo que tocas, en ms (lo que el navegador sabe). */
  retrasoMs(): number | null {
    if (!this.ctx) return null;
    const entrada = (this.flujo?.getAudioTracks()[0]?.getSettings() as MediaTrackSettings & { latency?: number })?.latency ?? 0;
    const salida = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0;
    return Math.round((this.ctx.baseLatency + salida + entrada) * 1000);
  }
}

/** La Mesa de la app (una sola). */
export const mesa = new Mesa();
