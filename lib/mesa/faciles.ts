// Los efectos fáciles de una pista (components/EfectosFaciles): sonidos ya hechos, de un toque, y cuatro barras
// (reverb, eco, compresión y brillo). Por debajo son los mismos efectos del canal (./ajustes): lo que se pone aquí
// se ve en sus aparatos, y al revés.

import { AJUSTES_PISTA, comp, compresorDeCantidad, sala, type AjustesCanal, type Efecto } from "./ajustes";

/** Los de una pista: todos menos la puerta de ruido (es de las entradas de la Mesa) */
export type EfectosPista = Pick<AjustesCanal, Exclude<Efecto, "puerta">>;
export type Familia = "voz" | "guitarra" | "bajo" | "bateria" | "piano" | "resto";

const DE_PISTA = ["compresor", "distorsion", "ecualizador", "chorus", "delay", "reverb"] as const;

/** ¿Lleva algún efecto puesto? */
export const llevaEfectos = (a: AjustesCanal | null | undefined): boolean => !!a && DE_PISTA.some((k) => a[k].activo);

/**
 * La ganancia del compresor para que, al apretar más, la pista no suene ni más fuerte ni más floja, solo más pareja.
 * El del navegador ya sube él solo: con poca compresión sobra y con mucha se queda corto (medido con pistas de voz,
 * guitarra, bajo, piano y batería a dos volúmenes).
 */
const gananciaPareja = (c: number) => Math.round((14 * c * c - 7.5 * c - 3) * 2) / 2;

/** El eco, con la canción: una negra de su tempo (o la mitad, si queda muy largo). Sin tempo, 360 ms */
export function ecoDe(bpm: number | null): number {
  if (!bpm || !Number.isFinite(bpm) || bpm <= 0) return 360;
  let t = 60000 / bpm;
  while (t > 520) t /= 2;
  while (t < 200) t *= 2;
  return Math.round(t / 10) * 10;
}

const nada = (): EfectosPista => {
  const { compresor, distorsion, ecualizador, chorus, delay, reverb } = structuredClone(AJUSTES_PISTA);
  return { compresor, distorsion, ecualizador, chorus, delay, reverb };
};
/** En la batería, un ataque más lento: que no se coma los golpes */
const GOLPES = { ataque: 20, suelta: 120 };
const aprieta = (c: number, f: Familia): AjustesCanal["compresor"] => ({ ...comp(true, c), ganancia: gananciaPareja(c), ...(f === "bateria" ? GOLPES : {}) });
const eq = (graves: number, medios: number, agudos: number): AjustesCanal["ecualizador"] => ({ activo: true, graves, medios, agudos });
const eco = (tiempo: number, mezcla: number, repeticiones = 0.32): AjustesCanal["delay"] => ({ activo: true, tiempo, repeticiones, mezcla });
const doble = (mezcla: number): AjustesCanal["chorus"] => ({ activo: true, velocidad: 0.18, profundidad: 0.35, mezcla });
const roto = (drive: number, nivel: number, tono = 0.5): AjustesCanal["distorsion"] => ({ activo: true, drive, tono, nivel });

type IdSonido = "nada" | "limpia" | "calida" | "brillante" | "eco" | "sala" | "catedral" | "doblada" | "radio" | "garra" | "pegada" | "redondo" | "ambiente";

/** Lo que lleva cada sonido (lo que no se dice, apagado). `t`: el tiempo del eco */
const HECHOS: Record<IdSonido, (f: Familia, t: number) => Partial<EfectosPista>> = {
  nada: () => ({}),
  limpia: (f) => ({ compresor: aprieta(0.35, f), ecualizador: f === "bajo" || f === "bateria" ? eq(0, -1, 1) : eq(-3, 0, 2), ...(f === "bajo" ? {} : { reverb: sala(true, 0.9, 0.1, "habitacion") }) }),
  calida: (f) => ({ compresor: aprieta(0.4, f), ecualizador: eq(2, 1, -4), reverb: sala(true, 1.6, f === "bateria" ? 0.1 : 0.18, "placa", 0.4) }),
  brillante: (f) => ({ compresor: aprieta(0.35, f), ecualizador: eq(-3, 0, 6), reverb: sala(true, 1.6, 0.14, "placa", 0.9) }),
  eco: (f, t) => ({ compresor: aprieta(0.3, f), delay: eco(t, 0.3), reverb: sala(true, 1.5, 0.1, "placa") }),
  sala: (f) => ({ compresor: aprieta(0.25, f), reverb: sala(true, 2.8, 0.42, "sala", 0.6) }),
  catedral: (f) => ({ compresor: aprieta(0.25, f), ecualizador: eq(-3, 0, 0), reverb: sala(true, 5, 0.55, "catedral", 0.6) }),
  doblada: (f) => ({ compresor: aprieta(0.3, f), chorus: doble(0.5), reverb: sala(true, 1.4, 0.12, "placa") }),
  // (el nivel de la distorsión, bajo: rota, la pista suena mucho más fuerte)
  radio: (f) => ({ compresor: aprieta(0.6, f), distorsion: roto(0.25, f === "bateria" ? 0.32 : 0.15, 0.3), ecualizador: eq(-12, 6, -8) }),
  garra: (f) => ({ distorsion: f === "bajo" ? roto(0.2, 0.3, 0.35) : roto(0.4, 0.2, 0.45), ecualizador: eq(1, 2, 0), ...(f === "bajo" ? {} : { reverb: sala(true, 1.2, 0.12, "habitacion") }) }),
  pegada: (f) => ({ compresor: { ...aprieta(0.55, f), ...GOLPES }, ecualizador: f === "bajo" ? eq(1, 3, 2) : eq(3, -2, 3) }),
  redondo: (f) => ({ compresor: aprieta(0.45, f), ecualizador: eq(3, -1, -4) }),
  ambiente: (f, t) => ({ compresor: aprieta(0.25, f), chorus: doble(0.35), delay: eco(t, 0.26, 0.45), reverb: sala(true, 4, 0.45, "catedral", 0.6) }),
};

/** Cómo se llaman, en femenino (la voz, la guitarra, la batería) y en masculino (el bajo, el piano) */
const NOMBRES: Record<IdSonido, [string, string]> = {
  nada: ["Tal cual", "Tal cual"],
  limpia: ["Limpia", "Limpio"],
  calida: ["Cálida", "Cálido"],
  brillante: ["Brillante", "Brillante"],
  eco: ["Con eco", "Con eco"],
  sala: ["Sala grande", "Sala grande"],
  catedral: ["Catedral", "Catedral"],
  doblada: ["Doblada", "Doblado"],
  radio: ["De radio", "De radio"],
  garra: ["Con garra", "Con garra"],
  pegada: ["Con pegada", "Con pegada"],
  redondo: ["Redonda", "Redondo"],
  ambiente: ["Ambiente", "Ambiente"],
};

const POR_FAMILIA: Record<Familia, IdSonido[]> = {
  voz: ["nada", "limpia", "calida", "brillante", "eco", "sala", "catedral", "doblada", "radio"],
  guitarra: ["nada", "limpia", "calida", "brillante", "eco", "sala", "doblada", "garra", "ambiente"],
  bajo: ["nada", "limpia", "redondo", "pegada", "garra", "doblada"],
  bateria: ["nada", "limpia", "calida", "pegada", "sala", "eco", "radio"],
  piano: ["nada", "limpia", "calida", "brillante", "eco", "sala", "catedral", "ambiente"],
  resto: ["nada", "limpia", "calida", "brillante", "eco", "sala", "doblada", "ambiente"],
};

export interface SonidoFacil {
  id: string;
  nombre: string;
  efectos: EfectosPista;
}

/** Los sonidos de un toque para esa clase de pista, con el eco al tempo de la canción */
export function sonidosFaciles(f: Familia, bpm: number | null): SonidoFacil[] {
  const t = ecoDe(bpm);
  const genero = f === "voz" || f === "guitarra" || f === "bateria" ? 0 : 1;
  return POR_FAMILIA[f].map((id) => ({ id, nombre: NOMBRES[id][genero], efectos: { ...nada(), ...HECHOS[id](f, t) } }));
}

/** ¿Suena así ahora? (los efectos apagados no cuentan: da igual cómo estén por dentro) */
export function suenaAsi(a: AjustesCanal, s: SonidoFacil): boolean {
  return DE_PISTA.every((k) => (a[k].activo || s.efectos[k].activo ? JSON.stringify(ordenado(a[k])) === JSON.stringify(ordenado(s.efectos[k])) : true));
}
const ordenado = (x: object) => Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1));

/** Pone el sonido: solo los efectos (su volumen, su ganancia y su lado se quedan) */
export const ponerSonido = (a: AjustesCanal, s: SonidoFacil): AjustesCanal => ({ ...a, ...structuredClone(s.efectos) });

// ---- Las cuatro barras ----

/** Con la barra a tope: la reverb y el eco ya mandan más que la pista (más, en sus aparatos) */
const REVERB_TOPE = 0.8;
const ECO_TOPE = 0.6;
const BRILLO_TOPE = 9;

export type BarraFacil = "reverb" | "eco" | "compresion" | "brillo";
interface Barra {
  id: BarraFacil;
  nombre: string;
  min: number;
  max: number;
  leer: (a: AjustesCanal) => number;
  /** `t`: el tiempo del eco, para cuando se pone por primera vez; `f`: qué clase de pista es */
  poner: (a: AjustesCanal, v: number, t: number, f: Familia) => AjustesCanal;
  ver: (v: number) => string;
}

const deCien = (v: number, tope: number) => Math.max(0, Math.min(100, Math.round((v / tope) * 100)));
const porcentaje = (v: number) => (v === 0 ? "Nada" : `${v} %`);

export const BARRAS_FACILES: Barra[] = [
  {
    id: "reverb",
    nombre: "Reverb",
    min: 0,
    max: 100,
    leer: (a) => (a.reverb.activo ? deCien(a.reverb.mezcla, REVERB_TOPE) : 0),
    poner: (a, v) => ({ ...a, reverb: v > 0 ? { ...a.reverb, activo: true, mezcla: (v / 100) * REVERB_TOPE } : { ...a.reverb, activo: false } }),
    ver: porcentaje,
  },
  {
    id: "eco",
    nombre: "Eco",
    min: 0,
    max: 100,
    leer: (a) => (a.delay.activo ? deCien(a.delay.mezcla, ECO_TOPE) : 0),
    // (el tiempo de fábrica no es de nadie: se pone al tempo de la canción)
    poner: (a, v, t) => ({
      ...a,
      delay: v > 0 ? { ...a.delay, activo: true, mezcla: (v / 100) * ECO_TOPE, tiempo: a.delay.tiempo === AJUSTES_PISTA.delay.tiempo ? t : a.delay.tiempo } : { ...a.delay, activo: false },
    }),
    ver: porcentaje,
  },
  {
    id: "compresion",
    nombre: "Compresión",
    min: 0,
    max: 100,
    leer: (a) => (a.compresor.activo ? deCien(a.compresor.cantidad, 1) : 0),
    poner: (a, v, _t, f) => {
      if (v <= 0) return { ...a, compresor: { ...a.compresor, activo: false } };
      const c = v / 100;
      // (el ataque y la suelta que haya puesto cada uno se quedan; los de fábrica, en la batería, son los suyos)
      const deFabrica = a.compresor.ataque === AJUSTES_PISTA.compresor.ataque && a.compresor.suelta === AJUSTES_PISTA.compresor.suelta;
      const golpes = f === "bateria" && deFabrica ? GOLPES : {};
      return { ...a, compresor: { ...a.compresor, activo: true, cantidad: c, ...compresorDeCantidad(c), ganancia: gananciaPareja(c), ...golpes } };
    },
    ver: porcentaje,
  },
  {
    id: "brillo",
    nombre: "Brillo",
    min: -BRILLO_TOPE,
    max: BRILLO_TOPE,
    leer: (a) => (a.ecualizador.activo ? Math.max(-BRILLO_TOPE, Math.min(BRILLO_TOPE, Math.round(a.ecualizador.agudos))) : 0),
    // (con el ecualizador apagado no vuelven los graves y medios que tuviera: solo se pide brillo)
    poner: (a, v) => {
      const { graves, medios } = a.ecualizador.activo ? a.ecualizador : { graves: 0, medios: 0 };
      return { ...a, ecualizador: { activo: v !== 0 || graves !== 0 || medios !== 0, graves, medios, agudos: v } };
    },
    ver: (v) => (v === 0 ? "Normal" : v > 0 ? `+${v}` : `−${-v}`),
  },
];
