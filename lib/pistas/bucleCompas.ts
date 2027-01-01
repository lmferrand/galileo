// Un compás de la partitura, una y otra vez: su trozo de la grabación y, encima, lo escrito (con el piano; en la
// batería, con sus golpes), a su velocidad o más despacio sin cambiar el tono. Para corregirlo de oído: lo que se
// cambia suena ya en la misma vuelta (o en la siguiente, si su sitio ya ha pasado). Solo suena: no toca la grabación.

import { PianoCola } from "../piano/cola";
import { BateriaSintetica } from "./bateria";
import { estirarSonido, MARGEN_ESTIRAR } from "./estirar";
import { subidaDe, type ComoVaElPiano, type LectorTrozos, type NotaTocada } from "./oirPartitura";
import { FRECUENCIA } from "./tipos";
import { seguirAltavoz } from "@/lib/salidaAudio";

export type QueBucle = "las-dos" | "grabacion" | "escrito";

/** Las velocidades (a menos de la mitad, el sonido estirado hace eco) */
export const VELOCIDADES = [1, 0.75, 0.5] as const;

/** Dónde está el compás (segundos de la canción) */
export interface Tramo {
  ini: number;
  fin: number;
}

/** El trozo se coge un poco antes (s): lo tocado se adelanta, y el ataque de la primera nota quedaría cortado */
const ADELANTO = 0.03;
/** Fundido en los bordes del trozo (s), para que la vuelta no haga clic */
const BORDE = 0.006;
/** Lo que se dejan apuntadas las notas antes de que suenen (s) y cada cuánto se mira (ms) */
const ANTICIPO = 0.15;
const CADA = 40;
const FUERZA = 84;
/** Las que vienen del compás de antes, más flojas: ahí no empiezan */
const FUERZA_SEGUIDA = 50;

/** Las notas que suenan en el compás, recortadas a él (segundos desde que empieza) */
export function notasDelTramo(notas: readonly NotaTocada[], { ini, fin }: Tramo): (NotaTocada & { seguida: boolean })[] {
  return notas
    .filter((n) => n.fin > ini + 0.02 && n.ini < fin - 0.005)
    .map((n) => ({ midi: n.midi, ini: Math.max(0, n.ini - ini), fin: Math.min(fin, n.fin) - ini, seguida: n.ini < ini - 0.005 }));
}

/** Una vez puesto en marcha: todo lo suyo, para poder quitarlo de golpe */
interface Marcha {
  bus: GainNode;
  grabacion: GainNode;
  escrito: GainNode;
  instrumento: PianoCola | BateriaSintetica;
  listo: boolean;
  /** Cuándo empieza la primera vuelta (reloj del sonido; null: aún preparándose) y lo que dura cada una */
  t0: number | null;
  dura: number;
  /** Hasta dónde están ya apuntadas las notas (reloj del sonido) */
  hasta: number;
  reloj: ReturnType<typeof setInterval> | null;
}

export class BucleCompas {
  private ctx: AudioContext | null = null;
  private lector: Promise<LectorTrozos> | null = null;
  private marcha: Marcha | null = null;
  private tramo: Tramo | null = null;
  private vel = 1;
  private que: QueBucle = "las-dos";
  private notas: ReturnType<typeof notasDelTramo> = [];

  /**
   * `abrir`: de dónde sale la grabación. `corre`: lo que se corre lo escrito (semitonos), si el La no es de 440.
   * `alPreparar`: cómo va el piano (solo se baja la primera vez).
   */
  constructor(
    private abrir: () => Promise<LectorTrozos>,
    private bateria: boolean,
    private corre = 0,
    private alPreparar: (como: ComoVaElPiano) => void = () => undefined,
  ) {}

  /** Dentro de un toque: el móvil solo deja sonar así */
  despertar() {
    try {
      this.ctx ??= seguirAltavoz(new AudioContext({ latencyHint: "interactive" }));
      if (this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined);
    } catch {
      /* sin sonido en este navegador */
    }
  }

  /** Lo que tiene que sonar. Si es el mismo compás a la misma velocidad, sigue por donde iba con lo cambiado */
  poner(tramo: Tramo, vel: number, que: QueBucle, notas: readonly NotaTocada[]) {
    this.notas = notasDelTramo(notas, tramo);
    const igual = this.marcha && this.tramo?.ini === tramo.ini && this.tramo.fin === tramo.fin && this.vel === vel;
    this.tramo = tramo;
    this.vel = vel;
    if (que !== this.que || !igual) {
      this.que = que;
      this.niveles();
    }
    if (!igual) void this.arrancar();
  }

  /** El segundo de la canción por el que va (null: aún no suena) */
  ahora(): number | null {
    const { ctx, marcha: m, tramo } = this;
    if (!ctx || !m || m.t0 === null || !tramo) return null;
    const t = ctx.currentTime - (ctx.outputLatency || 0) - m.t0;
    return tramo.ini + (Math.max(0, t) % m.dura) * this.vel;
  }

  parar() {
    const m = this.marcha;
    this.marcha = null;
    this.tramo = null;
    if (!m || !this.ctx) return;
    if (m.reloj) clearInterval(m.reloj);
    m.bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
    setTimeout(() => {
      m.instrumento.parar();
      m.bus.disconnect();
    }, 80);
  }

  cerrar() {
    this.parar();
    const { ctx } = this;
    this.ctx = null;
    this.lector = null;
    if (ctx) setTimeout(() => void ctx.close().catch(() => undefined), 100);
  }

  // ———

  private niveles() {
    const { marcha: m, ctx } = this;
    if (!m || !ctx) return;
    m.grabacion.gain.setTargetAtTime(this.que === "escrito" ? 0 : 1, ctx.currentTime, 0.015);
    m.escrito.gain.setTargetAtTime(this.que === "grabacion" ? 0 : 1, ctx.currentTime, 0.015);
  }

  private async arrancar() {
    const { ctx, tramo, vel } = this;
    this.parar();
    this.tramo = tramo;
    if (!ctx || !tramo || !(tramo.fin > tramo.ini)) return;
    const nodo = (g: number, a: AudioNode) => {
      const n = ctx.createGain();
      n.gain.value = g;
      n.connect(a);
      return n;
    };
    const bus = nodo(1, ctx.destination);
    const instrumento = this.bateria ? new BateriaSintetica(ctx) : new PianoCola(ctx, { ligero: true });
    // (en muestras enteras: la grabación y lo escrito dan la vuelta en el mismo instante)
    const muestras = Math.max(1, Math.round(((tramo.fin - tramo.ini) / vel) * FRECUENCIA));
    const m: Marcha = {
      bus,
      grabacion: nodo(this.que === "escrito" ? 0 : 1, bus),
      escrito: nodo(this.que === "grabacion" ? 0 : 1, bus),
      instrumento,
      listo: false,
      t0: null,
      dura: muestras / FRECUENCIA,
      hasta: 0,
      reloj: null,
    };
    instrumento.salida.connect(m.escrito);
    this.marcha = m;
    void this.cargar(m);
    const trozo = await this.trozoDe(tramo, vel, muestras, ctx);
    if (this.marcha !== m) return;
    // (con el piano ya bajado, entran a la vez; la primera vez no se le espera: se suma cuando llega)
    const empieza = ctx.currentTime + 0.06;
    if (trozo) {
      const s = ctx.createBufferSource();
      s.buffer = trozo;
      s.loop = true;
      s.connect(m.grabacion);
      s.start(empieza);
    }
    m.t0 = empieza + ADELANTO / vel;
    m.hasta = m.t0;
    const mirar = () => this.apuntar(m);
    m.reloj = setInterval(mirar, CADA);
    mirar();
  }

  /** El trozo de la grabación, ya a su velocidad y justo de largo (null: no se ha podido leer) */
  private async trozoDe(tramo: Tramo, vel: number, muestras: number, ctx: AudioContext): Promise<AudioBuffer | null> {
    try {
      this.lector ??= this.abrir();
      const leer = await this.lector;
      const crudo = await leer(tramo.ini - ADELANTO, tramo.fin - ADELANTO + (vel === 1 ? 0.01 : MARGEN_ESTIRAR / FRECUENCIA));
      const datos = vel === 1 ? crudo : await estirarSonido(crudo, 1 / vel, true, muestras);
      const n = Math.min(muestras, datos.length >> 1);
      const b = ctx.createBuffer(2, muestras, FRECUENCIA);
      const sube = subidaDe(datos) / 32768;
      const borde = Math.max(1, Math.min(Math.round(BORDE * FRECUENCIA), n >> 1));
      for (const c of [0, 1]) {
        const d = b.getChannelData(c);
        for (let i = 0; i < n; i++) d[i] = datos[i * 2 + c] * sube * Math.min(1, i / borde, (n - 1 - i) / borde);
      }
      return b;
    } catch {
      // (sin la grabación, al menos lo escrito; a la próxima lo intenta otra vez)
      this.lector = null;
      return null;
    }
  }

  private async cargar(m: Marcha) {
    const i = m.instrumento;
    const carga = i.cargar();
    // (la batería no se baja, y el piano, solo una vez)
    if (!(i instanceof PianoCola) || i.carga.lista) {
      m.listo = true;
      return;
    }
    // (si ya se había bajado antes, está en un momento: no hace falta decir nada)
    const aviso = setTimeout(() => this.marcha === m && this.alPreparar("bajando"), 400);
    await carga;
    clearTimeout(aviso);
    if (this.marcha !== m) return;
    m.listo = i.carga.lista;
    this.alPreparar(m.listo ? "listo" : "falla");
  }

  /** Apunta en el reloj del sonido las notas que tocan de aquí a un momento */
  private apuntar(m: Marcha) {
    const { ctx, vel } = this;
    if (this.marcha !== m || !ctx || m.t0 === null) return;
    // (con la pestaña dormida, lo que ya ha pasado no se toca todo de golpe)
    const desde = Math.max(m.hasta, ctx.currentTime - 0.02);
    const hasta = Math.max(desde, ctx.currentTime + ANTICIPO);
    m.hasta = hasta;
    if (!m.listo) return;
    const primera = Math.floor((desde - m.t0) / m.dura);
    const ultima = Math.floor((hasta - m.t0) / m.dura);
    for (let v = Math.max(0, primera); v <= ultima; v++) {
      const vuelta = m.t0 + v * m.dura;
      for (const n of this.notas) {
        const a = vuelta + n.ini / vel;
        if (a < desde || a >= hasta) continue;
        m.instrumento.tocarNota(n.midi + (this.bateria ? 0 : this.corre), n.seguida ? FUERZA_SEGUIDA : FUERZA, a, Math.min(vuelta + m.dura, vuelta + n.fin / vel) - 0.02);
      }
    }
  }
}
