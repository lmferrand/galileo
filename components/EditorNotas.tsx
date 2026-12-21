"use client";

// El afinador de una toma de voz (abajo de la vista de pistas, como los editores de tono de los estudios):
// a la izquierda un teclado; a la derecha, cada nota que cantas es una barra a su altura, con la línea de
// cómo se mueve tu voz y la onda detrás. Arrastras una nota arriba o abajo poco a poco (en céntimos) o, con
// «Imán a la nota», de semitono en semitono; la «Corrección» lleva las demás al centro de su nota buena de
// la escala. Cada nota elegida tiene sus asas: afinar fino, enderezar la entrada y la salida y más o menos
// vibrato (y lo mismo en el panel de abajo de la barra); «Suavidad» hace que el paso de una nota a otra vaya
// de golpe o deslizando. Al tocar una nota suena (tu voz, tal como va a quedar) y al arrastrarla la oyes subir
// o bajar en directo (lib/pistas/oirNota). Cada cambio se pone al momento en la misma toma (la voz que grabaste se guarda
// aparte: «Como estaba» vuelve a ella), y ↶ ↷ deshacen y rehacen dentro del afinador (lib/pistas/notasVoz).

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as EventoPuntero, type ReactNode } from "react";
import { nombreNota, type Notacion } from "@/lib/notas";
import { correcciones, enEscala, nombreTonalidad, type Analisis, type Tonalidad } from "@/lib/pistas/afinarVoz";
import { OirNota } from "@/lib/pistas/oirNota";
import { FORMA_IGUAL, formaIgual, hayCambios, metasDeNotas, movidasDeDestinos, SEG_PUNTO, subidas, tonalidadDeEscala, vecesDeNotas, type FormaNota, type NotaVoz } from "@/lib/pistas/notasVoz";
import { usePosicion, type Posicion } from "@/lib/pistas/posicion";
import { idNuevo } from "@/lib/pistas/tomas";
import type { RecetaAfinar } from "@/lib/pistas/tipos";
import { usePasoAtras } from "@/lib/atras";
import type { Ondas } from "@/lib/pistas/onda";

type RecetaAuto = Extract<RecetaAfinar, { tipo: "auto" }>;
export interface DatosNotas {
  alturas: Float32Array;
  notas: NotaVoz[];
  tonalidad: Tonalidad;
  /** Lo que ya hiciste en el afinador con esta toma (al volver a abrirlo) */
  inicial: { destinos: (number | null)[]; formas: (FormaNota | null)[]; correccion: number; suavidad: number; escala: string } | null;
  /** Afinada con «Afinar la voz» (no nota a nota) */
  auto: RecetaAuto | null;
  /** Fotograma de su archivo en que empieza la voz analizada */
  desde: number;
  /** Lo que suena de la toma sin afinar (las dos orejas) y su análisis: para oír cada nota al tocarla o moverla */
  voz: Int16Array;
  analisis: Analisis;
  la4: number;
}

interface Props {
  /** Las pestañas «Afinar» / «Cortar» (las pone la vista de pistas) */
  pestanas?: ReactNode;
  nombre: string;
  nombreVoz: string;
  color: string;
  ondas: Ondas | undefined;
  /** Dónde empieza la toma en la canción (s) */
  empieza: number;
  posicion: Posicion;
  notacion: Notacion;
  /** Si la toma suena ahora afinada (con lo que sea) */
  afinada: boolean;
  cargar: (progreso: (p: number) => void) => Promise<DatosNotas | string>;
  /** Afina la toma con esta receta (null: como la grabaste); `sesion`: este rato en el afinador */
  onAplicar: (sesion: string, receta: RecetaAfinar | null, progreso: (p: number) => void) => Promise<string | null>;
  onIr: (s: number) => void;
  onCerrar: () => void;
}

/** Lo que se puede deshacer y rehacer: las notas movidas y su forma, la corrección, la suavidad, la escala y si sigue lo de «Afinar la voz» */
interface Estado {
  destinos: (number | null)[];
  formas: (FormaNota | null)[];
  correccion: number;
  suavidad: number;
  elegida: string;
  auto: boolean;
}
/** Las asas de la nota elegida: entrada y salida (enderezar), afinar fino y vibrato */
type Asa = "e" | "s" | "fino" | "v";
/** Un asa que se arrastra: cuál, de qué nota, desde dónde y lo de antes (para ↶ y para cancelar) */
interface ArrastreAsa {
  asa: Asa;
  i: number;
  y: number;
  desde: number;
  movido: boolean;
  antes: Estado;
}

/** «Do4», «La3» (octava científica: el Do central es Do4) */
const nombreConOctava = (m: number, notacion: Notacion) => `${nombreNota(m, notacion)}${Math.floor(Math.round(m) / 12) - 1}`;
/** Los céntimos de una altura respecto a su semitono más cercano: «+35 c», «−8 c» o nada */
const centimos = (m: number) => {
  const c = Math.round((m - Math.round(m)) * 100);
  return c ? `${c > 0 ? "+" : "−"}${Math.abs(c)} c` : "";
};
/** «Mi4 +35 c» */
const textoAltura = (m: number, notacion: Notacion) => `${nombreConOctava(m, notacion)}${centimos(m) ? ` ${centimos(m)}` : ""}`;
const NEGRAS = new Set([1, 3, 6, 8, 10]);
const esNegra = (m: number) => NEGRAS.has(((m % 12) + 12) % 12);
// (otra clave desde la v212: de entrada, apagado para todos; la nota va poco a poco)
const CLAVE_IMAN = "galileo:afinador:iman2";
/** Lo que tiene que medir una nota (px) para enseñar sus asas sin que se pisen */
const ANCHO_ASAS = 36;
const textoFuerza = (f: number) => (f < 0.2 ? "Natural" : f < 0.45 ? "Suave" : f < 0.7 ? "Firme" : f < 0.9 ? "Fuerte" : "Robot");
const textoSuavidad = (s: number) => (s < 0.05 ? "De golpe" : s < 0.35 ? "Suave" : s < 0.7 ? "Ligada" : "Deslizando");
const entre = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** Los céntimos de una altura sobre su semitono más cercano (−50 a +49: el +50 ya es el −50 del de arriba) */
const finoDe = (m: number) => Math.round((m - Math.round(m)) * 100);

/** Un mando del panel de la nota elegida (afinar fino, entrada, salida, vibrato) */
function MandoNota(p: {
  clase: string;
  rotulo: string;
  /** El rótulo en una pantalla estrecha (si es otro) */
  corto?: string;
  titulo: string;
  min: number;
  max: number;
  valor: number;
  texto: string;
  activo: boolean;
  onMover: (v: number) => void;
}) {
  return (
    <label className={`vp-notas-mando ${p.clase}`} title={p.titulo}>
      {p.corto ? (
        <span aria-label={p.rotulo}>
          <span className="vp-solo-ancho">{p.rotulo}</span>
          <span className="vp-solo-estrecho" aria-hidden="true">
            {p.corto}
          </span>
        </span>
      ) : (
        <span>{p.rotulo}</span>
      )}
      <input
        type="range"
        className="metro-barra"
        min={p.min}
        max={p.max}
        step={1}
        value={p.valor}
        disabled={!p.activo}
        onChange={(e) => p.onMover(Number(e.target.value))}
        style={{ "--hecho": `${((p.valor - p.min) / (p.max - p.min)) * 100}%` } as CSSProperties}
        aria-valuetext={p.texto}
      />
      <output>{p.texto}</output>
    </label>
  );
}

export default function EditorNotas({ pestanas, nombre, nombreVoz, color, ondas, empieza, posicion, notacion, afinada, cargar, onAplicar, onIr, onCerrar }: Props) {
  usePasoAtras(true, 8, onCerrar);
  const [datos, setDatos] = useState<DatosNotas | null>(null);
  const [cargando, setCargando] = useState<number | null>(0);
  const [aviso, setAviso] = useState<string | null>(null);
  const [destinos, setDestinos] = useState<(number | null)[]>([]);
  const [formas, setFormas] = useState<(FormaNota | null)[]>([]);
  const [correccion, setCorreccion] = useState(0);
  /** El paso de una nota a otra: 0, de golpe; 1, deslizando */
  const [suavidad, setSuavidad] = useState(0);
  /** "sola": la que se oye; "cromatica"; o "tonica:modo" */
  const [elegida, setElegida] = useState("sola");
  /** Sigue sonando lo de «Afinar la voz» (hasta que cambies algo aquí) */
  const [conAuto, setConAuto] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  /** Afinando la toma: lo que va (de 0 a 1) */
  const [afinando, setAfinando] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  /** Con imán, las notas van de semitono en semitono; sin él, poco a poco (Mayús hace lo contrario) */
  const [iman, setIman] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(CLAVE_IMAN) === "1");
  const [historia, setHistoria] = useState<{ atras: Estado[]; adelante: Estado[] }>({ atras: [], adelante: [] });
  /** Mientras arrastras una nota, las filas no se mueven */
  const [fijo, setFijo] = useState<{ alto: number; bajo: number } | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(800);
  const [sesion] = useState(() => idNuevo());

  // Escuchar la toma una vez (se guarda: la segunda vez sale al momento)
  const cargarUltimo = useRef(cargar);
  useEffect(() => {
    cargarUltimo.current = cargar;
  });
  useEffect(() => {
    let vivo = true;
    void cargarUltimo
      .current((p) => vivo && setCargando(p))
      .then((r) => {
        if (!vivo) return;
        setCargando(null);
        if (typeof r === "string") return setAviso(r);
        setDatos(r);
        setDestinos(r.inicial?.destinos ?? r.notas.map(() => null));
        setFormas(r.inicial?.formas ?? r.notas.map(() => null));
        setCorreccion(r.inicial?.correccion ?? 0);
        setSuavidad(r.inicial?.suavidad ?? 0);
        setElegida(r.inicial?.escala ?? r.auto?.escala ?? "sola");
        setConAuto(!!r.auto);
      });
    return () => {
      vivo = false;
    };
  }, []);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAncho(el.clientWidth));
    ro.observe(el);
    setAncho(el.clientWidth);
    return () => ro.disconnect();
  }, [datos]);

  const tonalidad: Tonalidad | null = datos ? tonalidadDeEscala(elegida, datos.tonalidad) : null;

  // La geometría: segundos a píxeles y notas a filas
  const puntos = datos?.alturas.length ?? 0;
  const dur = puntos * SEG_PUNTO;
  const TECLAS = 46;
  // (de entrada, la toma entera a lo ancho; en una pantalla estrecha, al menos 45 px por segundo)
  const pxs = Math.max(ancho < 600 ? 45 : 20, Math.min(600, (Math.max(200, ancho - TECLAS - 8) / Math.max(1, dur)) * zoom));
  const centros = datos?.notas.map((n) => n.centro) ?? [60];
  const metas = datos && tonalidad ? metasDeNotas(datos.notas, destinos, correccion, tonalidad) : [];
  const todas = [...centros, ...metas];
  let alto = Math.ceil(Math.max(...todas)) + 4;
  let bajo = Math.floor(Math.min(...todas)) - 4;
  if (alto - bajo < 24) {
    const falta = 24 - (alto - bajo);
    alto += Math.ceil(falta / 2);
    bajo -= Math.floor(falta / 2);
  }
  if (fijo) {
    alto = fijo.alto;
    bajo = fijo.bajo;
  }
  const filas: number[] = [];
  for (let m = alto; m >= bajo; m--) filas.push(m);
  const FILA = typeof window !== "undefined" && window.matchMedia("(max-width: 600px)").matches ? 13 : 15;
  const yDe = (m: number) => (alto - m + 0.5) * FILA;
  const anchoLienzo = Math.max(1, dur * pxs);
  const altoLienzo = filas.length * FILA;

  // ---- Cada cambio se oye al momento: la toma se rehace con lo último (si llegan varios seguidos, solo el último) ----
  const ahora: Estado = { destinos, formas, correccion, suavidad, elegida, auto: conAuto };
  const recetaDe = (e: Estado): RecetaAfinar | null => {
    if (!datos) return null;
    if (e.auto && datos.auto) return datos.auto;
    if (!hayCambios(e.destinos, e.correccion, e.formas)) return null;
    return {
      tipo: "notas",
      escala: e.elegida,
      correccion: entre(e.correccion, 0, 1),
      ...(e.suavidad > 0.005 ? { suavidad: Math.round(entre(e.suavidad, 0, 1) * 100) / 100 } : {}),
      notas: movidasDeDestinos(datos.notas, e.destinos, datos.desde, e.formas),
    };
  };
  const enCurso = useRef(false);
  const pendiente = useRef<{ receta: RecetaAfinar | null } | null>(null);
  const pedir = (e: Estado) => {
    pendiente.current = { receta: recetaDe(e) };
    if (enCurso.current) return;
    enCurso.current = true;
    void (async () => {
      while (pendiente.current) {
        const { receta } = pendiente.current;
        pendiente.current = null;
        setAfinando(0);
        const motivo = await onAplicar(sesion, receta, (p) => setAfinando(p));
        setAviso(motivo);
      }
      setAfinando(null);
      enCurso.current = false;
    })();
  };
  const poner = (e: Estado) => {
    setDestinos(e.destinos);
    setFormas(e.formas);
    setCorreccion(e.correccion);
    setSuavidad(e.suavidad);
    setElegida(e.elegida);
    setConAuto(e.auto);
  };
  // ---- Oír la nota al tocarla o moverla: su trozo de voz tal como va a quedar (lib/pistas/oirNota) ----
  const oido = useRef<OirNota | null>(null);
  const oidoDe = () => (datos ? (oido.current ??= new OirNota(datos.voz, datos.analisis.f0)) : null);
  useEffect(
    () => () => {
      oido.current?.cerrar();
      oido.current = null;
    },
    [],
  );
  /** Lo que se sube la voz cada 10 ms con este estado (la misma cuenta que la toma afinada) */
  const vecesDe = (e: Estado): Float32Array | null => {
    if (!datos) return null;
    if (e.auto && datos.auto) {
      const r = datos.auto;
      const ton: Tonalidad = r.escala === "sola" ? datos.tonalidad : { tonica: r.tonica, modo: r.modo };
      return correcciones(datos.analisis, ton, r.fuerza, datos.la4);
    }
    const ton = tonalidadDeEscala(e.elegida, datos.tonalidad);
    return vecesDeNotas(datos.analisis, datos.notas, e.destinos, entre(e.correccion, 0, 1), ton, { formas: e.formas, suavidad: e.suavidad, la4: datos.la4 });
  };
  /** Suena la nota i con este estado: `repetir`, mientras la tengas pulsada; si no, una vez */
  const oirNota = (i: number, e: Estado, repetir: boolean) => {
    const n = datos?.notas[i];
    const v = vecesDe(e);
    if (n && v) oidoDe()?.tocar(n.ini, n.fin, v, repetir);
  };
  /** La nota que suena, con otro estado (mientras la mueves): sube o baja donde iba */
  const oirCambio = (e: Estado) => {
    const v = vecesDe(e);
    if (v) oido.current?.cambiar(v);
  };
  /** Con los mandos de la nota: suena mientras los mueves y acaba su vuelta al dejarlos */
  const finMando = useRef<ReturnType<typeof setTimeout> | null>(null);
  const oirMando = (i: number, e: Estado) => {
    const n = datos?.notas[i];
    const o = oidoDe();
    if (!n || !o) return;
    if (o.suena(n.ini, n.fin)) oirCambio(e);
    else oirNota(i, e, true);
    if (finMando.current) clearTimeout(finMando.current);
    finMando.current = setTimeout(() => {
      finMando.current = null;
      oido.current?.soltar(true);
    }, 400);
  };
  /** Un cambio hecho: se apunta lo de antes para ↶, se queda el nuevo y se oye */
  const hacer = (nuevo: Estado, antes: Estado = ahora) => {
    setHistoria((h) => ({ atras: [...h.atras, antes].slice(-100), adelante: [] }));
    poner(nuevo);
    pedir(nuevo);
  };
  const deshacer = () => {
    const e = historia.atras.at(-1);
    if (!e) return;
    setHistoria((h) => ({ atras: h.atras.slice(0, -1), adelante: [...h.adelante, ahora] }));
    poner(e);
    pedir(e);
  };
  const rehacer = () => {
    const e = historia.adelante.at(-1);
    if (!e) return;
    setHistoria((h) => ({ atras: [...h.atras, ahora], adelante: h.adelante.slice(0, -1) }));
    poner(e);
    pedir(e);
  };
  // (Ctrl + Z / Ctrl + Y dentro del afinador: la vista no las coge mientras está abierto)
  const teclas = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    teclas.current = (e: KeyboardEvent) => {
      const o = e.target;
      if (o instanceof HTMLElement && (o.isContentEditable || o.tagName === "TEXTAREA" || (o.tagName === "INPUT" && (o as HTMLInputElement).type !== "range"))) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) deshacer();
      else if (k === "y" || (k === "z" && e.shiftKey)) rehacer();
      else return;
      e.preventDefault();
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => teclas.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Los mandos (corrección, suavidad y los de la nota elegida): se ven al moverlos y se oyen al soltarlos
  // (un solo paso por cada vez que mueves uno)
  const gesto = useRef<{ antes: Estado; t: ReturnType<typeof setTimeout> | null } | null>(null);
  /** El semitono sobre el que va «Afinar fino» mientras lo mueves (para que no salte al pasar de ±50) */
  const [baseFino, setBaseFino] = useState<number | null>(null);
  const moverMando = (cambio: Partial<Estado>) => {
    const g = gesto.current ?? { antes: ahora, t: null };
    gesto.current = g;
    if (g.t) clearTimeout(g.t);
    const nuevo: Estado = { ...ahora, ...cambio };
    poner(nuevo);
    g.t = setTimeout(() => {
      gesto.current = null;
      setBaseFino(null);
      hacer(nuevo, g.antes);
    }, 350);
    return nuevo;
  };
  const moverCorreccion = (v: number) => moverMando({ correccion: v, auto: false });
  const conForma = (fs: (FormaNota | null)[], i: number, f: FormaNota | null) => fs.map((x, j) => (j === i ? (formaIgual(f) ? null : f) : x));
  /** Cambia la forma de la nota i (lo que no se diga, como estaba) */
  const formaCon = (i: number, cambio: Partial<FormaNota>): FormaNota => ({ ...(formas[i] ?? FORMA_IGUAL), ...cambio });
  const moverForma = (i: number, cambio: Partial<FormaNota>) => oirMando(i, moverMando({ formas: conForma(formas, i, formaCon(i, cambio)), auto: false }));
  const moverFino = (i: number, c: number) => {
    const base = baseFino ?? Math.round(metas[i]);
    if (baseFino === null) setBaseFino(base);
    oirMando(i, moverMando({ destinos: conDestino(destinos, i, limitar(i, base + c / 100)), auto: false }));
  };
  const cambiarEscala = (v: string) => {
    // (sin corrección, la escala solo cambia lo que se ve: nada que rehacer)
    if (correccion <= 0.001 || conAuto) return setElegida(v);
    hacer({ ...ahora, elegida: v });
  };
  const ponerIman = (v: boolean) => {
    setIman(v);
    try {
      localStorage.setItem(CLAVE_IMAN, v ? "1" : "0");
    } catch {
      /* sin guardar: vale para esta vez */
    }
  };

  // Arrastrar una nota arriba o abajo: poco a poco (céntimos) o, con imán, de semitono en semitono
  const arrastre = useRef<{ i: number; y: number; desde: number; movido: boolean; antes: Estado } | null>(null);
  const conDestino = (ds: (number | null)[], i: number, d: number | null) => ds.map((x, j) => (j === i ? (d === null ? null : Math.round(d * 1000) / 1000) : x));
  /** La altura a la que puede ir una nota (hasta una octava arriba o abajo de la que cantaste, y dentro de las filas) */
  const limitar = (i: number, m: number) => {
    const c = datos?.notas[i]?.centro ?? m;
    return Math.max(Math.max(bajo, c - 12), Math.min(Math.min(alto, c + 12), m));
  };
  const alPulsar = (e: EventoPuntero<HTMLButtonElement>, i: number) => {
    if (!datos) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSel(i);
    const conImanAhora = iman !== e.shiftKey;
    arrastre.current = { i, y: e.clientY, desde: conImanAhora ? Math.round(metas[i]) : metas[i], movido: false, antes: ahora };
    setFijo({ alto, bajo });
    oirNota(i, ahora, true);
  };
  const alMover = (e: EventoPuntero<HTMLButtonElement>) => {
    const a = arrastre.current;
    if (!a) return;
    if (!a.movido && Math.abs(a.y - e.clientY) < 4) return;
    a.movido = true;
    const d = (a.y - e.clientY) / FILA;
    const m = iman !== e.shiftKey ? Math.round(a.desde + d) : a.desde + d;
    setDestinos((ds) => conDestino(ds, a.i, limitar(a.i, m)));
    setConAuto(false);
    oirCambio({ ...a.antes, destinos: conDestino(a.antes.destinos, a.i, limitar(a.i, m)), auto: false });
  };
  const alSoltar = (e: EventoPuntero<HTMLButtonElement>) => {
    const a = arrastre.current;
    arrastre.current = null;
    setFijo(null);
    // (un toque corto: la nota se oye entera; tras moverla, se apaga y se pone en la toma)
    oido.current?.soltar(!a?.movido);
    if (!a?.movido) return;
    const d = (a.y - e.clientY) / FILA;
    const m = limitar(a.i, iman !== e.shiftKey ? Math.round(a.desde + d) : a.desde + d);
    hacer({ ...a.antes, destinos: conDestino(a.antes.destinos, a.i, m), auto: false }, a.antes);
  };
  const cancelarArrastre = () => {
    const a = arrastre.current;
    arrastre.current = null;
    setFijo(null);
    oido.current?.soltar(false);
    if (a?.movido) poner(a.antes);
  };

  // Las asas de la nota elegida (como en los editores de tono): arriba a la izquierda, la entrada (abajo la
  // endereza); arriba en el centro, afinar fino (1 px, 1 céntimo); arriba a la derecha, la salida; abajo en
  // el centro, el vibrato (arriba, más). Se ve al moverla y se oye al soltarla.
  const tirandoAsa = useRef<ArrastreAsa | null>(null);
  const estadoAsa = (a: ArrastreAsa, y: number): Estado => {
    const dy = y - a.y;
    if (a.asa === "fino") return { ...a.antes, destinos: conDestino(a.antes.destinos, a.i, limitar(a.i, Math.round((a.desde - dy / 100) * 100) / 100)), auto: false };
    const valor = a.asa === "v" ? entre(Math.round((a.desde - dy / 50) * 100) / 100, 0, 2) : entre(Math.round((a.desde + dy / 40) * 100) / 100, 0, 1);
    const f: FormaNota = { ...(a.antes.formas[a.i] ?? FORMA_IGUAL), [a.asa]: valor };
    return { ...a.antes, formas: conForma(a.antes.formas, a.i, f), auto: false };
  };
  const alPulsarAsa = (e: EventoPuntero<HTMLSpanElement>, i: number) => {
    const cual = e.currentTarget.dataset.asa as Asa | undefined;
    if (!datos || !cual) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const f = formas[i] ?? FORMA_IGUAL;
    tirandoAsa.current = { asa: cual, i, y: e.clientY, desde: cual === "fino" ? metas[i] : f[cual], movido: false, antes: ahora };
    setFijo({ alto, bajo });
    oirNota(i, ahora, true);
  };
  const alMoverAsa = (e: EventoPuntero<HTMLSpanElement>) => {
    const a = tirandoAsa.current;
    if (!a) return;
    if (!a.movido && Math.abs(a.y - e.clientY) < 3) return;
    a.movido = true;
    const nuevo = estadoAsa(a, e.clientY);
    poner(nuevo);
    oirCambio(nuevo);
  };
  const alSoltarAsa = (e: EventoPuntero<HTMLSpanElement>) => {
    const a = tirandoAsa.current;
    tirandoAsa.current = null;
    setFijo(null);
    oido.current?.soltar(!a?.movido);
    if (a?.movido) hacer(estadoAsa(a, e.clientY), a.antes);
  };
  const cancelarAsa = () => {
    const a = tirandoAsa.current;
    tirandoAsa.current = null;
    setFijo(null);
    oido.current?.soltar(false);
    if (a?.movido) poner(a.antes);
  };

  // La línea de la nota que cantas, dentro de cada nota: la de antes, apagada, y la que sonará, en color
  // (se corta donde salta más de dos semitonos de golpe: es la escucha que se equivoca de octava)
  const lineas = (() => {
    if (!datos) return { antes: "", despues: "" };
    let antes = "";
    let despues = "";
    // (lo que sube cada punto: la nota, su forma y el paso deslizando de una a otra, como sonará)
    const sube = subidas(datos.alturas, datos.notas, metas, formas, suavidad);
    datos.notas.forEach((n) => {
      let previo = NaN;
      for (let k = n.ini; k < n.fin && k < puntos; k++) {
        const m = datos.alturas[k];
        if (Number.isNaN(m) || Math.abs(m - n.centro) > 3) {
          previo = NaN;
          continue;
        }
        const corte = Number.isNaN(previo) || Math.abs(m - previo) > 2;
        const x = (k * SEG_PUNTO * pxs).toFixed(1);
        antes += `${corte ? "M" : "L"}${x} ${yDe(m).toFixed(1)}`;
        despues += `${corte ? "M" : "L"}${x} ${yDe(m + sube[k]).toFixed(1)}`;
        previo = m;
      }
    });
    return { antes, despues };
  })();

  // La onda, detrás (de lejos: su fuerza cada 40 ms)
  const onda = (() => {
    const o = ondas?.gruesa;
    if (!o || !o.length) return "";
    const arriba: string[] = [];
    const abajo: string[] = [];
    for (let k = 0; k < o.length; k++) {
      const v = Math.max(0.02, o[k]);
      arriba.push(`L${k} ${(1 - v).toFixed(3)}L${k + 1} ${(1 - v).toFixed(3)}`);
      abajo.push(`L${k + 1} ${(1 + v).toFixed(3)}L${k} ${(1 + v).toFixed(3)}`);
    }
    return { d: `M0 1${arriba.join("")}${abajo.reverse().join("")}Z`, n: o.length };
  })();

  // La línea que avanza (la toma empieza en `empieza` de la canción)
  const xLinea = usePosicion(posicion, (s) => Math.round((s - empieza) * pxs));

  const cambios = hayCambios(destinos, correccion, formas);
  /** «Como estaba»: hay algo afinado (aquí o antes) */
  const hayAlgo = afinada || cambios || conAuto;
  const notaSel = sel !== null && datos ? (datos.notas[sel] ?? null) : null;
  const formaSel = sel !== null ? (formas[sel] ?? FORMA_IGUAL) : FORMA_IGUAL;
  /** «Afinar fino» de la nota elegida: sus céntimos sobre su semitono (o sobre el de cuando empezaste a moverlo) */
  const fino = sel !== null && notaSel ? (baseFino !== null ? Math.round((metas[sel] - baseFino) * 100) : finoDe(metas[sel])) : 0;

  const ayuda = (() => {
    if (aviso) return aviso;
    if (cargando !== null) return `Escuchando tu voz… ${Math.round(cargando * 100)} %`;
    if (afinando !== null) return `Afinando… ${Math.round(afinando * 100)} %`;
    if (notaSel && sel !== null) {
      const meta = metas[sel];
      const movida = destinos[sel] !== null;
      const conAsas = (notaSel.fin - notaSel.ini) * SEG_PUNTO * pxs >= ANCHO_ASAS;
      return `Cantaste ${textoAltura(notaSel.centro, notacion)}${movida ? ` → ahora ${textoAltura(meta, notacion)}` : ""}. ${conAsas ? "Sus asas: arriba, entrada, fino y salida; abajo, vibrato." : "Acerca con + para ver sus asas (o usa los mandos de abajo)."} Arrástrala arriba o abajo (↑ ↓ de semitono en semitono, Mayús + ↑ ↓ de 10 en 10 céntimos); «0» la deja como la cantaste.`;
    }
    if (conAuto && datos?.auto)
      return `Suena afinada con «Afinar la voz» (${nombreTonalidad(tonalidadDeEscala(datos.auto.escala, datos.tonalidad), notacion)}, ${textoFuerza(datos.auto.fuerza)}). Si mueves una nota o la corrección, se afina aquí desde tu voz tal como la grabaste.`;
    return `Arrastra una nota arriba o abajo: ${iman ? "va de semitono en semitono" : "va poco a poco, en céntimos"} (Mayús, al revés), y la oyes subir o bajar mientras la mueves; en la toma se pone al soltarla. Toca una nota para oírla; toca el fondo para oír desde ahí.`;
  })();

  return (
    <section
      className="vp-notas"
      style={{ "--color": color, "--fila": `${FILA}px` } as CSSProperties}
      aria-label={`Afinador de ${nombre}`}
      // (en el móvil el sonido solo se puede encender al levantar el dedo: el primer toque lo deja listo)
      onPointerUpCapture={() => oidoDe()?.despertar()}
    >
      <header className="vp-notas-barra">
        {pestanas}
        <span className="vp-notas-titulo">
          <b>Afinar «{nombre}»</b>
          <span>{nombreVoz}</span>
        </span>
        <label className="vp-notas-mando vp-notas-correccion" title="Lleva cada nota que no hayas movido al centro de su nota buena de la escala">
          <span>Corrección</span>
          <input
            type="range"
            className="metro-barra"
            min={0}
            max={100}
            step={1}
            value={Math.round(correccion * 100)}
            disabled={!datos}
            onChange={(e) => moverCorreccion(Number(e.target.value) / 100)}
            style={{ "--hecho": `${correccion * 100}%` } as CSSProperties}
            aria-valuetext={`${Math.round(correccion * 100)} %`}
          />
          <output>{Math.round(correccion * 100)} %</output>
        </label>
        <label
          className="vp-notas-mando vp-notas-suavidad"
          title={conAuto ? "Mueve una nota o la corrección para afinar aquí: luego podrás elegir la suavidad" : "El paso de una nota a otra: de golpe o deslizando"}
        >
          <span>Suavidad</span>
          <input
            type="range"
            className="metro-barra"
            min={0}
            max={100}
            step={1}
            value={Math.round(suavidad * 100)}
            disabled={!datos || conAuto}
            onChange={(e) => moverMando({ suavidad: Number(e.target.value) / 100 })}
            style={{ "--hecho": `${suavidad * 100}%` } as CSSProperties}
            aria-valuetext={`${textoSuavidad(suavidad)}, ${Math.round(suavidad * 100)} %`}
          />
          <output>{textoSuavidad(suavidad)}</output>
        </label>
        <label className="vp-notas-mando vp-notas-escala">
          <span>Escala</span>
          <select value={elegida} disabled={!datos} onChange={(e) => cambiarEscala(e.target.value)} aria-label="Escala">
            <option value="sola">{datos ? `La que se oye: ${nombreTonalidad(datos.tonalidad, notacion)}` : "Escuchando…"}</option>
            <option value="cromatica">{nombreTonalidad({ tonica: 0, modo: "cromatica" }, notacion)}</option>
            {(["mayor", "menor"] as const).map((modo) =>
              Array.from({ length: 12 }, (_, tonica) => (
                <option key={`${tonica}:${modo}`} value={`${tonica}:${modo}`}>
                  {nombreTonalidad({ tonica, modo }, notacion)}
                </option>
              )),
            )}
          </select>
        </label>
        <button
          type="button"
          role="switch"
          aria-checked={iman}
          aria-label="Imán a la nota"
          className={`vp-notas-iman${iman ? " activo" : ""}`}
          onClick={() => ponerIman(!iman)}
          title="Con imán, las notas van de semitono en semitono; sin él, poco a poco (en céntimos). Mayús, al arrastrar, hace lo contrario."
        >
          <span>
            Imán<span className="vp-solo-ancho"> a la nota</span>
          </span>
        </button>
        <span className="vp-notas-zoom">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z / 1.5))} aria-label="Alejar las notas" disabled={zoom <= 0.5}>
            −
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.min(12, z * 1.5))} aria-label="Acercar las notas" disabled={zoom >= 12}>
            +
          </button>
        </span>
        <span className="vp-notas-pasos">
          <button type="button" onClick={deshacer} disabled={!historia.atras.length} aria-label="Atrás en el afinador (Ctrl + Z)" title="Atrás (Ctrl + Z)">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
          </button>
          <button type="button" onClick={rehacer} disabled={!historia.adelante.length} aria-label="Adelante en el afinador (Ctrl + Y)" title="Adelante (Ctrl + Y)">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m15 14 5-5-5-5" />
              <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
            </svg>
          </button>
        </span>
        <button
          type="button"
          className="boton-texto vp-notas-como"
          disabled={!datos || !hayAlgo}
          onClick={() => hacer({ destinos: destinos.map(() => null), formas: formas.map(() => null), correccion: 0, suavidad, elegida, auto: false })}
          title="Tu voz tal como la grabaste (se puede deshacer con ↶)"
        >
          Como estaba
        </button>
        <button type="button" className="vp-notas-cerrar" onClick={onCerrar} aria-label="Cerrar el afinador">
          ✕
        </button>
      </header>
      <p className={`vp-notas-ayuda${afinando !== null ? " afinando" : ""}`} aria-live="polite">
        {ayuda}
      </p>
      {datos && (
        <div className={`vp-notas-forma${notaSel ? "" : " vacia"}`} role="group" aria-label="La nota elegida">
          <span className="vp-notas-forma-nombre">
            {notaSel && sel !== null ? (
              <>
                Nota {sel + 1} <b>{textoAltura(metas[sel], notacion)}</b>
              </>
            ) : (
              "Toca una nota"
            )}
          </span>
          <MandoNota
            clase="vp-forma-fino"
            rotulo="Afinar fino"
            corto="Fino"
            titulo="Sube o baja la nota unos céntimos"
            min={-50}
            max={49}
            valor={fino}
            texto={fino ? `${fino > 0 ? "+" : "−"}${Math.abs(fino)} c` : "0 c"}
            activo={!!notaSel}
            onMover={(v) => sel !== null && moverFino(sel, v)}
          />
          <MandoNota
            clase="vp-forma-entrada"
            rotulo="Entrada"
            titulo="Cuánto se endereza la voz al entrar en la nota (como la cantaste: 0 %)"
            min={0}
            max={100}
            valor={Math.round(formaSel.e * 100)}
            texto={`${Math.round(formaSel.e * 100)} %`}
            activo={!!notaSel}
            onMover={(v) => sel !== null && moverForma(sel, { e: v / 100 })}
          />
          <MandoNota
            clase="vp-forma-salida"
            rotulo="Salida"
            titulo="Cuánto se endereza la voz al salir de la nota (como la cantaste: 0 %)"
            min={0}
            max={100}
            valor={Math.round(formaSel.s * 100)}
            texto={`${Math.round(formaSel.s * 100)} %`}
            activo={!!notaSel}
            onMover={(v) => sel !== null && moverForma(sel, { s: v / 100 })}
          />
          <MandoNota
            clase="vp-forma-vibrato"
            rotulo="Vibrato"
            titulo="0 %: recta; 100 %: como lo cantaste; 200 %: el doble"
            min={0}
            max={200}
            valor={Math.round(formaSel.v * 100)}
            texto={`${Math.round(formaSel.v * 100)} %`}
            activo={!!notaSel}
            onMover={(v) => sel !== null && moverForma(sel, { v: v / 100 })}
          />
          <span className="vp-notas-forma-botones">
            <button
              type="button"
              className="boton-texto"
              disabled={
                !notaSel ||
                sel === null ||
                datos.notas.every((_, j) => formaIgual(formas[j]) === formaIgual(formaSel) && (formaIgual(formaSel) || JSON.stringify(formas[j]) === JSON.stringify(formaSel)))
              }
              onClick={() => sel !== null && hacer({ ...ahora, formas: datos.notas.map(() => (formaIgual(formaSel) ? null : { ...formaSel })), auto: false })}
              title="Pone esta entrada, salida y vibrato en todas las notas"
            >
              A todas las notas
            </button>
            <button
              type="button"
              className="boton-texto"
              disabled={!notaSel || sel === null || (destinos[sel] === null && formaIgual(formas[sel]))}
              onClick={() => sel !== null && hacer({ ...ahora, destinos: conDestino(destinos, sel, null), formas: conForma(formas, sel, null), auto: false })}
              title="Esta nota, a su altura y con su forma, como la cantaste"
            >
              Como la cantaste
            </button>
          </span>
        </div>
      )}
      <div className="vp-notas-cuerpo" ref={caja}>
        {datos && (
          <div className="vp-notas-rejilla" style={{ width: TECLAS + anchoLienzo, height: altoLienzo }}>
            <div className="vp-notas-teclas" style={{ width: TECLAS }} aria-hidden="true">
              {filas.map((m) => (
                <span key={m} className={`vp-tecla-piano${esNegra(m) ? " negra" : ""}${((m % 12) + 12) % 12 === 0 ? " do" : ""}`}>
                  {((m % 12) + 12) % 12 === 0 ? nombreConOctava(m, notacion) : ""}
                </span>
              ))}
            </div>
            <div
              className="vp-notas-lienzo"
              style={{ left: TECLAS, width: anchoLienzo, height: altoLienzo }}
              onPointerDown={(e) => {
                if (e.target !== e.currentTarget) return;
                setSel(null);
                const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
                onIr(Math.max(0, empieza + x / pxs));
              }}
            >
              {filas.map((m) => (
                <span
                  key={m}
                  className={`vp-notas-fila${esNegra(m) ? " negra" : ""}${tonalidad && tonalidad.modo !== "cromatica" && enEscala(m, tonalidad) ? " en-escala" : ""}`}
                  style={{ top: (alto - m) * FILA }}
                  aria-hidden="true"
                />
              ))}
              {onda && (
                <svg className="vp-notas-onda" viewBox={`0 0 ${onda.n} 2`} preserveAspectRatio="none" aria-hidden="true">
                  <path d={onda.d} />
                </svg>
              )}
              <svg className="vp-notas-curva" width={anchoLienzo} height={altoLienzo} aria-hidden="true">
                <path className="antes" d={lineas.antes} />
                <path className="despues" d={lineas.despues} />
              </svg>
              {datos.notas.map((n, i) => {
                const meta = metas[i];
                const movida = destinos[i] !== null;
                const conFormaPropia = !formaIgual(formas[i]);
                const w = Math.max(5, (n.fin - n.ini) * SEG_PUNTO * pxs);
                const x = n.ini * SEG_PUNTO * pxs;
                const arriba = yDe(meta) - FILA / 2 + 1;
                return (
                  <span key={i}>
                    {movida && <span className="vp-nota-fantasma" style={{ left: x, width: w, top: yDe(n.centro) - FILA / 2 + 2 }} aria-hidden="true" />}
                    <button
                      type="button"
                      className={`vp-nota${sel === i ? " sel" : ""}${movida ? " movida" : ""}${conFormaPropia ? " con-forma" : ""}`}
                      style={{ left: x, width: w, top: arriba }}
                      aria-label={`Nota ${i + 1}: ${textoAltura(n.centro, notacion)}${movida ? `, llevada a ${textoAltura(meta, notacion)}` : ""}${conFormaPropia ? ", con su forma cambiada" : ""}`}
                      onPointerDown={(e) => alPulsar(e, i)}
                      onPointerMove={alMover}
                      onPointerUp={alSoltar}
                      onPointerCancel={cancelarArrastre}
                      onFocus={() => setSel(i)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                          e.preventDefault();
                          const lado = e.key === "ArrowUp" ? 1 : -1;
                          // (de semitono en semitono, al de al lado; con Mayús, 10 céntimos)
                          const m = e.shiftKey ? meta + lado * 0.1 : lado > 0 ? Math.floor(meta + 1e-6) + 1 : Math.ceil(meta - 1e-6) - 1;
                          const nuevo: Estado = { ...ahora, destinos: conDestino(destinos, i, limitar(i, Math.round(m * 1000) / 1000)), auto: false };
                          hacer(nuevo);
                          oirNota(i, nuevo, false);
                        } else if ((e.key === "0" || e.key === "Delete" || e.key === "Backspace") && (destinos[i] !== null || !formaIgual(formas[i]))) {
                          e.preventDefault();
                          const nuevo: Estado = { ...ahora, destinos: conDestino(destinos, i, null), formas: conForma(formas, i, null), auto: false };
                          hacer(nuevo);
                          oirNota(i, nuevo, false);
                        }
                      }}
                    >
                      {w > 38 ? textoAltura(meta, notacion) : ""}
                    </button>
                    {sel === i &&
                      w >= ANCHO_ASAS &&
                      (["e", "fino", "s", "v"] as const).map((cual) => (
                        <span
                          key={cual}
                          className={`vp-nota-asa ${cual}`}
                          style={{ left: cual === "e" ? x : cual === "s" ? x + w : x + w / 2, top: cual === "v" ? arriba + FILA + 3 : arriba - 5 }}
                          title={
                            cual === "e"
                              ? "Entrada: arrastra abajo para enderezar el principio"
                              : cual === "s"
                                ? "Salida: arrastra abajo para enderezar el final"
                                : cual === "fino"
                                  ? "Afinar fino: arriba o abajo, de céntimo en céntimo"
                                  : "Vibrato: arriba, más; abajo, menos"
                          }
                          aria-hidden="true"
                          data-asa={cual}
                          onPointerDown={(e) => alPulsarAsa(e, i)}
                          onPointerMove={alMoverAsa}
                          onPointerUp={alSoltarAsa}
                          onPointerCancel={cancelarAsa}
                        />
                      ))}
                  </span>
                );
              })}
              {xLinea >= 0 && xLinea <= anchoLienzo && <span className="vp-notas-linea" style={{ left: xLinea }} aria-hidden="true" />}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
