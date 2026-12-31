// Lo que cada canción recuerda en este aparato: su mezcla (volumen y silencio de cada pista), la
// velocidad, el tono, las marcas de sus partes (intro, estrofa…) y su tempo para el click. Así, al
// volver a abrirla (o en el repertorio de un concierto), suena como la dejaste.

import { sanearMusicos, type MusicosMesa } from "../mesa/compartida";
import { limpiarLetra, type LineaLetra } from "./letra";
import { MAX_VOCES, type InstrumentoPista, type MusicoToma } from "./tipos";

export interface Marca {
  /** Segundo de la canción */
  segundo: number;
  nombre: string;
}

/** El pulso de la canción (sacado de su batería, lib/pistas/pulso), para el click del directo */
export interface ClickCancion {
  /** Segundo de cada golpe, en orden */
  golpes: number[];
  /** Índice del primer golpe que es un 1 de compás */
  uno: number;
  /** Golpes por compás */
  compas: number;
  /** Tempo medio, para enseñarlo */
  bpm: number;
  /** Con qué versión del análisis se sacó (VERSION_PULSO de lib/pistas/pulso); sin número, la primera */
  v?: number;
  /** Lo has retocado a mano (el compás, el 1, medio tiempo, el doble o la mitad): no se vuelve a sacar solo */
  mano?: boolean;
  /** Está corrido medio tiempo a mano (ver medioTiempo): el botón, otra vez, lo devuelve a su sitio */
  medio?: boolean;
}

/** Una voz de la canción (Voz 1 a Voz 4): sus tomas suenan con su volumen, a su lado, o calladas */
export interface VozCancion {
  nombre: string;
  /** En una canción de equipo: de quién es esta pista y con qué instrumento graba en ella (lib/pistas/musicos) */
  musico?: MusicoToma;
  /** Fuera de un equipo: el instrumento con que se creó («＋ Instrumento»), para su dibujo */
  instrumento?: InstrumentoPista;
  /** Fuera de un equipo: el número de su canal de efectos (claveCanalVoz). Va con la voz aunque cambie de puesto */
  canal?: number;
  /** Borrada siendo la única (vacía): no sale en la vista hasta que vuelva a tener tomas o se reuse */
  oculta?: boolean;
  /** De 0 a 1,5 (1 = como se grabó) */
  volumen: number;
  /** De −1 (izquierda) a 1 (derecha) */
  pan: number;
  silencio: boolean;
}

/** La clave de los efectos de una voz tuya entre los canales de la canción (MusicosMesa): «propia:voz:3» */
export const claveCanalVoz = (canal: number) => `propia:voz:${canal}`;
export const esCanalPropio = (clave: string) => clave.startsWith("propia:");

/** Las voces, todas con su canal de efectos: a las que no lo tienen, el siguiente que no haya usado nadie (`claves`: los guardados) */
export function conCanales(voces: VozCancion[], claves: string[]): VozCancion[] {
  if (voces.every((v) => v.canal)) return voces;
  let n = Math.max(0, ...voces.map((v) => v.canal ?? 0), ...claves.filter(esCanalPropio).map((k) => Number(k.split(":")[2]) || 0));
  return voces.map((v) => (v.canal ? v : { ...v, canal: ++n }));
}

export const vozNueva = (i: number): VozCancion => ({ nombre: `Voz ${i + 1}`, volumen: 1, pan: 0, silencio: false });

/** Lo que el reproductor necesita de cada voz (las cuatro): cuánto suena y a qué lado */
export const mezclaVoces = (voces: VozCancion[]) => Array.from({ length: MAX_VOCES }, (_, i) => ({ g: voces[i] ? (voces[i].silencio ? 0 : voces[i].volumen) : 1, p: voces[i]?.pan ?? 0 }));

export interface AjustesCancion {
  volumen: number[];
  silencio: boolean[];
  velocidad: number;
  /** Semitonos (0 = tal cual) */
  tono: number;
  marcas: Marca[];
  click: ClickCancion | null;
  /** La marca de inicio (⚑, en segundos): el espacio toca desde ella y, al parar, vuelve; null = sin marca */
  inicio: number | null;
  /** Las voces de la canción (al menos una): REC graba en `vozRec` */
  voces: VozCancion[];
  vozRec: number;
  /** La letra, con el momento de cada línea (lib/pistas/letra) */
  letra: LineaLetra[];
  /** En una canción de equipo: el canal de la Mesa de la pista de cada músico (lib/mesa/compartida) */
  musicos: MusicosMesa;
}

export const NOMBRES_PARTES = ["Intro", "Estrofa", "Estribillo", "Puente", "Solo", "Final"];

const clave = (id: string) => `clavija:cancion:${id}`;

export function ajustesPorDefecto(n: number): AjustesCancion {
  return {
    volumen: Array.from({ length: n }, () => 1),
    silencio: Array.from({ length: n }, () => false),
    velocidad: 1,
    tono: 0,
    marcas: [],
    click: null,
    inicio: null,
    voces: [vozNueva(0)],
    vozRec: 0,
    letra: [],
    musicos: {},
  };
}

export function leerAjustesCancion(id: string, n: number): AjustesCancion {
  const base = ajustesPorDefecto(n);
  try {
    const p = JSON.parse(localStorage.getItem(clave(id)) ?? "null") as Partial<AjustesCancion> | null;
    if (!p) return base;
    const numero = (v: unknown, min: number, max: number, def: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def);
    return {
      volumen: base.volumen.map((d, i) => numero(p.volumen?.[i], 0, 1.5, d)),
      silencio: base.silencio.map((d, i) => (typeof p.silencio?.[i] === "boolean" ? (p.silencio[i] as boolean) : d)),
      velocidad: numero(p.velocidad, 0.5, 1, 1),
      tono: Math.round(numero(p.tono, -6, 6, 0)),
      marcas: Array.isArray(p.marcas)
        ? p.marcas
            .filter((m): m is Marca => !!m && typeof m.segundo === "number" && typeof m.nombre === "string")
            .map((m) => ({ segundo: Math.max(0, m.segundo), nombre: m.nombre.slice(0, 24) }))
            .sort((a, b) => a.segundo - b.segundo)
        : [],
      click: leerClick(p.click),
      inicio: typeof p.inicio === "number" && Number.isFinite(p.inicio) && p.inicio >= 0 ? p.inicio : null,
      ...leerVoces(p.voces, p.vozRec),
      letra: limpiarLetra(p.letra),
      musicos: sanearMusicos(p.musicos),
    };
  } catch {
    return base;
  }
}

const INSTRUMENTOS = ["voz", "acustica", "electrica", "bajo", "piano", "bateria", "otro"];
/** El dueño de una pista o una toma, revisado (de lo guardado o de lo que llega de otro aparato) */
export function musicoLimpio(x: unknown): MusicoToma | undefined {
  if (!x || typeof x !== "object") return undefined;
  const o = x as Record<string, unknown>;
  if (typeof o.uid !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(o.uid) || typeof o.instrumento !== "string" || !INSTRUMENTOS.includes(o.instrumento)) return undefined;
  const n = typeof o.n === "number" && Number.isInteger(o.n) && o.n > 1 && o.n < 100 ? o.n : undefined;
  return { uid: o.uid, nombre: typeof o.nombre === "string" ? o.nombre.slice(0, 60) : "", instrumento: o.instrumento as MusicoToma["instrumento"], ...(n ? { n } : {}) };
}

function leerVoces(v: unknown, rec: unknown): { voces: VozCancion[]; vozRec: number } {
  const lista = Array.isArray(v) ? v.slice(0, MAX_VOCES) : [];
  const voces = lista.map((x, i) => {
    const o = (x && typeof x === "object" ? x : {}) as Partial<VozCancion>;
    const numero = (n: unknown, min: number, max: number, def: number) => (typeof n === "number" && Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def);
    const m = musicoLimpio(o.musico);
    const inst = typeof o.instrumento === "string" && INSTRUMENTOS.includes(o.instrumento) ? (o.instrumento as InstrumentoPista) : undefined;
    return {
      nombre: typeof o.nombre === "string" && o.nombre.trim() ? o.nombre.slice(0, 30) : `Voz ${i + 1}`,
      volumen: numero(o.volumen, 0, 1.5, 1),
      pan: numero(o.pan, -1, 1, 0),
      silencio: o.silencio === true,
      ...(m ? { musico: m } : {}),
      ...(inst && !m ? { instrumento: inst } : {}),
      ...(typeof o.canal === "number" && Number.isInteger(o.canal) && o.canal > 0 && o.canal < 1000 ? { canal: o.canal } : {}),
      ...(o.oculta === true ? { oculta: true } : {}),
    };
  });
  if (!voces.length) voces.push(vozNueva(0));
  const r = typeof rec === "number" && Number.isFinite(rec) ? Math.floor(rec) : 0;
  return { voces, vozRec: Math.max(0, Math.min(voces.length - 1, r)) };
}

/** El pulso al doble: un golpe más en medio de cada dos (el 1 sigue cayendo en los mismos sitios). */
export function pulsoDoble(c: ClickCancion): ClickCancion {
  const golpes: number[] = [];
  c.golpes.forEach((g, i) => {
    golpes.push(g);
    const sig = c.golpes[i + 1];
    if (sig !== undefined) golpes.push(Math.round(((g + sig) / 2) * 1000) / 1000);
  });
  return { ...c, golpes, uno: (2 * c.uno) % c.compas, bpm: Math.round(c.bpm * 20) / 10, mano: true, medio: false };
}

/** El pulso a la mitad: uno de cada dos, quedándose con los que caen en el 1. */
export function pulsoMitad(c: ClickCancion): ClickCancion {
  const par = c.uno % 2;
  const golpes = c.golpes.filter((_, i) => i % 2 === par);
  return { ...c, golpes, uno: ((c.uno - par) / 2) % c.compas, bpm: Math.round(c.bpm * 5) / 10, mano: true, medio: false };
}

/** El 1, un golpe más allá. */
export function moverUno(c: ClickCancion): ClickCancion {
  return { ...c, uno: (c.uno + 1) % c.compas, mano: true };
}

/**
 * El pulso, medio tiempo más allá: para cuando se ha quedado justo entre golpe y golpe (a contratiempo).
 * La segunda vez vuelve atrás, a donde estaba. El 1 va con su golpe.
 */
export function medioTiempo(c: ClickCancion): ClickCancion {
  const g = c.golpes;
  if (g.length < 2) return c;
  const ms = (s: number) => Math.round(s * 1000) / 1000;
  const golpes = g.slice(0, -1).map((x, i) => ms((x + g[i + 1]) / 2));
  // Por delante, el que cabe antes del primero; por detrás, el del último (al volver, ya sobra)
  const antes = ms(g[0] - (g[1] - g[0]) / 2);
  const cabe = antes >= 0 ? 1 : 0;
  if (cabe) golpes.unshift(antes);
  if (!c.medio) golpes.push(ms(g[g.length - 1] + (g[g.length - 1] - g[g.length - 2]) / 2));
  // (al ir, el golpe i pasa a los medios i; al volver, al i − 1)
  const uno = (c.uno + cabe - (c.medio ? 1 : 0) + c.compas) % c.compas;
  return { ...c, golpes, uno, mano: true, medio: !c.medio };
}

/** Otro compás (el 1 se queda en el golpe más cercano que quepa). */
export function ponerCompas(c: ClickCancion, compas: number): ClickCancion {
  return { ...c, compas, uno: c.uno % compas, mano: true };
}

/**
 * ¿Hay que volver a sacarlo? Sí, si lo sacó un análisis anterior al de ahora (`version`) y no lo has
 * retocado. Los de antes de llevar número no dicen si se retocaron: uno que no va de 4 se retocó
 * seguro (entonces siempre salía de 4) y se respeta.
 */
export function pulsoAnticuado(c: ClickCancion, version: number): boolean {
  if (c.mano) return false;
  if (c.v === undefined) return c.compas === 4;
  return c.v < version;
}

function leerClick(c: unknown): ClickCancion | null {
  if (!c || typeof c !== "object") return null;
  const p = c as Partial<ClickCancion>;
  if (!Array.isArray(p.golpes)) return null;
  const golpes = p.golpes.filter((g): g is number => typeof g === "number" && Number.isFinite(g) && g >= 0).slice(0, 8000);
  if (golpes.length < 2) return null;
  for (let i = 1; i < golpes.length; i++) if (golpes[i] <= golpes[i - 1]) return null;
  const compas = typeof p.compas === "number" ? Math.max(2, Math.min(7, Math.round(p.compas))) : 4;
  const uno = typeof p.uno === "number" ? ((Math.round(p.uno) % compas) + compas) % compas : 0;
  const medio = (golpes[golpes.length - 1] - golpes[0]) / (golpes.length - 1);
  const bpm = typeof p.bpm === "number" && Number.isFinite(p.bpm) ? p.bpm : Math.round(600 / medio) / 10;
  return { golpes, uno, compas, bpm, ...(typeof p.v === "number" ? { v: p.v } : {}), ...(p.mano === true ? { mano: true } : {}), ...(p.medio === true ? { medio: true } : {}) };
}

export function guardarAjustesCancion(id: string, a: AjustesCancion) {
  try {
    localStorage.setItem(clave(id), JSON.stringify(a));
  } catch {
    /* sin almacenamiento: vale para esta vez */
  }
}

/** «Estrofa», «Estrofa 2»…: el nombre de una parte nueva sin repetir los que ya hay */
export function nombreNuevo(marcas: Marca[], nombre: string): string {
  const iguales = marcas.filter((m) => m.nombre === nombre || m.nombre.startsWith(`${nombre} `)).length;
  return iguales === 0 ? nombre : `${nombre} ${iguales + 1}`;
}
