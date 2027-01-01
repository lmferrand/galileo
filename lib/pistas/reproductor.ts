// Reproductor de las 6 pistas: un AudioWorklet las toca muestra a muestra
// (public/mezclador.worklet.js), así nunca se desfasan entre sí. Cada pista sale por su lado y
// pasa por su canal de la Mesa (ecualizador, efectos, panorama; lib/mesa/mesa) antes de
// juntarse en el volumen general y un limitador.
// El click del directo sale del mismo worklet (va clavado con la canción) y puede ir con ella por
// los dos lados o solo por la derecha, con la canción en mono por la izquierda: con un cable en Y,
// la izquierda a los altavoces y la derecha a los cascos del músico.

import { FRECUENCIA, MAX_VOCES, PISTAS } from "./tipos";
import { Canal, medidoresPorLado, mesa, picoDe } from "../mesa/mesa";
import { oidoEn } from "../mesa/reloj";
import type { ClickCancion } from "./ajustesCancion";
import { conMaestros, generalCancion, leerAjustesMesa, leerAjustesPistas, paraPista, type AjustesCanal } from "../mesa/ajustes";
import type { Fundidos } from "./fundidos";
import type { PuntoAuto } from "./automatizacion";
import { seguirAltavoz } from "@/lib/salidaAudio";

type CtxAudio = typeof AudioContext;

export interface EstadoReproductor {
  tocando: boolean;
  segundo: number;
}

/** Por dónde sale el click: no suena, junto a la canción o solo en los cascos (por la derecha) */
export type RutaClick = "no" | "juntos" | "cascos";

/** Lo que queda por cerrar de reproductores anteriores: su contexto de audio y, con él, las pistas que tenía cargadas */
let cierres: Promise<void> = Promise.resolve();

export class Reproductor {
  /**
   * Espera a que los reproductores ya cerrados suelten sus pistas (como mucho `tope` ms). Se llama
   * antes de cargar otra canción: si no, un momento conviven en memoria la que se va y la que llega
   * (unos 250 MB de más con canciones de 4 minutos, justo cuando más memoria hace falta: en el
   * móvil, el sistema cerraba la app y la pantalla se quedaba en blanco).
   */
  static libre(tope = 1500): Promise<void> {
    return Promise.race([cierres, new Promise<void>((ok) => setTimeout(ok, tope))]);
  }

  private ctx: AudioContext | null = null;
  private nodo: AudioWorkletNode | null = null;
  /** El de cada pista de la canción y, detrás, el de cada pista de músico que haya (los demás huecos, vacíos) */
  private canales: (Canal | undefined)[] = [];
  private general: GainNode | null = null;
  private medidorGeneral: AnalyserNode | null = null;
  private medidoresLado: [AnalyserNode, AnalyserNode] | null = null;
  private datos = new Float32Array(1024);
  private preparando: Promise<void> | null = null;
  private frames = 0;
  private medidor: AnalyserNode | null = null;
  private mono: GainNode | null = null;
  private union: ChannelMergerNode | null = null;
  private clickVolumen: GainNode | null = null;
  private ruta: RutaClick = "no";
  private tempo: ClickCancion | null = null;
  private volClick = 0.8;
  alCambiar: (e: EstadoReproductor) => void = () => undefined;
  /** El trozo que se repite ha dado una vuelta (para el entrenador de velocidad) */
  alDarVuelta: () => void = () => undefined;

  /** `conMusicos`: con una salida más para cada voz (la pista de un músico de un equipo o una voz tuya con sus efectos; lib/pistas/tipos: salidaDeMusico) */
  constructor(private conMusicos = false) {}

  private preparar(): Promise<void> {
    if (!this.preparando) {
      this.preparando = (async () => {
        const Ctor: CtxAudio = window.AudioContext ?? (window as unknown as { webkitAudioContext: CtxAudio }).webkitAudioContext;
        let ctx: AudioContext;
        try {
          ctx = new Ctor({ sampleRate: FRECUENCIA, latencyHint: "playback" });
        } catch {
          ctx = new Ctor();
        }
        this.ctxNuevo = seguirAltavoz(ctx);
        await ctx.audioWorklet.addModule("/mezclador.worklet.js");
        if (this.cerrado) {
          // Se cerró mientras se preparaba (otra canción): este contexto ya no hace falta
          void ctx.close().catch(() => undefined);
          return;
        }
        // Las pistas, las de los músicos (en un equipo), las demás tomas añadidas (juntas) y el click
        const salidaTomas = PISTAS.length + (this.conMusicos ? MAX_VOCES : 0);
        const nodo = new AudioWorkletNode(ctx, "mezclador-pistas", {
          numberOfInputs: 0,
          numberOfOutputs: salidaTomas + 2,
          outputChannelCount: [...Array.from({ length: salidaTomas }, () => 2), 2, 1],
          processorOptions: { conClick: true, conTomas: true },
        });
        // Cada pista a su canal; todas al general y al limitador (nunca satura)
        const general = ctx.createGain();
        const limitador = ctx.createDynamicsCompressor();
        limitador.threshold.value = -1;
        limitador.ratio.value = 20;
        limitador.knee.value = 0;
        limitador.attack.value = 0.002;
        limitador.release.value = 0.12;
        const medidor = ctx.createAnalyser();
        medidor.fftSize = 1024;
        general.connect(limitador).connect(medidor);
        // Para los cascos: la canción en mono a la izquierda y el click a la derecha
        const mono = ctx.createGain();
        mono.channelCount = 1;
        mono.channelCountMode = "explicit";
        mono.channelInterpretation = "speakers";
        const union = ctx.createChannelMerger(2);
        mono.connect(union, 0, 0);
        union.connect(ctx.destination);
        const clickVolumen = ctx.createGain();
        clickVolumen.gain.value = this.volClick;
        nodo.connect(clickVolumen, salidaTomas + 1);
        // Tus tomas añadidas: ya llevan sus efectos, van derechas al general de la canción
        nodo.connect(general, salidaTomas);
        this.medidor = medidor;
        this.mono = mono;
        this.union = union;
        this.clickVolumen = clickVolumen;
        this.medidoresLado = medidoresPorLado(ctx, limitador);
        const guardados = leerAjustesPistas(PISTAS.length);
        const mesaGuardada = leerAjustesMesa();
        this.canales = PISTAS.map((_, i) => {
          const c = new Canal(ctx, false);
          c.aplicar(paraPista(conMaestros(guardados[i], mesaGuardada.maestros)));
          nodo.connect(c.entrada, i);
          c.salida.connect(general);
          return c;
        });
        general.gain.value = generalCancion(mesaGuardada);
        this.general = general;
        this.medidorGeneral = medidor;
        nodo.port.onmessage = (e: MessageEvent) => {
          const m = e.data;
          if (m.tipo === "pos") this.alCambiar({ tocando: m.tocando, segundo: m.frame / FRECUENCIA });
          else if (m.tipo === "fin") this.alCambiar({ tocando: false, segundo: this.frames / FRECUENCIA });
          else if (m.tipo === "vuelta") this.alDarVuelta();
          else if (m.tipo === "ancla") {
            this.anclas.push({ t: m.t, s: m.s, v: m.v });
            if (this.anclas.length > 2000) this.anclas.shift();
          }
          else if (m.tipo === "unido") {
            this.uniendo.get(m.id)?.(m.datos as Int16Array);
            this.uniendo.delete(m.id);
          } else if (m.tipo === "cuenta") {
            this.esperandoCuenta?.(m.segundos || 0);
            this.esperandoCuenta = null;
          }
        };
        this.ctx = ctx;
        this.nodo = nodo;
        this.enrutar();
        this.mandarClick();
      })().catch((e) => {
        this.preparando = null;
        throw e;
      });
    }
    return this.preparando;
  }

  /** Cargar las pistas (Int16 estéreo intercalado). Se transfieren: dejan de valer fuera. */
  async cargar(pistas: Int16Array[], frames: number, ganancias: number[]) {
    await this.preparar();
    this.frames = frames;
    this.nodo!.port.postMessage({ tipo: "ganancias", valores: ganancias, inmediato: true });
    this.nodo!.port.postMessage(
      { tipo: "cargar", pistas, frames, frecuencia: FRECUENCIA },
      pistas.map((p) => p.buffer),
    );
  }

  private esperandoCuenta: ((segundos: number) => void) | null = null;
  /** Las uniones de clips que esperan su sonido del hilo de audio */
  private uniendo = new Map<number, (datos: Int16Array) => void>();
  private nUnion = 0;
  /** El contexto recién creado, mientras se termina de preparar (para desbloquearlo ya) */
  private ctxNuevo: AudioContext | null = null;
  private cerrado = false;

  /**
   * Llamar desde un toque cuando la canción aún está cargando: el iPhone solo deja sonar si el
   * sonido se arranca dentro de un toque. Así, al acabar de cargar, `tocar()` puede sonar sola.
   */
  desbloquear() {
    void this.preparar().catch(() => undefined);
    try {
      const sesion = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (sesion) sesion.type = mesa.estado === "encendida" ? "play-and-record" : "playback";
    } catch {
      /* navegador sin audioSession */
    }
    void (this.ctx ?? this.ctxNuevo)?.resume().catch(() => undefined);
  }

  /** Llamar desde un toque: el iPhone solo deja sonar después de uno. Con `cuenta` y el click
   *  puesto, suena un compás de click antes de que entre la canción (con `forzarCuenta`, aunque el
   *  click esté quitado; con `segundosCuenta`, los golpes que quepan en ese tiempo). Devuelve lo que
   *  dura la cuenta en segundos (0 si no hay). */
  async tocar(opciones?: { cuenta?: boolean; segundosCuenta?: number; forzarCuenta?: boolean }): Promise<number> {
    await this.preparar();
    try {
      const sesion = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      // Que suene aunque el iPhone tenga el interruptor de silencio puesto; con las entradas de la
      // Mesa abiertas, sin cortarles el micro.
      if (sesion) sesion.type = mesa.estado === "encendida" ? "play-and-record" : "playback";
    } catch {
      /* navegador sin audioSession */
    }
    await this.ctx!.resume().catch(() => undefined);
    this.anclas = [];
    const cuenta = new Promise<number>((ok) => {
      this.esperandoCuenta = ok;
      setTimeout(() => ok(0), 600);
    });
    this.nodo!.port.postMessage({ tipo: "tocar", cuenta: !!opciones?.cuenta, segundos: opciones?.segundosCuenta ?? 0, forzar: !!opciones?.forzarCuenta });
    return cuenta;
  }

  pausar() {
    this.nodo?.port.postMessage({ tipo: "pausar" });
  }

  /** El sonido está en marcha (en el iPhone, hasta el primer toque no lo está) */
  suena(): boolean {
    return this.ctx?.state === "running";
  }

  ir(segundo: number) {
    this.nodo?.port.postMessage({ tipo: "ir", frame: Math.round(segundo * FRECUENCIA) });
  }

  ganancias(valores: number[]) {
    this.nodo?.port.postMessage({ tipo: "ganancias", valores });
  }

  /** El canal de una salida; el de una pista de músico se monta la primera vez que hace falta (los que no hay no gastan) */
  private canalDe(i: number): Canal | undefined {
    const ya = this.canales[i];
    if (ya || !this.conMusicos || i < PISTAS.length || i >= PISTAS.length + MAX_VOCES || !this.ctx || !this.nodo || !this.general) return ya;
    const c = new Canal(this.ctx, false);
    c.aplicar(paraPista(undefined));
    this.nodo.connect(c.entrada, i);
    c.salida.connect(this.general);
    this.canales[i] = c;
    return c;
  }

  /** Ecualizador, efectos y panorama de una pista o de la de un músico (su volumen y su silencio van en `ganancias`). */
  aplicarPista(i: number, a: AjustesCanal) {
    this.canalDe(i)?.aplicar(paraPista(a));
  }

  /** Lo que suena por el canal de una pista, para dibujar su espectro (ecualizador de la vista de pistas) */
  espectroPista(i: number): AnalyserNode | null {
    return this.canales[i]?.espectro ?? null;
  }

  /** El volumen general de la Mesa, que también manda en la canción. */
  volumenGeneral(v: number) {
    if (this.general && this.ctx) this.general.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  /** Picos (0–1) de cada pista (ya con su volumen) y de la salida. */
  /** Lo que baja ahora el compresor de cada pista (dB, 0 o negativo) */
  reducciones(): number[] {
    return Array.from(this.canales, (c) => c?.reduccion() ?? 0);
  }

  niveles(): { pistas: number[]; general: number; izq: number; der: number } {
    const [l, r] = this.medidoresLado ?? [null, null];
    return {
      pistas: Array.from(this.canales, (c) => (c ? picoDe(c.medidor, this.datos) : 0)),
      general: picoDe(this.medidorGeneral, this.datos),
      izq: picoDe(l, this.datos),
      der: picoDe(r, this.datos),
    };
  }

  // ---------- Tus tomas añadidas a la canción (lib/pistas/tomas) ----------
  /** Todas de una vez, al abrir la canción (después de `cargar`). Se transfieren: dejan de valer fuera. */
  ponerTomas(tomas: { id: string; datos: Int16Array; desde: number; ganancia: number; voz?: number }[]) {
    this.nodo?.port.postMessage(
      { tipo: "tomas", lista: tomas.map((t) => ({ id: t.id, datos: t.datos, desde: t.desde, g: t.ganancia, v: t.voz ?? 0 })) },
      tomas.map((t) => t.datos.buffer),
    );
  }

  /** Una toma más (se transfiere). */
  ponerToma(t: { id: string; datos: Int16Array; desde: number; ganancia: number; voz?: number; fundidos?: Fundidos }) {
    this.nodo?.port.postMessage({ tipo: "toma", id: t.id, datos: t.datos, desde: t.desde, g: t.ganancia, v: t.voz ?? 0, f: t.fundidos ?? {} }, [t.datos.buffer]);
  }

  /** Sus fundidos de entrada y salida (lib/pistas/fundidos) */
  fundidosToma(id: string, f: Fundidos) {
    this.nodo?.port.postMessage({ tipo: "toma-f", id, f });
  }

  /** Donde dos trozos de una fila se pisan: suena el de encima (false) o los dos (true) */
  solape(juntos: boolean) {
    this.nodo?.port.postMessage({ tipo: "solape", juntos });
  }

  /** Cuánto suena cada voz (Voz 1 a 4) y a qué lado: sus tomas van con ella (lib/pistas/ajustesCancion, mezclaVoces) */
  ponerVoces(voces: { g: number; p: number }[]) {
    this.nodo?.port.postMessage({ tipo: "voces", lista: voces });
  }

  /** El canal (el de una pista libre o, en un equipo, el de cada músico, con sus efectos) por el que va cada voz; −1: con las demás tomas. */
  ponerCanalesVoces(canales: number[]) {
    // (los de los músicos, montados antes de que empiece a salir nada por ellos)
    for (const c of canales) if (c >= PISTAS.length) this.canalDe(c);
    this.nodo?.port.postMessage({ tipo: "canales-voces", lista: canales });
  }

  /** Su volumen (0 = callada). */
  gananciaToma(id: string, ganancia: number) {
    this.nodo?.port.postMessage({ tipo: "toma-g", id, g: ganancia });
  }

  /** Dónde empieza (fotograma de la canción): para moverla si quedó adelantada o atrasada. */
  moverToma(id: string, desde: number) {
    this.nodo?.port.postMessage({ tipo: "toma-desde", id, desde });
  }

  quitarToma(id: string) {
    this.nodo?.port.postMessage({ tipo: "toma-fuera", id });
  }

  // ---------- Los clips de las pistas (lib/pistas/clips) ----------
  /** Lo que suena en cada fila (orden de PISTAS): sus clips; null, cada pista entera en su fila */
  ponerClips(porFila: ({ inicio: number; lectura: number; largo: number; fuente: number; pi?: boolean; pd?: boolean; semilla?: number; desfase?: number; g?: number } & Fundidos)[][] | null) {
    this.nodo?.port.postMessage({ tipo: "clips", lista: porFila });
  }

  /** La automatización de volumen (lib/pistas/automatizacion): la de cada fila de pistas y la de cada voz */
  ponerAuto(filas: (PuntoAuto[] | null)[], voces: (PuntoAuto[] | null)[]) {
    this.nodo?.port.postMessage({ tipo: "auto", filas, voces });
  }

  /** Los sonidos unidos de la canción (Cancion.fuentesClips): el clip con fuente `base + i` suena del i-ésimo. Se transfieren. */
  /** Un sonido unido más (la fuente `base + i` de los clips) */
  ponerUnida(base: number, i: number, datos: Int16Array) {
    this.nodo?.port.postMessage({ tipo: "unida", base, i, datos }, [datos.buffer as ArrayBuffer]);
  }

  /** Une unos clips de una fila en un sonido nuevo, tal cual suenan (lo hace el hilo de audio, que tiene las pistas) */
  unirClips(
    clips: ({ inicio: number; lectura: number; largo: number; fuente: number; pi?: boolean; pd?: boolean; semilla?: number; desfase?: number; g?: number } & Fundidos)[],
    ini: number,
    frames: number,
  ): Promise<Int16Array> {
    const nodo = this.nodo;
    if (!nodo) return Promise.reject(new Error("Las pistas aún no están listas."));
    const id = ++this.nUnion;
    return new Promise((ok) => {
      this.uniendo.set(id, ok);
      nodo.port.postMessage({ tipo: "unir", id, clips, ini, frames });
    });
  }

  ponerUnidas(base: number, lista: (Int16Array | null)[]) {
    this.nodo?.port.postMessage(
      { tipo: "unidas", base, lista },
      lista.flatMap((d) => (d ? [d.buffer as ArrayBuffer] : [])),
    );
  }

  /** Hasta dónde llega lo que suena (fotogramas): más que la canción si un clip o una toma acaba después */
  ponerLargo(frames: number) {
    this.frames = Math.max(1, Math.round(frames));
    this.nodo?.port.postMessage({ tipo: "largo", frames: this.frames });
  }

  // ---------- Escuchar una toma de la Mesa con la canción ----------
  private toma: AudioBufferSourceNode | null = null;

  /** Suena la toma (intercalada, ya recortada) por la salida de la canción, desde ahora. */
  tocarToma(muestras: Float32Array, frecuencia: number) {
    this.pararToma();
    const ctx = this.ctx;
    if (!ctx || !this.general || muestras.length < 4) return;
    const n = muestras.length / 2;
    const buffer = ctx.createBuffer(2, n, frecuencia);
    const l = buffer.getChannelData(0);
    const r = buffer.getChannelData(1);
    for (let i = 0; i < n; i++) {
      l[i] = muestras[i * 2];
      r[i] = muestras[i * 2 + 1];
    }
    const fuente = ctx.createBufferSource();
    fuente.buffer = buffer;
    fuente.connect(this.general);
    fuente.onended = () => {
      if (this.toma === fuente) this.toma = null;
    };
    fuente.start();
    this.toma = fuente;
  }

  pararToma() {
    try {
      this.toma?.stop();
    } catch {
      /* ya parada */
    }
    this.toma = null;
  }

  /** Por dónde va la canción desde que suena: en el reloj del sonido `t` sonaba el segundo `s`, a velocidad `v` (al entrar y en cada salto) */
  private anclas: { t: number; s: number; v: number }[] = [];

  /**
   * Cuántos segundos después de `inicio` (reloj del sonido de la Mesa) se oyó ese segundo de la canción:
   * para poner una toma de piano donde la oíste al tocarla (la canción y la Mesa suenan cada una con su
   * motor y su retraso). Null si no se sabe.
   */
  async oidaEnMesa(segundo: number, inicio: number): Promise<number | null> {
    const ctx = this.ctx;
    const otro = mesa.ctx;
    const anclas = [...this.anclas];
    if (!ctx || !otro || !anclas.length) return null;
    // El momento, en el reloj de la canción, en que se puso a grabar
    const aqui = ctx.currentTime + oidoEn(otro, inicio) - oidoEn(ctx, ctx.currentTime);
    let suena: number | null = null;
    for (let i = 0; i < anclas.length && suena === null; i++) {
      const { t, s, v } = anclas[i];
      const en = t + (segundo - s) / v;
      // (en el tramo que empieza en esta ancla, y no antes de ponerse a grabar: medio segundo de margen)
      if (en >= t - 0.05 && en <= (anclas[i + 1]?.t ?? Infinity) + 0.05 && en >= aqui - 0.5) suena = en;
    }
    if (suena === null) return null;
    // (el reloj de lo que sale por los cascos baila un poco: la mediana de unas cuantas medidas)
    const medidas: number[] = [];
    for (let k = 0; k < 9; k++) {
      if (k) await new Promise((ok) => setTimeout(ok, 11));
      medidas.push(oidoEn(ctx, suena) - oidoEn(otro, inicio));
    }
    return medidas.sort((a, b) => a - b)[medidas.length >> 1];
  }

  /** Lo que tarda la canción en salir por los cascos (segundos) */
  retrasoSalida(): number {
    const ctx = this.ctx as (AudioContext & { outputLatency?: number }) | null;
    return ctx ? ctx.baseLatency + (ctx.outputLatency ?? 0) : 0;
  }

  // El espectro de cada pista tras su fader (en dB por banda de frecuencia), para el aviso de mezcla
  private espectrosDatos: Float32Array<ArrayBuffer>[] = [];
  espectros(): { datos: Float32Array<ArrayBuffer>[]; hz: number } | null {
    // (solo las pistas de la canción: el aviso habla de ellas)
    const canales = this.canales.slice(0, PISTAS.length).filter((c): c is Canal => !!c);
    if (!this.ctx || canales.length === 0) return null;
    if (this.espectrosDatos.length !== canales.length) this.espectrosDatos = canales.map((c) => new Float32Array(c.espectro.frequencyBinCount));
    canales.forEach((c, i) => c.espectro.getFloatFrequencyData(this.espectrosDatos[i]));
    return { datos: this.espectrosDatos, hz: this.ctx.sampleRate / (2 * this.espectrosDatos[0].length) };
  }

  /** El pulso de la canción para el click (null: no tiene). */
  tempoClick(t: ClickCancion | null) {
    this.tempo = t;
    this.mandarClick();
  }

  /** Por dónde sale el click. */
  rutaClick(r: RutaClick) {
    this.ruta = r;
    this.enrutar();
    this.mandarClick();
  }

  volumenClick(v: number) {
    this.volClick = v;
    if (this.clickVolumen && this.ctx) this.clickVolumen.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  private mandarClick() {
    const t = this.tempo;
    this.nodo?.port.postMessage({ tipo: "click", activo: this.ruta !== "no" && !!t, golpes: t?.golpes ?? [], uno: t?.uno ?? 0, compas: t?.compas ?? 4 });
  }

  private enrutar() {
    const { ctx, medidor, mono, union, clickVolumen } = this;
    if (!ctx || !medidor || !mono || !union || !clickVolumen) return;
    medidor.disconnect();
    clickVolumen.disconnect();
    if (this.ruta === "cascos") {
      medidor.connect(mono);
      clickVolumen.connect(union, 0, 1);
    } else {
      medidor.connect(ctx.destination);
      // El click está callado si no se ha puesto, salvo en la cuenta de entrada al grabar en la Mesa
      clickVolumen.connect(ctx.destination);
    }
  }

  /** Sube o baja el tono (semitonos, de −6 a +6) sin cambiar la velocidad. */
  tono(semitonos: number) {
    this.nodo?.port.postMessage({ tipo: "tono", semitonos });
  }

  /** 0,5 = a la mitad de velocidad, sin cambiar el tono. */
  velocidad(valor: number) {
    this.nodo?.port.postMessage({ tipo: "velocidad", valor });
  }

  /** Repetir de `desde` a `hasta` (segundos); null para dejar de repetir. */
  bucle(desde: number | null, hasta?: number) {
    if (desde === null || hasta === undefined) this.nodo?.port.postMessage({ tipo: "bucle", a: null });
    else this.nodo?.port.postMessage({ tipo: "bucle", a: Math.round(desde * FRECUENCIA), b: Math.round(hasta * FRECUENCIA) });
  }

  async cerrar() {
    this.cerrado = true;
    this.pararToma();
    this.nodo?.port.postMessage({ tipo: "vaciar" });
    this.nodo?.disconnect();
    this.canales.forEach((c) => c?.parar());
    this.canales = [];
    this.general = null;
    this.medidorGeneral = null;
    this.medidoresLado = null;
    this.medidor = null;
    this.mono = null;
    this.union = null;
    this.clickVolumen = null;
    const ctx = this.ctx;
    this.ctx = null;
    this.ctxNuevo = null;
    this.nodo = null;
    if (!ctx) return;
    // (y un respiro después, para que el navegador devuelva de verdad esa memoria)
    const cierre = ctx
      .close()
      .catch(() => undefined)
      .then(() => new Promise<void>((ok) => setTimeout(ok, 80)));
    cierres = Promise.all([cierres, cierre]).then(() => undefined);
    await cierre;
  }
}

/** En el canal de una pista, el volumen y el silencio no mandan: ya vienen del reproductor. */
