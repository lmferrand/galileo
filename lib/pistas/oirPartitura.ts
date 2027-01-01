// Oír una nota de la partitura al tocarla, para corregirla de oído: el trozo de la grabación en que está y, encima, la
// nota escrita (con el piano; en la batería, con su golpe). Mientras se tiene pulsada, se repite; al cambiarla de
// altura, la nueva entra al momento y la grabación sigue por donde iba, hasta que las dos coincidan.

import { PianoCola } from "../piano/cola";
import { BateriaSintetica } from "./bateria";
import { FRECUENCIA } from "./tipos";
import { seguirAltavoz } from "@/lib/salidaAudio";

export type QueSuena = "las-dos" | "grabacion" | "escrito" | "nada";

/** Lo que suena entre dos segundos de la canción (Int16 estéreo a 44,1 kHz; fuera de la grabación, silencio) */
export type LectorTrozos = (desde: number, hasta: number) => Promise<Int16Array>;

/** Cómo va el piano: bajándose (solo la primera vez), listo, o que no se ha podido */
export type ComoVaElPiano = "bajando" | "listo" | "falla";

/** Qué nota: dónde está en la canción (s) y su altura */
export interface NotaTocada {
  ini: number;
  fin: number;
  midi: number;
}

/** Lo que se oye de la grabación antes de la nota y después (s): lo escrito va a la rejilla, y lo tocado, casi */
const ANTES = 0.04;
const DESPUES = 0.04;
/** Las muy cortas se oyen un poco más: si no, no se sabe qué nota es (s) */
const MINIMO = 0.35;
/** Y de las muy largas, el principio (s) */
const MAXIMO = 4;
/** Entre una vuelta y la siguiente (s) */
const PAUSA = 0.15;
/** Fundido en los bordes del trozo (s) */
const BORDE = 0.008;
/** A qué nivel se pone el trozo (media cuadrática y pico): una pista bajita se tiene que oír al lado del piano */
const NIVEL = 0.1;
const PICO = 0.85;
const SUBE_MAX = 6;
/** La fuerza con que se toca lo escrito */
const FUERZA = 84;
/** Lo más que se espera al piano la primera vez, tras un toque corto: después ya no viene a cuento (ms) */
const ESPERA = 4000;

/** Lo que hay entre dos muestras de un sonido, con silencio donde no llega */
export function recorte(datos: Int16Array, a: number, b: number): Int16Array {
  const r = new Int16Array(Math.max(0, b - a) * 2);
  const [x, y] = [Math.max(0, a), Math.min(datos.length >> 1, b)];
  if (y > x) r.set(datos.subarray(x * 2, y * 2), (x - a) * 2);
  return r;
}

/** Cuánto se sube (o se baja) un trozo para que se oiga como lo escrito */
export function subidaDe(datos: Int16Array): number {
  let suma = 0;
  let pico = 0;
  for (let i = 0; i < datos.length; i++) {
    const v = datos[i] / 32768;
    suma += v * v;
    pico = Math.max(pico, Math.abs(v));
  }
  const media = Math.sqrt(suma / Math.max(1, datos.length));
  // (casi silencio: tal cual, que no suba el ruido)
  return media < 0.001 ? 1 : Math.min(NIVEL / media, PICO / pico, SUBE_MAX);
}

export class OirPartitura {
  private ctx: AudioContext | null = null;
  private lector: Promise<LectorTrozos> | null = null;
  private instrumento: PianoCola | BateriaSintetica | null = null;
  private cargando: Promise<void> | null = null;
  private listo = false;
  private nota: NotaTocada | null = null;
  private que: QueSuena = "nada";
  private repetir = false;
  private trozo: AudioBuffer | null = null;
  private fuente: { s: AudioBufferSourceNode; g: GainNode } | null = null;
  /** La vuelta que va: cuándo acaba (reloj del sonido; 0: aún no ha empezado) y sus avisos */
  private acaba = 0;
  private avisos = new Set<ReturnType<typeof setTimeout>>();
  /** Sube con cada nota y al parar: lo que se estaba preparando para lo de antes no suena */
  private vez = 0;

  /**
   * `abrir`: de dónde sale la grabación (se abre al tocar la primera nota). `corre`: lo que se corre lo escrito
   * (semitonos), si el La no es de 440.
   */
  constructor(
    private abrir: () => Promise<LectorTrozos>,
    private bateria: boolean,
    private corre = 0,
    private alPreparar: (como: ComoVaElPiano) => void = () => undefined,
  ) {}

  /** Deja el sonido listo (en el móvil solo se puede al levantar el dedo: se llama en cada toque) */
  private despertar(): Promise<void> | null {
    try {
      this.ctx ??= seguirAltavoz(new AudioContext({ latencyHint: "interactive" }));
      if (this.ctx.state !== "running") return this.ctx.resume().catch(() => undefined);
    } catch {
      /* sin sonido en este navegador */
    }
    return null;
  }

  /** Si esa nota está sonando ahora (o a punto) */
  suena(ini: number, fin: number): boolean {
    return !!this.nota && this.nota.ini === ini && this.nota.fin === fin;
  }

  /** Suena una nota. `repetir`: mientras la tengas pulsada (hasta soltar); si no, una vez */
  tocar(nota: NotaTocada, que: QueSuena, repetir: boolean) {
    this.parar();
    if (que === "nada") return;
    void this.despertar();
    const ctx = this.ctx;
    if (!ctx) return;
    const vez = this.vez;
    this.nota = { ...nota };
    this.que = que;
    this.repetir = repetir;
    this.sonadaEscrita = false;
    this.acaba = 0;
    const pedida = performance.now();
    if (que !== "grabacion" && !this.listo)
      void this.preparar(ctx).then(() => {
        // (la primera vez: el piano llega cuando ya suena la grabación, y se suma; si ya ha acabado, suena él solo)
        if (vez !== this.vez || !this.nota || !this.acaba || this.sonadaEscrita) return;
        if (this.listo && (this.repetir || performance.now() - pedida < ESPERA)) this.escrita();
        else if (!this.repetir && ctx.currentTime >= this.acaba) this.nota = null;
      });
    if (que === "escrito") {
      this.trozo = null;
      this.vuelta();
      return;
    }
    const dura = Math.min(MAXIMO, Math.max(MINIMO, nota.fin - nota.ini));
    this.lector ??= this.abrir();
    void this.lector
      .then((leer) => leer(nota.ini - ANTES, nota.ini + dura + DESPUES))
      .catch(() => {
        // (sin la grabación, al menos lo escrito)
        this.lector = null;
        return null;
      })
      .then((datos) => {
        if (vez !== this.vez) return;
        this.trozo = datos && datos.length > 1 ? this.enBuffer(ctx, datos) : null;
        this.vuelta();
      });
  }

  /** La misma nota, con otra altura: entra al momento */
  cambiar(midi: number) {
    const { nota } = this;
    if (!nota || nota.midi === midi) return;
    nota.midi = midi;
    if (this.que !== "grabacion" && this.listo) this.escrita();
  }

  /** Al soltar: acaba la vuelta que va (un toque corto la oye una vez entera); `yaMismo`, calla */
  soltar(yaMismo = false) {
    const despierta = this.despertar();
    this.repetir = false;
    if (yaMismo) {
      this.parar();
      return;
    }
    // (estaba sin encender: lo que ha pasado con el dedo puesto no se ha oído, y suena ahora una vez)
    const { nota, que, vez } = this;
    if (despierta && nota)
      void despierta.then(() => {
        if (vez === this.vez && this.ctx?.state === "running") this.tocar(nota, que, false);
      });
  }

  cerrar() {
    this.parar();
    this.instrumento?.parar();
    this.instrumento = null;
    this.cargando = null;
    this.listo = false;
    this.lector = null;
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  // ———

  /** Si lo escrito ya ha sonado en este toque */
  private sonadaEscrita = false;

  private enUnRato(ms: number, hacer: () => void) {
    const id = setTimeout(() => {
      this.avisos.delete(id);
      hacer();
    }, ms);
    this.avisos.add(id);
  }

  private preparar(ctx: AudioContext): Promise<void> {
    return (this.cargando ??= (async () => {
      const i = this.bateria ? new BateriaSintetica(ctx) : new PianoCola(ctx, { ligero: true });
      this.instrumento = i;
      i.salida.connect(ctx.destination);
      if (i instanceof PianoCola) this.alPreparar("bajando");
      await i.cargar();
      if (this.instrumento !== i) return;
      this.listo = !(i instanceof PianoCola) || i.carga.lista;
      if (i instanceof PianoCola) this.alPreparar(this.listo ? "listo" : "falla");
      // (sin conexión: a la próxima nota lo intenta otra vez)
      if (!this.listo) {
        i.parar();
        this.instrumento = null;
        this.cargando = null;
      }
    })());
  }

  private enBuffer(ctx: AudioContext, datos: Int16Array): AudioBuffer {
    const n = datos.length >> 1;
    const b = ctx.createBuffer(2, n, FRECUENCIA);
    const sube = subidaDe(datos) / 32768;
    const borde = Math.min(Math.round(BORDE * FRECUENCIA), n >> 1);
    for (const c of [0, 1]) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = datos[i * 2 + c] * sube * Math.min(1, i / borde, (n - 1 - i) / borde);
    }
    return b;
  }

  /** Una vuelta: el trozo y, en su sitio, lo escrito; y otra, si sigue pulsada */
  private vuelta() {
    const { ctx, nota } = this;
    if (!ctx || !nota) return;
    const dura = Math.min(MAXIMO, Math.max(MINIMO, nota.fin - nota.ini));
    const antes = this.trozo ? ANTES : 0;
    this.acaba = ctx.currentTime + antes + dura;
    if (this.trozo) {
      const s = ctx.createBufferSource();
      const g = ctx.createGain();
      s.buffer = this.trozo;
      s.connect(g).connect(ctx.destination);
      s.start();
      this.fuente = { s, g };
    }
    if (this.que !== "grabacion" && this.listo) this.enUnRato(antes * 1000, () => this.escrita());
    this.enUnRato((antes + dura + DESPUES + PAUSA) * 1000, () => this.otra());
  }

  private otra() {
    // (en el móvil, hasta que se levanta el dedo no hay sonido: espera ahí, sin amontonar vueltas)
    if (this.ctx && this.ctx.state !== "running") this.enUnRato(120, () => this.otra());
    else if (this.repetir) this.vuelta();
    // (si el piano aún está bajando, espera a que suene lo escrito)
    else if (this.que === "grabacion" || this.sonadaEscrita || !this.cargando) this.nota = null;
  }

  /** Lo escrito: lo que quede de la vuelta (y que se llegue a oír) */
  private escrita() {
    const { ctx, nota, instrumento } = this;
    if (!ctx || !nota || !instrumento) return;
    this.sonadaEscrita = true;
    if (instrumento instanceof BateriaSintetica) {
      instrumento.tocarNota(nota.midi, FUERZA, ctx.currentTime);
      return;
    }
    const midi = nota.midi + this.corre;
    instrumento.silencio();
    instrumento.tocar(midi, FUERZA);
    this.enUnRato(Math.max(MINIMO, this.acaba - ctx.currentTime) * 1000, () => {
      if (this.nota && this.nota.midi + this.corre !== midi) return;
      instrumento.soltar(midi);
      // (llegó cuando la grabación ya había acabado: aquí termina el toque)
      if (!this.repetir && ctx.currentTime >= this.acaba) this.nota = null;
    });
  }

  private parar() {
    this.vez++;
    for (const id of this.avisos) clearTimeout(id);
    this.avisos.clear();
    this.nota = null;
    const { ctx, fuente, instrumento } = this;
    this.fuente = null;
    if (instrumento instanceof PianoCola) instrumento.silencio();
    if (!ctx || !fuente) return;
    try {
      fuente.g.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
      fuente.s.stop(ctx.currentTime + 0.08);
    } catch {
      /* ya parada */
    }
  }
}
