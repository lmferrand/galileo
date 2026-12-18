// La edición compartida de la canción de un proyecto (la vista de pistas). Lo que se ve y lo que suena va
// en «piezas», cada una con la hora en que se cambió:
// - cada toma («t:<id>»; null si se borró),
// - los clips de las pistas con sus sonidos unidos («clips»),
// - la automatización de volumen («auto»), los candados («bloq»), las pistas borradas («quit»),
// - si suenan juntos los trozos que se pisan («juntos»),
// - las voces («voces»), las partes («marcas»), la marca de inicio («inicio») y la letra («letra»).
// De cada pieza gana siempre el cambio más nuevo: si dos tocan la misma a la vez, se queda el último.
// Por la sala viajan solo las piezas que cambian, y el proyecto guarda la última de cada una
// (proyectos/<pid>/edicion.json). Aquí no hay nada del navegador: el servidor también lo usa.
//
// Lo que va contado en la canción viaja sobre la base SIN el retraso del MP3 (como las tomas del
// proyecto: lib/proyectos/tomas): cada aparato resta el suyo al mandar y lo suma al recibir. Lo que va
// contado dentro de un sonido (cortes, notas del afinador) no se toca: el sonido llega clavado.

import { limpiarAutomatizacion, type Automatizacion } from "@/lib/pistas/automatizacion";
import { musicoLimpio, type Marca, type VozCancion } from "@/lib/pistas/ajustesCancion";
import { limpiarLetra, type LineaLetra } from "@/lib/pistas/letra";
import { FRECUENCIA, MAX_VOCES, PISTAS, type ClipPista, type Pista, type RecetaAfinar, type TomaCancion } from "@/lib/pistas/tipos";

/** Una pieza como viaja y se guarda: su valor (null: borrada), su hora y de qué aparato salió */
export interface Entrada {
  v: unknown;
  s: number;
  q: string;
}
export type Piezas = Record<string, Entrada>;

export const PIEZAS_FIJAS = ["clips", "auto", "bloq", "quit", "juntos", "voces", "marcas", "inicio", "letra"] as const;
export type PiezaFija = (typeof PIEZAS_FIJAS)[number];

const ID = /^[A-Za-z0-9_-]{1,64}$/;
export const idValidoEdicion = (x: unknown): x is string => typeof x === "string" && ID.test(x);
export const claveDeToma = (id: string) => `t:${id}`;
export const esClaveToma = (k: string) => k.startsWith("t:");
export const claveValida = (k: string) => (PIEZAS_FIJAS as readonly string[]).includes(k) || (esClaveToma(k) && ID.test(k.slice(2)));

/** ¿Gana `a` a `b`? (la más nueva; si llegan a la vez, siempre la misma en todos los aparatos) */
export const gana = (a: Entrada, b: Entrada | undefined) => !b || a.s > b.s || (a.s === b.s && a.q > b.q);

export function entradaValida(x: unknown): x is Entrada {
  if (!x || typeof x !== "object" || Array.isArray(x)) return false;
  const e = x as Record<string, unknown>;
  return "v" in e && typeof e.s === "number" && Number.isFinite(e.s) && e.s > 0 && e.s < 1e15 && typeof e.q === "string" && ID.test(e.q);
}

/** Las piezas válidas de algo que llega de fuera (como mucho `max`) */
export function limpiarPiezas(x: unknown, max = 3000): Piezas {
  const fuera: Piezas = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return fuera;
  let n = 0;
  for (const [k, e] of Object.entries(x as Record<string, unknown>)) {
    if (n >= max) break;
    if (!claveValida(k) || !entradaValida(e)) continue;
    fuera[k] = { v: e.v === undefined ? null : e.v, s: e.s, q: e.q };
    n++;
  }
  return fuera;
}

// ---------- Los sonidos que usan las piezas ----------
export type TipoFuente = "toma" | "unido";

/**
 * Los sonidos que hacen falta para que suene lo que dicen las piezas (su clave en el aparato): el de cada
 * toma (y su voz sin afinar, para «Como estaba») y los sonidos unidos que usan los clips. Las tomas que se
 * compartieron a mano (con `proyecto`) no: esas llegan por su lado (lib/proyectos/tomas).
 */
export function fuentesDePiezas(piezas: Iterable<[string, unknown]>): Map<string, TipoFuente> {
  const fuera = new Map<string, TipoFuente>();
  const poner = (k: unknown, tipo: TipoFuente) => {
    if (typeof k === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(k)) fuera.set(k, tipo);
  };
  for (const [clave, v] of piezas) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    if (esClaveToma(clave)) {
      if (o.proyecto) continue;
      poner(typeof o.fuente === "string" ? o.fuente : o.id, "toma");
      const a = o.afinado as Record<string, unknown> | undefined;
      if (a && typeof a === "object") poner(a.fuente, "toma");
    } else if (clave === "clips" && Array.isArray(o.c) && Array.isArray(o.f)) {
      const f = o.f as unknown[];
      for (const c of o.c as Record<string, unknown>[]) {
        if (!c || typeof c !== "object") continue;
        for (const n of [c.fuente, (c.estiro as Record<string, unknown> | undefined)?.fuente]) {
          if (typeof n === "number" && n >= PISTAS.length) poner(f[n - PISTAS.length], "unido");
        }
      }
    }
  }
  return fuera;
}

// ---------- De este aparato a lo común, y al revés ----------
// (siempre con los campos en el mismo orden: así dos piezas iguales se escriben igual)

const finito = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const entero = (x: unknown, min: number, max: number) => (finito(x) ? Math.round(Math.min(max, Math.max(min, x))) : undefined);
const numero = (x: unknown, min: number, max: number) => (finito(x) ? Math.min(max, Math.max(min, x)) : undefined);
const texto = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : undefined);
const curva = (x: unknown) => (x === "lineal" || x === "potencia" ? x : undefined);
const idDe = (x: unknown) => (idValidoEdicion(x) ? x : undefined);
const sinHuecos = <T extends object>(o: T): T => {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
};
const segundos = (x: number) => Math.round(x * 1e6) / 1e6;
const MAX_FRAMES = FRECUENCIA * 60 * 60 * 3;

function recetaLimpia(x: unknown): RecetaAfinar | undefined {
  if (!x || typeof x !== "object") return undefined;
  const r = x as Record<string, unknown>;
  const escala = texto(r.escala, 40) ?? "";
  if (r.tipo === "notas" && Array.isArray(r.notas)) {
    const notas = r.notas.slice(0, 6000).flatMap((n) => {
      if (!n || typeof n !== "object") return [];
      const o = n as Record<string, unknown>;
      const t = entero(o.t, 0, 1e9);
      if (t === undefined) return [];
      return [sinHuecos({ t, a: numero(o.a, -24, 160), e: numero(o.e, 0, 1), s: numero(o.s, 0, 1), v: numero(o.v, 0, 2) })];
    });
    return sinHuecos({ tipo: "notas" as const, escala, correccion: numero(r.correccion, 0, 1) ?? 0, suavidad: numero(r.suavidad, 0, 1), notas });
  }
  if (r.tipo === "auto") {
    const modo = r.modo === "mayor" || r.modo === "menor" || r.modo === "cromatica" ? r.modo : "cromatica";
    return { tipo: "auto", escala, tonica: entero(r.tonica, 0, 11) ?? 0, modo, fuerza: numero(r.fuerza, 0, 1) ?? 0 };
  }
  return undefined;
}

/** Una toma, como viaja: lo de la canción sin el retraso `d` de este aparato */
export function tomaAComun(t: TomaCancion, d: number): Record<string, unknown> {
  return sinHuecos({
    id: t.id,
    nombre: t.nombre,
    desde: t.desde - d,
    movida: t.movida,
    frames: t.frames,
    volumen: t.volumen,
    silencio: !!t.silencio,
    creada: t.creada,
    grupo: t.grupo,
    aparte: t.aparte ? true : undefined,
    voz: t.voz,
    musico: t.musico ? { ...t.musico } : undefined,
    proyecto: t.proyecto ? { id: t.proyecto.id, autor: t.proyecto.autor, autorNombre: t.proyecto.autorNombre, creada: t.proyecto.creada } : undefined,
    trozos: t.trozos?.map((z) => ({ toma: z.toma, desde: z.desde - d, hasta: z.hasta - d })),
    igualado: t.igualado,
    cortes: t.cortes ? [...t.cortes] : undefined,
    ver: t.ver,
    fuente: t.fuente,
    lectura: t.lectura,
    total: t.total,
    afinado: t.afinado ? { fuente: t.afinado.fuente, receta: t.afinado.receta } : undefined,
    fe: t.fe,
    fs: t.fs,
    ce: t.ce,
    cs: t.cs,
  });
}

/** Una toma que llega, revisada campo a campo y puesta en la canción de este aparato (null si no vale) */
export function tomaALocal(x: unknown, d: number): TomaCancion | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const id = idDe(o.id);
  const frames = entero(o.frames, 1, MAX_FRAMES);
  const desde = entero(o.desde, -MAX_FRAMES, MAX_FRAMES);
  if (!id || frames === undefined || desde === undefined) return null;
  const p = o.proyecto as Record<string, unknown> | undefined;
  const proyecto =
    p && typeof p === "object" && idValidoEdicion(p.id) && typeof p.autor === "string" && typeof p.autorNombre === "string" && finito(p.creada)
      ? { id: p.id, autor: p.autor.slice(0, 64), autorNombre: p.autorNombre.slice(0, 60), creada: p.creada }
      : undefined;
  const trozos = Array.isArray(o.trozos)
    ? o.trozos.slice(0, 500).flatMap((z) => {
        if (!z || typeof z !== "object") return [];
        const r = z as Record<string, unknown>;
        const toma = idDe(r.toma);
        const a = entero(r.desde, -MAX_FRAMES, MAX_FRAMES);
        const b = entero(r.hasta, -MAX_FRAMES, MAX_FRAMES);
        return toma && a !== undefined && b !== undefined && b > a ? [{ toma, desde: Math.max(0, a + d), hasta: Math.max(1, b + d) }] : [];
      })
    : undefined;
  const cortes = Array.isArray(o.cortes) ? o.cortes.slice(0, 2000).flatMap((c) => (finito(c) && c > 0 && c < MAX_FRAMES ? [Math.round(c)] : [])) : undefined;
  const a = o.afinado as Record<string, unknown> | undefined;
  const receta = a && typeof a === "object" ? recetaLimpia(a.receta) : undefined;
  const fuenteAfinado = a && typeof a === "object" ? idDe(a.fuente) : undefined;
  return sinHuecos({
    id,
    nombre: texto(o.nombre, 60) || "Toma",
    desde: Math.max(0, desde + d),
    movida: numero(o.movida, -1e7, 1e7),
    frames,
    volumen: numero(o.volumen, 0, 1.5) ?? 1,
    silencio: o.silencio === true,
    creada: finito(o.creada) ? o.creada : 0,
    grupo: idDe(o.grupo),
    aparte: o.aparte === true ? true : undefined,
    voz: entero(o.voz, 0, MAX_VOCES - 1),
    musico: musicoLimpio(o.musico),
    proyecto,
    trozos: trozos?.length ? trozos : undefined,
    igualado: typeof o.igualado === "boolean" ? o.igualado : undefined,
    cortes: cortes?.length ? cortes : undefined,
    ver: texto(o.ver, 64),
    fuente: idDe(o.fuente),
    lectura: entero(o.lectura, 0, MAX_FRAMES),
    total: entero(o.total, 1, MAX_FRAMES),
    afinado: receta && fuenteAfinado ? { fuente: fuenteAfinado, receta } : undefined,
    fe: entero(o.fe, 0, MAX_FRAMES),
    fs: entero(o.fs, 0, MAX_FRAMES),
    ce: curva(o.ce),
    cs: curva(o.cs),
  }) as TomaCancion;
}

/** Los clips de las pistas como viajan (`c` null: como al abrir la canción) con los sonidos unidos que usan */
export interface ClipsComunes {
  c: Record<string, unknown>[] | null;
  f: (string | null)[];
}

const esDeLaBase = (fuente: number) => fuente < PISTAS.length;

export function clipsAComun(clips: ClipPista[] | null, unidos: (string | null)[], d: number): ClipsComunes {
  if (!clips) return { c: null, f: [] };
  const usados = new Set<number>();
  const c = clips.map((x) => {
    for (const n of [x.fuente, x.estiro?.fuente]) if (typeof n === "number" && !esDeLaBase(n)) usados.add(n - PISTAS.length);
    return sinHuecos({
      id: x.id,
      pista: x.pista,
      fuente: x.fuente,
      inicio: x.inicio - d,
      lectura: esDeLaBase(x.fuente) ? x.lectura - d : x.lectura,
      largo: x.largo,
      semilla: x.semilla,
      desfase: x.desfase,
      estiro: x.estiro
        ? { fuente: x.estiro.fuente, lectura: esDeLaBase(x.estiro.fuente) ? x.estiro.lectura - d : x.estiro.lectura, largo: x.estiro.largo, factor: x.estiro.factor, tono: !!x.estiro.tono }
        : undefined,
      ganancia: x.ganancia,
      callado: x.callado ? true : undefined,
      nombre: x.nombre,
      fe: x.fe,
      fs: x.fs,
      ce: x.ce,
      cs: x.cs,
    });
  });
  const f: (string | null)[] = [];
  for (const i of usados) if (i >= 0 && i < 256) f[i] = unidos[i] ?? null;
  for (let i = 0; i < f.length; i++) if (f[i] === undefined) f[i] = null;
  return { c, f };
}

/** Los clips que llegan, revisados y puestos en la canción de este aparato (null: como al abrir la canción) */
export function clipsALocal(x: unknown, d: number): { clips: ClipPista[] | null; unidos: (string | null)[] } | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const unidos = Array.isArray(o.f) ? o.f.slice(0, 256).map((k) => (typeof k === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(k) ? k : null)) : [];
  if (o.c === null) return { clips: null, unidos };
  if (!Array.isArray(o.c)) return null;
  const clips = o.c.slice(0, 2000).flatMap((y) => {
    if (!y || typeof y !== "object") return [];
    const r = y as Record<string, unknown>;
    const id = idDe(r.id);
    const pista = entero(r.pista, 0, PISTAS.length - 1);
    const fuente = entero(r.fuente, 0, PISTAS.length + 255);
    const inicio = entero(r.inicio, -MAX_FRAMES, MAX_FRAMES);
    const lectura = entero(r.lectura, -MAX_FRAMES, MAX_FRAMES);
    const largo = entero(r.largo, 1, MAX_FRAMES);
    if (!id || pista === undefined || fuente === undefined || inicio === undefined || lectura === undefined || largo === undefined) return [];
    const e = r.estiro as Record<string, unknown> | undefined;
    let estiro: ClipPista["estiro"];
    if (e && typeof e === "object") {
      const ef = entero(e.fuente, 0, PISTAS.length + 255);
      const el = entero(e.lectura, -MAX_FRAMES, MAX_FRAMES);
      const eg = entero(e.largo, 1, MAX_FRAMES);
      const fa = numero(e.factor, 0.05, 20);
      if (ef !== undefined && el !== undefined && eg !== undefined && fa !== undefined)
        estiro = { fuente: ef, lectura: Math.max(0, esDeLaBase(ef) ? el + d : el), largo: eg, factor: fa, tono: e.tono === true };
    }
    const clip: ClipPista = sinHuecos({
      id,
      pista,
      fuente,
      inicio: Math.max(0, inicio + d),
      lectura: Math.max(0, esDeLaBase(fuente) ? lectura + d : lectura),
      largo,
      semilla: entero(r.semilla, 1, MAX_FRAMES),
      desfase: entero(r.desfase, 0, MAX_FRAMES),
      estiro,
      ganancia: numero(r.ganancia, -60, 12),
      callado: r.callado === true ? true : undefined,
      nombre: texto(r.nombre, 40),
      fe: entero(r.fe, 0, MAX_FRAMES),
      fs: entero(r.fs, 0, MAX_FRAMES),
      ce: curva(r.ce),
      cs: curva(r.cs),
    });
    return [clip];
  });
  return { clips, unidos };
}

export function autoAComun(a: Automatizacion, d: number): Automatizacion {
  const fuera: Automatizacion = {};
  for (const k of Object.keys(a).sort()) fuera[k] = a[k].map((p) => sinHuecos({ t: p.t - d, v: p.v, c: p.c }));
  return fuera;
}
export function autoALocal(x: unknown, d: number): Automatizacion {
  const corrida: Record<string, unknown> = {};
  if (x && typeof x === "object" && !Array.isArray(x))
    for (const [k, ps] of Object.entries(x as Record<string, unknown>)) {
      if (Array.isArray(ps)) corrida[k] = ps.slice(0, 2000).map((p) => (p && typeof p === "object" && finito((p as { t?: unknown }).t) ? { ...(p as object), t: (p as { t: number }).t + d } : p));
    }
  return limpiarAutomatizacion(corrida);
}

export const vocesAComun = (v: VozCancion[]) =>
  v.map((x) => sinHuecos({ nombre: x.nombre, volumen: x.volumen, pan: x.pan, silencio: !!x.silencio, musico: x.musico ? { ...x.musico } : undefined }));
export function vocesALocal(x: unknown): VozCancion[] | null {
  if (!Array.isArray(x) || !x.length) return null;
  const v = x.slice(0, MAX_VOCES).flatMap((y, i) => {
    if (!y || typeof y !== "object") return [];
    const o = y as Record<string, unknown>;
    const m = musicoLimpio(o.musico);
    return [{ nombre: texto(o.nombre, 30)?.trim() || `Voz ${i + 1}`, volumen: numero(o.volumen, 0, 1.5) ?? 1, pan: numero(o.pan, -1, 1) ?? 0, silencio: o.silencio === true, ...(m ? { musico: m } : {}) }];
  });
  return v.length ? v : null;
}

export const marcasAComun = (m: Marca[], d: number) => m.map((x) => ({ segundo: segundos(x.segundo - d / FRECUENCIA), nombre: x.nombre }));
export function marcasALocal(x: unknown, d: number): Marca[] | null {
  if (!Array.isArray(x)) return null;
  return x.slice(0, 100).flatMap((y) => {
    if (!y || typeof y !== "object") return [];
    const o = y as Record<string, unknown>;
    const s = numero(o.segundo, -60, 6 * 3600);
    return s === undefined ? [] : [{ segundo: Math.max(0, segundos(s + d / FRECUENCIA)), nombre: texto(o.nombre, 30) ?? "" }];
  });
}

export const inicioAComun = (i: number | null, d: number) => (i === null ? null : segundos(i - d / FRECUENCIA));
export function inicioALocal(x: unknown, d: number): { v: number | null } | null {
  if (x === null) return { v: null };
  const s = numero(x, -60, 6 * 3600);
  return s === undefined ? null : { v: Math.max(0, segundos(s + d / FRECUENCIA)) };
}

export const letraAComun = (l: LineaLetra[], d: number) => l.map((x) => ({ texto: x.texto, segundo: x.segundo === null ? null : segundos(x.segundo - d / FRECUENCIA) }));
export function letraALocal(x: unknown, d: number): LineaLetra[] | null {
  if (!Array.isArray(x)) return null;
  return limpiarLetra(
    x.map((y) => {
      if (!y || typeof y !== "object") return y;
      const o = y as Record<string, unknown>;
      const s = numero(o.segundo, -60, 6 * 3600);
      return { texto: o.texto, segundo: s === undefined ? null : Math.max(0, segundos(s + d / FRECUENCIA)) };
    }),
  );
}

export const bloqALocal = (x: unknown): string[] | null =>
  Array.isArray(x) ? [...new Set(x.filter((k): k is string => typeof k === "string" && /^[pv]:\d$/.test(k)))].slice(0, 20) : null;
export const quitALocal = (x: unknown): Pista[] | null => (Array.isArray(x) ? [...new Set(x.filter((k): k is Pista => PISTAS.some((p) => p.id === k)))] : null);

/** ¿Está como si nunca se hubiera tocado? (para que lo de antes de compartir pierda frente a lo tocado de verdad) */
export function piezaVacia(clave: string, v: unknown): boolean {
  if (v === null || v === false) return true;
  if (clave === "clips") return (v as ClipsComunes).c === null;
  if (clave === "voces") return JSON.stringify(v) === JSON.stringify([{ nombre: "Voz 1", volumen: 1, pan: 0, silencio: false }]);
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v as object).length === 0;
  return false;
}
