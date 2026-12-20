// Los pianos de cola de la Mesa (lib/piano/pianos): cada uno con sus notas grabadas en varias fuerzas de
// pulsación. Cada tecla suena con la grabación más cercana, afinada a su nota, y con la fuerza que más se
// parece a cómo la tocas (entre una y la siguiente se ajusta el volumen). Tiene pedal derecho (sostiene lo
// que sueltas), pedal izquierdo (más suave) y apagadores: al soltar, la nota se apaga en un instante, más
// despacio en los graves. Las de arriba del todo no tienen apagador, como en un piano de verdad. Suenan
// hasta 48 notas a la vez. Al cambiar de piano sigue sonando el de antes hasta que el nuevo está listo.
// Detrás van sus efectos (lib/piano/efectos).
//
// Memoria: descomprimidas, las grabaciones ocupan mucho (duran de 3 a 26 s). En el ordenador se cargan
// todas al empezar, enteras, tal cual (de 370 a 580 MB de memoria según el piano: se sueltan al apagar la
// Mesa). En el móvil se carga primero una fuerza y las otras a medida que se tocan (mientras, suena la que
// hay), con las notas más cortas. Los MP3 de cada piano se guardan en su propia caché del aparato (el
// service worker no las borra): no se vuelven a bajar con cada versión.

import { leerAjustesPiano, type AjustesPiano } from "./ajustes";
import { CadenaPiano } from "./efectos";
import type { EventoPiano } from "./notas";
import { capaDe, capaPorId, gananciaDe, muestraDe, PIANOS, type Capa, type Piano, type PianoId } from "./pianos";

/** La0 y Do8: las 88 teclas */
export const NOTA_MIN = 21;
export const NOTA_MAX = 108;
/** Desde aquí arriba, sin apagador (Mi6 en adelante, como en los pianos de cola) */
export const SIN_APAGADOR = 89;
const MAX_VOCES = 48;
/** Volumen general: con muchas notas a la vez no satura (la Mesa limita al final, pero mejor no llegar) */
export const VOLUMEN = 0.5;
/** Frecuencia de las grabaciones: se descomprimen tal cual, sin pasar a otra */
const FRECUENCIA = 44100;

/** (las recortadas, aparte: en el ordenador la Mesa usa las enteras aunque la partitura haya cargado las cortas) */
const claveDe = (p: Piano, m: number, c: Capa, ligero = false) => `${p.id}:${m}:${c.id}${ligero ? ":l" : ""}`;
/** Cuánto tarda en apagarse al soltar (constante de tiempo, s): los graves, más */
export const apagadoDe = (nota: number) => (nota < 36 ? 0.2 : nota < 60 ? 0.13 : 0.08);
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
 * Dónde empieza a sonar una grabación (s): todas llevan unos milisegundos de silencio delante (de 4 a 32,
 * los pone el MP3) que, al tocar, se notarían como un piano que contesta tarde.
 */
export function entradaDe(b: AudioBuffer): number {
  const ya = entradas.get(b);
  if (ya !== undefined) return ya;
  const canales = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
  const mira = Math.min(b.length, Math.round(0.5 * b.sampleRate));
  let pico = 0;
  for (const d of canales) for (let i = 0; i < mira; i++) pico = Math.max(pico, Math.abs(d[i]));
  // (como mucho 45 ms: nunca se come el golpe del martillo)
  let i = 0;
  const tope = Math.min(mira, Math.round(0.045 * b.sampleRate));
  while (i < tope && canales.every((d) => Math.abs(d[i]) < pico * 0.01)) i++;
  const s = Math.max(0, i / b.sampleRate - 0.001);
  entradas.set(b, s);
  return s;
}

const sonidos = new Map<string, AudioBuffer>();
const pendientes = new Map<string, Promise<AudioBuffer | null>>();
let descompresor: OfflineAudioContext | null = null;

async function bytesDe(p: Piano, url: string): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(p.cache);
    const guardada = await cache.match(url);
    if (guardada) return await guardada.arrayBuffer();
  } catch {
    cache = null;
  }
  const r = await fetch(url).catch(() => null);
  if (!r?.ok) throw new Error(`No se ha podido bajar el piano «${p.nombre}»: comprueba la conexión y vuelve a intentarlo.`);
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

const descomprimir = async (p: Piano, m: number, c: Capa) => {
  const bytes = await bytesDe(p, p.archivo(m, c.id));
  descompresor ??= new OfflineAudioContext(2, 1, FRECUENCIA);
  return descompresor.decodeAudioData(bytes);
};

function cargarUna(p: Piano, m: number, c: Capa, ligero: boolean): Promise<AudioBuffer | null> {
  const k = claveDe(p, m, c, ligero);
  const ya = sonidos.get(k);
  if (ya) return Promise.resolve(ya);
  let una = pendientes.get(k);
  if (!una) {
    una = (async () => {
      try {
        // (en el ordenador, entera: sin copiarla, que sería el doble de memoria mientras carga)
        const entera = await descomprimir(p, m, c);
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
    pendientes.set(k, una);
  }
  return una;
}

/** Una grabación entera, para usarla y soltarla (no se queda en la memoria si no estaba). Falla si no se puede bajar. */
export const grabacion = async (p: Piano, m: number, c: Capa): Promise<AudioBuffer> => sonidos.get(claveDe(p, m, c)) ?? (await descomprimir(p, m, c));

/** Los pianos que hay ahora (el de la Mesa, el de una partitura…): lo que usa alguno no se suelta */
const vivos = new Set<PianoCola>();
/**
 * Suelta las grabaciones descomprimidas que ya no usa ningún piano (los MP3 siguen guardados en el
 * aparato). Las cortas del piano elegido se quedan, para volver a oír una partitura al momento; con
 * `todo` (al apagar la Mesa), también se van.
 */
export function soltarSonidos(todo = false) {
  const elegido = leerAjustesPiano().piano;
  for (const k of [...sonidos.keys()]) {
    if ([...vivos].some((p) => p.usa(k))) continue;
    if (!todo && k.endsWith(":l") && k.startsWith(`${elegido}:`)) continue;
    sonidos.delete(k);
  }
}

/** ¿Está ya bajado en este aparato? (entero: con todas sus grabaciones) */
export async function pianoBajado(id: PianoId): Promise<boolean> {
  const p = PIANOS[id];
  try {
    if (!(await caches.has(p.cache))) return false;
    const c = await caches.open(p.cache);
    return (await c.keys()).length >= p.capas.reduce((n, x) => n + x.notas.length, 0);
  } catch {
    return false;
  }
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
  /** El que se está preparando (o el que ya está) */
  piano: PianoId;
  hechas: number;
  total: number;
  /** Ya se puede tocar (la primera fuerza, entera) */
  lista: boolean;
  error: boolean;
}

export interface OpcionesPiano {
  /** Notas más cortas y las fuerzas que se vayan tocando, también en el ordenador (para escuchar una partitura) */
  ligero?: boolean;
  /** Cuál y con qué efectos (si no se dice, el elegido en la Mesa, sin efectos) */
  ajustes?: AjustesPiano;
  /** Si se ha podido cargar compresor.worklet.js (solo con `ajustes`) */
  compresorSinEspera?: boolean;
  /** Solo para tocar estas notas (una toma): se carga lo que hace falta para ellas y nada más */
  solo?: readonly { midi: number; fuerza: number }[];
}

export class PianoCola {
  readonly salida: AudioNode;
  /** Las teclas que están abajo ahora mismo */
  readonly pulsadas = new Set<number>();
  pedal = false;
  suave = false;
  carga: CargaPiano;
  /** El que suena (mientras se prepara otro, el de antes) */
  private def: Piano;
  /** Donde llegan las cuerdas, antes de los efectos */
  private cuerdas: GainNode;
  private efectos: CadenaPiano | null = null;
  /** Lo último que se le ha puesto */
  private puesto = "";
  private voces: Voz[] = [];
  private oyentes = new Set<() => void>();
  private ligero: boolean;
  private solo: OpcionesPiano["solo"];
  /** Las grabaciones que usa (soltarSonidos no las toca) */
  private mias = new Set<string>();
  /** Cada vez que se pone a cargar: si cambia a medias, lo de antes se deja */
  private vez = 0;

  constructor(
    private ctx: AudioContext,
    opciones: OpcionesPiano = {},
  ) {
    this.ligero = opciones.ligero ?? esLigero();
    this.solo = opciones.solo;
    const a = opciones.ajustes;
    this.def = PIANOS[(a ?? leerAjustesPiano()).piano];
    this.carga = { piano: this.def.id, hechas: 0, total: 0, lista: false, error: false };
    this.cuerdas = ctx.createGain();
    this.cuerdas.gain.value = VOLUMEN;
    this.salida = this.cuerdas;
    if (a) {
      this.puesto = JSON.stringify(a);
      this.efectos = new CadenaPiano(ctx, !!opciones.compresorSinEspera);
      this.efectos.aplicar(a);
      this.cuerdas.connect(this.efectos.entrada);
      this.salida = this.efectos.salida;
    }
    vivos.add(this);
  }

  /** El piano que suena ahora */
  get sonando(): PianoId {
    return this.def.id;
  }
  usa(clave: string) {
    return this.mias.has(clave);
  }

  /**
   * Otros efectos (al momento) u otro piano (en cuanto esté listo; mientras, suena el de antes). Lo mismo
   * otra vez, si faltó algo por bajar (se toca el mismo piano): vuelve a intentarlo.
   */
  aplicar(a: AjustesPiano) {
    this.efectos?.aplicar(a);
    const ahora = JSON.stringify(a);
    const igual = ahora === this.puesto;
    this.puesto = ahora;
    if (a.piano !== this.carga.piano || (this.carga.error && igual)) void this.cargar(a.piano);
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

  /** Las grabaciones de un piano, en el orden en que se cargan, y cuáles hacen falta para poder tocar */
  private queCargar(p: Piano): { todas: [number, Capa][]; primeras: [number, Capa][] } {
    if (this.solo) {
      const justas = new Map<string, [number, Capa]>();
      for (const n of this.solo) {
        const c = capaDe(p, n.fuerza);
        const m = muestraDe(c, n.midi);
        justas.set(claveDe(p, m, c), [m, c]);
      }
      return { todas: [...justas.values()], primeras: [...justas.values()] };
    }
    const de = (id: number) => capaPorId(p, id).notas.map((m): [number, Capa] => [m, capaPorId(p, id)]);
    const primeras = de(p.orden[0]);
    return { todas: this.ligero ? primeras : p.orden.flatMap(de), primeras };
  }

  /** Baja y prepara un piano (las grabaciones que ya hay no se repiten). Cuando se puede tocar, pasa a ser el que suena. */
  async cargar(id: PianoId = this.def.id) {
    const vez = ++this.vez;
    const p = PIANOS[id];
    const { todas, primeras } = this.queCargar(p);
    const claves = (l: [number, Capa][], de: Piano) => l.map(([m, c]) => claveDe(de, m, c, this.ligero));
    // Del que suena, mientras tanto, basta con lo primero: dos pianos enteros no caben en la memoria
    const antes = this.def;
    this.mias = new Set([...claves(todas, p), ...(p !== antes ? claves(this.queCargar(antes).primeras, antes) : [])]);
    if (p !== antes) soltarSonidos();
    const faltan = claves(primeras, p);
    const lista = () => faltan.every((k) => sonidos.has(k));
    const poner = () => {
      if (!lista() || this.def === p) return;
      this.def = p;
      this.mias = new Set(claves(todas, p));
      soltarSonidos();
    };
    this.carga = { piano: id, hechas: 0, total: todas.length, lista: lista(), error: false };
    poner();
    this.avisar();
    let fallos = 0;
    let i = 0;
    const trabajar = async () => {
      while (i < todas.length && vez === this.vez) {
        const [m, c] = todas[i++];
        const b = await cargarUna(p, m, c, this.ligero);
        if (vez !== this.vez) return;
        if (!b) fallos++;
        this.carga = { ...this.carga, hechas: this.carga.hechas + 1, lista: this.carga.lista || lista() };
        poner();
        this.avisar();
      }
    };
    // (de cuatro en cuatro: más a la vez no carga antes y deja el aparato sin respiro)
    await Promise.all([trabajar(), trabajar(), trabajar(), trabajar()]);
    if (vez !== this.vez) return;
    this.carga = { ...this.carga, lista: lista(), error: fallos > 0 };
    // (lo que se quedó a medias de un piano que se eligió y se cambió enseguida)
    soltarSonidos();
    this.avisar();
  }

  /** La grabación con la que suena una tecla a esa fuerza (o la más parecida que ya esté) */
  private sonidoPara(nota: number, fuerza: number): { b: AudioBuffer; m: number; capa: Capa } | null {
    const p = this.def;
    const capa = capaDe(p, fuerza);
    const en = (c: Capa) => {
      const m = muestraDe(c, nota);
      const k = claveDe(p, m, c, this.ligero);
      return { m, k, b: sonidos.get(k) };
    };
    const justa = en(capa);
    if (justa.b) return { b: justa.b, m: justa.m, capa };
    // En el móvil: se pide para la próxima vez y, mientras, la que haya más cerca de esa fuerza
    this.mias.add(justa.k);
    void cargarUna(p, justa.m, capa, this.ligero);
    const cual = p.capas.indexOf(capa);
    const cerca = p.capas.map((c, i) => ({ c, d: Math.abs(i - cual) })).sort((a, b) => a.d - b.d);
    for (const { c } of cerca) {
      const x = en(c);
      if (x.b) return { b: x.b, m: x.m, capa: c };
    }
    return null;
  }

  tocar(nota: number, fuerza: number, hora?: number) {
    if (nota < NOTA_MIN || nota > NOTA_MAX) return;
    const v = Math.max(1, Math.min(127, Math.round(fuerza * (this.suave ? 0.75 : 1))));
    this.pulsadas.add(nota);
    this.avisar();
    const s = this.sonidoPara(nota, v);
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
    fuente.playbackRate.value = 2 ** ((nota - s.m) / 12);
    const ganancia = ctx.createGain();
    ganancia.gain.value = gananciaDe(v, s.capa);
    fuente.connect(ganancia).connect(this.cuerdas);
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
    const s = this.sonidoPara(nota, v);
    if (!s) return;
    const ctx = this.ctx;
    const t = Math.max(ctx.currentTime, desde);
    const vivas = this.voces.filter((x) => !x.apagandose);
    if (vivas.length >= MAX_VOCES) this.apagar(vivas[0], 0.02);
    const fuente = ctx.createBufferSource();
    fuente.buffer = s.b;
    fuente.playbackRate.value = 2 ** ((nota - s.m) / 12);
    const ganancia = ctx.createGain();
    ganancia.gain.value = gananciaDe(v, s.capa);
    fuente.connect(ganancia).connect(this.cuerdas);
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

  /** El pedal de algo ya sabido (la resonancia de una toma al oírla): a la hora del sonido `t` */
  pedalEn(abajo: boolean, t: number) {
    this.efectos?.pedal(abajo, t);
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
    this.efectos?.pedal(abajo);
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
    if (this.pedal) {
      this.contar("levanta", 0, 0);
      this.efectos?.pedal(false);
    }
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
    this.vez++;
    vivos.delete(this);
    this.cuerdas.disconnect();
    this.salida.disconnect();
    this.efectos?.parar();
  }
}
