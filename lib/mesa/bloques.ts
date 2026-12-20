// Las piezas de los efectos de la Mesa que usan también otros (el piano, lib/piano/efectos): mover un
// mando sin chasquidos, un efecto que se enchufa y se desenchufa, las salas y el limitador.

import { REVERB_MAX_TIEMPO, type TipoSala } from "./ajustes";

const SUAVE = 0.03;
export const db = (v: number) => Math.pow(10, v / 20);

export function poner(p: AudioParam, v: number, ctx: BaseAudioContext) {
  p.setTargetAtTime(v, ctx.currentTime, SUAVE);
}

/**
 * Un efecto que se puede quitar. «Inserción»: o pasa por el efecto o no (compresor, distorsión,
 * ecualizador). «Mezcla»: el sonido limpio sigue y se le suma el efecto (chorus, delay, reverb).
 * Apagado, el efecto se desenchufa (tras fundirse) y no gasta: con 8 canales importa.
 */
export class Bloque {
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
export function respuestaSala(ctx: BaseAudioContext, tipo: TipoSala, tiempo: number, brillo: number): AudioBuffer {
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

/** El limitador del navegador (espera ~6 ms a ver venir los picos): solo si no hay AudioWorklet */
export function limitadorDelNavegador(ctx: BaseAudioContext): DynamicsCompressorNode {
  const l = ctx.createDynamicsCompressor();
  l.threshold.value = -3;
  l.ratio.value = 20;
  l.knee.value = 0;
  l.attack.value = 0.001;
  l.release.value = 0.1;
  return l;
}

/** El limitador de la Mesa: el que no espera si se ha podido cargar (public/limitador.worklet.js) o el del navegador */
export const nuevoLimitador = (ctx: BaseAudioContext, sinEspera: boolean): AudioNode =>
  sinEspera ? new AudioWorkletNode(ctx, "limitador-mesa", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }) : limitadorDelNavegador(ctx);
