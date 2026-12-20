// Ajustes de la Mesa: dos canales (entradas 1 y 2 de la interfaz) con sus efectos y el volumen
// general. Se recuerdan en este aparato. Los «sonidos» son puntos de partida (solo tocan efectos).

import type { EquipoId } from "../ampli/ajustes";

export interface AjustesCanal {
  /** dB que se suben o bajan a la entrada (0 = tal cual) */
  ganancia: number;
  /** Multiplicador: 1 = 0 dB (tal cual), hasta +10 dB (lib/mesa/curva) */
  volumen: number;
  /** −1 (izquierda) a 1 (derecha) */
  panorama: number;
  silencio: boolean;
  puerta: { activo: boolean; umbral: number };
  /**
   * `cantidad` es la rueda COMP (el mando rápido: al moverla pone umbral, razón y ganancia, ver
   * compresorDeCantidad); lo demás, a mano en SELECT: umbral (dB), razón (1 a 20, «4:1»), ataque y
   * relajación (ms) y ganancia (dB que se suben a la salida, además de los que sube solo).
   */
  compresor: { activo: boolean; cantidad: number; umbral: number; razon: number; ataque: number; suelta: number; ganancia: number };
  distorsion: { activo: boolean; drive: number; tono: number; nivel: number };
  ecualizador: { activo: boolean; graves: number; medios: number; agudos: number };
  chorus: { activo: boolean; velocidad: number; profundidad: number; mezcla: number };
  delay: { activo: boolean; tiempo: number; repeticiones: number; mezcla: number };
  /** tipo de sala; tiempo (s, hasta que se apaga); predelay (ms antes de que empiece); brillo (0 oscura, 1 brillante); mezcla (0 a 2: 200 %) */
  reverb: { activo: boolean; mezcla: number; tipo: TipoSala; tiempo: number; predelay: number; brillo: number };
}

export type TipoSala = "habitacion" | "sala" | "placa" | "catedral";
export const TIPOS_SALA: { id: TipoSala; nombre: string }[] = [
  { id: "habitacion", nombre: "Habitación" },
  { id: "sala", nombre: "Sala" },
  { id: "placa", nombre: "Placa" },
  { id: "catedral", nombre: "Catedral" },
];
/** Los límites de los mandos de la reverb y del compresor */
export const REVERB_MAX_MEZCLA = 2;
export const REVERB_MAX_TIEMPO = 6;

/**
 * La rueda COMP (0 a 1) en umbral, razón y ganancia: hasta la mitad, como antes (de −10 dB y 2:1 a unos
 * −32 dB y 5:1); de ahí en adelante aprieta mucho más, hasta −55 dB y 20:1 (casi un limitador).
 */
export function compresorDeCantidad(c: number): { umbral: number; razon: number; ganancia: number } {
  const x = Math.max(0, Math.min(1, c));
  return { umbral: Math.round(-10 - x * 45), razon: Math.round((2 + 6 * x + 12 * x ** 4) * 2) / 2, ganancia: Math.round(x * 12 * 2) / 2 };
}
/** Un compresor a partir de su rueda (ataque y relajación de una voz) */
export const comp = (activo: boolean, cantidad: number): AjustesCanal["compresor"] => ({ activo, cantidad, ...compresorDeCantidad(cantidad), ataque: 4, suelta: 180 });
/** Una reverb: tiempo en segundos */
export const sala = (activo: boolean, tiempo: number, mezcla: number, tipo: TipoSala = "sala", brillo = 0.7): AjustesCanal["reverb"] => ({ activo, mezcla, tipo, tiempo, predelay: 0, brillo });

export interface AjustesMesa {
  canales: [AjustesCanal, AjustesCanal];
  /** Multiplicador: 1 = 0 dB */
  general: number;
  maestros: Maestros;
  /**
   * El ampli y la pedalera por los que pasa cada entrada antes de llegar a su canal (lib/ampli): el
   * de la eléctrica, el de la acústica o ninguno (null: la entrada tal cual, para la voz o un teclado).
   * O «piano»: la entrada es el piano de cola que tocas con un piano USB (lib/piano), en estéreo.
   */
  equipos: [InstrumentoEntrada | null, InstrumentoEntrada | null];
}

/** Lo que se enchufa a una entrada: un ampli con su pedalera o el piano de cola */
export type InstrumentoEntrada = EquipoId | "piano";

/**
 * Las ruedas de la sección general de la mesa, en dB (0 = tal cual): MASTER es el volumen de la
 * canción (las pistas juntas), MONITOR el de lo que tocas (las entradas juntas) y REV y DELAY
 * MASTER suben o bajan la reverb y el delay de todos los canales a la vez.
 */
export interface Maestros {
  cancion: number;
  monitor: number;
  reverb: number;
  delay: number;
}

export const MAESTROS_INICIALES: Maestros = { cancion: 0, monitor: 0, reverb: 0, delay: 0 };
/** Lo que se pueden subir o bajar las ruedas de la sección general */
export const MAESTRO_DB = 12;

const veces = (db: number) => Math.pow(10, db / 20);

/** Un canal con la reverb y el delay de la sección general (REV y DELAY MASTER) aplicados. */
export function conMaestros(c: AjustesCanal, m: Maestros): AjustesCanal {
  if (!m.reverb && !m.delay) return c;
  return {
    ...c,
    reverb: { ...c.reverb, mezcla: Math.min(REVERB_MAX_MEZCLA, c.reverb.mezcla * veces(m.reverb)) },
    delay: { ...c.delay, mezcla: Math.min(1, c.delay.mezcla * veces(m.delay)) },
  };
}
/** El volumen de las entradas: el general por el MONITOR */
export const generalEntradas = (a: AjustesMesa) => a.general * veces(a.maestros.monitor);
/** El volumen de la canción: el general por el MASTER */
export const generalCancion = (a: AjustesMesa) => a.general * veces(a.maestros.cancion);

function leerMaestros(m: unknown): Maestros {
  const o = (m && typeof m === "object" ? m : {}) as Partial<Record<keyof Maestros, unknown>>;
  const uno = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-MAESTRO_DB, Math.min(MAESTRO_DB, v)) : 0);
  return { cancion: uno(o.cancion), monitor: uno(o.monitor), reverb: uno(o.reverb), delay: uno(o.delay) };
}

export type Efecto = "puerta" | "compresor" | "distorsion" | "ecualizador" | "chorus" | "delay" | "reverb";

// Todos los mandos empiezan en 0 dB (el sonido tal cual): desde ahí se ajusta.
const BASE: AjustesCanal = {
  ganancia: 0,
  volumen: 1,
  panorama: 0,
  silencio: false,
  puerta: { activo: false, umbral: -60 },
  compresor: comp(true, 0.35),
  distorsion: { activo: false, drive: 0.4, tono: 0.55, nivel: 0.7 },
  ecualizador: { activo: true, graves: 0, medios: 0, agudos: 0 },
  chorus: { activo: false, velocidad: 0.25, profundidad: 0.4, mezcla: 0.45 },
  delay: { activo: false, tiempo: 380, repeticiones: 0.3, mezcla: 0.25 },
  reverb: sala(true, 1.9, 0.2),
};

export const AJUSTES_INICIALES: AjustesMesa = {
  canales: [structuredClone(BASE), { ...structuredClone(BASE), compresor: comp(true, 0.45), reverb: sala(true, 2.1, 0.18) }],
  general: 1,
  maestros: { ...MAESTROS_INICIALES },
  equipos: [null, null],
};

type Sonido = Pick<AjustesCanal, Efecto>;

/** Puntos de partida para la guitarra (y uno para la voz). */
export const SONIDOS: { nombre: string; efectos: Sonido }[] = [
  {
    nombre: "Limpio",
    efectos: { ...pick(BASE), chorus: { ...BASE.chorus, activo: false }, reverb: sala(true, 1.7, 0.18) },
  },
  {
    nombre: "Blues",
    efectos: {
      ...pick(BASE),
      compresor: comp(true, 0.3),
      distorsion: { activo: true, drive: 0.3, tono: 0.45, nivel: 0.75 },
      ecualizador: { activo: true, graves: 1, medios: 3, agudos: -1 },
      delay: { activo: true, tiempo: 320, repeticiones: 0.2, mezcla: 0.15 },
      reverb: sala(true, 2.1, 0.22, "habitacion"),
    },
  },
  {
    nombre: "Rock",
    efectos: {
      ...pick(BASE),
      puerta: { activo: true, umbral: -55 },
      compresor: comp(true, 0.4),
      distorsion: { activo: true, drive: 0.75, tono: 0.6, nivel: 0.6 },
      ecualizador: { activo: true, graves: 2, medios: -2, agudos: 2 },
      reverb: sala(true, 1.5, 0.12, "habitacion"),
    },
  },
  {
    nombre: "Ambiente",
    efectos: {
      ...pick(BASE),
      chorus: { activo: true, velocidad: 0.2, profundidad: 0.5, mezcla: 0.5 },
      delay: { activo: true, tiempo: 480, repeticiones: 0.45, mezcla: 0.32 },
      reverb: sala(true, 4, 0.45, "catedral"),
    },
  },
  {
    nombre: "Voz",
    efectos: {
      ...pick(BASE),
      puerta: { activo: true, umbral: -58 },
      compresor: comp(true, 0.5),
      ecualizador: { activo: true, graves: -3, medios: 1, agudos: 2 },
      reverb: sala(true, 2.2, 0.22, "placa", 0.8),
    },
  },
];

function pick(c: AjustesCanal): Sonido {
  return {
    puerta: { ...c.puerta, activo: false },
    compresor: { ...c.compresor },
    distorsion: { ...c.distorsion, activo: false },
    ecualizador: { activo: true, graves: 0, medios: 0, agudos: 0 },
    chorus: { ...c.chorus, activo: false },
    delay: { ...c.delay, activo: false },
    reverb: { ...c.reverb },
  };
}

const CLAVE = "clavija:mesa:v1";
// v2: desde que todo empieza en 0 dB (lo de la v1 se deja: así cada pista empieza a 0 dB)
const CLAVE_PISTAS = "clavija:mesa:pistas:v2";
/** Ganancia, volumen, ecualizador y panorama a 0 dB (en el centro); los efectos, como estaban */
const aCero = (c: AjustesCanal): AjustesCanal => ({ ...c, ganancia: 0, volumen: 1, panorama: 0, ecualizador: { ...c.ecualizador, graves: 0, medios: 0, agudos: 0 } });

/** El volumen general de serie era 0,7: ahora es 1 (también manda en la canción de Pistas). */
const GENERAL_ANTIGUO = 0.7;

/** Lo guardado de un canal, completado con lo de serie (por si faltan efectos de una versión anterior). */
function completar(g: Partial<AjustesCanal> | undefined, base: AjustesCanal): AjustesCanal {
  const p = (g ?? {}) as Partial<AjustesCanal>;
  const efecto = <K extends Efecto>(k: K) => ({ ...base[k], ...(p[k] ?? {}) }) as AjustesCanal[K];
  return {
    ganancia: typeof p.ganancia === "number" ? p.ganancia : base.ganancia,
    volumen: typeof p.volumen === "number" ? p.volumen : base.volumen,
    panorama: typeof p.panorama === "number" ? p.panorama : base.panorama,
    silencio: p.silencio === true,
    puerta: efecto("puerta"),
    compresor: compresorGuardado(p.compresor, base.compresor),
    distorsion: efecto("distorsion"),
    ecualizador: efecto("ecualizador"),
    chorus: efecto("chorus"),
    delay: efecto("delay"),
    reverb: reverbGuardada(p.reverb, base.reverb),
  };
}

const numero = (v: unknown, si: number, min = -Infinity, max = Infinity) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : si);

/** El compresor guardado (los de antes solo tenían la rueda: lo demás sale de ella) */
function compresorGuardado(g: unknown, base: AjustesCanal["compresor"]): AjustesCanal["compresor"] {
  if (!g || typeof g !== "object") return { ...base };
  const o = g as Partial<Record<keyof AjustesCanal["compresor"], unknown>>;
  const cantidad = numero(o.cantidad, base.cantidad, 0, 1);
  const rueda = compresorDeCantidad(cantidad);
  return {
    activo: typeof o.activo === "boolean" ? o.activo : base.activo,
    cantidad,
    umbral: numero(o.umbral, rueda.umbral, -60, 0),
    razon: numero(o.razon, rueda.razon, 1, 20),
    ataque: numero(o.ataque, base.ataque, 0.5, 100),
    suelta: numero(o.suelta, base.suelta, 20, 1000),
    ganancia: numero(o.ganancia, rueda.ganancia, -12, 24),
  };
}

/** La reverb guardada (las de antes tenían «tamano» de 0 a 1: una placa brillante de 0,5 a 4 s) */
function reverbGuardada(g: unknown, base: AjustesCanal["reverb"]): AjustesCanal["reverb"] {
  if (!g || typeof g !== "object") return { ...base };
  const o = g as Partial<Record<keyof AjustesCanal["reverb"] | "tamano", unknown>>;
  const vieja = typeof o.tamano === "number" && typeof o.tiempo !== "number";
  const tipo = TIPOS_SALA.some((t) => t.id === o.tipo) ? (o.tipo as TipoSala) : vieja ? "placa" : base.tipo;
  return {
    activo: typeof o.activo === "boolean" ? o.activo : base.activo,
    mezcla: numero(o.mezcla, base.mezcla, 0, REVERB_MAX_MEZCLA),
    tipo,
    tiempo: numero(o.tiempo, vieja ? 0.5 + (o.tamano as number) * 3.5 : base.tiempo, 0.3, REVERB_MAX_TIEMPO),
    predelay: numero(o.predelay, 0, 0, 200),
    brillo: numero(o.brillo, vieja ? 1 : base.brillo, 0, 1),
  };
}

/**
 * Aviso de que los ajustes guardados (efectos de las pistas o el volumen general) se han cambiado
 * fuera de la Mesa (en la vista de pistas): la Mesa, si está abierta debajo, los vuelve a leer.
 */
export const EVENTO_AJUSTES = "galileo:ajustes-cambiados";

export function leerAjustesMesa(): AjustesMesa {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as (Partial<AjustesMesa> & { v?: number }) | null;
    if (!p || !Array.isArray(p.canales)) return structuredClone(AJUSTES_INICIALES);
    let general = typeof p.general === "number" ? p.general : AJUSTES_INICIALES.general;
    if ((p.v ?? 1) < 2 && general === GENERAL_ANTIGUO) general = AJUSTES_INICIALES.general;
    const canales: AjustesMesa["canales"] = [completar(p.canales[0], AJUSTES_INICIALES.canales[0]), completar(p.canales[1], AJUSTES_INICIALES.canales[1])];
    // Desde la versión 3 todo empieza en 0 dB: lo guardado antes se pone a 0 dB una vez (los efectos se quedan)
    const maestros = leerMaestros(p.maestros);
    const equipo = (v: unknown): InstrumentoEntrada | null => (v === "electrica" || v === "acustica" || v === "piano" ? v : null);
    const equipos: AjustesMesa["equipos"] = Array.isArray(p.equipos) ? [equipo(p.equipos[0]), equipo(p.equipos[1])] : [null, null];
    // Desde la versión 4, un piano suena sin el compresor de serie (aplasta la fuerza con que tocas): se le apaga una vez
    if ((p.v ?? 1) < 4) equipos.forEach((e, i) => e === "piano" && (canales[i] = { ...canales[i], compresor: { ...canales[i].compresor, activo: false } }));
    if ((p.v ?? 1) < 3) return { canales: canales.map(aCero) as AjustesMesa["canales"], general: 1, maestros, equipos };
    return { canales, general, maestros, equipos };
  } catch {
    return structuredClone(AJUSTES_INICIALES);
  }
}

export function guardarAjustesMesa(a: AjustesMesa) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ ...a, v: 4 }));
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
}

/**
 * Las pistas de la canción (voz, guitarra…) en la Mesa: sin efectos de serie, para que suene como
 * siempre hasta que toques algo. Su volumen y su silencio son los del reproductor (no van aquí).
 */
export const AJUSTES_PISTA: AjustesCanal = {
  ...structuredClone(BASE),
  ganancia: 0,
  volumen: 1,
  compresor: comp(false, 0.35),
  ecualizador: { activo: false, graves: 0, medios: 0, agudos: 0 },
  reverb: sala(false, 1.9, 0.2),
};

/** Lo que hace el canal de una pista: su volumen y su silencio van antes (en el reproductor) y no lleva puerta */
export function paraPista(a: AjustesCanal | undefined): AjustesCanal {
  return { ...(a ?? AJUSTES_PISTA), volumen: 1, silencio: false, puerta: { ...(a ?? AJUSTES_PISTA).puerta, activo: false } };
}

/** Los ajustes de cada pista, en el orden de PISTAS (lib/pistas/tipos). */
export function leerAjustesPistas(cuantas: number): AjustesCanal[] {
  let guardadas: Partial<AjustesCanal>[] = [];
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE_PISTAS) ?? "null");
    if (Array.isArray(p)) guardadas = p;
  } catch {
    /* nada guardado */
  }
  return Array.from({ length: cuantas }, (_, i) => completar(guardadas[i], AJUSTES_PISTA));
}

export function guardarAjustesPistas(a: AjustesCanal[]) {
  try {
    localStorage.setItem(CLAVE_PISTAS, JSON.stringify(a));
  } catch {
    /* sin almacenamiento */
  }
}
