// Los efectos del piano de cola, entre sus cuerdas y la Mesa: la resonancia del pedal, la tapa, un
// ecualizador de cuatro bandas, el compresor, la anchura y la sala. Todo a cero deja pasar el sonido tal
// cual (los filtros a 0 dB no tocan nada) y nada espera: no se suma retraso al tocar.
// Vale igual en directo que para volver a sacar el sonido de una toma (OfflineAudioContext).

import { Bloque, db, poner, respuestaSala } from "../mesa/bloques";
import type { AjustesPiano } from "./ajustes";

/** Lo que dura cada sala (s) */
const DURA = { habitacion: 0.7, sala: 1.9, placa: 2.1, catedral: 4.2 } as const;
/** Lo fuerte que suenan las cuerdas que responden, con la rueda a tope (medido: unos 8 dB por debajo de lo tocado) */
const RESPUESTA = 0.15;
/** Lo que se baja con el compresor a tope para que tocar normal suene igual de fuerte con o sin él (dB, medido): comprimir no es subir */
const DE_MAS = 7;

/**
 * Las cuerdas con los apagadores levantados: cada una es un tono con sus armónicos que se apaga poco a
 * poco (los graves, mucho más despacio). Al pasar por aquí lo que tocas, solo responden las que coinciden
 * con alguna de sus notas o de sus armónicos, como en un piano de verdad. Se calcula una vez, a ratos:
 * es medio segundo de cuentas (más en un móvil) y la pantalla no puede quedarse parada.
 */
const hechas = new Map<number, Promise<AudioBuffer>>();
function cuerdas(ctx: BaseAudioContext): Promise<AudioBuffer> {
  const ya = hechas.get(ctx.sampleRate) ?? calcularCuerdas(ctx);
  hechas.set(ctx.sampleRate, ya);
  return ya;
}
async function calcularCuerdas(ctx: BaseAudioContext): Promise<AudioBuffer> {
  const sr = ctx.sampleRate;
  const largo = Math.round(3.2 * sr);
  const b = ctx.createBuffer(2, largo, sr);
  const lados = [b.getChannelData(0), b.getChannelData(1)];
  let azar = 12345;
  const alAzar = () => (azar = (azar * 16807) % 2147483647) / 2147483647;
  // (hasta Mi6: de ahí arriba no hay apagadores, esas cuerdas ya suenan siempre)
  let descanso = performance.now();
  for (let n = 21; n < 89; n++) {
    if (performance.now() - descanso > 10) {
      await new Promise((ok) => setTimeout(ok, 0));
      descanso = performance.now();
    }
    const f0 = 440 * 2 ** ((n - 69) / 12);
    const dura = 6.5 * 2 ** (-(n - 21) / 30);
    const sitio = (n - 21) / 68;
    for (let h = 1; h <= 6 && f0 * h < 7500; h++) {
      const w = (2 * Math.PI * f0 * h) / sr;
      const cae = 6.91 / ((dura / (1 + 0.4 * (h - 1))) * sr);
      const fin = Math.min(largo, Math.ceil(6.91 / cae));
      const r = Math.exp(-cae);
      const k1 = 2 * Math.cos(w) * r;
      const k2 = r * r;
      const fase = alAzar() * 2 * Math.PI;
      lados.forEach((d, c) => {
        // (los graves, más a la izquierda; los agudos, más a la derecha; y cada oído con su fase)
        const g = (c ? 0.55 + 0.45 * sitio : 1 - 0.45 * sitio) / h;
        const p = fase + c * 1.3;
        let y2 = g * Math.sin(p - 2 * w) * Math.exp(2 * cae);
        let y1 = g * Math.sin(p - w) * Math.exp(cae);
        for (let i = 0; i < fin; i++) {
          const y = k1 * y1 - k2 * y2;
          d[i] += y;
          y2 = y1;
          y1 = y;
        }
      });
    }
  }
  // Entra en 12 ms (las cuerdas tardan en ponerse a vibrar) y se va del todo al final
  const sube = Math.round(0.012 * sr);
  const baja = Math.round(0.5 * sr);
  for (const d of lados) {
    for (let i = 0; i < sube; i++) d[i] *= i / sube;
    for (let i = 0; i < baja; i++) d[largo - 1 - i] *= i / baja;
  }
  return b;
}

export class CadenaPiano {
  readonly entrada: GainNode;
  readonly salida: GainNode;
  private llave: GainNode;
  private responden: ConvolverNode;
  private apagador: GainNode;
  private resonancia: GainNode;
  private tapa: BiquadFilterNode[];
  private cuerpoTapa: BiquadFilterNode;
  private eq: Record<keyof AjustesPiano["eq"], BiquadFilterNode>;
  private compresor: DynamicsCompressorNode | AudioWorkletNode;
  private nivelComp: GainNode;
  private bComp: Bloque;
  private anchos: { juntos: GainNode[]; cruzados: GainNode[] };
  private sala: ConvolverNode;
  private bSala: Bloque;
  private salaHecha = "";
  private conCuerdas = false;
  /** Cuando está todo calculado (las cuerdas que responden): antes de eso suena igual, sin ellas */
  preparada: Promise<void> = Promise.resolve();
  private puesto = false;

  /** `compresorSinEspera`: hace falta haber cargado compresor.worklet.js */
  constructor(
    private ctx: BaseAudioContext,
    compresorSinEspera: boolean,
  ) {
    const c = ctx;
    const filtro = (tipo: BiquadFilterType, f: number, q = 0.7) => {
      const x = c.createBiquadFilter();
      x.type = tipo;
      x.frequency.value = f;
      x.Q.value = q;
      return x;
    };
    this.entrada = c.createGain();
    this.entrada.channelCount = 2;
    this.entrada.channelCountMode = "explicit";
    const suma = c.createGain();
    this.entrada.connect(suma);

    // La resonancia: con el pedal pisado, lo tocado llega a las demás cuerdas; al levantarlo, se apagan
    this.llave = c.createGain();
    this.llave.gain.value = 0;
    this.responden = c.createConvolver();
    this.apagador = c.createGain();
    this.apagador.gain.value = 0;
    this.resonancia = c.createGain();
    this.resonancia.gain.value = 0;
    this.responden.connect(this.apagador).connect(this.resonancia).connect(suma);

    // La tapa: al cerrarla se van los agudos y queda el cuerpo
    this.tapa = [filtro("highshelf", 1500), filtro("highshelf", 5200)];
    this.cuerpoTapa = filtro("peaking", 280);
    this.eq = { graves: filtro("lowshelf", 110), cuerpo: filtro("peaking", 320, 0.9), presencia: filtro("peaking", 3000, 0.8), aire: filtro("highshelf", 8500) };
    suma.connect(this.tapa[0]).connect(this.tapa[1]).connect(this.cuerpoTapa).connect(this.eq.graves).connect(this.eq.cuerpo).connect(this.eq.presencia).connect(this.eq.aire);

    if (compresorSinEspera) {
      const k = new AudioWorkletNode(c, "compresor-mesa", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: "explicit" });
      k.parameters.get("rodilla")!.value = 10;
      // (más lento que el de la voz: deja pasar el golpe del martillo)
      k.parameters.get("ataque")!.value = 0.012;
      k.parameters.get("suelta")!.value = 0.22;
      this.compresor = k;
    } else {
      const k = c.createDynamicsCompressor();
      k.knee.value = 10;
      k.attack.value = 0.02;
      k.release.value = 0.22;
      this.compresor = k;
    }
    this.nivelComp = c.createGain();
    this.compresor.connect(this.nivelComp);
    this.bComp = new Bloque(c, this.compresor, this.nivelComp);
    this.eq.aire.connect(this.bComp.entrada);

    // La anchura: cada lado con un poco del otro (a favor, más estrecho; en contra, más ancho)
    const separa = c.createChannelSplitter(2);
    const junta = c.createChannelMerger(2);
    const g = (v: number) => {
      const x = c.createGain();
      x.gain.value = v;
      return x;
    };
    this.anchos = { juntos: [g(1), g(1)], cruzados: [g(0), g(0)] };
    this.bComp.salida.connect(separa);
    [0, 1].forEach((i) => {
      separa.connect(this.anchos.juntos[i], i).connect(junta, 0, i);
      separa.connect(this.anchos.cruzados[i], i).connect(junta, 0, 1 - i);
    });

    this.sala = c.createConvolver();
    this.bSala = new Bloque(c, this.sala, this.sala);
    junta.connect(this.bSala.entrada);
    this.salida = this.bSala.salida;
  }

  aplicar(a: AjustesPiano) {
    const c = this.ctx;
    // (la primera vez, de golpe: nada está sonando todavía)
    const mover = (p: AudioParam, v: number) => (this.puesto ? poner(p, v, c) : void (p.value = v));
    const cerrada = 1 - a.tapa;
    mover(this.tapa[0].gain, -6 * cerrada);
    mover(this.tapa[1].gain, -11 * cerrada);
    mover(this.cuerpoTapa.gain, 1.2 * cerrada);
    for (const k of ["graves", "cuerpo", "presencia", "aire"] as const) mover(this.eq[k].gain, a.eq[k]);

    if (a.resonancia > 0 && !this.conCuerdas) {
      this.conCuerdas = true;
      this.preparada = cuerdas(c).then((b) => {
        this.responden.buffer = b;
        this.llave.connect(this.responden);
        this.entrada.connect(this.llave);
      });
    }
    mover(this.resonancia.gain, a.resonancia * RESPUESTA);

    const x = a.compresor;
    const umbral = -12 - 24 * x;
    const razon = 1.5 + 3.5 * x;
    if (this.compresor instanceof AudioWorkletNode) {
      mover(this.compresor.parameters.get("umbral")!, umbral);
      mover(this.compresor.parameters.get("razon")!, razon);
    } else {
      mover(this.compresor.threshold, umbral);
      mover(this.compresor.ratio, razon);
    }
    // Los dos compresores suben solos lo que bajan (la norma: 0,6 de lo que se pierde a 0 dB); aquí se
    // quita eso y se repone solo lo justo
    const baja = (nivel: number) => Math.max(0, nivel - umbral) * (1 - 1 / razon);
    mover(this.nivelComp.gain, db(baja(-14) - 0.6 * baja(0) - DE_MAS * x));
    this.bComp.insercion(x > 0);

    // (con la misma fuerza en total: estrecharlo no lo baja ni abrirlo lo sube)
    const igual = Math.sqrt(2 / (1 + a.ancho * a.ancho));
    this.anchos.juntos.forEach((g) => mover(g.gain, (igual * (1 + a.ancho)) / 2));
    this.anchos.cruzados.forEach((g) => mover(g.gain, (igual * (1 - a.ancho)) / 2));

    const { tipo, mezcla } = a.sala;
    if (mezcla > 0 && tipo !== this.salaHecha) {
      this.sala.buffer = respuestaSala(c, tipo, DURA[tipo], 0.6);
      this.salaHecha = tipo;
    }
    this.bSala.mezcla(mezcla > 0, mezcla);
    this.puesto = true;
  }

  /** El pedal derecho: pisado, las demás cuerdas quedan libres; levantado, se apagan. `t`: cuándo (reloj del sonido) */
  pedal(abajo: boolean, t = this.ctx.currentTime) {
    this.llave.gain.setTargetAtTime(abajo ? 1 : 0, t, abajo ? 0.012 : 0.03);
    this.apagador.gain.setTargetAtTime(abajo ? 1 : 0, t, abajo ? 0.012 : 0.11);
  }

  parar() {
    this.entrada.disconnect();
    this.salida.disconnect();
  }
}
