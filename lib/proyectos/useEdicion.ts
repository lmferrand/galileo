// La edición compartida en directo (lib/proyectos/edicionPiezas): este aparato lleva la cuenta de cada
// pieza de la canción del proyecto y de cuándo cambió. Lo que cambias aquí sale por la sala y se guarda
// en el proyecto; lo que cambian los demás llega y se pone, si es más nuevo que lo que hay. El sonido de
// lo nuevo (tomas grabadas, afinadas, «Lo mejor»…) sube una vez al proyecto y los demás lo bajan
// (lib/proyectos/fuentes).
//
// Lo de antes de compartir (tomas grabadas solo en este aparato) se comparte al entrar, pero pierde
// siempre frente a lo que alguien haya tocado ya en el proyecto.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Marca, VozCancion } from "@/lib/pistas/ajustesCancion";
import type { Automatizacion } from "@/lib/pistas/automatizacion";
import type { LineaLetra } from "@/lib/pistas/letra";
import type { ClipPista, Pista, TomaCancion } from "@/lib/pistas/tipos";
import {
  autoAComun,
  autoALocal,
  bloqALocal,
  claveDeToma,
  clipsAComun,
  clipsALocal,
  esClaveToma,
  fuentesDePiezas,
  gana,
  idValidoEdicion,
  inicioAComun,
  inicioALocal,
  letraAComun,
  letraALocal,
  limpiarPiezas,
  marcasAComun,
  marcasALocal,
  piezaVacia,
  quitALocal,
  tomaAComun,
  tomaALocal,
  vocesAComun,
  vocesALocal,
  type Entrada,
  type Piezas,
  type TipoFuente,
} from "./edicionPiezas";
import { fuentesDelProyecto, guardarEdicionProyecto, leerEdicionProyecto } from "./cliente";
import { bajarFuentes, subirFuente, tengoFuente } from "./fuentes";
import { horaComun, type Mensaje, type Orden } from "./sala";
import { retrasoDeLaBase } from "./tomas";

/** Cómo está ahora la canción en este aparato (`clips` null: como al abrirla) */
export interface EstadoEdicion {
  tomas: TomaCancion[];
  clips: ClipPista[] | null;
  auto: Automatizacion;
  bloqueadas: string[];
  quitadas: Pista[];
  juntos: boolean;
  voces: VozCancion[];
  marcas: Marca[];
  inicio: number | null;
  letra: LineaLetra[];
}

/** Lo que ha cambiado otro (ya puesto en la canción): para que el deshacer de aquí no lo pise */
export interface CambiosAjenos {
  tomas: Map<string, TomaCancion | null>;
  clips?: ClipPista[];
  auto?: Automatizacion;
  quitadas?: Pista[];
  voces?: VozCancion[];
  bloqueadas?: string[];
}

/** Cómo se pone en la canción lo que llega (en la vista, en lo que suena y guardado) */
export interface AplicarEdicion {
  tomas: (lista: TomaCancion[]) => Promise<void>;
  /** Devuelve los clips que han quedado */
  clips: (clips: ClipPista[] | null, unidos: (string | null)[]) => Promise<ClipPista[]>;
  auto: (a: Automatizacion) => void;
  bloqueadas: (b: string[]) => void;
  quitadas: (q: Pista[]) => void;
  juntos: (v: boolean) => void;
  voces: (v: VozCancion[]) => void;
  marcas: (m: Marca[]) => void;
  inicio: (i: number | null) => void;
  letra: (l: LineaLetra[]) => void;
  /** Ha llegado al aparato el sonido de esa clave: que suene lo que lo usa */
  sonido: (clave: string, tipo: TipoFuente) => Promise<void>;
  ajenos: (c: CambiosAjenos) => void;
}

interface Opciones {
  /** El proyecto de la canción (null: no se comparte nada; también mientras carga) */
  pid: string | null;
  cancionId: string;
  /** La sala está conectada (al volver de un corte se pone al día) */
  conectado: boolean;
  estado: () => EstadoEdicion;
  /** Los sonidos unidos de la canción (Cancion.fuentesClips, del aparato) */
  unidos: () => Promise<(string | null)[]>;
  aplicar: AplicarEdicion;
  /** Para que lo que llega espere a lo que esté cambiando el sonido de las tomas (y al revés) */
  enCola: <T>(hacer: () => Promise<T>) => Promise<T>;
  enviar: (o: Orden) => void;
  /** El equipo está terminado: se lee lo guardado y lo que llega, pero no se manda ni se guarda nada */
  soloLeer?: boolean;
}

interface Conocida extends Entrada {
  /** La pieza tal como sale de lo que hay ahora en el aparato (para ver si ha cambiado) */
  j: string;
}

const MENSAJE_MAX = 48_000;
const GUARDAR_MAX = 900_000;
const ESPERA_ENVIO = 150;
const ESPERA_GUARDADO = 1500;
const ESPERA_SONIDOS = 2500;

// ---------- Lo de este aparato ----------
function idAparato(): string {
  const k = "galileo:aparato-edicion";
  try {
    const ya = localStorage.getItem(k);
    if (ya && idValidoEdicion(ya)) return ya;
    const nuevo = crypto.randomUUID();
    localStorage.setItem(k, nuevo);
    return nuevo;
  } catch {
    return crypto.randomUUID();
  }
}

/** Huella corta de una pieza (FNV-1a), para recordar entre visitas qué hora tenía cada una */
function huella(j: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < j.length; i++) h = Math.imul(h ^ j.charCodeAt(i), 0x01000193) >>> 0;
  return `${h.toString(36)}.${j.length.toString(36)}`;
}

type Sellos = Record<string, [number, string, string, 1?]>;
const claveSellos = (cancionId: string) => `galileo:edicion:v1:${cancionId}`;
function leerSellos(cancionId: string): Sellos {
  try {
    const x = JSON.parse(localStorage.getItem(claveSellos(cancionId)) ?? "{}") as Sellos;
    return x && typeof x === "object" ? x : {};
  } catch {
    return {};
  }
}

let ultimoSello = 0;
/** La hora de un cambio de aquí: la común, y siempre después de lo último visto */
const sello = () => (ultimoSello = Math.max(Math.round(horaComun()), ultimoSello + 1));
const visto = (s: number) => {
  if (s > ultimoSello) ultimoSello = s;
};

export function useEdicion(o: Opciones) {
  const op = useRef(o);
  /** Ya ha leído lo que hay en el proyecto (la canción con lo de todos): la canción en la que está */
  const [alDia, setAlDia] = useState<string | null>(null);
  useEffect(() => {
    op.current = o;
  });
  const est = useRef<{
    pid: string;
    cancionId: string;
    vivo: boolean;
    iniciada: boolean;
    d: number;
    yo: string;
    doc: Map<string, Conocida>;
    /** Las que no se ponen aquí (una toma que este aparato ya tiene compartida a mano) o no valen */
    ignoradas: Set<string>;
    pendientes: Map<string, Entrada>;
    porMandar: Set<string>;
    sucias: Set<string>;
    servidor: Map<string, number> | null;
    fallos: Map<string, number>;
    relojes: Partial<Record<"envio" | "guardado" | "sellos" | "aplicar" | "sonidos" | "leer", ReturnType<typeof setTimeout>>>;
    sonidos: { corriendo: boolean; otra: boolean };
  } | null>(null);

  /** Las piezas de lo que hay ahora en el aparato (lo de la canción, sin el retraso de su base) */
  const piezasAhora = useCallback(async (d: number): Promise<Map<string, unknown>> => {
    const e = op.current.estado();
    const m = new Map<string, unknown>();
    for (const t of e.tomas) if (idValidoEdicion(t.id)) m.set(claveDeToma(t.id), tomaAComun(t, d));
    m.set("clips", clipsAComun(e.clips, e.clips ? await op.current.unidos().catch(() => []) : [], d));
    m.set("auto", autoAComun(e.auto, d));
    m.set("bloq", [...e.bloqueadas].sort());
    m.set("quit", [...e.quitadas].sort());
    m.set("juntos", !!e.juntos);
    m.set("voces", vocesAComun(e.voces));
    m.set("marcas", marcasAComun(e.marcas, d));
    m.set("inicio", inicioAComun(e.inicio, d));
    m.set("letra", letraAComun(e.letra, d));
    return m;
  }, []);

  const guardarSellos = useCallback(() => {
    const s = est.current;
    if (!s) return;
    if (s.relojes.sellos) clearTimeout(s.relojes.sellos);
    s.relojes.sellos = setTimeout(() => {
      const fuera: Sellos = {};
      for (const [k, e] of s.doc) fuera[k] = s.ignoradas.has(k) ? [e.s, e.q, "", 1] : [e.s, e.q, huella(e.j)];
      try {
        localStorage.setItem(claveSellos(s.cancionId), JSON.stringify(fuera));
      } catch {
        /* sin sitio: la próxima vez se toman como nuevas */
      }
    }, 800);
  }, []);

  // ---- Mandar y guardar ----
  const reintentar = useRef<(() => Promise<void>) | null>(null);
  const guardarYa = useCallback(async () => {
    const s = est.current;
    if (!s || !s.sucias.size) return;
    if (s.relojes.guardado) clearTimeout(s.relojes.guardado);
    const claves = [...s.sucias];
    s.sucias.clear();
    const tandas: Piezas[] = [{}];
    let tam = 0;
    for (const k of claves) {
      const e = s.doc.get(k);
      if (!e) continue;
      const n = e.j.length + 60;
      if (tam + n > GUARDAR_MAX && Object.keys(tandas[tandas.length - 1]).length) {
        tandas.push({});
        tam = 0;
      }
      tandas[tandas.length - 1][k] = { v: e.v, s: e.s, q: e.q };
      tam += n;
    }
    for (const t of tandas) {
      if (!Object.keys(t).length) continue;
      try {
        await guardarEdicionProyecto(s.pid, t);
      } catch {
        // (sin conexión: se vuelve a probar dentro de un rato)
        for (const k of Object.keys(t)) s.sucias.add(k);
        if (s.vivo) s.relojes.guardado = setTimeout(() => void reintentar.current?.(), 8000);
        return;
      }
    }
  }, []);

  useEffect(() => {
    reintentar.current = guardarYa;
  }, [guardarYa]);

  const enviarYa = useCallback(() => {
    const s = est.current;
    if (!s || !s.porMandar.size) return;
    const tandas: Piezas[] = [{}];
    let tam = 0;
    let grandes = false;
    for (const k of s.porMandar) {
      const e = s.doc.get(k);
      if (!e || s.ignoradas.has(k)) continue;
      const n = e.j.length + 60;
      if (n > MENSAJE_MAX) {
        grandes = true;
        continue;
      }
      if (tam + n > MENSAJE_MAX) {
        tandas.push({});
        tam = 0;
      }
      tandas[tandas.length - 1][k] = { v: e.v, s: e.s, q: e.q };
      tam += n;
    }
    s.porMandar.clear();
    for (const t of tandas) if (Object.keys(t).length) op.current.enviar({ tipo: "edicion", piezas: t });
    // (las grandes no caben en un mensaje: se guardan ya y se avisa de que las lean del proyecto)
    if (grandes) void guardarYa().then(() => op.current.enviar({ tipo: "edicion", piezas: {}, leer: true }));
  }, [guardarYa]);

  const marcar = useCallback(
    (claves: string[]) => {
      const s = est.current;
      if (!s || !claves.length || op.current.soloLeer) return;
      for (const k of claves) {
        s.sucias.add(k);
        s.porMandar.add(k);
      }
      if (!s.relojes.envio)
        s.relojes.envio = setTimeout(() => {
          s.relojes.envio = undefined;
          enviarYa();
        }, ESPERA_ENVIO);
      if (s.relojes.guardado) clearTimeout(s.relojes.guardado);
      s.relojes.guardado = setTimeout(() => void guardarYa(), ESPERA_GUARDADO);
      guardarSellos();
    },
    [enviarYa, guardarYa, guardarSellos],
  );

  // ---- Los sonidos: subir lo que solo está aquí, bajar lo que falta ----
  const unaVueltaSonidos = useCallback(async () => {
    const s = est.current;
    if (!s?.iniciada) return;
    if (!s.servidor) {
      try {
        s.servidor = new Map(Object.entries(await fuentesDelProyecto(s.pid)));
      } catch {
        return;
      }
    }
    const usadas = fuentesDePiezas([...s.doc].filter(([k, e]) => e.v !== null && !s.ignoradas.has(k)).map(([k, e]) => [k, e.v] as [string, unknown]));
    const subir: [string, TipoFuente][] = [];
    const bajar: { clave: string; tipo: TipoFuente }[] = [];
    for (const [clave, tipo] of usadas) {
      if ((s.fallos.get(clave) ?? 0) >= 3) continue;
      const hay = await tengoFuente(s.cancionId, clave, tipo);
      if (hay && !s.servidor.has(clave)) subir.push([clave, tipo]);
      else if (!hay && s.servidor.has(clave)) bajar.push({ clave, tipo });
    }
    for (const [clave, tipo] of op.current.soloLeer ? [] : subir) {
      if (!s.vivo) return;
      try {
        const frames = await subirFuente(s.pid, s.cancionId, clave, tipo);
        s.servidor.set(clave, frames);
        op.current.enviar({ tipo: "fuente", clave, frames });
      } catch {
        s.fallos.set(clave, (s.fallos.get(clave) ?? 0) + 1);
      }
    }
    for (let i = 0; i < bajar.length; i += 8) {
      if (!s.vivo) return;
      const tanda = bajar.slice(i, i + 8);
      let hechas: string[] = [];
      try {
        hechas = await bajarFuentes(s.pid, s.cancionId, tanda);
      } catch {
        /* se vuelve a probar en la próxima vuelta */
      }
      for (const p of tanda) if (!hechas.includes(p.clave)) s.fallos.set(p.clave, (s.fallos.get(p.clave) ?? 0) + 1);
      for (const clave of hechas) {
        if (!s.vivo) return;
        const tipo = tanda.find((p) => p.clave === clave)!.tipo;
        await op.current.enCola(() => op.current.aplicar.sonido(clave, tipo)).catch(() => undefined);
      }
    }
  }, []);

  const correrSonidos = useCallback(async () => {
    const s = est.current;
    if (!s) return;
    if (s.sonidos.corriendo) {
      s.sonidos.otra = true;
      return;
    }
    s.sonidos.corriendo = true;
    try {
      do {
        s.sonidos.otra = false;
        await unaVueltaSonidos();
      } while (s.sonidos.otra && s.vivo);
    } finally {
      s.sonidos.corriendo = false;
    }
  }, [unaVueltaSonidos]);

  const programarSonidos = useCallback(
    (ms = ESPERA_SONIDOS) => {
      const s = est.current;
      if (!s) return;
      if (s.relojes.sonidos) clearTimeout(s.relojes.sonidos);
      s.relojes.sonidos = setTimeout(() => void correrSonidos(), ms);
    },
    [correrSonidos],
  );

  // ---- Lo que cambia aquí ----
  /** Mira qué piezas han cambiado en el aparato y las manda (con la hora de ahora) */
  const revisar = useCallback(async () => {
    const s = est.current;
    if (!s?.iniciada || !s.vivo) return;
    const actuales = await piezasAhora(s.d);
    if (est.current !== s) return;
    const cambiadas: string[] = [];
    for (const [k, v] of actuales) {
      const j = JSON.stringify(v);
      const e = s.doc.get(k);
      if (e && e.j === j) continue;
      s.doc.set(k, { v, j, s: sello(), q: s.yo });
      s.ignoradas.delete(k);
      cambiadas.push(k);
    }
    for (const [k, e] of s.doc) {
      if (!esClaveToma(k) || actuales.has(k) || e.v === null || s.ignoradas.has(k)) continue;
      s.doc.set(k, { v: null, j: "null", s: sello(), q: s.yo });
      cambiadas.push(k);
    }
    if (cambiadas.length) {
      marcar(cambiadas);
      programarSonidos();
    }
  }, [piezasAhora, marcar, programarSonidos]);

  // ---- Lo que llega de los demás ----
  const aplicarPendientes = useCallback(async () => {
    const s = est.current;
    if (!s?.iniciada || !s.vivo || !s.pendientes.size) return;
    const lote = new Map([...s.pendientes].filter(([k, e]) => gana(e, s.doc.get(k))));
    s.pendientes.clear();
    if (!lote.size) return;
    const a = op.current.aplicar;
    const e0 = op.current.estado();
    const ajenos: CambiosAjenos = { tomas: new Map() };
    const malas = new Set<string>();
    // Las tomas: todas de una vez
    const deTomas = [...lote].filter(([k]) => esClaveToma(k));
    if (deTomas.length) {
      const lista = [...e0.tomas];
      for (const [k, e] of deTomas) {
        const id = k.slice(2);
        const i = lista.findIndex((t) => t.id === id);
        if (e.v === null) {
          if (i >= 0) lista.splice(i, 1);
          ajenos.tomas.set(id, null);
          continue;
        }
        const t = tomaALocal(e.v, s.d);
        if (!t || t.id !== id) {
          malas.add(k);
          continue;
        }
        if (i >= 0) lista[i] = t;
        else if (lista.some((x) => x.id === t.proyecto?.id || x.proyecto?.id === id || (!!t.proyecto && x.proyecto?.id === t.proyecto.id))) {
          // (la misma toma compartida a mano antes: aquí ya está con otro nombre)
          malas.add(k);
          continue;
        } else lista.push(t);
        ajenos.tomas.set(id, t);
      }
      await a.tomas(lista);
    }
    const pon = <T,>(k: string, valor: T | null, hacer: (v: T) => void) => {
      if (!lote.has(k)) return;
      if (valor === null) malas.add(k);
      else hacer(valor);
    };
    const clips = lote.get("clips");
    if (clips) {
      const c = clipsALocal(clips.v, s.d);
      if (!c) malas.add("clips");
      else ajenos.clips = await a.clips(c.clips, c.unidos);
    }
    if (lote.has("auto")) {
      const au = autoALocal(lote.get("auto")!.v, s.d);
      a.auto(au);
      ajenos.auto = au;
    }
    pon("bloq", bloqALocal(lote.get("bloq")?.v), (b) => {
      a.bloqueadas(b);
      ajenos.bloqueadas = b;
    });
    pon("quit", quitALocal(lote.get("quit")?.v), (q) => {
      a.quitadas(q);
      ajenos.quitadas = q;
    });
    pon("juntos", typeof lote.get("juntos")?.v === "boolean" ? (lote.get("juntos")!.v as boolean) : null, a.juntos);
    pon("voces", vocesALocal(lote.get("voces")?.v), (v) => {
      a.voces(v);
      ajenos.voces = v;
    });
    pon("marcas", marcasALocal(lote.get("marcas")?.v, s.d), a.marcas);
    const ini = lote.has("inicio") ? inicioALocal(lote.get("inicio")!.v, s.d) : null;
    pon("inicio", ini, (x) => a.inicio(x.v));
    pon("letra", letraALocal(lote.get("letra")?.v, s.d), a.letra);
    // Lo que queda aquí, tal como sale ahora del aparato: así no se vuelve a mandar como un cambio
    const ahora = await piezasAhora(s.d);
    for (const [k, e] of lote) {
      if (malas.has(k)) {
        s.ignoradas.add(k);
        s.doc.set(k, { ...e, j: "" });
        continue;
      }
      s.ignoradas.delete(k);
      const v = ahora.get(k);
      s.doc.set(k, { v: e.v, s: e.s, q: e.q, j: v === undefined ? "null" : JSON.stringify(v) });
      // (también se guarda desde aquí: si dos aparatos guardan a la vez, ninguno pierde nada)
      s.sucias.add(k);
    }
    if (ajenos.tomas.size || ajenos.clips || ajenos.auto || ajenos.quitadas || ajenos.voces || ajenos.bloqueadas) a.ajenos(ajenos);
    guardarSellos();
    if (s.relojes.guardado) clearTimeout(s.relojes.guardado);
    s.relojes.guardado = setTimeout(() => void guardarYa(), ESPERA_GUARDADO * 2);
    programarSonidos(600);
  }, [piezasAhora, guardarSellos, guardarYa, programarSonidos]);

  const programarAplicar = useCallback(() => {
    const s = est.current;
    if (!s || s.relojes.aplicar) return;
    s.relojes.aplicar = setTimeout(() => {
      s.relojes.aplicar = undefined;
      void op.current.enCola(aplicarPendientes).catch(() => undefined);
    }, 60);
  }, [aplicarPendientes]);

  const recibirPiezas = useCallback(
    (piezas: Piezas) => {
      const s = est.current;
      if (!s) return;
      for (const [k, e] of Object.entries(piezas)) {
        visto(e.s);
        const ya = s.pendientes.get(k);
        if (gana(e, ya) && gana(e, s.doc.get(k))) s.pendientes.set(k, e);
      }
      if (s.pendientes.size && s.iniciada) programarAplicar();
    },
    [programarAplicar],
  );

  /** Lo guardado en el proyecto: lo más nuevo se pone aquí y lo más nuevo de aquí se manda */
  const ponerseAlDia = useCallback(async () => {
    const s = est.current;
    if (!s?.iniciada) return;
    let remoto: Piezas;
    try {
      remoto = limpiarPiezas(await leerEdicionProyecto(s.pid));
    } catch {
      return;
    }
    if (est.current !== s || !s.vivo) return;
    // (y los sonidos que ya hay en el proyecto, otra vez: alguno puede haber llegado sin aviso)
    s.servidor = null;
    recibirPiezas(remoto);
    const nuestras: string[] = [];
    for (const [k, e] of s.doc) if (!s.ignoradas.has(k) && gana(e, remoto[k])) nuestras.push(k);
    marcar(nuestras);
    programarSonidos(1500);
  }, [recibirPiezas, marcar, programarSonidos]);

  // ---- Empezar con una canción de un proyecto ----
  useEffect(() => {
    const { pid, cancionId } = o;
    if (!pid) return;
    const s: NonNullable<typeof est.current> = {
      pid,
      cancionId,
      vivo: true,
      iniciada: false,
      d: 0,
      yo: idAparato(),
      doc: new Map(),
      ignoradas: new Set(),
      pendientes: new Map(),
      porMandar: new Set(),
      sucias: new Set(),
      servidor: null,
      fallos: new Map(),
      relojes: {},
      sonidos: { corriendo: false, otra: false },
    };
    est.current = s;
    void (async () => {
      s.d = await retrasoDeLaBase(cancionId).catch(() => 0);
      if (!s.vivo) return;
      const sellos = leerSellos(cancionId);
      const actuales = await piezasAhora(s.d);
      if (!s.vivo) return;
      for (const [k, v] of actuales) {
        const j = JSON.stringify(v);
        const g = sellos[k];
        if (g && !g[3] && g[2] === huella(j)) s.doc.set(k, { v, j, s: g[0], q: g[1] });
        else if (g && !g[3]) {
          // (cambió sin que nadie lo apuntara: es un cambio de ahora)
          s.doc.set(k, { v, j, s: sello(), q: s.yo });
          s.sucias.add(k);
        } else s.doc.set(k, { v, j, s: piezaVacia(k, v) ? 1 : 2, q: s.yo });
      }
      for (const [k, g] of Object.entries(sellos)) {
        if (actuales.has(k) || !esClaveToma(k)) continue;
        if (g[3]) {
          s.ignoradas.add(k);
          s.doc.set(k, { v: true, j: "", s: g[0], q: g[1] });
        } else if (g[2] === huella("null")) s.doc.set(k, { v: null, j: "null", s: g[0], q: g[1] });
        else {
          s.doc.set(k, { v: null, j: "null", s: sello(), q: s.yo });
          s.sucias.add(k);
        }
      }
      for (const e of s.doc.values()) visto(e.s);
      s.iniciada = true;
      guardarSellos();
      await ponerseAlDia();
      if (s.vivo) setAlDia(`${pid}|${cancionId}`);
      // (lo que se cambió mientras tanto, y otra lectura al rato: los que ya estaban guardan al verte entrar)
      void op.current.enCola(revisar).catch(() => undefined);
      if (s.vivo) s.relojes.leer = setTimeout(() => void ponerseAlDia(), 3500);
    })();
    return () => {
      s.vivo = false;
      for (const r of Object.values(s.relojes)) if (r) clearTimeout(r);
      if (s.iniciada) {
        enviarYa();
        void guardarYa();
        const fuera: Sellos = {};
        for (const [k, e] of s.doc) fuera[k] = s.ignoradas.has(k) ? [e.s, e.q, "", 1] : [e.s, e.q, huella(e.j)];
        try {
          localStorage.setItem(claveSellos(s.cancionId), JSON.stringify(fuera));
        } catch {
          /* sin sitio */
        }
      }
      if (est.current === s) est.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.pid, o.cancionId]);

  // Al volver la conexión de la sala: al día otra vez
  const conectadoAntes = useRef(o.conectado);
  useEffect(() => {
    const antes = conectadoAntes.current;
    conectadoAntes.current = o.conectado;
    if (o.conectado && !antes && est.current?.iniciada) void ponerseAlDia();
  }, [o.conectado, ponerseAlDia]);

  // Guardar lo pendiente si se cierra la página
  useEffect(() => {
    const fuera = () => {
      enviarYa();
      void guardarYa();
    };
    window.addEventListener("pagehide", fuera);
    return () => window.removeEventListener("pagehide", fuera);
  }, [enviarYa, guardarYa]);

  return {
    /** Ya tiene lo de todos (se ha leído el proyecto al entrar en la canción) */
    alDia: !!o.pid && alDia === `${o.pid}|${o.cancionId}`,
    /** Algo ha cambiado en la canción de este aparato (llamarlo tras cada pintada en que cambie) */
    cambio: useCallback(() => {
      if (est.current?.iniciada) void op.current.enCola(revisar).catch(() => undefined);
    }, [revisar]),
    /** Lo que llega por la sala: true si era de la edición */
    recibir: useCallback(
      (m: Mensaje): boolean => {
        const s = est.current;
        if (m.tipo === "edicion") {
          if (s) {
            recibirPiezas(limpiarPiezas(m.piezas, 500));
            if (m.leer) {
              if (s.relojes.leer) clearTimeout(s.relojes.leer);
              s.relojes.leer = setTimeout(() => void ponerseAlDia(), 1500);
            }
          }
          return true;
        }
        if (m.tipo === "fuente") {
          if (s?.servidor && typeof m.clave === "string" && /^[A-Za-z0-9_-]{4,64}$/.test(m.clave) && Number.isInteger(m.frames) && m.frames > 0) {
            s.servidor.set(m.clave, m.frames);
            s.fallos.delete(m.clave);
            programarSonidos(300);
          }
          return true;
        }
        return false;
      },
      [recibirPiezas, ponerseAlDia, programarSonidos],
    ),
    /** Alguien acaba de entrar: que lea lo último (lo pendiente de aquí se guarda ya) */
    alEntrarAlguien: useCallback(() => {
      enviarYa();
      void guardarYa();
    }, [enviarYa, guardarYa]),
  };
}
