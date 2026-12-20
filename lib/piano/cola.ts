// El piano de cola de la Mesa: «Salamander Grand Piano» de Alexander Holm (CC BY 3.0; ver
// public/piano/cola/CREDITOS.txt). Son 30 notas grabadas (una cada tres semitonos, de La0 a Do8) en
// 4 fuerzas de pulsación. Cada tecla suena con la grabación más cercana, afinada a su nota, y con la
// fuerza que más se parece a cómo la tocas (entre una fuerza y la siguiente se ajusta el volumen).
// Tiene pedal derecho (sostiene lo que sueltas), pedal izquierdo (más suave) y apagadores: al soltar,
// la nota se apaga en un instante, más despacio en los graves. Las de arriba del todo no tienen
// apagador, como en un piano de verdad. Suenan hasta 48 notas a la vez.
//
// Memoria: descomprimidas, las grabaciones ocupan mucho (duran de 4 a 26 s). En el ordenador se cargan
// todas al empezar, enteras, tal cual (unos 580 MB de memoria: se sueltan al apagar la Mesa). En el
// móvil se carga primero una fuerza y las otras a medida que se tocan (mientras, suena la que hay), con
// las notas más cortas. Los MP3 se guardan en su propia caché del aparato
// («clavija-modelo-piano-1», que el service worker no borra): no se vuelven a bajar con cada versión.

import type { EventoPiano } from "./notas";

const RUTA = "/piano/cola/";
const CACHE = "clavija-modelo-piano-1";
export const CAPAS = [4, 8, 12, 16] as const;
type Capa = (typeof CAPAS)[number];
/** La fuerza (velocidad MIDI, 1–127) a la que suena cada grabación tal cual */
const CENTRO: Record<Capa, number> = { 4: 28, 8: 60, 12: 92, 16: 122 };
/** La que se carga primero (la más tocada) */
const PRIMERA: Capa = 12;
const ORDEN: Capa[] = [12, 8, 16, 4];
const NOMBRES = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"];
/** La0 y Do8: las 88 teclas */
export const NOTA_MIN = 21;
export const NOTA_MAX = 108;
const MUESTRAS = Array.from({ length: 30 }, (_, k) => NOTA_MIN + k * 3);
/** Desde aquí arriba, sin apagador (Mi6 en adelante, como en los pianos de cola) */
const SIN_APAGADOR = 89;
const MAX_VOCES = 48;
/** Volumen general: con muchas notas a la vez no satura (la Mesa limita al final, pero mejor no llegar) */
const VOLUMEN = 0.5;
/** Frecuencia de las grabaciones: se descomprimen tal cual, sin pasar a otra */
const FRECUENCIA = 44100;

const nombreDe = (m: number) => `${NOMBRES[m % 12]}${Math.floor(m / 12) - 1}`;
const archivo = (m: number, c: Capa) => `${RUTA}${nombreDe(m)}v${c}.mp3`;
/** (las recortadas, aparte: en el ordenador la Mesa usa las enteras aunque la partitura haya cargado las cortas) */
const clave = (m: number, c: Capa, ligero = false) => `${m}:${c}${ligero ? ":l" : ""}`;
const muestraDe = (nota: number) => Math.min(NOTA_MAX, Math.max(NOTA_MIN, NOTA_MIN + Math.round((nota - NOTA_MIN) / 3) * 3));
const capaDe = (v: number): Capa => (v <= 44 ? 4 : v <= 76 ? 8 : v <= 108 ? 12 : 16);
/** Cuánto tarda en apagarse al soltar (constante de tiempo, s): los graves, más */
const apagadoDe = (nota: number) => (nota < 36 ? 0.2 : nota < 60 ? 0.13 : 0.08);
/** En el móvil, lo más que dura cada grabación (s), según lo grave que sea */
const topeMovil = (m: number) => (m < 36 ? 8 : m < 60 ? 6 : m < 84 ? 4.5 : 3);

/** ¿Un aparato con poca memoria (móvil o tableta)? Ahí se carga por partes */
export function esLigero(): boolean {
  if (typeof navigator === "undefined") return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return (mem !== undefined && mem < 8) || (typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches);
}

// ---------- Las grabaciones: se bajan, se descomprimen y se quedan (para todas las Mesas) ----------

const entradas = new WeakMap<AudioBuffer, number>();
/**
 * Dónde empieza a sonar una grabación (s): todas llevan unos milisegundos de silencio delante (de 6 a 12)
 * que, al tocar, se notarían como un piano que contesta tarde.
 */
function entradaDe(b: AudioBuffer): number {
  const ya = entradas.get(b);
  if (ya !== undefined) return ya;
  const canales = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
  const mira = Math.min(b.length, Math.round(0.5 * b.sampleRate));
  let pico = 0;
  for (const d of canales) for (let i = 0; i < mira; i++) pico = Math.max(pico, Math.abs(d[i]));
  // (como mucho 30 ms: nunca se come el golpe del martillo)
  let i = 0;
  const tope = Math.min(mira, Math.round(0.03 * b.sampleRate));
  while (i < tope && canales.every((d) => Math.abs(d[i]) < pico * 0.01)) i++;
  const s = Math.max(0, i / b.sampleRate - 0.001);
  entradas.set(b, s);
  return s;
}

const sonidos = new Map<string, AudioBuffer>();
const pendientes = new Map<string, Promise<AudioBuffer | null>>();
let descompresor: OfflineAudioContext | null = null;

async function bytesDe(url: string): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE);
    const guardada = await cache.match(url);
    if (guardada) return await guardada.arrayBuffer();
  } catch {
    cache = null;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`No se ha podido bajar ${url}`);
  if (cache) await cache.put(url, r.clone()).catch(() => undefined);
  return r.arrayBuffer();
}

/** En el móvil: más corta (con un tope según lo grave que sea) y sin el silencio del final */
function recortar(b: AudioBuffer, tope: number): AudioBuffer {
  const canales = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
  let pico = 0;
  for (const d of canales) for (let i = 0; i < d.length; i++) pico = Math.max(pico, Math.abs(d[i]));
  const umbral = pico * 0.001;
  let fin = 0;
  for (const d of canales) {
    for (let i = d.length - 1; i > fin; i--) {
      if (Math.abs(d[i]) > umbral) {
        fin = i;
        break;
      }
    }
  }
  const cola = Math.round(0.25 * b.sampleRate);
  const largo = Math.min(b.length, fin + cola, Math.round(tope * b.sampleRate));
  const nuevo = new AudioBuffer({ length: largo, numberOfChannels: b.numberOfChannels, sampleRate: b.sampleRate });
  canales.forEach((d, c) => {
    const o = d.slice(0, largo);
    // Se apaga del todo al final (sin chasquido)
    const f = Math.min(cola, largo);
    for (let i = 0; i < f; i++) o[largo - 1 - i] *= i / f;
    nuevo.copyToChannel(o, c);
  });
  return nuevo;
}

function cargarUna(m: number, c: Capa, ligero: boolean): Promise<AudioBuffer | null> {
  const k = clave(m, c, ligero);
  const ya = sonidos.get(k);
  if (ya) return Promise.resolve(ya);
  let p = pendientes.get(k);
  if (!p) {
    p = (async () => {
      try {
        const bytes = await bytesDe(archivo(m, c));
        descompresor ??= new OfflineAudioContext(2, 1, FRECUENCIA);
        // (en el ordenador, entera: sin copiarla, que sería el doble de memoria mientras carga)
        const entera = await descompresor.decodeAudioData(bytes);
        const b = ligero ? recortar(entera, topeMovil(m)) : entera;
        entradaDe(b);
        sonidos.set(k, b);
        return b;
      } catch {
        return null;
      } finally {
        pendientes.delete(k);
      }
    })();
    pendientes.set(k, p);
  }
  return p;
}

/** Suelta las grabaciones descomprimidas (al apagar la Mesa): los MP3 siguen guardados en el aparato */
export function soltarSonidos() {
  sonidos.clear();
}

// ---------- El piano ----------

interface Voz {
  nota: number;
  fuente: AudioBufferSourceNode;
  ganancia: GainNode;
  /** La tecla ya se ha soltado, pero el pedal la sostiene */
  sostenida: boolean;
  apagandose: boolean;
}

export interface CargaPiano {
  hechas: number;
  total: number;
  /** Ya se puede tocar (la primera fuerza, entera) */
  lista: boolean;
  error: boolean;
}

export class PianoCola {
  readonly salida: GainNode;
  /** Las teclas que están abajo ahora mismo */
  readonly pulsadas = new Set<number>();
  pedal = false;
  suave = false;
  carga: CargaPiano = { hechas: 0, total: 0, lista: false, error: false };
  private voces: Voz[] = [];
  private oyentes = new Set<() => void>();
  private ligero: boolean;
  private cargando = false;

  /** `ligero`: una sola fuerza y notas más cortas, también en el ordenador (para escuchar una partitura) */
  constructor(
    private ctx: AudioContext,
    opciones: { ligero?: boolean } = {},
  ) {
    this.ligero = opciones.ligero ?? esLigero();
    this.salida = ctx.createGain();
    this.salida.gain.value = VOLUMEN;
  }

  suscribir(f: () => void): () => void {
    this.oyentes.add(f);
    return () => {
      this.oyentes.delete(f);
    };
  }
  /** Quien graba lo que tocas (lib/mesa/mesa, REC): se entera de cada tecla y del pedal */
  alTocar: ((e: EventoPiano) => void) | null = null;
  /** `hora`: cuándo lo tocaste (reloj del aparato, ms); sin ella (o si no cuadra), ahora */
  private contar(que: EventoPiano["que"], midi: number, fuerza: number, hora?: number) {
    if (!this.alTocar) return;
    const ahora = performance.now();
    const h = hora !== undefined && hora <= ahora && ahora - hora < 1000 ? hora : ahora;
    this.alTocar({ que, midi, fuerza, t: this.ctx.currentTime, hora: h / 1000 });
  }

  /** Sube con cada cambio (para que la pantalla sepa que tiene que volver a pintarse) */
  version = 0;
  private avisar() {
    this.version++;
    this.oyentes.forEach((f) => f());
  }

  /** Baja y prepara las grabaciones (una sola vez: las que ya hay no se repiten) */
  async cargar() {
    if (this.cargando) return;
    this.cargando = true;
    const capas = this.ligero ? [PRIMERA] : ORDEN;
    const lista = capas.flatMap((c) => MUESTRAS.map((m) => [m, c] as const));
    this.carga = { hechas: 0, total: lista.length, lista: false, error: false };
    this.avisar();
    let fallos = 0;
    let i = 0;
    const trabajar = async () => {
      while (i < lista.length) {
        const [m, c] = lista[i++];
        const b = await cargarUna(m, c, this.ligero);
        if (!b) fallos++;
        this.carga = {
          ...this.carga,
          hechas: this.carga.hechas + 1,
          lista: this.carga.lista || MUESTRAS.every((n) => sonidos.has(clave(n, PRIMERA, this.ligero))),
        };
        this.avisar();
      }
    };
    // (de cuatro en cuatro: más a la vez no carga antes y deja el aparato sin respiro)
    await Promise.all([trabajar(), trabajar(), trabajar(), trabajar()]);
    this.carga = { ...this.carga, lista: MUESTRAS.every((n) => sonidos.has(clave(n, PRIMERA, this.ligero))), error: fallos > 0 };
    this.avisar();
  }

  /** La grabación con la que suena una tecla a esa fuerza (o la más parecida que ya esté) */
  private sonidoPara(m: number, capa: Capa): { b: AudioBuffer; capa: Capa } | null {
    const justa = sonidos.get(clave(m, capa, this.ligero));
    if (justa) return { b: justa, capa };
    // En el móvil: se pide para la próxima vez y, mientras, la que haya más cerca de esa fuerza
    void cargarUna(m, capa, this.ligero);
    const cerca = [...CAPAS].sort((a, b) => Math.abs(a - capa) - Math.abs(b - capa));
    for (const c of cerca) {
      const b = sonidos.get(clave(m, c, this.ligero));
      if (b) return { b, capa: c };
    }
    return null;
  }

  tocar(nota: number, fuerza: number, hora?: number) {
    if (nota < NOTA_MIN || nota > NOTA_MAX) return;
    const v = Math.max(1, Math.min(127, Math.round(fuerza * (this.suave ? 0.75 : 1))));
    this.pulsadas.add(nota);
    this.avisar();
    const m = muestraDe(nota);
    const s = this.sonidoPara(m, capaDe(v));
    if (!s) return;
    this.contar("baja", nota, v, hora);
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // La misma tecla otra vez: el martillo vuelve a la cuerda (lo que sonaba se apaga en un instante)
    for (const voz of this.voces) if (voz.nota === nota && !voz.apagandose) this.apagar(voz, 0.03);
    // Demasiadas a la vez: se va la más antigua
    const vivas = this.voces.filter((x) => !x.apagandose);
    if (vivas.length >= MAX_VOCES) this.apagar(vivas[0], 0.02);
    const fuente = ctx.createBufferSource();
    fuente.buffer = s.b;
    fuente.playbackRate.value = 2 ** ((nota - m) / 12);
    const ganancia = ctx.createGain();
    ganancia.gain.value = Math.min(1.5, Math.max(0.3, (v / CENTRO[s.capa]) ** 0.9));
    fuente.connect(ganancia).connect(this.salida);
    const voz: Voz = { nota, fuente, ganancia, sostenida: false, apagandose: false };
    fuente.onended = () => {
      ganancia.disconnect();
      this.voces = this.voces.filter((x) => x !== voz);
    };
    fuente.start(t, entradaDe(s.b));
    this.voces.push(voz);
  }

  /**
   * Una nota con su principio y su final ya sabidos (para que suene una partitura): empieza a la hora del
   * sonido `desde` (ctx.currentTime) y se suelta en `hasta`, sin teclas pulsadas ni pedal
   */
  tocarNota(nota: number, fuerza: number, desde: number, hasta: number) {
    if (nota < NOTA_MIN || nota > NOTA_MAX) return;
    const v = Math.max(1, Math.min(127, Math.round(fuerza)));
    const m = muestraDe(nota);
    const s = this.sonidoPara(m, capaDe(v));
    if (!s) return;
    const ctx = this.ctx;
    const t = Math.max(ctx.currentTime, desde);
    const vivas = this.voces.filter((x) => !x.apagandose);
    if (vivas.length >= MAX_VOCES) this.apagar(vivas[0], 0.02);
    const fuente = ctx.createBufferSource();
    fuente.buffer = s.b;
    fuente.playbackRate.value = 2 ** ((nota - m) / 12);
    const ganancia = ctx.createGain();
    ganancia.gain.value = Math.min(1.5, Math.max(0.3, (v / CENTRO[s.capa]) ** 0.9));
    fuente.connect(ganancia).connect(this.salida);
    const voz: Voz = { nota, fuente, ganancia, sostenida: false, apagandose: true };
    fuente.onended = () => {
      ganancia.disconnect();
      this.voces = this.voces.filter((x) => x !== voz);
    };
    fuente.start(t, entradaDe(s.b));
    const fin = Math.max(t + 0.05, hasta);
    const tau = nota >= SIN_APAGADOR ? 0.5 : apagadoDe(nota);
    ganancia.gain.setTargetAtTime(0, fin, tau);
    fuente.stop(fin + tau * 8);
    this.voces.push(voz);
  }

  soltar(nota: number, hora?: number) {
    if (!this.pulsadas.delete(nota)) return;
    this.contar("sube", nota, 0, hora);
    this.avisar();
    if (nota >= SIN_APAGADOR) return;
    for (const voz of this.voces) {
      if (voz.nota !== nota || voz.apagandose) continue;
      if (this.pedal) voz.sostenida = true;
      else this.apagar(voz, apagadoDe(nota));
    }
  }

  ponerPedal(abajo: boolean, hora?: number) {
    if (this.pedal === abajo) return;
    this.pedal = abajo;
    this.contar(abajo ? "pisa" : "levanta", 0, 0, hora);
    this.avisar();
    if (abajo) return;
    for (const voz of this.voces) {
      if (voz.sostenida && !voz.apagandose && !this.pulsadas.has(voz.nota) && voz.nota < SIN_APAGADOR) this.apagar(voz, apagadoDe(voz.nota));
    }
  }

  /** Todo calla (al quitar el piano o si el piano lo pide) */
  silencio() {
    for (const n of this.pulsadas) this.contar("sube", n, 0);
    if (this.pedal) this.contar("levanta", 0, 0);
    this.pulsadas.clear();
    this.pedal = false;
    for (const voz of this.voces) if (!voz.apagandose) this.apagar(voz, 0.03);
    this.avisar();
  }

  private apagar(voz: Voz, tau: number) {
    voz.apagandose = true;
    const t = this.ctx.currentTime;
    const g = voz.ganancia.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.setTargetAtTime(0, t, tau);
    try {
      voz.fuente.stop(t + tau * 8);
    } catch {
      /* ya parada */
    }
  }

  /** Lo que manda el piano por USB (mensajes MIDI) y a qué hora (reloj del aparato, ms) */
  recibir(d: Uint8Array, hora?: number) {
    const tipo = d[0] & 0xf0;
    if (tipo === 0x90 && d[2] > 0) this.tocar(d[1], d[2], hora);
    else if (tipo === 0x80 || (tipo === 0x90 && d[2] === 0)) this.soltar(d[1], hora);
    else if (tipo === 0xb0) {
      if (d[1] === 64) this.ponerPedal(d[2] >= 64, hora);
      else if (d[1] === 67) {
        this.suave = d[2] >= 64;
        this.avisar();
      } else if (d[1] === 120 || d[1] === 123) this.silencio();
    }
  }

  parar() {
    this.silencio();
    this.oyentes.clear();
    this.salida.disconnect();
  }
}
