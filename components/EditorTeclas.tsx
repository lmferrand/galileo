"use client";

// Corregir lo tocado en el piano (abajo de la vista de pistas, como el rollo de notas de los estudios): a la
// izquierda un teclado; a la derecha, cada nota que tocaste es una barra a su altura y tan larga como la
// tuviste pulsada; abajo, la fuerza de cada una. Se borran (Supr), se mueven (arrastrándolas: a los lados,
// antes o después; arriba o abajo, otra tecla), se alargan por su borde derecho, cambian de fuerza
// (arrastrando su palito de abajo o con «Fuerza») y se acercan al compás poco o del todo («Al compás»).
// Doble toque en un hueco: una nota nueva. Cada cambio se oye en la misma toma: su sonido se vuelve a sacar
// de las notas con el piano y los efectos con que se grabó (lib/piano/rehacer). ↶ ↷ deshacen y rehacen
// aquí dentro; desde la vista, todo lo de este rato es un solo paso.

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as EventoTecla,
  type MouseEvent as EventoRaton,
  type PointerEvent as EventoPuntero,
  type ReactNode,
} from "react";
import { nombreNota, type Notacion } from "@/lib/notas";
import { usePosicion, type Posicion } from "@/lib/pistas/posicion";
import { idNuevo } from "@/lib/pistas/tomas";
import { usePasoAtras } from "@/lib/atras";
import { FOTOGRAMAS, type NotaPiano, type NotasPiano } from "@/lib/piano/notas";
import {
  alCompas,
  anadirNota,
  borrarNotas,
  conNumeros,
  estirarNotas,
  fuerzaDe,
  masCerca,
  mismas,
  moverNotas,
  NOTA_MAS_AGUDA,
  NOTA_MAS_GRAVE,
  pasoDeRejilla,
  sinNumeros,
  type NotaEditable,
} from "@/lib/piano/editar";
import { PianoCola } from "@/lib/piano/cola";
import { PIANOS } from "@/lib/piano/pianos";
import type { ComoSeGrabo } from "@/lib/piano/rehacer";
import { seguirAltavoz } from "@/lib/salidaAudio";

export interface DatosTeclas {
  /** Todas las notas de su archivo (fotogramas desde su principio) */
  notas: NotasPiano;
  /** Lo que se oye de la toma: desde este fotograma de su archivo, y cuántos */
  lectura: number;
  frames: number;
  como: ComoSeGrabo;
}

interface Props {
  /** Las pestañas «Notas» / «Cortar» / «Partitura» (las pone la vista de pistas) */
  pestanas?: ReactNode;
  nombre: string;
  nombreVoz: string;
  color: string;
  /** Fotograma de la canción en que empieza la toma */
  desde: number;
  posicion: Posicion;
  notacion: Notacion;
  /** Las líneas de la cuadrícula (fotogramas de la canción) con la división de arriba; [] sin pulso */
  rejilla: number[];
  /** La división de la cuadrícula (la misma que arriba) y las que hay */
  division: number;
  divisiones: readonly { div: number; nombre: string }[];
  onDivision: (div: number) => void;
  cargar: () => Promise<DatosTeclas | string>;
  /** Pone estas notas a la toma (su sonido se vuelve a sacar); `sesion`: este rato en el editor */
  onAplicar: (sesion: string, notas: NotaPiano[], progreso: (p: number) => void) => Promise<string | null>;
  onIr: (s: number) => void;
  onCerrar: () => void;
}

/** Lo que se está haciendo con el puntero */
type Gesto =
  | { tipo: "mover" | "fin"; id: number; x: number; y: number; antes: NotaEditable[]; ids: ReadonlySet<number>; movido: boolean; tecla: number; quitar: boolean }
  | { tipo: "lazo"; x: number; y: number; previas: ReadonlySet<number>; movido: boolean }
  | { tipo: "ir"; x: number; y: number; movido: boolean }
  | { tipo: "fuerza"; y: number; antes: NotaEditable[]; ids: ReadonlySet<number>; movido: boolean };

const NEGRAS = new Set([1, 3, 6, 8, 10]);
const esNegra = (m: number) => NEGRAS.has(((m % 12) + 12) % 12);
/** «Do4» (octava científica: el Do central es Do4) */
const conOctava = (m: number, notacion: Notacion) => `${nombreNota(m, notacion)}${Math.floor(m / 12) - 1}`;
const segundos = (f: number) => `${(f / FOTOGRAMAS).toFixed(2).replace(".", ",")} s`;
const CLAVE_IMAN = "galileo:teclas:iman";
const CLAVE_CUANTO = "galileo:teclas:compas";
const TECLAS = 46;
const ALTO_FUERZA = 58;
const entre = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const leer = (k: string, si: string) => {
  try {
    return localStorage.getItem(k) ?? si;
  } catch {
    return si;
  }
};
const guardar = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* sin guardar: vale para esta vez */
  }
};

export default function EditorTeclas({ pestanas, nombre, nombreVoz, color, desde, posicion, notacion, rejilla, division, divisiones, onDivision, cargar, onAplicar, onIr, onCerrar }: Props) {
  usePasoAtras(true, 8, onCerrar);
  const [datos, setDatos] = useState<DatosTeclas | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [notas, setNotas] = useState<NotaEditable[]>([]);
  /** Como estaban al abrir («Como estaba») */
  const [inicial, setInicial] = useState<NotaEditable[]>([]);
  const [sel, setSel] = useState<ReadonlySet<number>>(new Set());
  const [historia, setHistoria] = useState<{ atras: NotaEditable[][]; adelante: NotaEditable[][] }>({ atras: [], adelante: [] });
  const [zoom, setZoom] = useState(1);
  const [iman, setIman] = useState(() => leer(CLAVE_IMAN, "1") === "1");
  /** «Al compás»: cuánto se acercan (0–100 %) */
  const [cuanto, setCuanto] = useState(() => entre(Number(leer(CLAVE_CUANTO, "50")) || 50, 10, 100));
  /** Poniendo el sonido de la toma con lo último: lo que va (de 0 a 1) */
  const [poniendo, setPoniendo] = useState<number | null>(null);
  /** Mientras arrastras, las filas no se mueven */
  const [fijo, setFijo] = useState<{ alto: number; bajo: number } | null>(null);
  const [lazo, setLazo] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [ancho, setAncho] = useState(800);
  const [altoCaja, setAltoCaja] = useState(240);
  const [sesion] = useState(() => idNuevo());
  const caja = useRef<HTMLDivElement>(null);
  const fuerzas = useRef<HTMLDivElement>(null);

  const cargarUltimo = useRef(cargar);
  useEffect(() => {
    cargarUltimo.current = cargar;
  });
  useEffect(() => {
    let vivo = true;
    void cargarUltimo.current().then((r) => {
      if (!vivo) return;
      if (typeof r === "string") return setAviso(r);
      const l = conNumeros(r.notas.notas);
      setDatos(r);
      setNotas(l);
      setInicial(l);
    });
    return () => {
      vivo = false;
    };
  }, []);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setAncho(el.clientWidth);
      setAltoCaja(el.clientHeight);
    });
    ro.observe(el);
    setAncho(el.clientWidth);
    setAltoCaja(el.clientHeight);
    return () => ro.disconnect();
  }, [datos]);

  // ---- La geometría: fotogramas del archivo a píxeles y teclas a filas ----
  const lectura = datos?.lectura ?? 0;
  const frames = datos?.frames ?? FOTOGRAMAS;
  const margen = { desde: lectura, hasta: lectura + frames };
  const dur = frames / FOTOGRAMAS;
  const estrecho = ancho < 600;
  // (de entrada, la toma entera a lo ancho; en una pantalla estrecha, al menos 40 px por segundo)
  const pxs = Math.max(estrecho ? 40 : 14, Math.min(900, (Math.max(200, ancho - TECLAS - 8) / Math.max(0.5, dur)) * zoom));
  const xDe = (f: number) => ((f - lectura) / FOTOGRAMAS) * pxs;
  const fDe = (x: number) => lectura + (x / pxs) * FOTOGRAMAS;
  const vistas = notas.filter((n) => n.fin > lectura && n.ini < lectura + frames);
  let alto = Math.min(NOTA_MAS_AGUDA, (vistas.length ? Math.max(...vistas.map((n) => n.midi)) : 66) + 3);
  let bajo = Math.max(NOTA_MAS_GRAVE, (vistas.length ? Math.min(...vistas.map((n) => n.midi)) : 54) - 3);
  if (alto - bajo < 24) {
    const falta = 24 - (alto - bajo);
    alto = Math.min(NOTA_MAS_AGUDA, alto + Math.ceil(falta / 2));
    bajo = Math.max(NOTA_MAS_GRAVE, alto - 24);
  }
  if (fijo) {
    alto = fijo.alto;
    bajo = fijo.bajo;
  }
  const filas: number[] = [];
  for (let m = alto; m >= bajo; m--) filas.push(m);
  // (las filas, lo más altas que quepan todas a la vez, hasta 16 px; si no caben, 11 px y se desplazan; con el dedo, 13)
  const FILA = entre(Math.floor((altoCaja - 14) / filas.length), estrecho ? 13 : 11, 16);
  const yDe = (m: number) => (alto - m) * FILA;
  const teclaDe = (y: number) => entre(alto - Math.floor(y / FILA), bajo, alto);
  const anchoLienzo = Math.max(1, dur * pxs);
  const altoLienzo = filas.length * FILA;
  /** La cuadrícula, en fotogramas del archivo de la toma */
  const lineas = rejilla.map((g) => g - desde + lectura).filter((f) => f > lectura - FOTOGRAMAS * 4 && f < lectura + frames + FOTOGRAMAS * 4);
  const hayRejilla = lineas.length > 1;

  // (al abrirla, las notas en el centro)
  const centrada = useRef(false);
  useEffect(() => {
    const el = caja.current;
    if (!el || !datos || centrada.current) return;
    centrada.current = true;
    el.scrollTop = Math.max(0, (el.scrollHeight - el.clientHeight) / 2);
  });

  // ---- Oír la nota que tocas en la pantalla (un piano aparte, con el de la toma) ----
  const probador = useRef<{ ctx: AudioContext; piano: PianoCola } | null>(null);
  useEffect(
    () => () => {
      const p = probador.current;
      probador.current = null;
      p?.piano.parar();
      void p?.ctx.close().catch(() => undefined);
    },
    [],
  );
  const probar = (midi: number, fuerza: number) => {
    if (!datos) return;
    let p = probador.current;
    if (!p) {
      try {
        const ctx = seguirAltavoz(new AudioContext({ latencyHint: "interactive" }));
        // (ligero: cada fuerza se baja al tocarla la primera vez)
        const piano = new PianoCola(ctx, { ajustes: datos.como.piano, ligero: true });
        const g = ctx.createGain();
        g.gain.value = 0.8;
        piano.salida.connect(g).connect(ctx.destination);
        void piano.cargar();
        p = { ctx, piano };
        probador.current = p;
      } catch {
        return;
      }
    }
    void p.ctx.resume().catch(() => undefined);
    const t = p.ctx.currentTime + 0.01;
    p.piano.tocarNota(midi, fuerza, t, t + 0.45);
  };

  // ---- Cada cambio se oye en la toma: su sonido se rehace con lo último (si llegan varios seguidos, solo el último) ----
  const enCurso = useRef(false);
  const pendiente = useRef<NotaEditable[] | null>(null);
  const pedir = (l: NotaEditable[]) => {
    pendiente.current = l;
    if (enCurso.current) return;
    enCurso.current = true;
    void (async () => {
      while (pendiente.current) {
        const lista = pendiente.current;
        pendiente.current = null;
        setPoniendo(0);
        const motivo = await onAplicar(sesion, sinNumeros(lista), (p) => setPoniendo(p));
        setAviso(motivo);
      }
      setPoniendo(null);
      enCurso.current = false;
    })();
  };
  /** Un cambio hecho: se apunta lo de antes para ↶, se queda el nuevo y se oye */
  const hacer = (nuevo: NotaEditable[], antes: NotaEditable[] = notas) => {
    if (mismas(nuevo, antes)) return setNotas(antes);
    setHistoria((h) => ({ atras: [...h.atras, antes].slice(-100), adelante: [] }));
    setNotas(nuevo);
    setSel((s) => new Set([...s].filter((id) => nuevo.some((n) => n.id === id))));
    pedir(nuevo);
  };
  const deshacer = () => {
    const e = historia.atras.at(-1);
    if (!e) return;
    setHistoria((h) => ({ atras: h.atras.slice(0, -1), adelante: [...h.adelante, notas] }));
    setNotas(e);
    pedir(e);
  };
  const rehacer = () => {
    const e = historia.adelante.at(-1);
    if (!e) return;
    setHistoria((h) => ({ atras: [...h.atras, notas], adelante: h.adelante.slice(0, -1) }));
    setNotas(e);
    pedir(e);
  };

  const elegidas = notas.filter((n) => sel.has(n.id));
  /** Las elegidas o, si no hay, todas las que se ven */
  const sobre = elegidas.length ? sel : new Set(vistas.map((n) => n.id));
  const borrar = () => elegidas.length && hacer(borrarNotas(notas, sel));
  const compas = () => hayRejilla && hacer(alCompas(notas, sobre, lineas, cuanto / 100, margen));
  const flechas = (dm: number, df: number) => elegidas.length && hacer(moverNotas(notas, sel, df, dm, margen));
  const pasoFlecha = (fino: boolean) => (fino ? Math.round(FOTOGRAMAS * 0.01) : pasoDeRejilla(lineas, elegidas[0]?.ini ?? lectura));

  // Las teclas (dentro del editor; la vista no las coge mientras está abierto)
  const teclas = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    teclas.current = (e: KeyboardEvent) => {
      const o = e.target;
      if (o instanceof HTMLElement && (o.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(o.tagName) || o.closest(".piano-mesa"))) return;
      const k = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && !e.altKey && k === "z" && !e.shiftKey) deshacer();
      else if (ctrl && !e.altKey && (k === "y" || (k === "z" && e.shiftKey))) rehacer();
      else if (ctrl && !e.altKey && k === "a") setSel(new Set(vistas.map((n) => n.id)));
      else if (ctrl || e.altKey) return;
      else if (e.key === "Delete" || e.key === "Backspace") {
        if (!elegidas.length) return;
        borrar();
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (!elegidas.length) return;
        flechas((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 12 : 1), 0);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (!elegidas.length) return;
        flechas(0, (e.key === "ArrowRight" ? 1 : -1) * pasoFlecha(e.shiftKey));
      } else if (e.key === "Escape" && sel.size) setSel(new Set());
      else return;
      e.preventDefault();
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => teclas.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  /** Tab y Mayús + Tab, con el rollo elegido: la nota siguiente o la de antes */
  const alTeclear = (e: EventoTecla<HTMLDivElement>) => {
    if (e.key !== "Tab" || e.ctrlKey || e.altKey || !vistas.length) return;
    const orden = [...vistas].sort((a, b) => a.ini - b.ini || a.midi - b.midi);
    const i = elegidas.length ? orden.findIndex((n) => n.id === elegidas[elegidas.length - 1].id) : -1;
    const j = e.shiftKey ? (i < 0 ? orden.length - 1 : i - 1) : i + 1;
    if (j < 0 || j >= orden.length) return;
    e.preventDefault();
    setSel(new Set([orden[j].id]));
    probar(orden[j].midi, orden[j].fuerza);
  };

  // ---- El puntero en el rollo: mover, alargar, elegir con un recuadro o ir a un sitio ----
  const gesto = useRef<Gesto | null>(null);
  const enLienzo = (e: EventoPuntero<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** Lo que se mueve una nota con el ratón: `dx` px a los lados (con imán, su principio a la cuadrícula) y `dy` px arriba o abajo */
  const movidas = (g: Extract<Gesto, { tipo: "mover" | "fin" }>, dx: number, dy: number, libre: boolean): NotaEditable[] => {
    const guia = g.antes.find((n) => n.id === g.id);
    if (!guia) return g.antes;
    let df = (dx / pxs) * FOTOGRAMAS;
    const conIman = iman !== libre && hayRejilla;
    if (g.tipo === "fin") {
      if (conIman) df = masCerca(lineas, guia.fin + df) - guia.fin;
      return estirarNotas(g.antes, g.ids, df);
    }
    // (llevada solo arriba o abajo, no se mueve de tiempo aunque haya imán)
    if (Math.abs(dx) < 6) df = 0;
    else if (conIman) df = masCerca(lineas, guia.ini + df) - guia.ini;
    return moverNotas(g.antes, g.ids, df, Math.round(-dy / FILA), margen);
  };
  const alPulsar = (e: EventoPuntero<HTMLDivElement>) => {
    if (!datos || (e.pointerType === "mouse" && e.button !== 0)) return;
    const p = enLienzo(e);
    const objetivo = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>("[data-id]") : null;
    if (objetivo) {
      e.preventDefault();
      const id = Number(objetivo.dataset.id);
      const n = notas.find((x) => x.id === id);
      if (!n) return;
      const esFin = objetivo.classList.contains("vp-tecla-fin");
      let ids = sel;
      // (con Mayús se elige más de una y también se arrastra libre: una ya elegida se quita al soltar, si no se ha movido)
      let quitar = false;
      if (!esFin && (e.shiftKey || e.ctrlKey || e.metaKey)) {
        if (sel.has(id)) quitar = true;
        else {
          ids = new Set([...sel, id]);
          setSel(ids);
        }
      } else if (!sel.has(id)) {
        ids = new Set([id]);
        setSel(ids);
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      gesto.current = { tipo: esFin ? "fin" : "mover", id, x: p.x, y: p.y, antes: notas, ids, movido: false, tecla: n.midi, quitar };
      setFijo({ alto, bajo });
      probar(n.midi, n.fuerza);
      return;
    }
    // Un hueco: con el ratón, un recuadro para elegir varias; con el dedo, ir ahí (arrastrar desplaza)
    if (e.pointerType === "mouse") {
      e.currentTarget.setPointerCapture(e.pointerId);
      gesto.current = { tipo: "lazo", x: p.x, y: p.y, previas: e.shiftKey ? sel : new Set(), movido: false };
    } else gesto.current = { tipo: "ir", x: p.x, y: p.y, movido: false };
  };
  const alMover = (e: EventoPuntero<HTMLDivElement>) => {
    const g = gesto.current;
    if (!g || g.tipo === "fuerza") return;
    const p = enLienzo(e);
    if (!g.movido && Math.abs(p.x - g.x) < 4 && Math.abs(p.y - g.y) < 4) return;
    g.movido = true;
    if (g.tipo === "ir") return;
    if (g.tipo === "lazo") {
      const caja = { x0: Math.min(g.x, p.x), y0: Math.min(g.y, p.y), x1: Math.max(g.x, p.x), y1: Math.max(g.y, p.y) };
      setLazo(caja);
      const dentro = vistas.filter((n) => {
        const x = xDe(n.ini);
        const w = Math.max(4, xDe(n.fin) - x);
        const y = yDe(n.midi);
        return x < caja.x1 && x + w > caja.x0 && y < caja.y1 && y + FILA > caja.y0;
      });
      setSel(new Set([...g.previas, ...dentro.map((n) => n.id)]));
      return;
    }
    const l = movidas(g, p.x - g.x, p.y - g.y, e.shiftKey);
    setNotas(l);
    // (otra tecla: suena la nueva)
    const guia = l.find((n) => n.id === g.id);
    if (guia && guia.midi !== g.tecla) {
      g.tecla = guia.midi;
      probar(guia.midi, guia.fuerza);
    }
  };
  const alSoltar = (e: EventoPuntero<HTMLDivElement>) => {
    const g = gesto.current;
    gesto.current = null;
    setFijo(null);
    setLazo(null);
    if (!g || g.tipo === "fuerza") return;
    const p = enLienzo(e);
    if ((g.tipo === "ir" || g.tipo === "lazo") && !g.movido) {
      setSel(g.tipo === "lazo" ? g.previas : new Set());
      onIr(Math.max(0, (desde + (fDe(p.x) - lectura)) / FOTOGRAMAS));
      return;
    }
    if ((g.tipo === "mover" || g.tipo === "fin") && g.movido) hacer(movidas(g, p.x - g.x, p.y - g.y, e.shiftKey), g.antes);
    else if (g.tipo === "mover" && g.quitar) setSel((s) => new Set([...s].filter((x) => x !== g.id)));
  };
  const cancelar = () => {
    const g = gesto.current;
    gesto.current = null;
    setFijo(null);
    setLazo(null);
    if (g && (g.tipo === "mover" || g.tipo === "fin" || g.tipo === "fuerza") && g.movido) setNotas(g.antes);
  };
  /** Doble toque en un hueco: una nota nueva ahí (tan larga como un paso de la cuadrícula, con la fuerza de las demás) */
  const alDobleToque = (e: EventoRaton<HTMLDivElement>) => {
    if (!datos || (e.target instanceof HTMLElement && e.target.closest("[data-id]"))) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    let ini = fDe(x);
    if (iman !== e.shiftKey && hayRejilla) ini = masCerca(lineas, ini);
    ini = entre(Math.round(ini), lectura, lectura + frames - 1);
    const fs = vistas.map((n) => n.fuerza).sort((a, b) => a - b);
    const fuerza = fs.length ? fs[fs.length >> 1] : 80;
    const largo = hayRejilla ? pasoDeRejilla(lineas, ini) : Math.round(FOTOGRAMAS * 0.25);
    const midi = teclaDe(y);
    const { lista, id } = anadirNota(notas, { ini, fin: ini + largo, midi, fuerza });
    hacer(lista);
    setSel(new Set([id]));
    probar(midi, fuerza);
  };

  // ---- La fuerza: el palito de cada nota, abajo (arriba, más fuerte) ----
  const alPulsarFuerza = (e: EventoPuntero<HTMLDivElement>) => {
    const objetivo = e.target instanceof HTMLElement ? e.target.closest<HTMLElement>("[data-id]") : null;
    if (!objetivo || !datos) return;
    e.preventDefault();
    const id = Number(objetivo.dataset.id);
    let ids = sel;
    if (!sel.has(id)) {
      ids = e.shiftKey || e.ctrlKey || e.metaKey ? new Set([...sel, id]) : new Set([id]);
      setSel(ids);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    gesto.current = { tipo: "fuerza", y: e.clientY, antes: notas, ids, movido: false };
  };
  const fuerzaMovida = (g: Extract<Gesto, { tipo: "fuerza" }>, y: number) => fuerzaDe(g.antes, g.ids, { cambio: ((g.y - y) / (ALTO_FUERZA - 10)) * 127 });
  const alMoverFuerza = (e: EventoPuntero<HTMLDivElement>) => {
    const g = gesto.current;
    if (!g || g.tipo !== "fuerza") return;
    if (!g.movido && Math.abs(e.clientY - g.y) < 3) return;
    g.movido = true;
    setNotas(fuerzaMovida(g, e.clientY));
  };
  const alSoltarFuerza = (e: EventoPuntero<HTMLDivElement>) => {
    const g = gesto.current;
    gesto.current = null;
    if (!g || g.tipo !== "fuerza") return;
    if (g.movido) hacer(fuerzaMovida(g, e.clientY), g.antes);
    else {
      const n = g.antes.find((x) => g.ids.has(x.id));
      if (n) probar(n.midi, n.fuerza);
    }
  };

  // «Fuerza» del panel: se ve al moverla y se oye al soltarla (un solo paso cada vez que la mueves)
  const mando = useRef<{ antes: NotaEditable[]; t: ReturnType<typeof setTimeout> | null } | null>(null);
  const moverFuerza = (v: number) => {
    const m = mando.current ?? { antes: notas, t: null };
    mando.current = m;
    if (m.t) clearTimeout(m.t);
    const nuevo = fuerzaDe(m.antes, sel, { valor: v });
    setNotas(nuevo);
    m.t = setTimeout(() => {
      mando.current = null;
      hacer(nuevo, m.antes);
    }, 350);
  };
  const ponerIman = (v: boolean) => {
    setIman(v);
    guardar(CLAVE_IMAN, v ? "1" : "0");
  };
  const ponerCuanto = (v: number) => {
    setCuanto(v);
    guardar(CLAVE_CUANTO, String(v));
  };

  // La línea que avanza y la cuadrícula
  const xLinea = usePosicion(posicion, (s) => Math.round(((s * FOTOGRAMAS - desde) / FOTOGRAMAS) * pxs));
  const dibujoRejilla = lineas.map((f) => `M${xDe(f).toFixed(1)} 0V${altoLienzo}`).join("");
  const pedales = datos ? datos.notas.pedal.filter((q) => q.fin > lectura && q.ini < lectura + frames) : [];

  const fuerzaMedia = elegidas.length ? Math.round(elegidas.reduce((s, n) => s + n.fuerza, 0) / elegidas.length) : 0;
  const cambiado = !mismas(notas, inicial);
  const ayuda = (() => {
    if (aviso) return aviso;
    if (!datos) return "Leyendo las notas…";
    if (poniendo !== null) return `Poniendo el sonido… ${Math.round(poniendo * 100)} %`;
    if (elegidas.length === 1) {
      const n = elegidas[0];
      return `${conOctava(n.midi, notacion)}, fuerza ${n.fuerza}, dura ${segundos(n.fin - n.ini)}. Arrástrala (arriba o abajo, otra tecla); su borde derecho la alarga. ↑ ↓ cambian la tecla (Mayús: una octava), ← → la mueven${hayRejilla ? " un paso de la cuadrícula" : ""} (Mayús: 10 ms). Supr la borra.`;
    }
    if (elegidas.length > 1) return `${elegidas.length} notas elegidas: se mueven, se alargan y cambian de fuerza juntas. Supr las borra.`;
    if (!vistas.length) return "No queda ninguna nota. Doble toque en un hueco para poner una (o ↶ para volver atrás).";
    return `Toca una nota para elegirla (con Mayús, varias${estrecho ? "" : "; con el ratón, arrastra un recuadro"}). Abajo, su fuerza: arrastra el palito. Doble toque en un hueco: nota nueva. Cada cambio se oye en la toma.`;
  })();

  return (
    <section className="vp-notas vp-teclas-editor" style={{ "--color": color, "--fila": `${FILA}px` } as CSSProperties} aria-label={`Notas de ${nombre}`}>
      <header className="vp-notas-barra">
        {pestanas}
        <span className="vp-notas-titulo">
          <b>Notas de «{nombre}»</b>
          <span>
            {nombreVoz}
            {datos ? ` · piano «${PIANOS[datos.como.piano.piano].nombre}»` : ""}
          </span>
        </span>
        {/* (en el móvil, las herramientas van en su propia fila, que se desliza) */}
        <span className="vp-teclas-herramientas">
          <span className="vp-teclas-compas">
            <button
              type="button"
              className="boton-secundario"
              disabled={!datos || !hayRejilla || !vistas.length}
              onClick={compas}
              title={
                hayRejilla
                  ? `Acerca ${elegidas.length ? "las elegidas" : "todas"} a las ${(divisiones.find((d) => d.div === division)?.nombre ?? "líneas").toLowerCase()} lo que digas: poco, y sigue sonando a persona; del todo, exacto`
                  : "Hace falta el pulso de la canción (y la cuadrícula de arriba: negras, corcheas…)"
              }
            >
              Al compás
            </button>
            <select
              className="vp-teclas-division"
              value={division}
              disabled={!hayRejilla && !rejilla.length}
              onChange={(e) => onDivision(Number(e.target.value))}
              aria-label="A qué notas se acercan"
              title="A qué notas se acercan y se pegan (la cuadrícula)"
            >
              {divisiones.map((d) => (
                <option key={d.div} value={d.div}>
                  {d.nombre}
                </option>
              ))}
            </select>
            <label className="vp-notas-mando" title="Cuánto se acercan: poco (sigue sonando a persona) o del todo (exacto)">
              <span className="vp-solo-ancho">Cuánto</span>
              <input
                type="range"
                className="metro-barra"
                min={10}
                max={100}
                step={5}
                value={cuanto}
                disabled={!hayRejilla}
                onChange={(e) => ponerCuanto(Number(e.target.value))}
                style={{ "--hecho": `${((cuanto - 10) / 90) * 100}%` } as CSSProperties}
                aria-label="Cuánto se acercan al compás"
                aria-valuetext={`${cuanto} %`}
              />
              <output>{cuanto} %</output>
            </label>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={iman}
            aria-label="Imán a la cuadrícula"
            className={`vp-notas-iman${iman ? " activo" : ""}`}
            disabled={!hayRejilla}
            onClick={() => ponerIman(!iman)}
            title={hayRejilla ? "Con imán, lo que mueves o alargas se pega a la cuadrícula. Mayús, al arrastrar, hace lo contrario." : "Hace falta el pulso de la canción"}
          >
            <span>Imán</span>
          </button>
          <span className="vp-notas-zoom">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z / 1.5))} aria-label="Alejar las notas" disabled={zoom <= 0.5}>
              −
            </button>
            <button type="button" onClick={() => setZoom((z) => Math.min(16, z * 1.5))} aria-label="Acercar las notas" disabled={zoom >= 16}>
              +
            </button>
          </span>
          <span className="vp-notas-pasos">
            <button type="button" onClick={deshacer} disabled={!historia.atras.length} aria-label="Atrás en las notas (Ctrl + Z)" title="Atrás (Ctrl + Z)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 14 4 9l5-5" />
                <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
              </svg>
            </button>
            <button type="button" onClick={rehacer} disabled={!historia.adelante.length} aria-label="Adelante en las notas (Ctrl + Y)" title="Adelante (Ctrl + Y)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m15 14 5-5-5-5" />
                <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
              </svg>
            </button>
          </span>
          <button type="button" className="boton-texto vp-notas-como" disabled={!datos || !cambiado} onClick={() => hacer(inicial)} title="Las notas como estaban al abrir (se puede deshacer con ↶)">
            Como estaba
          </button>
        </span>
        <button type="button" className="vp-notas-cerrar" onClick={onCerrar} aria-label="Cerrar las notas">
          ✕
        </button>
      </header>
      <p className={`vp-notas-ayuda${poniendo !== null ? " afinando" : ""}`} aria-live="polite">
        {ayuda}
      </p>
      {datos && (
        <div className={`vp-notas-forma vp-teclas-panel${elegidas.length ? "" : " vacia"}`} role="group" aria-label="Las notas elegidas">
          <span className="vp-notas-forma-nombre">
            {elegidas.length === 1 ? (
              <>
                Nota <b>{conOctava(elegidas[0].midi, notacion)}</b>
              </>
            ) : elegidas.length ? (
              <>
                <b>{elegidas.length}</b> notas
              </>
            ) : (
              "Toca una nota"
            )}
          </span>
          <label className="vp-notas-mando vp-teclas-fuerza" title="Lo fuerte que se tocó (1, muy suave; 127, a tope)">
            <span>Fuerza</span>
            <input
              type="range"
              className="metro-barra"
              min={1}
              max={127}
              step={1}
              value={fuerzaMedia || 64}
              disabled={!elegidas.length}
              onChange={(e) => moverFuerza(Number(e.target.value))}
              style={{ "--hecho": `${(((fuerzaMedia || 64) - 1) / 126) * 100}%` } as CSSProperties}
              aria-valuetext={elegidas.length ? String(fuerzaMedia) : "Ninguna nota elegida"}
            />
            <output>{elegidas.length ? fuerzaMedia : "—"}</output>
          </label>
          <span className="vp-notas-forma-botones">
            <button type="button" className="boton-texto" disabled={!vistas.length} onClick={() => setSel(new Set(vistas.map((n) => n.id)))} title="Todas las notas (Ctrl + A)">
              Elegir todas
            </button>
            <button type="button" className="boton-texto vp-teclas-borrar" disabled={!elegidas.length} onClick={borrar} title="Borra las elegidas (Supr)">
              Borrar{elegidas.length > 1 ? ` (${elegidas.length})` : ""}
            </button>
          </span>
        </div>
      )}
      <div
        className="vp-notas-cuerpo vp-teclas-rollo"
        ref={caja}
        tabIndex={datos ? 0 : -1}
        aria-label="Las notas: Tab elige la siguiente"
        onKeyDown={alTeclear}
        onScroll={(e) => {
          if (fuerzas.current) fuerzas.current.scrollLeft = e.currentTarget.scrollLeft;
        }}
      >
        {datos && (
          <div className="vp-notas-rejilla" style={{ width: TECLAS + anchoLienzo, height: altoLienzo }}>
            <div className="vp-notas-teclas" style={{ width: TECLAS }} aria-hidden="true">
              {filas.map((m) => (
                <span key={m} className={`vp-tecla-piano${esNegra(m) ? " negra" : ""}${m % 12 === 0 ? " do" : ""}`}>
                  {m % 12 === 0 ? conOctava(m, notacion) : ""}
                </span>
              ))}
            </div>
            <div
              className="vp-notas-lienzo vp-teclas-lienzo"
              style={{ left: TECLAS, width: anchoLienzo, height: altoLienzo }}
              onPointerDown={alPulsar}
              onPointerMove={alMover}
              onPointerUp={alSoltar}
              onPointerCancel={cancelar}
              onDoubleClick={alDobleToque}
            >
              {filas.map((m) => (
                <span key={m} className={`vp-notas-fila${esNegra(m) ? " negra" : ""}`} style={{ top: (alto - m) * FILA }} aria-hidden="true" />
              ))}
              {dibujoRejilla && (
                <svg className="vp-teclas-cuadricula" width={anchoLienzo} height={altoLienzo} aria-hidden="true">
                  <path d={dibujoRejilla} />
                </svg>
              )}
              {vistas.map((n) => {
                const x = xDe(n.ini);
                const w = Math.max(4, xDe(n.fin) - x);
                return (
                  <span
                    key={n.id}
                    data-id={n.id}
                    className={`vp-tecla-nota${sel.has(n.id) ? " sel" : ""}`}
                    style={{ left: x, width: w, top: yDe(n.midi) + 1, "--f": n.fuerza / 127 } as CSSProperties}
                    title={`${conOctava(n.midi, notacion)} · fuerza ${n.fuerza}`}
                  >
                    {w > 34 ? conOctava(n.midi, notacion) : ""}
                    {w > 10 && <span className="vp-tecla-fin" data-id={n.id} aria-hidden="true" />}
                  </span>
                );
              })}
              {lazo && <span className="vp-teclas-lazo" style={{ left: lazo.x0, top: lazo.y0, width: lazo.x1 - lazo.x0, height: lazo.y1 - lazo.y0 }} aria-hidden="true" />}
              {xLinea >= 0 && xLinea <= anchoLienzo && <span className="vp-notas-linea" style={{ left: xLinea }} aria-hidden="true" />}
            </div>
          </div>
        )}
      </div>
      {datos && (
        <div className="vp-teclas-fuerzas" ref={fuerzas} aria-hidden="true">
          {/* (algo más ancho que el rollo: allí la barra de desplazamiento le quita sitio) */}
          <div className="vp-teclas-fuerzas-dentro" style={{ width: TECLAS + anchoLienzo + 24, height: ALTO_FUERZA }}>
            <span className="vp-teclas-fuerzas-rotulo" style={{ width: TECLAS }}>
              Fuerza
            </span>
            <div
              className="vp-teclas-palitos"
              style={{ left: TECLAS, width: anchoLienzo }}
              onPointerDown={alPulsarFuerza}
              onPointerMove={alMoverFuerza}
              onPointerUp={alSoltarFuerza}
              onPointerCancel={cancelar}
            >
              {pedales.map((q, i) => (
                <span key={i} className="vp-teclas-pedal" style={{ left: Math.max(0, xDe(q.ini)), width: Math.max(2, xDe(Math.min(q.fin, lectura + frames)) - Math.max(0, xDe(q.ini))) }}>
                  Pedal
                </span>
              ))}
              {vistas.map((n) => (
                <span
                  key={n.id}
                  data-id={n.id}
                  className={`vp-teclas-palito${sel.has(n.id) ? " sel" : ""}`}
                  style={{ left: xDe(n.ini), height: `${Math.max(4, (n.fuerza / 127) * (ALTO_FUERZA - 10))}px` }}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
