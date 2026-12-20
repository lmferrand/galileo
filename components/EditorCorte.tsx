"use client";

// «Cortar», abajo de la vista de pistas (como el editor de pista de los estudios): la fila de lo que has
// tocado dos veces, en grande y con su propio zoom, para cortar, recortar los bordes, poner fundidos, borrar
// el trozo que sobra y moverlo. Lo que se hace aquí es lo mismo que arriba (cada cosa, un paso que se deshace
// con ↶ o Ctrl + Z): las funciones las pone la vista de pistas; aquí solo se ve en grande y se toca con el dedo
// o con el ratón. La onda se pinta en un lienzo del ancho de la pantalla (solo lo que se ve).

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as EventoPuntero, type ReactNode } from "react";
import { limitarBorde } from "@/lib/pistas/clips";
import { ONDA_DETALLE_POR_SEGUNDO, ONDA_POR_SEGUNDO, type Ondas } from "@/lib/pistas/onda";
import { alturaDeNotas, grupoDeFuerza } from "@/lib/piano/notas";
import { usePosicion, type Posicion } from "@/lib/pistas/posicion";
import { FRECUENCIA } from "@/lib/pistas/tipos";
import { usePasoAtras } from "@/lib/atras";

/** Un clip de pista o una toma de la fila */
export interface PiezaCorte {
  /** "p:<id>" (clip de pista) o "t:<id>" (toma) */
  clave: string;
  nombre: string;
  /** Fotograma de la canción en que empieza y lo que dura */
  inicio: number;
  largo: number;
  /** Desde dónde lee su sonido, lo que dura su sonido entero y, con bucle, lo que se repite (para los bordes) */
  lectura: number;
  total: number;
  semilla?: number;
  /** Lo que suena de verdad: una vuelta (o una por vuelta, con bucle), con dónde lee cada una */
  vueltas: { inicio: number; lectura: number; largo: number }[];
  ondas?: Ondas | null;
  /** Dónde está cortada (fotogramas desde su principio): sus trozos (solo las tomas) */
  cortes: number[];
  fe: number;
  fs: number;
  /** Si admite fundidos (una toma de una carpeta con más, no: se hace en la vista de arriba) */
  fundidos: boolean;
  /** Lo alta que se ve la onda (su volumen) */
  k: number;
  callado: boolean;
  /** Por qué no se puede editar («Lo mejor», candado…); null, sí */
  bloqueo: string | null;
}

interface Trozo {
  ini: number;
  fin: number;
}

interface Props {
  /** Las pestañas «Afinar» / «Cortar» (las pone la vista de pistas) */
  pestanas: ReactNode;
  titulo: string;
  color: string;
  piezas: PiezaCorte[];
  /** Lo que se tocó dos veces: se ve entero al abrir */
  foco: string | null;
  /** Segundos: hasta donde llega lo que suena */
  duracion: number;
  posicion: Posicion;
  /** Las líneas de la cuadrícula (fotogramas) con el imán de la vista de arriba; [] sin imán o sin pulso */
  rejilla: number[];
  /** «Corcheas», «Negras»…: lo que pega el imán */
  nombreRejilla: string | null;
  onIr: (s: number) => void;
  /** Lo elegido aquí (para que «Afinar» abra esa toma) */
  onElegir: (clave: string | null) => void;
  onCortar: (clave: string, en: number) => Promise<string | null>;
  onRecortar: (clave: string, lado: "izq" | "der", d: number) => Promise<string | null>;
  /** Borra ese trozo de la toma (o la toma entera, o el clip) */
  onBorrar: (clave: string, trozo: Trozo) => Promise<string | null>;
  /** Mueve ese trozo `d` fotogramas (entero: la toma, con su carpeta, o el clip) */
  onMover: (clave: string, trozo: Trozo, d: number) => Promise<string | null>;
  onFundido: (clave: string, f: { fe?: number; fs?: number }) => Promise<string | null>;
  deshacer: number;
  rehacer: number;
  onDeshacer: () => Promise<string | null>;
  onRehacer: () => Promise<string | null>;
  onCerrar: () => void;
}

/** Alto de la regla (px) y márgenes de las piezas */
const REGLA = 22;
const ARRIBA = REGLA + 8;
const ABAJO = 10;
/** Lo más corto que puede quedar un trozo (como en la vista de arriba) */
const MINIMO = Math.round(FRECUENCIA * 0.05);
/** Lo más cerca y lo más lejos (píxeles por segundo) */
const PX_MAX = 2000;
const HERR_GUARDADA = "galileo:corte:herramienta";

type Herramienta = "mover" | "cortar";

/** Lo que se está haciendo con el dedo o el ratón */
type Gesto =
  /** Moverse por la fila (arrastrando la regla, un hueco o, con el dedo, lo que no está elegido); al tocar sin arrastrar, `alTocar` */
  | { tipo: "pan"; x0: number; scroll0: number; movido: boolean; f0: number; alTocar: "elegir" | "quitar" | "nada" }
  | { tipo: "mover"; x0: number; scroll0: number; movido: boolean; clave: string; trozo: Trozo; d: number }
  | { tipo: "borde"; x0: number; scroll0: number; movido: boolean; clave: string; lado: "izq" | "der"; d: number }
  | { tipo: "fundido"; x0: number; scroll0: number; movido: boolean; clave: string; lado: "fe" | "fs"; n: number }
  | { tipo: "cortar"; x0: number; scroll0: number; movido: boolean; clave: string; f: number };

/** Los trozos de una pieza entre sus cortes (fotogramas desde su principio) */
function trozosDe(p: PiezaCorte): Trozo[] {
  const cs = [0, ...p.cortes.filter((c) => c > 0 && c < p.largo).sort((a, b) => a - b), p.largo];
  const r: Trozo[] = [];
  for (let i = 1; i < cs.length; i++) if (cs[i] > cs[i - 1]) r.push({ ini: cs[i - 1], fin: cs[i] });
  return r;
}

/** La pieza que suena en `f` (si dos se pisan, la de encima: la que empieza después) */
function piezaEn(ps: PiezaCorte[], f: number): PiezaCorte | null {
  let r: PiezaCorte | null = null;
  for (const p of ps) if (f >= p.inicio && f < p.inicio + p.largo && (!r || p.inicio >= r.inicio)) r = p;
  return r;
}

/** El paso de las rayitas de la regla (segundos) para que no se junten */
function pasoRegla(pxs: number): number {
  for (const p of [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120]) if (p * pxs >= 74) return p;
  return 300;
}

/** «1:05», «0:12,25», «0:03,125» (según lo cerca que se ve) */
function textoTiempo(s: number, paso: number): string {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  const dec = paso < 0.01 ? 3 : paso < 0.1 ? 2 : paso < 1 ? 1 : 0;
  const seg = dec ? r.toFixed(dec).replace(".", ",") : String(Math.floor(r + 1e-6));
  const entero = Math.floor(r + 1e-6);
  return `${m}:${entero < 10 ? "0" : ""}${seg}`;
}

/** «+120 ms», «−1,25 s» */
function textoDesplazado(f: number): string {
  const ms = Math.round((f / FRECUENCIA) * 1000);
  const signo = ms > 0 ? "+" : ms < 0 ? "−" : "";
  const a = Math.abs(ms);
  return a < 1000 ? `${signo}${a} ms` : `${signo}${(a / 1000).toLocaleString("es", { maximumFractionDigits: 2 })} s`;
}

/** «0:12,345» */
function tiempoMs(s: number): string {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r < 10 ? "0" : ""}${r.toFixed(3).replace(".", ",")}`;
}

/**
 * La línea de reproducción, aparte (así la fila no se vuelve a pintar a cada momento). Mientras suena, la
 * vista la sigue cuando se va a salir (no al acercar o alejar, ni mientras arrastras algo).
 */
function LineaCorte({ posicion, pxs, seguir }: { posicion: Posicion; pxs: number; seguir: (x: number) => void }) {
  const x = usePosicion(posicion, (s) => (pxs > 0 ? Math.round(s * pxs) : -1));
  const seguirRef = useRef(seguir);
  useEffect(() => {
    seguirRef.current = seguir;
  });
  const zoomAntes = useRef(pxs);
  useEffect(() => {
    if (zoomAntes.current !== pxs) {
      zoomAntes.current = pxs;
      return;
    }
    if (x >= 0) seguirRef.current(x);
  }, [x, pxs]);
  return x >= 0 ? <span className="vp-corte-linea-roja" style={{ left: x }} aria-hidden="true" /> : null;
}

/** El zoom y el desplazamiento para ver de `a` a `b` (fotogramas) a lo ancho, con un poco de margen */
function encuadre(ancho: number, minZ: number, a: number, b: number): { z: number; scroll: number } {
  const seg = Math.max(0.02, (b - a) / FRECUENCIA);
  const z = Math.max(minZ, Math.min(PX_MAX, (ancho * 0.86) / seg));
  return { z, scroll: Math.max(0, (a / FRECUENCIA) * z - ancho * 0.07) };
}

export default function EditorCorte(p: Props) {
  const { piezas, foco, duracion, posicion, rejilla, onIr, onCerrar } = p;
  usePasoAtras(true, 8, onCerrar);
  const caja = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [tam, setTam] = useState({ ancho: 0, alto: 0 });
  /** Píxeles por segundo (0 hasta medir la caja) */
  const [pxs, setPxs] = useState(0);
  const [herr, setHerrEstado] = useState<Herramienta>(() => {
    try {
      return localStorage.getItem(HERR_GUARDADA) === "cortar" ? "cortar" : "mover";
    } catch {
      return "mover";
    }
  });
  const setHerr = (h: Herramienta) => {
    setHerrEstado(h);
    try {
      localStorage.setItem(HERR_GUARDADA, h);
    } catch {
      /* sin guardar */
    }
  };
  const [iman, setIman] = useState(true);
  /** Lo elegido: el fotograma de la canción dentro del trozo elegido (así sigue elegido aunque cambien los cortes) */
  const [elegido, setElegido] = useState<number | null>(null);
  const [gesto, setGesto] = useState<Gesto | null>(null);
  const gestoRef = useRef<Gesto | null>(null);
  /** La raya de la tijera bajo el ratón, o la línea a la que se pega lo que arrastras */
  const [guia, setGuia] = useState<number | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const punteros = useRef(new Map<number, { x: number; y: number }>());
  const pellizco = useRef<{ d0: number; pxs0: number; s: number } | null>(null);

  const fin = Math.max(duracion, ...piezas.map((x) => (x.inicio + x.largo) / FRECUENCIA)) + 2;
  const minPxs = tam.ancho > 0 ? tam.ancho / Math.max(1, fin) : 1;

  // ---- El tamaño de la caja y el zoom del principio (lo tocado, entero) ----
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setTam({ ancho: el.clientWidth, alto: el.clientHeight });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** Ver de `a` a `b` (fotogramas) a lo ancho */
  const encuadrar = (a: number, b: number) => {
    const el = caja.current;
    if (!el || tam.ancho <= 0) return;
    const r = encuadre(tam.ancho, minPxs, a, b);
    setPxs(r.z);
    requestAnimationFrame(() => {
      el.scrollLeft = r.scroll;
    });
  };
  /** Acerca o aleja `veces`, sin mover lo que hay bajo `x` (px desde la izquierda de la caja) */
  const zoomEn = (veces: number, x = tam.ancho / 2) => {
    const el = caja.current;
    if (!el || !pxs) return;
    const s = (el.scrollLeft + x) / pxs;
    const z = Math.max(minPxs, Math.min(PX_MAX, pxs * veces));
    setPxs(z);
    requestAnimationFrame(() => {
      el.scrollLeft = Math.max(0, s * z - x);
    });
  };
  const empezado = useRef(false);
  useLayoutEffect(() => {
    if (empezado.current || tam.ancho <= 0) return;
    empezado.current = true;
    const f = piezas.find((x) => x.clave === foco) ?? piezas[0];
    if (!f) {
      setPxs(minPxs);
      return;
    }
    const r = encuadre(tam.ancho, minPxs, f.inicio, f.inicio + f.largo);
    setPxs(r.z);
    const el = caja.current;
    requestAnimationFrame(() => {
      if (el) el.scrollLeft = r.scroll;
    });
    // (lo tocado queda elegido)
    setElegido(f.inicio + Math.min(f.largo - 1, Math.round(f.largo / 2)));
  }, [tam.ancho, piezas, foco, minPxs]);
  /** Mientras suena, que la línea no se salga de la vista (no mientras arrastras algo) */
  const seguirLinea = (x: number) => {
    const el = caja.current;
    if (!el || gestoRef.current) return;
    if (x > el.scrollLeft + tam.ancho - 16 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - tam.ancho * 0.12);
  };

  // (Ctrl + rueda o pellizco del trackpad: zoom; la rueda sola, de lado)
  const zoomRef = useRef(zoomEn);
  useEffect(() => {
    zoomRef.current = zoomEn;
  });
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomRef.current(Math.exp(-e.deltaY / 240), e.clientX - el.getBoundingClientRect().left);
      } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);

  // ---- Lo elegido ----
  const piezaSel = elegido === null ? null : piezaEn(piezas, elegido);
  const trozoSel = piezaSel && elegido !== null ? (trozosDe(piezaSel).find((t) => elegido - piezaSel.inicio >= t.ini && elegido - piezaSel.inicio < t.fin) ?? null) : null;
  const claveSel = piezaSel?.clave ?? null;
  const onElegirRef = useRef(p.onElegir);
  useEffect(() => {
    onElegirRef.current = p.onElegir;
  });
  useEffect(() => {
    onElegirRef.current(claveSel);
  }, [claveSel]);

  // ---- Imán: lo que arrastras se pega a la cuadrícula (Mayús lo suelta) ----
  const conIman = iman && rejilla.length > 0;
  const pegar = (f: number, libre: boolean): number => {
    if (!conIman || libre) return f;
    let lo = 0;
    let hi = rejilla.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (rejilla[m] < f) lo = m + 1;
      else hi = m;
    }
    const cand = [rejilla[lo], rejilla[lo - 1]].filter((x): x is number => typeof x === "number");
    const mejor = cand.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a), cand[0] ?? f);
    // (solo si está cerca: 14 px)
    return Math.abs(mejor - f) <= (14 / Math.max(1, pxs)) * FRECUENCIA ? mejor : f;
  };

  // ---- Dibujar ----
  const dibujar = () => {
    const cv = lienzo.current;
    const el = caja.current;
    if (!cv || !el || !pxs || tam.ancho <= 0) return;
    const W = tam.ancho;
    const H = tam.alto;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    const g = cv.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const sc = el.scrollLeft;
    const xDe = (f: number) => (f / FRECUENCIA) * pxs - sc;
    const s0 = sc / pxs;
    const s1 = (sc + W) / pxs;
    const color = p.color;
    const top = ARRIBA;
    const bot = H - ABAJO;
    const medio = (top + bot) / 2;
    const media = (bot - top) / 2 - 4;

    // La regla
    g.fillStyle = "#211710";
    g.fillRect(0, 0, W, REGLA);
    const paso = pasoRegla(pxs);
    g.font = "11px system-ui, sans-serif";
    g.textBaseline = "middle";
    for (let k = Math.floor(s0 / paso); k * paso <= s1; k++) {
      const s = k * paso;
      const x = s * pxs - sc;
      g.fillStyle = "rgba(240, 214, 160, 0.55)";
      g.fillRect(Math.round(x), REGLA - 7, 1, 7);
      g.fillStyle = "rgba(240, 214, 160, 0.85)";
      g.fillText(textoTiempo(s, paso), x + 4, REGLA / 2 - 1);
      // (y una raya muy suave abajo, para medir)
      g.fillStyle = "rgba(255, 240, 210, 0.05)";
      g.fillRect(Math.round(x), REGLA, 1, H - REGLA);
    }
    // La cuadrícula del imán
    if (conIman) {
      g.fillStyle = "rgba(255, 200, 110, 0.13)";
      let antes = -99;
      for (const f of rejilla) {
        const x = xDe(f);
        if (x < -1) continue;
        if (x > W + 1) break;
        if (x - antes < 4) continue;
        antes = x;
        g.fillRect(Math.round(x), REGLA, 1, H - REGLA);
      }
    }

    // Lo que se arrastra ahora
    const ge = gesto;
    /** Cómo se ve una pieza ahora (con el borde que se arrastra) */
    const comoVa = (x: PiezaCorte): PiezaCorte => {
      if (!ge || ge.tipo !== "borde" || ge.clave !== x.clave || !ge.d) return x;
      const d = ge.d;
      if (ge.lado === "izq") {
        const v = x.vueltas.length === 1 ? [{ inicio: x.vueltas[0].inicio + d, lectura: x.vueltas[0].lectura + d, largo: x.vueltas[0].largo - d }] : x.vueltas;
        return { ...x, inicio: x.inicio + d, largo: x.largo - d, vueltas: v, cortes: x.cortes.map((c) => c - d) };
      }
      const v = x.vueltas.length === 1 ? [{ ...x.vueltas[0], largo: x.vueltas[0].largo + d }] : x.vueltas;
      return { ...x, largo: x.largo + d, vueltas: v };
    };

    /** La onda de la pieza entre los fotogramas a y b de la canción, corrida `dx` fotogramas */
    const onda = (x: PiezaCorte, a: number, b: number, dx: number, estilo: string) => {
      const o = x.ondas;
      if (!o) return;
      const fina = pxs >= 60;
      const arr = fina ? o.fina : o.gruesa;
      const rate = fina ? ONDA_DETALLE_POR_SEGUNDO : ONDA_POR_SEGUNDO;
      const xa = Math.max(0, Math.floor(xDe(a + dx)));
      const xb = Math.min(W, Math.ceil(xDe(b + dx)));
      if (xb <= xa) return;
      const kk = Math.max(0.05, Math.min(8, x.k));
      g.beginPath();
      for (let px = xa; px < xb; px++) {
        // (los fotogramas de la canción que caen en este píxel, sin el corrimiento)
        const fA = ((px + sc) / pxs) * FRECUENCIA - dx;
        const fB = ((px + 1 + sc) / pxs) * FRECUENCIA - dx;
        let val = 0;
        for (const v of x.vueltas) {
          const ia = Math.max(fA, v.inicio, a);
          const ib = Math.min(fB, v.inicio + v.largo, b);
          if (ib <= ia) continue;
          const ka = Math.floor(((v.lectura + (ia - v.inicio)) / FRECUENCIA) * rate);
          const kb = Math.max(ka, Math.ceil(((v.lectura + (ib - v.inicio)) / FRECUENCIA) * rate) - 1);
          for (let q = Math.max(0, ka); q <= kb && q < arr.length; q++) if (arr[q] > val) val = arr[q];
        }
        if (val <= 0) continue;
        // (la onda va en decibelios: en grande, con esta curva se ven mejor las sílabas y los golpes)
        const h = Math.max(0.6, Math.pow(Math.min(1, val * kk), 2.2) * media);
        g.moveTo(px + 0.5, medio - h);
        g.lineTo(px + 0.5, medio + h);
      }
      g.strokeStyle = estilo;
      g.lineWidth = 1;
      g.stroke();
    };

    /** Las notas de una toma de piano entre los fotogramas a y b de la canción: una barra por nota, más arriba la más aguda */
    const barras = (x: PiezaCorte, a: number, b: number, dx: number, fuerte: number) => {
      const notas = x.ondas?.notas;
      if (!notas) return;
      const { min, max } = alturaDeNotas(notas);
      const alto = (bot - top - 8) / (max - min + 1);
      const antes = g.globalAlpha;
      g.fillStyle = "#f6e7c8";
      for (const v of x.vueltas) {
        for (const n of notas.notas) {
          const ia = Math.max(a, v.inicio, v.inicio + n.ini - v.lectura);
          const ib = Math.min(b, v.inicio + v.largo, v.inicio + n.fin - v.lectura);
          if (ib <= ia) continue;
          const xa = xDe(ia + dx);
          const xb = xDe(ib + dx);
          if (xb < 0 || xa > W) continue;
          g.globalAlpha = antes * fuerte * (0.5 + 0.25 * grupoDeFuerza(n.fuerza));
          g.fillRect(xa, top + 4 + (max - n.midi) * alto, Math.max(1.5, xb - xa), Math.max(1.5, alto * 0.84));
        }
      }
      g.globalAlpha = antes;
    };

    const ordenadas = [...piezas].sort((a, b) => a.inicio - b.inicio);
    for (const x0 of ordenadas) {
      const x = comoVa(x0);
      const xa = xDe(x.inicio);
      const xb = xDe(x.inicio + x.largo);
      if (xb < -2 || xa > W + 2) continue;
      const elegida = x0.clave === claveSel;
      const ancho = Math.max(2, xb - xa);
      // El fondo y el borde
      g.globalAlpha = x.callado ? 0.45 : 1;
      g.fillStyle = color;
      g.globalAlpha *= elegida ? 0.3 : 0.18;
      g.fillRect(xa, top, ancho, bot - top);
      g.globalAlpha = x.callado ? 0.45 : 1;
      // (el trozo elegido, más claro)
      if (elegida && trozoSel && piezaSel) {
        const ta = xDe(piezaSel.inicio + trozoSel.ini);
        const tb = xDe(piezaSel.inicio + trozoSel.fin);
        g.fillStyle = color;
        g.globalAlpha = 0.28;
        g.fillRect(ta, top, Math.max(2, tb - ta), bot - top);
        g.globalAlpha = x.callado ? 0.45 : 1;
      }
      // (lo que se está moviendo se queda apagado en su sitio: su fantasma va donde lo llevas)
      // (en una de piano mandan sus notas: la onda, detrás y tenue)
      const tinta = x.ondas?.notas ? "rgba(246, 231, 200, 0.2)" : elegida ? "#f6e7c8" : "rgba(246, 231, 200, 0.82)";
      if (ge?.tipo === "mover" && ge.d && ge.clave === x.clave) {
        const ma = x.inicio + ge.trozo.ini;
        const mb = x.inicio + ge.trozo.fin;
        onda(x, x.inicio, ma, 0, tinta);
        onda(x, mb, x.inicio + x.largo, 0, tinta);
        onda(x, ma, mb, 0, "rgba(246, 231, 200, 0.22)");
        barras(x, x.inicio, ma, 0, 1);
        barras(x, mb, x.inicio + x.largo, 0, 1);
        barras(x, ma, mb, 0, 0.25);
      } else {
        onda(x, x.inicio, x.inicio + x.largo, 0, tinta);
        barras(x, x.inicio, x.inicio + x.largo, 0, 1);
      }
      // Los cortes
      g.strokeStyle = "rgba(255, 236, 200, 0.85)";
      g.setLineDash([4, 3]);
      g.lineWidth = 1;
      for (const c of x.cortes) {
        if (c <= 0 || c >= x.largo) continue;
        const cx = Math.round(xDe(x.inicio + c)) + 0.5;
        g.beginPath();
        g.moveTo(cx, top);
        g.lineTo(cx, bot);
        g.stroke();
      }
      g.setLineDash([]);
      // Los fundidos (lo que se va apagando, oscuro; con su línea)
      const fe = ge?.tipo === "fundido" && ge.clave === x.clave && ge.lado === "fe" ? ge.n : x.fe;
      const fs = ge?.tipo === "fundido" && ge.clave === x.clave && ge.lado === "fs" ? ge.n : x.fs;
      g.fillStyle = "rgba(10, 6, 3, 0.5)";
      g.strokeStyle = "rgba(255, 220, 160, 0.9)";
      g.lineWidth = 1.5;
      if (fe > 0) {
        const fx = xa + Math.min(ancho, (fe / FRECUENCIA) * pxs);
        g.beginPath();
        g.moveTo(xa, top);
        g.lineTo(fx, top);
        g.lineTo(xa, bot);
        g.closePath();
        g.fill();
        g.beginPath();
        g.moveTo(xa, bot);
        g.lineTo(fx, top);
        g.stroke();
      }
      if (fs > 0) {
        const fx = xb - Math.min(ancho, (fs / FRECUENCIA) * pxs);
        g.beginPath();
        g.moveTo(xb, top);
        g.lineTo(fx, top);
        g.lineTo(xb, bot);
        g.closePath();
        g.fill();
        g.beginPath();
        g.moveTo(fx, top);
        g.lineTo(xb, bot);
        g.stroke();
      }
      // El borde
      g.strokeStyle = elegida ? "#f3d9a4" : "rgba(243, 217, 164, 0.5)";
      g.lineWidth = elegida ? 2 : 1;
      g.strokeRect(xa + 0.5, top + 0.5, ancho - 1, bot - top - 1);
      // El nombre
      g.fillStyle = "rgba(255, 244, 222, 0.92)";
      g.font = "600 12px system-ui, sans-serif";
      g.textBaseline = "top";
      if (ancho > 40) {
        g.save();
        g.beginPath();
        g.rect(xa, top, ancho, 18);
        g.clip();
        g.fillText(x.bloqueo ? `🔒 ${x.nombre}` : x.nombre, Math.max(xa, 0) + (elegida && x.fundidos && !x.bloqueo ? 18 : 6), top + 4);
        g.restore();
      }
      // Las asas de lo elegido: los bordes (abajo) y los fundidos (arriba)
      if (elegida && !x.bloqueo && ancho > 24) {
        g.fillStyle = "#f3d9a4";
        g.fillRect(xa, bot - 26, 5, 26);
        g.fillRect(xb - 5, bot - 26, 5, 26);
        if (x.fundidos) {
          const ex = xa + Math.min(ancho / 2, (fe / FRECUENCIA) * pxs);
          const sx = xb - Math.min(ancho / 2, (fs / FRECUENCIA) * pxs);
          g.beginPath();
          g.arc(Math.max(xa + 7, ex), top + 7, 5.5, 0, Math.PI * 2);
          g.arc(Math.min(xb - 7, sx), top + 7, 5.5, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.globalAlpha = 1;
    }

    // El trozo que se mueve: su fantasma donde iría, con lo que se ha movido
    if (ge?.tipo === "mover" && ge.d) {
      const x = piezas.find((y) => y.clave === ge.clave);
      if (x) {
        const a = x.inicio + ge.trozo.ini;
        const b = x.inicio + ge.trozo.fin;
        const xa = xDe(a + ge.d);
        const xb = xDe(b + ge.d);
        g.fillStyle = color;
        g.globalAlpha = 0.4;
        g.fillRect(xa, top + 6, Math.max(2, xb - xa), bot - top - 12);
        g.globalAlpha = 1;
        onda(x, a, b, ge.d, x.ondas?.notas ? "rgba(255, 244, 222, 0.2)" : "#fff4de");
        barras(x, a, b, ge.d, 1);
        g.setLineDash([5, 3]);
        g.strokeStyle = "#fff4de";
        g.lineWidth = 1.5;
        g.strokeRect(xa + 0.5, top + 6.5, Math.max(2, xb - xa) - 1, bot - top - 13);
        g.setLineDash([]);
        const t = textoDesplazado(ge.d);
        g.font = "600 12px system-ui, sans-serif";
        const tw = g.measureText(t).width + 12;
        const tx = Math.max(2, Math.min(W - tw - 2, xa + 4));
        g.fillStyle = "rgba(20, 12, 6, 0.85)";
        g.fillRect(tx, bot - 30, tw, 20);
        g.fillStyle = "#fff4de";
        g.textBaseline = "middle";
        g.fillText(t, tx + 6, bot - 20);
      }
    }
    // La raya de la tijera o la línea a la que se pega
    if (guia !== null) {
      const x = Math.round(xDe(guia)) + 0.5;
      g.strokeStyle = herr === "cortar" ? "#ffe08a" : "rgba(255, 224, 138, 0.8)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, REGLA);
      g.lineTo(x, H);
      g.stroke();
    }
  };
  const dibujarRef = useRef(dibujar);
  useEffect(() => {
    dibujarRef.current = dibujar;
    dibujar();
  });
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    let pedido = 0;
    const h = () => {
      if (pedido) return;
      pedido = requestAnimationFrame(() => {
        pedido = 0;
        dibujarRef.current();
      });
    };
    el.addEventListener("scroll", h, { passive: true });
    return () => {
      el.removeEventListener("scroll", h);
      cancelAnimationFrame(pedido);
    };
  }, []);

  // ---- Con el dedo o el ratón ----
  const hacer = async (que: Promise<string | null>, bien: string) => {
    setAviso(null);
    setNota(null);
    setOcupado(true);
    const m = await que;
    setOcupado(false);
    if (m) setAviso(m);
    else setNota(bien);
  };
  /** El fotograma de la canción bajo `clientX` */
  const fotograma = (clientX: number) => {
    const el = caja.current;
    if (!el || !pxs) return 0;
    return Math.max(0, ((clientX - el.getBoundingClientRect().left + el.scrollLeft) / pxs) * FRECUENCIA);
  };
  const ponerGesto = (g: Gesto | null) => {
    gestoRef.current = g;
    setGesto(g);
  };
  const alBajar = (e: EventoPuntero<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const el = caja.current;
    if (!el) return;
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture(e.pointerId);
    // Dos dedos: zoom (se olvida lo que hacía el primero)
    if (punteros.current.size === 2) {
      const [a, b] = [...punteros.current.values()];
      const cx = (a.x + b.x) / 2 - el.getBoundingClientRect().left;
      pellizco.current = { d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), pxs0: pxs, s: (el.scrollLeft + cx) / pxs };
      ponerGesto(null);
      setGuia(null);
      return;
    }
    if (punteros.current.size > 2) return;
    const f = fotograma(e.clientX);
    const y = e.clientY - el.getBoundingClientRect().top;
    const base = { x0: e.clientX, scroll0: el.scrollLeft, movido: false };
    const zona = e.pointerType === "mouse" ? 9 : 18;
    // Lo elegido tiene sus asas: los bordes (abajo) y los fundidos (arriba)
    const sel = piezaSel && !piezaSel.bloqueo ? piezaSel : null;
    if (sel) {
      const xa = ((sel.inicio / FRECUENCIA) * pxs) - el.scrollLeft;
      const xb = (((sel.inicio + sel.largo) / FRECUENCIA) * pxs) - el.scrollLeft;
      const x = e.clientX - el.getBoundingClientRect().left;
      if (sel.fundidos && y < ARRIBA + 22) {
        const ex = xa + Math.min((xb - xa) / 2, (sel.fe / FRECUENCIA) * pxs);
        const sx = xb - Math.min((xb - xa) / 2, (sel.fs / FRECUENCIA) * pxs);
        if (Math.abs(x - Math.max(xa + 7, ex)) <= zona) return ponerGesto({ tipo: "fundido", ...base, clave: sel.clave, lado: "fe", n: sel.fe });
        if (Math.abs(x - Math.min(xb - 7, sx)) <= zona) return ponerGesto({ tipo: "fundido", ...base, clave: sel.clave, lado: "fs", n: sel.fs });
      }
      if (y > ARRIBA + 22) {
        if (Math.abs(x - xa) <= zona && x < (xa + xb) / 2) return ponerGesto({ tipo: "borde", ...base, clave: sel.clave, lado: "izq", d: 0 });
        if (Math.abs(x - xb) <= zona) return ponerGesto({ tipo: "borde", ...base, clave: sel.clave, lado: "der", d: 0 });
      }
    }
    // (en la regla: moverse por la fila, o la línea ahí)
    if (y < ARRIBA) return ponerGesto({ tipo: "pan", ...base, f0: f, alTocar: "nada" });
    const pz = piezaEn(piezas, f);
    if (pz && herr === "cortar") return ponerGesto({ tipo: "cortar", ...base, clave: pz.clave, f });
    if (pz) {
      const tr = trozosDe(pz).find((t) => f - pz.inicio >= t.ini && f - pz.inicio < t.fin) ?? { ini: 0, fin: pz.largo };
      // (con el dedo, solo se mueve lo que ya está elegido: lo demás se elige al tocarlo y, arrastrando, se va por la fila)
      const yaElegido = claveSel === pz.clave && !!trozoSel && trozoSel.ini === tr.ini;
      if (e.pointerType !== "mouse" && !yaElegido) return ponerGesto({ tipo: "pan", ...base, f0: f, alTocar: "elegir" });
      return ponerGesto({ tipo: "mover", ...base, clave: pz.clave, trozo: tr, d: 0 });
    }
    ponerGesto({ tipo: "pan", ...base, f0: f, alTocar: "quitar" });
  };
  const alMover = (e: EventoPuntero<HTMLDivElement>) => {
    const el = caja.current;
    if (!el) return;
    if (punteros.current.has(e.pointerId)) punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Dos dedos: acercar o alejar
    const pe = pellizco.current;
    if (pe && punteros.current.size >= 2) {
      const [a, b] = [...punteros.current.values()];
      const d = Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
      const cx = (a.x + b.x) / 2 - el.getBoundingClientRect().left;
      const z = Math.max(minPxs, Math.min(PX_MAX, pe.pxs0 * (d / pe.d0)));
      setPxs(z);
      el.scrollLeft = Math.max(0, pe.s * z - cx);
      return;
    }
    const ge = gestoRef.current;
    if (!ge) {
      // (el ratón por encima con la tijera: la raya de dónde cortaría)
      if (herr === "cortar" && e.pointerType === "mouse") {
        const f = fotograma(e.clientX);
        setGuia(piezaEn(piezas, f) ? pegar(f, e.shiftKey) : null);
      }
      return;
    }
    const dx = e.clientX - ge.x0;
    const movido = ge.movido || Math.abs(dx) > (e.pointerType === "mouse" ? 3 : 8);
    if (!movido) return;
    const df = ((dx + (el.scrollLeft - ge.scroll0)) / pxs) * FRECUENCIA;
    if (ge.tipo === "pan") {
      el.scrollLeft = Math.max(0, ge.scroll0 - dx);
      ponerGesto({ ...ge, movido });
      return;
    }
    const pz = piezas.find((x) => x.clave === ge.clave);
    if (!pz) return;
    if (ge.tipo === "cortar") {
      const f = pegar(fotograma(e.clientX), e.shiftKey);
      setGuia(f);
      ponerGesto({ ...ge, movido, f });
      return;
    }
    if (ge.tipo === "mover") {
      if (pz.bloqueo) return;
      const ini = pz.inicio + ge.trozo.ini;
      const a = Math.max(-ini, Math.round(df));
      const pegado = pegar(ini + a, e.shiftKey);
      setGuia(pegado !== ini + a ? pegado : null);
      ponerGesto({ ...ge, movido, d: Math.max(-ini, Math.round(pegado - ini)) });
      return;
    }
    if (ge.tipo === "borde") {
      const borde = ge.lado === "izq" ? pz.inicio : pz.inicio + pz.largo;
      const pegado = pegar(borde + df, e.shiftKey);
      setGuia(pegado !== borde + df ? pegado : null);
      ponerGesto({ ...ge, movido, d: limitarBorde(ge.lado, pegado - borde, pz) });
      return;
    }
    if (ge.tipo === "fundido") {
      const base = ge.lado === "fe" ? pz.fe : pz.fs;
      const n = Math.round(Math.max(0, Math.min(pz.largo - MINIMO, base + (ge.lado === "fe" ? df : -df))));
      ponerGesto({ ...ge, movido, n: n < FRECUENCIA * 0.003 ? 0 : n });
    }
  };
  const alSoltar = (e: EventoPuntero<HTMLDivElement>) => {
    punteros.current.delete(e.pointerId);
    if (pellizco.current) {
      if (punteros.current.size < 2) pellizco.current = null;
      return;
    }
    const ge = gestoRef.current;
    ponerGesto(null);
    if (e.pointerType !== "mouse" || herr !== "cortar") setGuia(null);
    if (!ge) return;
    const pz = ge.tipo === "pan" ? null : piezas.find((x) => x.clave === ge.clave);
    if (ge.tipo === "pan") {
      if (ge.movido) return;
      // (un toque: la línea va ahí; encima de algo, queda elegido; fuera de todo, nada)
      if (ge.alTocar === "elegir") setElegido(Math.round(ge.f0));
      else if (ge.alTocar === "quitar") setElegido(null);
      onIr(ge.f0 / FRECUENCIA);
      return;
    }
    if (!pz) return;
    if (ge.tipo === "cortar") {
      const f = ge.movido ? ge.f : pegar(fotograma(e.clientX), e.shiftKey);
      onIr(f / FRECUENCIA);
      if (pz.bloqueo) return setAviso(pz.bloqueo);
      setElegido(Math.round(f));
      void hacer(p.onCortar(pz.clave, Math.round(f)), `Cortado en ${tiempoMs(f / FRECUENCIA)}. Toca el trozo que sobra y «Borrar el trozo»; ↶ lo deshace.`);
      return;
    }
    if (ge.tipo === "mover") {
      if (!ge.movido) {
        // Un toque: se elige ese trozo y la línea va ahí
        const f = fotograma(e.clientX);
        setElegido(Math.round(f));
        onIr(f / FRECUENCIA);
        return;
      }
      if (pz.bloqueo) return setAviso(pz.bloqueo);
      if (!ge.d) return;
      setElegido(pz.inicio + Math.round((ge.trozo.ini + ge.trozo.fin) / 2) + ge.d);
      const entero = ge.trozo.ini === 0 && ge.trozo.fin === pz.largo;
      void hacer(p.onMover(pz.clave, ge.trozo, ge.d), `${entero ? "Movido" : "Trozo movido"} ${textoDesplazado(ge.d)}. ↶ lo deshace.`);
      return;
    }
    if (ge.tipo === "borde") {
      if (!ge.movido || !ge.d) return;
      if (pz.bloqueo) return setAviso(pz.bloqueo);
      const d = ge.d;
      // (sigue elegido lo que queda)
      setElegido(ge.lado === "izq" ? pz.inicio + d + Math.min(MINIMO, pz.largo - d - 1) : pz.inicio + Math.max(0, pz.largo + d - MINIMO));
      void hacer(
        p.onRecortar(pz.clave, ge.lado, d),
        `${ge.lado === "izq" ? "Principio" : "Final"} ${(ge.lado === "izq" ? d > 0 : d < 0) ? "recortado" : "recuperado"}: ${textoDesplazado(Math.abs(d)).replace("+", "")}. ↶ lo deshace.`,
      );
      return;
    }
    if (ge.tipo === "fundido") {
      if (!ge.movido) return;
      if (pz.bloqueo) return setAviso(pz.bloqueo);
      const que = ge.lado === "fe" ? "de entrada" : "de salida";
      void hacer(p.onFundido(pz.clave, ge.lado === "fe" ? { fe: ge.n } : { fs: ge.n }), ge.n ? `Fundido ${que}: ${textoDesplazado(ge.n).replace("+", "")}. ↶ lo deshace.` : `Fundido ${que} quitado.`);
    }
  };
  const alCancelar = (e: EventoPuntero<HTMLDivElement>) => {
    punteros.current.delete(e.pointerId);
    if (punteros.current.size < 2) pellizco.current = null;
    ponerGesto(null);
    setGuia(null);
  };

  // ---- Los botones ----
  const borrarTrozo = () => {
    if (!piezaSel || !trozoSel) return;
    if (piezaSel.bloqueo) return setAviso(piezaSel.bloqueo);
    const entero = trozoSel.ini === 0 && trozoSel.fin === piezaSel.largo;
    const nombre = piezaSel.nombre;
    setElegido(null);
    void hacer(p.onBorrar(piezaSel.clave, trozoSel), entero ? `«${nombre}» borrado. ↶ lo devuelve.` : "Trozo borrado: queda su hueco. ↶ lo devuelve.");
  };
  const cortarEnLinea = () => {
    const f = Math.round(posicion.leer() * FRECUENCIA);
    const pz = (piezaSel && f > piezaSel.inicio && f < piezaSel.inicio + piezaSel.largo ? piezaSel : null) ?? piezaEn(piezas, f);
    if (!pz) return setAviso("La línea no cruza nada: ponla encima de lo que quieres cortar (tocando la regla o la onda).");
    if (pz.bloqueo) return setAviso(pz.bloqueo);
    setElegido(f);
    void hacer(p.onCortar(pz.clave, f), `Cortado en la línea (${tiempoMs(f / FRECUENCIA)}). ↶ lo deshace.`);
  };
  const atras = () => void hacer(p.onDeshacer(), "Deshecho.");
  const adelante = () => void hacer(p.onRehacer(), "Rehecho.");

  // Teclas: Supr o Retroceso borran el trozo elegido; S corta en la línea (Ctrl + Z, el espacio… los coge la vista)
  const teclas = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    teclas.current = (e: KeyboardEvent) => {
      const o = e.target;
      if (o instanceof HTMLElement && (o.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(o.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (!trozoSel) return;
        e.preventDefault();
        borrarTrozo();
      } else if (e.key.toLowerCase() === "s" && !e.shiftKey) {
        e.preventDefault();
        cortarEnLinea();
      }
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => teclas.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const ancho = pxs > 0 ? Math.max(tam.ancho, fin * pxs) : tam.ancho;
  const ayuda =
    aviso ??
    nota ??
    (piezaSel?.bloqueo
      ? piezaSel.bloqueo
      : herr === "cortar"
        ? "✂ Toca donde quieras cortar (o arrastra para buscar el sitio y suelta). Con el imán, el corte se pega a la cuadrícula; Mayús lo suelta."
        : piezaSel
          ? `Arrastra el trozo para moverlo${conIman ? " (se pega a la cuadrícula; Mayús lo suelta)" : ""}. Las barras de abajo, en los bordes, lo recortan; los puntos de arriba, los fundidos. Supr lo borra.`
          : "Toca un trozo para elegirlo y la regla para poner la línea. Para moverte, arrastra la regla (o dos dedos, que también acercan y alejan; en el ordenador, la rueda y Ctrl + rueda).");

  return (
    <section className="vp-notas vp-cortar" style={{ "--color": p.color } as CSSProperties} aria-label={`Cortar ${p.titulo}`}>
      <header className="vp-notas-barra">
        {p.pestanas}
        <span className="vp-notas-titulo">
          <b>Cortar «{p.titulo}»</b>
          <span>{piezaSel ? (trozoSel && !(trozoSel.ini === 0 && trozoSel.fin === piezaSel.largo) ? `Un trozo de «${piezaSel.nombre}»` : piezaSel.nombre) : "Toca un trozo"}</span>
        </span>
        <span className="vp-corte-herr" role="radiogroup" aria-label="Herramienta">
          <button type="button" role="radio" aria-checked={herr === "mover"} className={herr === "mover" ? "activo" : ""} onClick={() => setHerr("mover")} title="Elegir, mover, recortar los bordes y poner fundidos">
            ✋<span className="vp-solo-ancho"> Mover</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={herr === "cortar"}
            className={herr === "cortar" ? "activo" : ""}
            onClick={() => {
              setHerr("cortar");
              setGuia(null);
            }}
            title="Cortar donde toques"
          >
            ✂<span className="vp-solo-ancho"> Cortar</span>
          </button>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={conIman}
          aria-label="Imán a la cuadrícula"
          className={`vp-notas-iman${conIman ? " activo" : ""}`}
          disabled={!rejilla.length}
          onClick={() => setIman(!iman)}
          title={rejilla.length ? `Lo que mueves, recortas o cortas se pega a la cuadrícula (${p.nombreRejilla ?? "la de arriba"}). Mayús lo suelta.` : "Pon el imán arriba, en la vista de pistas (hace falta el pulso de la base)"}
        >
          <span>
            Imán<span className="vp-solo-ancho">{conIman && p.nombreRejilla ? `: ${p.nombreRejilla}` : ""}</span>
          </span>
        </button>
        <span className="vp-notas-zoom">
          <button type="button" onClick={() => zoomEn(1 / 1.6)} aria-label="Alejar" disabled={pxs <= minPxs * 1.001}>
            −
          </button>
          <button
            type="button"
            className="vp-corte-encuadrar"
            onClick={() => {
              const x = piezaSel ?? piezas.find((y) => y.clave === foco) ?? null;
              if (x) encuadrar(x.inicio, x.inicio + x.largo);
              else setPxs(minPxs);
            }}
            aria-label="Ver entero lo elegido"
            title="Ver entero lo elegido"
          >
            ⤢
          </button>
          <button type="button" onClick={() => zoomEn(1.6)} aria-label="Acercar" disabled={pxs >= PX_MAX}>
            +
          </button>
        </span>
        <button type="button" className="boton-texto vp-corte-linea" disabled={ocupado} onClick={cortarEnLinea} title="Corta lo elegido (o lo que haya) justo en la línea (S)">
          ✂ En la línea
        </button>
        <button type="button" className="boton-texto vp-corte-borrar" disabled={ocupado || !trozoSel || !!piezaSel?.bloqueo} onClick={borrarTrozo} title="Borra el trozo elegido (Supr): queda su hueco">
          Borrar<span className="vp-solo-ancho"> el trozo</span>
        </button>
        <span className="vp-notas-pasos">
          <button type="button" onClick={atras} disabled={ocupado || p.deshacer <= 0} aria-label="Deshacer (Ctrl + Z)" title="Deshacer (Ctrl + Z)">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
            </svg>
          </button>
          <button type="button" onClick={adelante} disabled={ocupado || p.rehacer <= 0} aria-label="Rehacer (Ctrl + Y)" title="Rehacer (Ctrl + Y)">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m15 14 5-5-5-5" />
              <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
            </svg>
          </button>
        </span>
        <button type="button" className="vp-notas-cerrar" onClick={onCerrar} aria-label="Cerrar el editor de abajo">
          ✕
        </button>
      </header>
      <p className={`vp-notas-ayuda${aviso ? " aviso" : ""}`} aria-live="polite">
        {ayuda}
      </p>
      <div
        ref={caja}
        className={`vp-corte-caja${herr === "cortar" ? " con-tijera" : ""}${gesto?.tipo === "pan" && gesto.movido ? " moviendo" : ""}`}
        onPointerDown={alBajar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alCancelar}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !gestoRef.current) setGuia(null);
        }}
        role="application"
        aria-label={`${p.titulo} en grande: toca un trozo para elegirlo`}
      >
        <div className="vp-corte-lienzo" style={{ width: ancho }}>
          <canvas ref={lienzo} className="vp-corte-onda" style={{ width: tam.ancho, height: tam.alto }} aria-hidden="true" />
          <LineaCorte posicion={posicion} pxs={pxs} seguir={seguirLinea} />
        </div>
      </div>
    </section>
  );
}
