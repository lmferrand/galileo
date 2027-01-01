// Oír una nota del afinador mientras la tocas o la arrastras, como en los editores de tono de los estudios:
// su trozo de tu voz, afinado tal como va a quedar en la toma (la misma cuenta: pegarVoz con lo que se sube
// cada 10 ms), y mientras la tienes pulsada se repite. Cada cambio de altura se vuelve a sacar (unos ms) y
// entra fundido donde iba sonando, así que al arrastrar la oyes subir o bajar poco a poco.
import { marcasDeVoz, pegarVoz, PASO_ANALISIS } from "./afinarVoz";
import { seguirAltavoz } from "@/lib/salidaAudio";

const FRECUENCIA = 44100;
/** Lo más que se oye de una nota (s): de una nota muy larga, su principio */
const MAX_SEG = 8;
/** Puntos de voz (10 ms) que se cogen antes y después de la nota */
const MARGEN = 3;
/** Fundido en los bordes del trozo (s): sin golpes al repetirse */
const BORDE = 0.008;
/** Lo que tarda en entrar la altura nueva (constante de tiempo, s) */
const CRUCE = 0.012;
/** Entre una altura nueva y la siguiente, al menos esto (ms): cada una llega a oírse */
const ENTRE_CAMBIOS = 25;

interface Trozo {
  ini: number;
  fin: number;
  k0: number;
  k1: number;
  datos: Int16Array;
  f0: Float32Array;
  marcas: number[];
}

interface Sonando {
  fuente: AudioBufferSourceNode;
  gan: GainNode;
  /** Cuándo (en el reloj del sonido) estaría en el principio del trozo */
  cero: number;
  dur: number;
}

export class OirNota {
  private ctx: AudioContext | null = null;
  private trozo: Trozo | null = null;
  private sonando: Sonando | null = null;
  private pendiente: Float32Array | null = null;
  private ocupado = false;
  private repetir = false;
  /** Sube cada vez que se empieza otra nota o se para: lo que se estaba sacando para lo de antes no suena */
  private vez = 0;

  /** `voz`: lo que suena de la toma sin afinar (las dos orejas); `f0`: su nota cada 10 ms */
  constructor(
    private voz: Int16Array,
    private f0: Float32Array,
  ) {}

  /** Deja el sonido listo (en el móvil solo se puede al levantar el dedo: se llama en cada toque) */
  despertar() {
    try {
      this.ctx ??= seguirAltavoz(new AudioContext({ latencyHint: "interactive" }));
      if (this.ctx.state === "suspended") void this.ctx.resume();
    } catch {
      /* sin sonido en este navegador */
    }
  }

  /** Si suena, repitiéndose, la nota de esos puntos (la tienes pulsada o estás moviendo sus mandos) */
  suena(ini: number, fin: number) {
    return this.repetir && !!this.trozo && this.trozo.ini === ini && this.trozo.fin === fin;
  }

  /**
   * Empieza a sonar la nota de los puntos `ini` a `fin` con lo que se sube cada punto (`veces`, de toda la
   * toma). `repetir`: mientras la tengas pulsada; si no, se oye una vez.
   */
  tocar(ini: number, fin: number, veces: Float32Array, repetir: boolean) {
    this.despertar();
    if (!this.ctx) return;
    this.parar(0.03);
    this.vez++;
    this.repetir = repetir;
    const n = this.voz.length >> 1;
    const k0 = Math.max(0, ini - MARGEN);
    const k1 = Math.min(this.f0.length, fin + MARGEN, k0 + Math.round(MAX_SEG / (PASO_ANALISIS / FRECUENCIA)));
    const a = k0 * PASO_ANALISIS;
    const b = Math.min(n, k1 * PASO_ANALISIS);
    if (b - a < PASO_ANALISIS) {
      this.trozo = null;
      return;
    }
    const datos = this.voz.subarray(a * 2, b * 2);
    const f0 = this.f0.subarray(k0, k1);
    this.trozo = { ini, fin, k0, k1, datos, f0, marcas: marcasDeVoz(datos, f0) };
    this.cambiar(veces);
  }

  /** La misma nota, con otra altura (o forma): entra donde iba sonando */
  cambiar(veces: Float32Array) {
    if (!this.trozo) return;
    this.pendiente = veces;
    if (!this.ocupado) void this.sacar();
  }

  /**
   * Al soltar: `entera`, se oye hasta el final de la vuelta que va (un toque corto la oye una vez entera);
   * si no, se apaga enseguida.
   */
  soltar(entera: boolean) {
    this.despertar();
    this.repetir = false;
    if (entera) {
      if (this.sonando) this.sonando.fuente.loop = false;
      return;
    }
    this.vez++;
    this.pendiente = null;
    this.trozo = null;
    this.parar(0.06);
  }

  /** Para y suelta el sonido (al cerrar el afinador) */
  cerrar() {
    this.vez++;
    this.pendiente = null;
    this.trozo = null;
    this.parar(0);
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close().catch(() => undefined);
  }

  private async sacar() {
    this.ocupado = true;
    try {
      while (this.pendiente && this.trozo && this.ctx) {
        const veces = this.pendiente;
        this.pendiente = null;
        const vez = this.vez;
        const t = this.trozo;
        const sale = await pegarVoz(t.datos, t.f0, t.marcas, t.datos.length >> 1, (x) => x, veces.subarray(t.k0, t.k1));
        if (vez !== this.vez || !this.ctx) continue;
        this.poner(sale);
        await new Promise((ok) => setTimeout(ok, ENTRE_CAMBIOS));
      }
    } finally {
      this.ocupado = false;
    }
  }

  private poner(sale: Int16Array) {
    const ctx = this.ctx;
    if (!ctx) return;
    const n = sale.length >> 1;
    if (n < 2) return;
    const buf = ctx.createBuffer(2, n, FRECUENCIA);
    const izq = buf.getChannelData(0);
    const der = buf.getChannelData(1);
    const f = Math.max(1, Math.min(n >> 2, Math.round(BORDE * FRECUENCIA)));
    for (let i = 0; i < n; i++) {
      const g = (i < f ? i / f : i >= n - f ? (n - 1 - i) / f : 1) / 32768;
      izq[i] = sale[2 * i] * g;
      der[i] = sale[2 * i + 1] * g;
    }
    const ahora = ctx.currentTime;
    const dur = n / FRECUENCIA;
    const antes = this.sonando;
    let desde = 0;
    if (antes) {
      const pasado = ahora - antes.cero;
      if (antes.fuente.loop) desde = ((pasado % dur) + dur) % dur;
      else if (pasado < dur - 0.01) desde = pasado;
      // (ya se acabó de oír y no se repite: nada que poner)
      else return;
    }
    const gan = ctx.createGain();
    gan.connect(ctx.destination);
    const fuente = ctx.createBufferSource();
    fuente.buffer = buf;
    fuente.loop = this.repetir;
    fuente.connect(gan);
    if (antes) {
      gan.gain.setValueAtTime(0, ahora);
      gan.gain.setTargetAtTime(1, ahora, CRUCE);
      apagar(antes, ahora, CRUCE * 5);
    }
    fuente.start(ahora, desde);
    this.sonando = { fuente, gan, cero: ahora - desde, dur };
    fuente.onended = () => {
      if (this.sonando?.fuente === fuente) this.sonando = null;
      gan.disconnect();
    };
  }

  private parar(tiempo: number) {
    const s = this.sonando;
    this.sonando = null;
    if (s && this.ctx) apagar(s, this.ctx.currentTime, tiempo);
  }
}

/** Baja a cero en `tiempo` segundos y lo para */
function apagar(s: Sonando, ahora: number, tiempo: number) {
  try {
    s.gan.gain.cancelScheduledValues(ahora);
    s.gan.gain.setValueAtTime(s.gan.gain.value, ahora);
    if (tiempo > 0) s.gan.gain.setTargetAtTime(0, ahora, tiempo / 4);
    s.fuente.stop(ahora + tiempo + 0.02);
  } catch {
    /* ya parado */
  }
}
