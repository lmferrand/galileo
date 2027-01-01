// Lo que suena en una lección: la grabación (si se ha puesto en este aparato) y la guitarra guía, que da un
// rasgueo en cada cambio de acorde. Un solo reloj para todo: el de la grabación si suena, y si no, uno propio.
// Los rasgueos se dejan apuntados un momento antes en el reloj del sonido, para que caigan en su sitio.

import { ultimoEn, type Leccion } from "./leccion";
import { seguirAltavoz } from "@/lib/salidaAudio";

/** La canción sola, sin su guitarra (para tocarla tú), con la guitarra guía o solo la guía */
export type Modo = "cancion" | "sin" | "guia" | "acordes";

/** La grabación sin la guitarra, en lugar de un tono */
export const SIN_GUITARRA = -2;

export interface Fuentes {
  /** El rasgueo de un acorde, con la postura en que se toca */
  rasgueo: (acorde: string, forma: string) => Promise<ArrayBuffer | null>;
  /** La grabación en un tono (0: el original) o SIN_GUITARRA; null si no está en este aparato */
  grabacion: ((n: number) => Promise<ArrayBuffer | null>) | null;
}

/** Cada cuánto se mira (ms) y cuánto antes se apuntan los rasgueos (s) */
const CADA = 30;
const ANTICIPO = 0.14;
const VOLUMEN = { guia: 0.62, acordes: 0.9, suelto: 0.85 };

/** Lo que es la grabación: un MP3 o, si el aparato no pudo hacerlo, un WAV («RIFF») */
const tipoDe = (b: ArrayBuffer) => (b.byteLength > 4 && new DataView(b).getUint32(0) === 0x52494646 ? "audio/wav" : "audio/mpeg");

export class Tocador {
  /** Suena (o está a punto) */
  tocando = false;
  /** Se avisa al empezar, al parar y si algo falla */
  alCambiar: (aviso?: string) => void = () => undefined;
  private modo: Modo = "acordes";
  private vel = 1;
  private tono = 0;
  private bucle: { a: number; b: number } | null = null;
  private ctx: AudioContext | null = null;
  private audio: HTMLAudioElement | null = null;
  private urls = new Map<number, Promise<string | null>>();
  private puesta = -1;
  private sonidos = new Map<string, Promise<AudioBuffer | null>>();
  private voz: { s: AudioBufferSourceNode; g: GainNode } | null = null;
  private reloj: ReturnType<typeof setInterval> | null = null;
  /** Dónde está, y desde cuándo (reloj propio) */
  private pos = 0;
  private desde = 0;
  /** Hasta qué segundo de la canción están ya apuntados los rasgueos */
  private apuntado = 0;
  private vez = 0;
  private cerrado = false;

  constructor(
    private l: Leccion,
    private f: Fuentes,
  ) {
    this.pos = l.acordes[0].t;
  }

  /** La grabación manda en el reloj */
  private get conGrabacion() {
    return !!this.f.grabacion && this.modo !== "acordes";
  }

  /** La grabación que toca poner */
  private get cual() {
    return this.modo === "sin" ? SIN_GUITARRA : this.tono;
  }

  /** El volumen de la guía (0: no suena) */
  private get guia() {
    return this.modo === "guia" || this.modo === "acordes" ? VOLUMEN[this.modo] : 0;
  }

  /** Por dónde empieza: con la grabación, desde su primer segundo; sin ella, en el primer acorde */
  private get inicio() {
    return this.conGrabacion ? 0 : this.l.acordes[0].t;
  }

  posicion(): number {
    if (!this.tocando) return this.pos;
    if (this.conGrabacion) return this.audio && this.audio.readyState > 0 && this.puesta === this.cual && !this.audio.seeking ? this.audio.currentTime : this.pos;
    return Math.min(this.l.fin, this.pos + ((performance.now() - this.desde) / 1000) * this.vel);
  }

  /** Dentro de un toque: el móvil solo deja sonar así */
  despertar() {
    try {
      this.ctx ??= seguirAltavoz(new AudioContext({ latencyHint: "interactive" }));
      if (this.ctx.state !== "running") void this.ctx.resume().catch(() => undefined);
      const sesion = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      // (que suene aunque el iPhone esté en silencio)
      if (sesion) sesion.type = "playback";
    } catch {
      /* sin sonido en este navegador */
    }
    this.audio ??= this.f.grabacion ? new Audio() : null;
  }

  async tocar() {
    if (this.tocando || this.cerrado) return;
    this.despertar();
    if (this.pos >= this.l.fin - 0.05) this.pos = this.bucle?.a ?? this.inicio;
    this.tocando = true;
    this.alCambiar();
    await this.arrancar();
  }

  pausar() {
    if (!this.tocando) return;
    this.pos = this.posicion();
    this.tocando = false;
    this.parar();
    this.alCambiar();
  }

  ir(t: number) {
    this.pos = Math.max(0, Math.min(this.l.fin, t));
    if (this.tocando) void this.arrancar();
  }

  ponerModo(m: Modo) {
    if (m === this.modo) return;
    // (con la misma grabación sonando antes y después, sigue sin cortarse: solo entra o sale la guía)
    const sigue = this.conGrabacion && m !== "acordes" && (m === "sin") === (this.modo === "sin");
    if (sigue) this.apuntado = this.posicion() + ANTICIPO;
    this.cambiar(() => (this.modo = m), sigue);
    if (!this.guia) this.callar();
    void this.calentar();
  }
  ponerVel(v: number) {
    this.cambiar(() => (this.vel = v), true);
  }
  ponerTono(n: number) {
    if (n === this.tono) return;
    this.cambiar(() => (this.tono = n));
    void this.calentar();
  }
  ponerBucle(b: { a: number; b: number } | null) {
    this.bucle = b && b.b - b.a >= 0.3 ? b : null;
    if (this.bucle && (this.posicion() < this.bucle.a - 0.05 || this.posicion() >= this.bucle.b)) this.ir(this.bucle.a);
  }

  /** Deja la grabación abierta antes de que la pidan: el iPhone solo la deja sonar si arranca dentro del toque */
  async calentar() {
    if (!this.f.grabacion || this.modo === "acordes") return;
    const n = this.cual;
    const url = await this.urlDe(n);
    if (!url || this.cerrado || this.tocando || this.puesta === n || n !== this.cual) return;
    this.audio ??= new Audio();
    this.audio.preload = "auto";
    this.audio.src = url;
    this.puesta = n;
  }

  /** Los acordes han cambiado (al corregirlos): lo que suena sigue, con los nuevos */
  ponerLeccion(l: Leccion) {
    this.l = l;
  }

  /** Un acorde suelto, al tocarlo */
  rasguear(acorde: string) {
    this.despertar();
    void this.sonar(acorde, 0, VOLUMEN.suelto);
  }

  /** Baja (y deja listos) los rasgueos que vienen */
  preparar(acordes: readonly string[]) {
    for (const a of acordes) void this.sonidoDe(a);
  }

  cerrar() {
    this.cerrado = true;
    this.tocando = false;
    this.parar();
    for (const u of this.urls.values()) void u.then((x) => x && URL.revokeObjectURL(x));
    this.urls.clear();
    this.audio?.removeAttribute("src");
    this.audio = null;
    const c = this.ctx;
    this.ctx = null;
    if (c) setTimeout(() => void c.close().catch(() => undefined), 120);
  }

  // ———

  /** Cambia algo que afecta al reloj sin moverse de sitio */
  private cambiar(hacer: () => void, alVuelo = false) {
    this.pos = this.posicion();
    this.desde = performance.now();
    hacer();
    if (!this.tocando) return;
    if (alVuelo) {
      if (this.audio) this.audio.playbackRate = this.vel;
      return;
    }
    void this.arrancar();
  }

  private parar() {
    this.vez++;
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = null;
    this.audio?.pause();
    this.callar();
  }

  private async arrancar() {
    this.parar();
    const vez = this.vez;
    if (this.conGrabacion) {
      const a = this.audio;
      if (!a) return;
      try {
        const n = this.cual;
        if (this.puesta !== n) {
          const url = await this.urlDe(n);
          if (vez !== this.vez) return;
          if (!url) throw new Error("sin grabación");
          a.src = url;
          this.puesta = n;
          await new Promise<void>((ok, mal) => {
            a.onloadedmetadata = () => ok();
            a.onerror = () => mal(new Error("no se puede abrir"));
          });
          if (vez !== this.vez) return;
        }
        // (más despacio, pero sin cambiar el tono)
        a.preservesPitch = true;
        (a as HTMLAudioElement & { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;
        a.playbackRate = this.vel;
        // (el iPhone no abre el archivo hasta que se toca ▶: entonces se coloca en cuanto lo abra, sin esperar
        // aquí, que si no el «play» ya no cuenta como del toque)
        if (a.readyState > 0) a.currentTime = this.pos;
        else a.addEventListener("loadedmetadata", () => vez === this.vez && (a.currentTime = this.pos), { once: true });
        await a.play();
        if (vez !== this.vez) return;
      } catch (e) {
        if (vez !== this.vez) return;
        // (al cambiar deprisa, el navegador corta el «play» anterior: no es un fallo)
        if ((e as DOMException)?.name === "AbortError") return;
        const falta = (e as DOMException)?.name === "NotAllowedError";
        if (!falta) this.puesta = -1;
        this.tocando = false;
        this.alCambiar(falta ? "Pulsa ▶ otra vez para que suene." : "No se ha podido abrir la grabación de esta lección.");
        return;
      }
    } else this.desde = performance.now();
    // El acorde en el que empieza, si la guía suena
    this.apuntado = this.pos;
    if (this.guia) {
      const i = ultimoEn(this.l.acordes, this.pos);
      if (i >= 0) void this.sonar(this.l.acordes[i].c, 0, this.guia);
    }
    this.reloj = setInterval(() => this.mirar(), CADA);
  }

  private mirar() {
    const t = this.posicion();
    const fin = this.bucle?.b ?? this.l.fin;
    if (t >= fin - 0.02 || (this.conGrabacion && this.audio?.ended)) {
      if (this.bucle) {
        this.pos = this.bucle.a;
        void this.arrancar();
      } else {
        this.tocando = false;
        this.pos = this.l.fin;
        this.parar();
        this.alCambiar();
      }
      return;
    }
    if (!this.guia) return;
    const hasta = Math.min(fin, t + ANTICIPO * this.vel);
    const primero = ultimoEn(this.l.acordes, this.apuntado) + 1;
    for (let i = primero; i < this.l.acordes.length && this.l.acordes[i].t <= hasta; i++) void this.sonar(this.l.acordes[i].c, Math.max(0, (this.l.acordes[i].t - t) / this.vel), this.guia);
    this.apuntado = Math.max(this.apuntado, hasta);
    const sig = ultimoEn(this.l.acordes, hasta) + 1;
    this.preparar(this.l.acordes.slice(sig, sig + 2).map((a) => a.c));
  }

  private async sonar(acorde: string, dentroDe: number, volumen: number) {
    const { ctx } = this;
    if (!ctx) return;
    const cuando = ctx.currentTime + dentroDe;
    const vez = this.vez;
    const b = await this.sonidoDe(acorde);
    if (!b || this.ctx !== ctx || vez !== this.vez) return;
    const t = Math.max(ctx.currentTime, cuando);
    this.callar(t);
    const s = ctx.createBufferSource();
    const g = ctx.createGain();
    s.buffer = b;
    // (el mismo acorde, tocado con las cuerdas igual de bajas que la grabación)
    s.playbackRate.value = 2 ** (-(this.l.tonos[this.tono]?.baja ?? 0) / 12);
    g.gain.value = volumen;
    s.connect(g).connect(ctx.destination);
    s.onended = () => g.disconnect();
    s.start(t);
    this.voz = { s, g };
  }

  /** Apaga el rasgueo que suena (a esa hora del sonido) */
  private callar(t?: number) {
    const { voz: v, ctx } = this;
    this.voz = null;
    if (!v || !ctx) return;
    const a = t ?? ctx.currentTime;
    v.g.gain.setTargetAtTime(0, a, 0.014);
    try {
      v.s.stop(a + 0.09);
    } catch {
      /* ya había acabado */
    }
  }

  private sonidoDe(acorde: string): Promise<AudioBuffer | null> {
    const forma = this.l.formas[acorde] ?? "";
    const clave = `${acorde}|${forma}`;
    let p = this.sonidos.get(clave);
    if (!p) {
      // (se abre sin esperar al primer toque, que es cuando arranca el sonido de verdad)
      p = this.f
        .rasgueo(acorde, forma)
        .then((b) => (b ? new OfflineAudioContext(2, 1, 44100).decodeAudioData(b.slice(0)) : null))
        .catch(() => null);
      this.sonidos.set(clave, p);
      // (sin conexión un momento: a la próxima, otra vez)
      void p.then((b) => !b && this.sonidos.delete(clave));
    }
    return p;
  }

  private urlDe(n: number): Promise<string | null> {
    let p = this.urls.get(n);
    if (!p) {
      p = (this.f.grabacion?.(n) ?? Promise.resolve(null)).then((b) => (b ? URL.createObjectURL(new Blob([b], { type: tipoDe(b) })) : null)).catch(() => null);
      this.urls.set(n, p);
      void p.then((u) => !u && this.urls.delete(n));
    }
    return p;
  }
}
