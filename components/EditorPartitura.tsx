"use client";

// La partitura de una pista o de una toma, en el editor de abajo de la vista de pistas (pestaña
// «Partitura»): Galileo la escucha (lib/pistas/partitura), coloca cada nota en los compases de la canción y
// la escribe en un pentagrama (components/Pentagrama), con la tablatura debajo si es guitarra o bajo; el piano,
// en dos, uno para cada mano. También se puede ver como notas a su altura («Notas»), como en el afinador.
//
// Se corrige a mano: tocando una nota se elige y se sube, se baja, se le cambia la figura, se mueve o se
// borra; con el lápiz se añaden. En un acorde (guitarra y piano), la altura y borrar son de la nota elegida; la
// figura y moverla de sitio, del acorde entero. El botón del 3 pasa un tiempo a tresillo, o lo devuelve. ↶ ↷ dentro, y cada cambio se guarda solo en este aparato (lo guarda la
// canción). En guitarra y bajo se elige con qué afinación y cejilla se toca (lib/pistas/cuerdas): de ellas salen los
// números de la tablatura; «Otra cuerda» pasa la nota a otra cuerda y otro traste. «Tablatura» la enseña sola, para quien
// no lee pentagrama: los números, más grandes, y el ritmo debajo. «PDF» la reparte en hojas A4 (lib/pistas/partituraPdf) para guardarla, imprimirla o mandarla al
// equipo, con las demás partituras. Solo cambia lo escrito: el sonido de la pista no se toca. «Oír lo escrito» lo toca con el piano
// de cola (una versión ligera, lib/piano/cola) desde la línea, para comparar con lo que suena.
//
// Para corregirla de oído, al tocar una nota (o moverla) suenan su trozo de la grabación y lo escrito, o lo que se
// elija en «Al tocar»; pulsada, se repite (lib/pistas/oirPartitura).

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePosicion, type Posicion } from "@/lib/pistas/posicion";
import { usePasoAtras } from "@/lib/atras";
import { nombreNota, octava, type Notacion } from "@/lib/notas";
import { nombreTonalidad, type Tonalidad } from "@/lib/pistas/afinarVoz";
import {
  compasDe,
  DIVISIONES,
  figura,
  inicioCompas,
  partesCompas,
  qDeSegundo,
  REGISTROS,
  segundoDeQ,
  type InstrumentoPartitura,
  type NotaEscrita,
  type Partitura,
} from "@/lib/pistas/partitura";
import { acordeDe, conTodas, enOtraCuerda, finDe, maquetar, nombreDe, ordenar, trastes as ponerTrastes, xDeQ } from "@/lib/pistas/pentagrama";
import { afinacionDe, afinacionesPara, CEJILLA_MAX, mastilDe, textoCuerdas, tieneCuerdas, type ConCuerdas, type Cuerdas } from "@/lib/pistas/cuerdas";
import { cambiarTresillo, SEMI, TERCIO, tiempoDe, vaEnTres } from "@/lib/pistas/rejilla";
import { anchoCabecera, medirPentagrama } from "@/lib/pistas/dibujoPartitura";
import Pentagrama, { CabeceraPentagrama, Figura, SignoTresillo } from "./Pentagrama";
import { PianoCola } from "@/lib/piano/cola";
import { BateriaSintetica, nombreGolpe, otraPieza } from "@/lib/pistas/bateria";
import { usePulsar } from "@/components/usePulsar";
import { OirPartitura, type LectorTrozos, type QueSuena } from "@/lib/pistas/oirPartitura";
import { BucleCompas, VELOCIDADES, type QueBucle } from "@/lib/pistas/bucleCompas";
import { leerPreferencias } from "@/lib/preferencias";
import { guardarArchivo } from "@/lib/pistas/exportar";
import { hacerPdf, nombrePdf } from "@/lib/pistas/partituraPdf";
import { seguirAltavoz } from "@/lib/salidaAudio";

/** Alto de cada semitono en «Notas» (px) */
const FILA = 13;
/** Ancho del teclado de la izquierda en «Notas» */
const TECLAS = 46;
/** Alto de la regla de compases */
const REGLA = 22;
/** Lo que mide el espacio entre líneas sin acercar (px) */
const ESPACIO = 9;
/** Y en la tablatura sola, que ocupa menos alto */
const ESPACIO_SOLA = 11;
/** Lo más pequeño que se pone solo para que quepan las dos manos del piano, o la tablatura */
const ESPACIO_MIN = 6;
const INSTRUMENTOS: InstrumentoPartitura[] = ["voz", "bajo", "guitarra", "piano"];
/** Las figuras y lo que duran (semicorcheas) */
const FIGURAS = [
  { v: 16, nombre: "Redonda" },
  { v: 8, nombre: "Blanca" },
  { v: 4, nombre: "Negra" },
  { v: 2, nombre: "Corchea" },
  { v: 1, nombre: "Semicorchea" },
];
const BAJANDO_PIANO = "Preparando el piano (solo la primera vez)…";
const SIN_PIANO = "No se ha podido bajar el piano: comprueba la conexión y toca otra vez la nota.";
const TRAS_AFINAR = "La tablatura ya va con esa afinación. Tus notas siguen igual: «Volver a escuchar» busca también las que solo caben en ella.";
const CLAVE_VISTA = "galileo:partitura-vista";
/** Lo que suena al tocar una nota */
const CLAVE_AL_TOCAR = "galileo:partitura-al-tocar";
const AL_TOCAR: { que: QueSuena; nombre: string }[] = [
  { que: "las-dos", nombre: "Grabación y escrito" },
  { que: "grabacion", nombre: "La grabación" },
  { que: "escrito", nombre: "Lo escrito" },
  { que: "nada", nombre: "Sin sonido" },
];
/** Lo que suena al repetir un compás */
const EN_BUCLE: { que: QueBucle; nombre: string }[] = [
  { que: "las-dos", nombre: "Las dos" },
  { que: "grabacion", nombre: "Grabación" },
  { que: "escrito", nombre: "Lo escrito" },
];
type Vista = "pentagrama" | "tablatura" | "notas";
/** Lo que lleva el PDF de una guitarra o un bajo */
const EN_PDF = [
  { que: "las-dos", nombre: "Pentagrama y tablatura" },
  { que: "pentagrama", nombre: "Pentagrama" },
  { que: "tablatura", nombre: "Tablatura" },
] as const;

/** Las teclas que son de la partitura mientras está abierta (la vista de pistas no las coge) */
export function esTeclaDePartitura(e: KeyboardEvent): boolean {
  if (e.altKey) return false;
  if (e.ctrlKey || e.metaKey) return ["z", "y"].includes(e.key.toLowerCase());
  return /^(Arrow(Up|Down|Left|Right)|Delete|Backspace|Escape|[1-5tTcC]|\.)$/.test(e.key);
}

interface Estado {
  notas: NotaEscrita[];
  tonalidad: Tonalidad;
}

/** En una canción de equipo: mandarle la partitura en PDF */
export interface PartituraAlEquipo {
  /** Si ya mandé una que se llama así (la nueva la sustituye) */
  yaMandada: (nombre: string) => boolean;
  mandar: (pdf: File) => Promise<void>;
}

interface Props {
  /** Las pestañas del editor de abajo (las pone la vista de pistas) */
  pestanas?: ReactNode;
  /** La canción (el título del PDF) */
  cancion: string;
  /** Falta si la canción no es de un equipo (o el equipo está terminado) */
  equipo?: PartituraAlEquipo;
  nombre: string;
  color: string;
  /** El instrumento que parece (null: la batería, que no tiene notas) */
  instrumento: InstrumentoPartitura | null;
  notacion: Notacion;
  posicion: Posicion;
  /** Es de una toma tocada en el piano de Galileo: sale de sus notas, no de escucharla */
  tocada?: boolean;
  /** La guardada, si está corregida; si no (o con `deNuevo`), la que se oye */
  cargar: (instrumento: InstrumentoPartitura, progreso: (p: number, texto?: string) => void, deNuevo?: boolean, aire?: number[]) => Promise<Partitura | string>;
  /** Guarda la corregida (false: no cabe en el aparato) */
  guardar: (p: Partitura) => boolean;
  /** La afinación y la cejilla de esta pista o toma */
  leerCuerdas: (i: ConCuerdas) => Cuerdas;
  guardarCuerdas: (i: ConCuerdas, c: Cuerdas) => void;
  /** Su grabación, para oírla a trozos */
  abrirSonido: () => Promise<LectorTrozos>;
  /** Suena la canción (entonces las notas no suenan al tocarlas) */
  tocando: boolean;
  /** Tocar o parar la canción */
  onAlternar: () => void;
  onIr: (s: number) => void;
  onCerrar: () => void;
}

const esNegra = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const leerVista = (): Vista => {
  try {
    const v = localStorage.getItem(CLAVE_VISTA);
    return v === "notas" || v === "tablatura" ? v : "pentagrama";
  } catch {
    return "pentagrama";
  }
};

const leerAlTocar = (): QueSuena => {
  try {
    const v = localStorage.getItem(CLAVE_AL_TOCAR);
    return AL_TOCAR.find((x) => x.que === v)?.que ?? "las-dos";
  } catch {
    return "las-dos";
  }
};

export default function EditorPartitura({ pestanas, cancion, equipo, nombre, color, instrumento, tocada, notacion, posicion, cargar, guardar, leerCuerdas, guardarCuerdas, abrirSonido, tocando, onAlternar, onIr, onCerrar }: Props) {
  const [instr, setInstr] = useState<InstrumentoPartitura>(instrumento ?? "voz");
  // (la batería, solo para las pistas de batería: las demás no se leen como golpes)
  const instrumentos: InstrumentoPartitura[] = instrumento === "bateria" ? [...INSTRUMENTOS, "bateria"] : INSTRUMENTOS;
  const esBateria = instr === "bateria";
  const [resultado, setResultado] = useState<{ instr: InstrumentoPartitura; valor: Partitura | string } | null>(null);
  const [progreso, setProgreso] = useState(0);
  /** Qué está haciendo mientras escucha (en la gráfica: despertándola, subiendo, leyendo) */
  const [textoProgreso, setTextoProgreso] = useState<string | null>(null);
  /** La afinación y la cejilla de cada uno, y las afinaciones que se pueden elegir */
  const [cuerdasDe, setCuerdasDe] = useState<Record<ConCuerdas, Cuerdas>>(() => ({ guitarra: leerCuerdas("guitarra"), bajo: leerCuerdas("bajo") }));
  const [afinaciones] = useState(() => ({ guitarra: afinacionesPara("guitarra"), bajo: afinacionesPara("bajo") }));
  /** Las cuerdas al aire con que se escucha la guitarra: lo más grave que puede sonar y lo que cabe en una mano dependen de ellas */
  const [aireGuitarra, setAireGuitarra] = useState(() => mastilDe("guitarra", cuerdasDe.guitarra).aire);
  const [vista, setVista] = useState<Vista>(leerVista);
  const [zoom, setZoom] = useState(1);
  const [sel, setSel] = useState<number | null>(null);
  const [lapiz, setLapiz] = useState(false);
  /** La figura del lápiz (y la que se marca sin nota elegida) */
  const [fig, setFig] = useState({ v: 4, puntillo: false });
  const [oyendo, setOyendo] = useState<"no" | "cargando" | "si">("no");
  const [aviso, setAviso] = useState<string | null>(null);
  const [alTocar, setAlTocar] = useState<QueSuena>(leerAlTocar);
  const [escuchando, setEscuchando] = useState(false);
  /** El compás que se repite (null: ninguno), a qué velocidad y qué se oye de él */
  const [bucle, setBucle] = useState<number | null>(null);
  const [vel, setVel] = useState<number>(1);
  const [queBucle, setQueBucle] = useState<QueBucle>("las-dos");
  /** Lo cambiado a mano sobre la partitura `de`, con sus pasos atrás y adelante */
  const [cambios, setCambios] = useState<{ de: Partitura; ahora: Estado; atras: Estado[]; adelante: Estado[] } | null>(null);
  /** El PDF: si están abiertos sus botones, qué lleva (en guitarra y bajo) y cómo va (lo que se ha hecho con él) */
  const [pdf, setPdf] = useState<{ abierto: boolean; que: (typeof EN_PDF)[number]["que"]; mandando: boolean; hecho: string | null }>({ abierto: false, que: "las-dos", mandando: false, hecho: null });
  /** Arrastrando una nota: su altura de ahora (aún sin apuntar) */
  const [arrastre, setArrastre] = useState<{ i: number; midi: number } | null>(null);
  /** Lo que se ve de ancho (px), para dibujar solo esos compases */
  const [ventana, setVentana] = useState({ desde: 0, hasta: 2400 });
  /** Lo que se ve de alto (px; 0: aún sin medir) */
  const [altoVisto, setAltoVisto] = useState(0);
  const cabezalPiano = useRef<HTMLDivElement>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const cargarAhora = useRef(cargar);
  useEffect(() => {
    cargarAhora.current = cargar;
  });
  usePasoAtras(true, 8, onCerrar);

  // Traer la partitura del instrumento elegido (la corregida, si la hay, o escuchándola)
  useEffect(() => {
    let vivo = true;
    void cargarAhora
      .current(
        instr,
        (p, texto) => {
          if (!vivo) return;
          setProgreso(p);
          setTextoProgreso(texto ?? null);
        },
        false,
        instr === "guitarra" ? aireGuitarra : undefined,
      )
      .then((valor) => {
        if (!vivo) return;
        setResultado({ instr, valor });
        setEscuchando(false);
        setSel(null);
      });
    return () => {
      vivo = false;
    };
  }, [instr, aireGuitarra]);

  const listo = resultado?.instr === instr ? resultado.valor : null;
  const base = listo && typeof listo !== "string" ? listo : null;
  const error = typeof listo === "string" ? listo : null;
  const ed = cambios && cambios.de === base ? cambios : null;
  const estado: Estado = ed?.ahora ?? { notas: base?.notas ?? [], tonalidad: base?.tonalidad ?? { tonica: 0, modo: "mayor" } };
  const p: Partitura | null = base ? { ...base, ...estado } : null;
  const t = estado.tonalidad;
  const notas = arrastre ? estado.notas.map((n, i) => (i === arrastre.i ? { ...n, midi: arrastre.midi } : n)) : estado.notas;
  const corregida = !!ed?.atras.length || (!!base?.corregida && !ed);
  // (al echar a sonar la canción, o si se vuelve a escuchar la pista, el compás deja de repetirse)
  const [tocaba, setTocaba] = useState(tocando);
  if (tocaba !== tocando) {
    setTocaba(tocando);
    if (tocando) setBucle(null);
  }
  if (bucle !== null && (escuchando || !base)) setBucle(null);

  // ---- Las cuerdas (guitarra y bajo) ----
  const conCuerdas = tieneCuerdas(instr) ? instr : null;
  const mastil = conCuerdas ? mastilDe(conCuerdas, cuerdasDe[conCuerdas]) : null;
  /** Se ve la tablatura sola, sin pentagrama */
  const solaTab = vista === "tablatura" && !!mastil;
  const cambiarCuerdas = (cambio: Partial<Cuerdas>) => {
    if (!conCuerdas) return;
    const c = { ...cuerdasDe[conCuerdas], ...cambio };
    guardarCuerdas(conCuerdas, c);
    setCuerdasDe((x) => ({ ...x, [conCuerdas]: c }));
    setPdf((x) => ({ ...x, hecho: null }));
    if (conCuerdas !== "guitarra") return;
    // (la guitarra, además, se escribe otra vez: con otras cuerdas caben otras notas. Las corregidas a mano no se tocan)
    if (corregida) setAviso(TRAS_AFINAR);
    else {
      setEscuchando(true);
      setProgreso(0);
      setTextoProgreso("Escribiéndola con esas cuerdas…");
      setAireGuitarra(mastilDe("guitarra", c).aire);
    }
  };

  // ---- Cambiar la partitura ----
  const ponerEstado = (nuevo: Estado, atras: Estado[], adelante: Estado[]) => {
    if (!base) return;
    setCambios({ de: base, ahora: nuevo, atras, adelante });
    setAviso(guardar({ ...base, ...nuevo }) ? null : "No cabe en la memoria de este navegador: si cierras, se pierden los cambios.");
  };
  const hacer = (nuevo: Partial<Estado>) => ponerEstado({ ...estado, ...nuevo }, [...(ed?.atras ?? []), estado].slice(-100), []);
  const deshacer = () => {
    const antes = ed?.atras.at(-1);
    if (!ed || !antes) return;
    ponerEstado(antes, ed.atras.slice(0, -1), [...ed.adelante, ed.ahora]);
    setSel((s) => (s !== null && s < antes.notas.length ? s : null));
  };
  const rehacer = () => {
    const despues = ed?.adelante.at(-1);
    if (!ed || !despues) return;
    ponerEstado(despues, [...ed.atras, ed.ahora], ed.adelante.slice(0, -1));
    setSel((s) => (s !== null && s < despues.notas.length ? s : null));
  };
  const conAcordes = REGISTROS[instr].acordes;
  /** Las que suenan con esa (solo ella, si el instrumento toca una cada vez) */
  const suAcorde = (i: number) => (conAcordes && estado.notas[i] ? acordeDe(estado.notas, i) : [i]);
  /** Cambia una nota (la elegida manda sobre las de al lado si se pisan; si cambia de sitio o de figura, va con su acorde) */
  const cambiarNota = (i: number, cambio: Partial<NotaEscrita>) => {
    const n = estado.notas[i];
    if (!n) return;
    const nueva = { ...n, ...cambio };
    if (nueva.midi < 21 || nueva.midi > 108 || nueva.d < 1 || (nueva.midi === n.midi && nueva.q === n.q && nueva.d === n.d)) return;
    const suyas = suAcorde(i);
    // (donde ya hay otra nota del acorde no cabe: se comería una)
    if (nueva.midi !== n.midi && suyas.some((k) => k !== i && estado.notas[k].midi === nueva.midi)) return;
    const r = ordenar(
      estado.notas.map((x, k) => (k === i ? nueva : x)),
      i,
      suyas,
    );
    hacer({ notas: r.notas });
    setSel(r.pref);
    // (otra altura u otro sitio: que se oiga cómo queda)
    if (nueva.midi !== n.midi || nueva.q !== n.q) oirNota(nueva);
  };
  const subir = (semitonos: number) => {
    const n = sel !== null ? estado.notas[sel] : null;
    if (sel === null || !n) return;
    // (las teclas de las que suenan con ella, también las de la otra mano, se saltan)
    const cogidas = new Set(conAcordes ? estado.notas.flatMap((x, k) => (k !== sel && x.q === n.q ? [x.midi] : [])) : []);
    // (en la batería, a la pieza de encima o de debajo)
    if (esBateria) return cambiarNota(sel, { midi: otraPieza(n.midi, semitonos > 0 ? 1 : -1, cogidas) });
    let midi = n.midi + semitonos;
    while (cogidas.has(midi)) midi += semitonos;
    // (en la tablatura sola, traste a traste por la misma cuerda mientras quepa; si no, por donde mejor le venga)
    const traste = mastil && dedo && midi - mastil.aire[dedo.cuerda];
    const cuerda = solaTab && mastil && dedo && Math.abs(semitonos) === 1 ? { cuerda: traste !== null && traste >= 0 && traste <= mastil.trastes ? dedo.cuerda : undefined } : {};
    cambiarNota(sel, { midi, ...cuerda });
  };
  /** Si el tiempo en que cae ese sitio va en tresillo (en el piano, cada mano por su lado) */
  const enTresEn = (q: number, izq?: boolean) => vaEnTres(estado.notas, tiempoDe(q), !!izq);
  /** Lo que dura una figura puesta en ese sitio (partes): en un tresillo, la corchea es un tercio de tiempo, y la negra, dos */
  const duraEn = (v: number, puntillo: boolean, q: number, izq?: boolean) => {
    const normal = Math.round(v * SEMI * (puntillo ? 1.5 : 1));
    if (!enTresEn(q, izq)) return normal;
    if (v <= 2) return TERCIO;
    if (v === 4) return puntillo ? DIVISIONES : 2 * TERCIO;
    return normal - (q - tiempoDe(q) * DIVISIONES);
  };
  /** Una semicorchea antes o después (en un tresillo, un tercio de tiempo) */
  const mover = (lado: 1 | -1) => {
    const n = sel !== null ? estado.notas[sel] : null;
    if (sel === null || !n) return;
    cambiarNota(sel, { q: n.q + lado * (enTresEn(lado > 0 ? n.q : n.q - 1, n.izq) ? TERCIO : SEMI) });
  };
  const borrar = () => {
    if (sel === null) return;
    const quedan = estado.notas.filter((_, i) => i !== sel);
    hacer({ notas: quedan });
    // (si era de un acorde, se queda en él: la de encima o, si era la más aguda, la de debajo)
    const era = estado.notas[sel];
    const suya = (n?: NotaEscrita) => !!n && n.q === era.q && !n.izq === !era.izq;
    const otra = !suya(quedan[sel]) && suya(quedan[sel - 1]) ? sel - 1 : sel;
    setSel(quedan.length ? Math.min(otra, quedan.length - 1) : null);
  };
  const { dosManos } = REGISTROS[instr];
  /** Pone una nota entre otras. Encima de otra de su mano (guitarra y piano), se suma a su acorde */
  const meter = (notas: NotaEscrita[], nueva: NotaEscrita) => {
    const con = conAcordes ? notas.findIndex((n) => n.q === nueva.q && !n.izq === !nueva.izq) : -1;
    const r = ordenar([...notas, con >= 0 ? { ...nueva, d: notas[con].d } : nueva], notas.length, con >= 0 ? acordeDe(notas, con) : []);
    hacer({ notas: r.notas });
    setSel(r.pref);
  };
  const anadir = (q: number, midi: number, izq: boolean, cuerda?: number) => {
    // (esa tecla ya está tocada, con una mano o con la otra; o, en la tablatura sola, esa cuerda)
    const ya = cuerda !== undefined ? estado.notas.findIndex((n, i) => n.q === q && trastes?.[i]?.cuerda === cuerda) : conAcordes ? estado.notas.findIndex((n) => n.q === q && n.midi === midi) : -1;
    if (ya >= 0) {
      setSel(ya);
      oirNota(estado.notas[ya]);
      return;
    }
    const nueva = { midi, q, d: duraEn(fig.v, fig.puntillo, q, izq), ...(izq ? { izq } : {}), ...(cuerda !== undefined ? { cuerda } : {}) };
    meter(estado.notas, nueva);
    oirNota(nueva);
  };
  /**
   * En la tablatura sola, el traste en que entra una nota puesta en esa cuerda: donde tiene la mano el acorde al que se
   * suma o, si va suelta, el último de esa cuerda en el compás de al lado (si no lo hay, al aire). Luego se cambia con ▲ ▼
   */
  const enCuerda = (q: number, cuerda: number) => {
    const puestas = estado.notas.flatMap((n, i) => (trastes?.[i] ? [{ lejos: Math.abs(n.q - q), ...trastes[i] }] : []));
    const juntas = puestas.filter((x) => x.lejos === 0 && x.traste > 0).map((x) => x.traste);
    const cerca = puestas.filter((x) => x.cuerda === cuerda && x.lejos <= partes).sort((a, b) => a.lejos - b.lejos)[0];
    const traste = juntas.length ? Math.min(...juntas) : (cerca?.traste ?? 0);
    return { traste, midi: (mastil?.aire[cuerda] ?? 0) + traste };
  };
  /** En el piano, pasa la nota elegida a la otra mano (al otro pentagrama) */
  const cambiarMano = () => {
    if (sel === null || !estado.notas[sel]) return;
    const { midi, q, d, izq } = estado.notas[sel];
    meter(
      estado.notas.filter((_, i) => i !== sel),
      { midi, q, d, ...(izq ? {} : { izq: true }) },
    );
  };
  const elegida = sel !== null ? (estado.notas[sel] ?? null) : null;
  // (la figura de la nota elegida; las largas raras, la más cercana por debajo)
  const figSel = elegida ? (elegida.d === TERCIO ? 2 : elegida.d === 2 * TERCIO ? 4 : (FIGURAS.find((f) => f.v * SEMI <= elegida.d) ?? FIGURAS[4]).v) : fig.v;
  const puntilloSel = elegida ? elegida.d === figSel * SEMI * 1.5 : fig.puntillo;
  /** Si la nota elegida va en un tresillo, y cómo quedaría todo cambiándolo (null: hay cuatro notas en su tiempo) */
  const enTres = !!elegida && enTresEn(elegida.q, elegida.izq);
  const conOtraRejilla = elegida ? cambiarTresillo(estado.notas, tiempoDe(elegida.q), !!elegida.izq, !enTres) : null;
  const cambiarTres = () => {
    if (sel === null || !conOtraRejilla) return;
    const r = ordenar(conOtraRejilla, sel, suAcorde(sel));
    hacer({ notas: r.notas });
    setSel(r.pref);
  };
  const unPaso = enTres ? "un tercio de tiempo" : "una semicorchea";
  const ponerFigura = (v: number) => {
    setFig({ v, puntillo: false });
    if (elegida && sel !== null) cambiarNota(sel, { d: duraEn(v, false, elegida.q, elegida.izq) });
  };
  const ponerPuntillo = () => {
    if (figSel === 1 || figSel === 16) return;
    const puntillo = !puntilloSel;
    setFig({ v: figSel, puntillo });
    if (elegida && sel !== null) cambiarNota(sel, { d: duraEn(figSel, puntillo, elegida.q, elegida.izq) });
  };
  const deNuevo = async () => {
    if (!base) return;
    setEscuchando(true);
    setProgreso(0);
    setTextoProgreso(null);
    const r = await cargarAhora.current(
      instr,
      (x, texto) => {
        setProgreso(x);
        setTextoProgreso(texto ?? null);
      },
      true,
      instr === "guitarra" ? mastil?.aire : undefined,
    );
    setEscuchando(false);
    if (typeof r === "string") {
      setAviso(r);
      return;
    }
    hacer({ notas: r.notas, tonalidad: r.tonalidad });
    setSel(null);
  };

  // ---- El PDF ----
  const deInstrumento = REGISTROS[instr].nombre;
  /** Qué parte es, en el título: «Bajo», «Voz (Toma 3)» */
  const parte = nombre.toLowerCase().includes(deInstrumento.toLowerCase()) ? nombre : `${deInstrumento} (${nombre})`;
  const archivoPdf = nombrePdf(cancion, parte);
  const hoja = pdf.abierto && p && estado.notas.length ? hacerPdf({ titulo: cancion, parte, partitura: p, tablatura: pdf.que !== "pentagrama", sola: pdf.que === "tablatura", ...(conCuerdas && mastil ? { cuerdas: { ...mastil, texto: textoCuerdas(conCuerdas, cuerdasDe[conCuerdas], notacion) } } : {}) }) : null;
  const movil = typeof navigator !== "undefined" && /iPhone|iPad|Android/i.test(navigator.userAgent);
  const guardarPdf = async () => {
    if (!hoja) return;
    const r = await guardarArchivo(new Blob([hoja.bytes], { type: "application/pdf" }), archivoPdf);
    if (r !== "cancelado") setPdf((x) => ({ ...x, hecho: r === "descargado" ? `Guardado en tus descargas: «${archivoPdf}».` : `Listo: «${archivoPdf}».` }));
  };
  const mandarPdf = async () => {
    if (!hoja || !equipo) return;
    setPdf((x) => ({ ...x, mandando: true, hecho: "Mandando la partitura al equipo…" }));
    const hecho = await equipo.mandar(new File([hoja.bytes], archivoPdf, { type: "application/pdf" })).then(
      () => "Mandada: tu equipo la tiene en «Partituras», en la hoja del equipo.",
      (e: Error) => e.message || "No se ha podido mandar. Comprueba la conexión.",
    );
    setPdf((x) => ({ ...x, mandando: false, hecho }));
  };

  // ---- Lo que se pinta ----
  const cPrimero = p && notas.length ? compasDe(p, notas[0].q) : 1;
  const cUltimo = p && notas.length ? compasDe(p, finDe(notas) - 1) : 1;
  const compases = cUltimo - cPrimero + 1;
  const partes = p ? partesCompas(p) : 4 * DIVISIONES;
  // (el pentagrama)
  const m = p ? maquetar(notas, p.compas, p.uno, instr, t, solaTab) : null;
  // (en el piano, del tamaño en que se ven las dos manos, y en guitarra y bajo, el pentagrama y la tablatura; según la de partida, para que no cambie al arrastrar una nota)
  const altoEntero = (dosManos || mastil) && base?.notas.length ? medirPentagrama(maquetar(base.notas, base.compas, base.uno, instr, base.tonalidad, solaTab).compases, mastil?.aire.length ?? 0, dosManos, solaTab).alto : 0;
  const espMax = solaTab ? ESPACIO_SOLA : ESPACIO;
  const esp = zoom * (altoEntero && altoVisto ? Math.max(ESPACIO_MIN, Math.min(espMax, (altoVisto - REGLA) / altoEntero)) : espMax);
  const medidas = m ? medirPentagrama(m.compases, mastil?.aire.length ?? 0, dosManos, solaTab) : null;
  const trastes = mastil ? ponerTrastes(notas, mastil.aire, mastil.trastes) : null;
  /** Dónde se toca la elegida, y todo con ella en la cuerda siguiente (null: no hay otra) */
  const dedo = sel !== null ? (trastes?.[sel] ?? null) : null;
  const conOtraCuerda = mastil && dedo && sel !== null && !arrastre ? enOtraCuerda(estado.notas, sel, dedo.cuerda, mastil.aire, mastil.trastes) : null;
  const cambiarCuerda = () => {
    if (conOtraCuerda) hacer({ notas: conOtraCuerda });
  };
  const sinSitio = trastes ? trastes.filter((x) => !x).length : 0;
  const cabecera = anchoCabecera(instr, t, true, solaTab) * esp;
  // (las notas a su altura)
  const semi = 12 * zoom;
  const pxParte = semi / SEMI;
  const min = notas.length ? Math.min(...notas.map((n) => n.midi)) : 60;
  const max = notas.length ? Math.max(...notas.map((n) => n.midi)) : 72;
  const alto = Math.max(max + 2, min + 13);
  const filas = Array.from({ length: alto - (min - 2) + 1 }, (_, k) => alto - k);
  const qIni = p ? inicioCompas(p, cPrimero) : 0;
  // (la batería, siempre en el pentagrama: en «Notas» cada fila sería una nota, no una pieza)
  const penta = vista !== "notas" || esBateria;
  const izq = penta ? cabecera : TECLAS;
  const ancho = penta ? (m?.ancho ?? 0) * esp : compases * partes * pxParte;
  const altoLienzo = penta ? (medidas?.alto ?? 0) * esp : filas.length * FILA;
  /** Dónde cae una parte de la canción, contando lo de la izquierda (px) */
  const xDe = (q: number) => izq + (penta && m ? xDeQ(m, q) * esp : (q - qIni) * pxParte);
  const inicios = penta && m ? m.compases.map((c) => ({ c: c.c, x: c.x * esp })) : Array.from({ length: compases }, (_, k) => ({ c: cPrimero + k, x: k * partes * pxParte }));

  // ---- Oír lo escrito con el piano ----
  const sonando = useRef<{ ctx: AudioContext; piano: PianoCola | BateriaSintetica; timer: ReturnType<typeof setInterval> | null; raf: number } | null>(null);
  /** Dónde va la línea del piano (px): con lo último que se ha pintado, aunque se corrija o se acerque mientras suena */
  const xPiano = useRef<(q: number) => number>(() => 0);
  useEffect(() => {
    xPiano.current = xDe;
  });
  const parar = () => {
    const s = sonando.current;
    if (!s) return;
    if (s.timer) clearInterval(s.timer);
    cancelAnimationFrame(s.raf);
    s.piano.parar();
    void s.ctx.close().catch(() => undefined);
    sonando.current = null;
    if (cabezalPiano.current) cabezalPiano.current.style.display = "none";
    setOyendo("no");
  };
  useEffect(() => () => parar(), []);
  const oir = async () => {
    if (sonando.current) {
      parar();
      return;
    }
    oido.current?.soltar(true);
    setBucle(null);
    if (!p || !p.notas.length) return;
    const ctx = seguirAltavoz(new AudioContext());
    // (con el piano elegido en la Mesa, sin sus efectos; la batería, con una sencilla hecha aquí)
    const piano = esBateria ? new BateriaSintetica(ctx) : new PianoCola(ctx, { ligero: true });
    piano.salida.connect(ctx.destination);
    const s = { ctx, piano, timer: null as ReturnType<typeof setInterval> | null, raf: 0 };
    sonando.current = s;
    setOyendo("cargando");
    await piano.cargar();
    if (sonando.current !== s) return;
    setOyendo("si");
    // Desde la línea (o desde el principio, si la línea ya pasó de la última nota)
    const qFin = finDe(p.notas);
    let q0 = qDeSegundo(p, posicion.leer());
    if (q0 >= qFin) q0 = p.notas[0].q;
    const sIni = segundoDeQ(p, q0);
    const lista = p.notas.filter((n) => n.q + 0.01 >= q0);
    const t0 = ctx.currentTime + 0.15;
    const fin = t0 + segundoDeQ(p, qFin) - sIni;
    let i = 0;
    const programar = () => {
      const hasta = ctx.currentTime + 0.4;
      while (i < lista.length) {
        const n = lista[i];
        const a = t0 + segundoDeQ(p, n.q) - sIni;
        if (a > hasta) break;
        piano.tocarNota(n.midi, 84, a, t0 + segundoDeQ(p, n.q + n.d) - sIni - 0.02);
        i++;
      }
      if (ctx.currentTime > fin + 1.2) parar();
    };
    programar();
    s.timer = setInterval(programar, 100);
    // La línea del piano, a su ritmo
    const seguir = () => {
      if (sonando.current !== s) return;
      const el = cabezalPiano.current;
      if (el) {
        el.style.display = "block";
        el.style.transform = `translateX(${xPiano.current(qDeSegundo(p, sIni + Math.max(0, ctx.currentTime - t0)))}px)`;
      }
      s.raf = requestAnimationFrame(seguir);
    };
    s.raf = requestAnimationFrame(seguir);
  };

  // ---- Oír cada nota al tocarla o cambiarla (lib/pistas/oirPartitura) ----
  const oido = useRef<OirPartitura | null>(null);
  useEffect(
    () => () => {
      oido.current?.cerrar();
      oido.current = null;
    },
    [esBateria],
  );
  /** Suena una nota: la grabación en su sitio y lo escrito. `repetir`: mientras siga pulsada */
  const oirNota = (n: NotaEscrita | undefined, repetir = false) => {
    // (con la canción, «Oír lo escrito» o un compás sonando, no: se taparían)
    if (!p || !n || alTocar === "nada" || tocando || sonando.current || bucle !== null) return;
    const o = (oido.current ??= new OirPartitura(
      () => abrirSonido(),
      esBateria,
      12 * Math.log2(leerPreferencias().la4 / 440),
      (como) => setAviso(como === "bajando" ? BAJANDO_PIANO : como === "falla" ? SIN_PIANO : null),
    ));
    const [ini, fin] = [segundoDeQ(p, n.q), segundoDeQ(p, n.q + n.d)];
    if (!repetir && o.suena(ini, fin)) o.cambiar(n.midi);
    else o.tocar({ ini, fin, midi: n.midi }, alTocar, repetir);
  };
  const cambiarAlTocar = (que: QueSuena) => {
    setAlTocar(que);
    oido.current?.soltar(true);
    try {
      localStorage.setItem(CLAVE_AL_TOCAR, que);
    } catch {
      /* sin almacenamiento */
    }
  };

  const ir = (q: number) => {
    if (p) onIr(segundoDeQ(p, q));
  };
  const elegir = (i: number) => {
    setSel(i);
    setAviso((a) => (a === TRAS_AFINAR ? null : a));
    const n = estado.notas[i];
    if (!n) return;
    ir(n.q);
    // (repitiendo un compás, pasa al suyo)
    if (p && bucle !== null) setBucle(compasDe(p, n.q));
  };

  // ---- Repetir un compás, con la grabación y lo escrito a la vez (lib/pistas/bucleCompas) ----
  const motorBucle = useRef<BucleCompas | null>(null);
  useEffect(
    () => () => {
      motorBucle.current?.cerrar();
      motorBucle.current = null;
    },
    [esBateria],
  );
  const cBucle = bucle !== null && p && notas.length ? Math.max(cPrimero, Math.min(cUltimo, bucle)) : null;
  /** Va a ese compás (o al que haya más cerca con notas) y lo repite */
  const repetirCompas = (c: number) => {
    if (!p) return;
    const cual = Math.max(cPrimero, Math.min(cUltimo, c));
    setBucle(cual);
    ir(inicioCompas(p, cual));
    if (elegida && compasDe(p, elegida.q) !== cual) setSel(null);
  };
  const alternarBucle = () => {
    if (bucle !== null) return setBucle(null);
    if (!p || !notas.length) return;
    parar();
    oido.current?.soltar(true);
    const m = (motorBucle.current ??= new BucleCompas(
      () => abrirSonido(),
      esBateria,
      12 * Math.log2(leerPreferencias().la4 / 440),
      (como) => setAviso(como === "bajando" ? BAJANDO_PIANO : como === "falla" ? SIN_PIANO : null),
    ));
    m.despertar();
    // El de la nota elegida; si no hay (o la canción iba sonando), el de la línea
    // (se mira antes de parar la canción: con la marca ⚑, al parar la línea vuelve a ella)
    const cual = compasDe(p, elegida && !tocando ? elegida.q : Math.round(qDeSegundo(p, posicion.leer())));
    if (tocando) onAlternar();
    repetirCompas(cual);
  };
  // (en cada cambio: si es el mismo compás, lo corregido entra sin cortar la vuelta)
  useEffect(() => {
    const m = motorBucle.current;
    if (!m) return;
    if (cBucle === null || !p || tocando) return m.parar();
    const [a, b] = [inicioCompas(p, cBucle), inicioCompas(p, cBucle + 1)];
    const suyas = notas.filter((n) => n.q < b && n.q + n.d > a).map((n) => ({ midi: n.midi, ini: segundoDeQ(p, n.q), fin: segundoDeQ(p, n.q + n.d) }));
    m.poner({ ini: segundoDeQ(p, a), fin: segundoDeQ(p, b) }, vel, queBucle, suyas);
  });
  const enBucle = cBucle !== null;
  // La línea que va por el compás
  useEffect(() => {
    const el = cabezalPiano.current;
    if (!enBucle || !base || !el) return;
    let raf = 0;
    const seguir = () => {
      const s = motorBucle.current?.ahora() ?? null;
      el.style.display = s === null ? "none" : "block";
      if (s !== null) el.style.transform = `translateX(${xPiano.current(qDeSegundo(base, s))}px)`;
      raf = requestAnimationFrame(seguir);
    };
    raf = requestAnimationFrame(seguir);
    return () => {
      cancelAnimationFrame(raf);
      el.style.display = "none";
    };
  }, [enBucle, base]);
  /** Dónde se ve el compás que se repite (px) */
  const iBucle = cBucle === null ? -1 : inicios.findIndex((k) => k.c === cBucle);
  const tramoBucle = iBucle < 0 ? null : { x: izq + inicios[iBucle].x, w: (inicios[iBucle + 1]?.x ?? ancho) - inicios[iBucle].x };
  const [xTramo, wTramo] = [tramoBucle?.x ?? null, tramoBucle?.w ?? 0];
  // (al pasar de compás, que se vea entero)
  useEffect(() => {
    const c = cuerpo.current;
    if (!c || xTramo === null) return;
    if (xTramo - c.scrollLeft < izq || xTramo + wTramo - c.scrollLeft > c.clientWidth) c.scrollLeft = Math.max(0, xTramo - izq - 24);
  }, [xTramo, wTramo, izq]);

  const pulsarNota = (i: number) => oirNota(estado.notas[i], true);
  const levantarNota = (no?: boolean) => oido.current?.soltar(no);
  const enNota = usePulsar({ onElegir: elegir, onPulsar: pulsarNota, onLevantar: levantarNota });

  // ---- Las teclas (solo mientras está abierta: ver esTeclaDePartitura) ----
  const teclas = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    teclas.current = (e: KeyboardEvent) => {
      const o = e.target;
      if (e.defaultPrevented || !esTeclaDePartitura(e) || (o instanceof HTMLElement && (o.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(o.tagName)))) return;
      const k = e.key;
      if (e.ctrlKey || e.metaKey) {
        if (k.toLowerCase() === "z" && !e.shiftKey) deshacer();
        else rehacer();
      } else if (k === "Escape") {
        if (lapiz) setLapiz(false);
        else setSel(null);
      } else if (/^[1-5]$/.test(k)) ponerFigura(FIGURAS[Number(k) - 1].v);
      else if (k === ".") ponerPuntillo();
      else if (k === "t" || k === "T") cambiarTres();
      else if (k === "c" || k === "C") cambiarCuerda();
      else if (k === "Delete" || k === "Backspace") borrar();
      else if (k === "ArrowUp") subir(e.shiftKey ? 12 : 1);
      else if (k === "ArrowDown") subir(e.shiftKey ? -12 : -1);
      else {
        const lado = k === "ArrowLeft" ? -1 : 1;
        if (e.shiftKey) mover(lado);
        else if (estado.notas.length) {
          const cual = sel === null ? (lado > 0 ? 0 : estado.notas.length - 1) : Math.max(0, Math.min(estado.notas.length - 1, sel + lado));
          elegir(cual);
          oirNota(estado.notas[cual]);
        }
      }
      e.preventDefault();
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => teclas.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Al tener las notas (o al cambiar de vista), la vista a la altura de la mayoría de ellas
  const centrar = useRef<() => void>(() => undefined);
  useEffect(() => {
    centrar.current = () => {
      const c = cuerpo.current;
      if (!c) return;
      if (penta || !notas.length) {
        c.scrollTop = 0;
        return;
      }
      const alturas = notas.map((n) => n.midi).sort((a, b) => a - b);
      c.scrollTop = Math.max(0, REGLA + (alto - alturas[alturas.length >> 1]) * FILA - c.clientHeight / 2);
    };
  });
  useEffect(() => centrar.current(), [base, penta]);
  useEffect(() => {
    const c = cuerpo.current;
    if (!c) return;
    // (con el sitio de la barra de desplazamiento siempre guardado: si no, al encoger cabe a lo ancho, la barra se va,
    // vuelve a crecer, la barra vuelve… y no para)
    let barra = 0;
    const o = new ResizeObserver(() => {
      barra = Math.max(barra, c.offsetHeight - c.clientHeight);
      setAltoVisto(c.offsetHeight - barra);
    });
    o.observe(c);
    return () => o.disconnect();
  }, []);
  const alDesplazar = () => {
    const c = cuerpo.current;
    if (!c) return;
    // (de 600 en 600: así no se repinta con cada píxel)
    const desde = Math.floor(c.scrollLeft / 600) * 600 - 600;
    const hasta = Math.ceil((c.scrollLeft + c.clientWidth) / 600) * 600 + 600;
    setVentana((v) => (v.desde === desde && v.hasta === hasta ? v : { desde, hasta }));
  };

  const textoNota = (i: number) => {
    const n = notas[i];
    if (!p || !n) return "";
    const c = compasDe(p, n.q);
    const dentro = n.q - inicioCompas(p, c);
    const tiempo = Math.floor(dentro / DIVISIONES) + 1;
    const resto = dentro % DIVISIONES;
    const trozo: Record<number, string> = { 3: "un cuarto", 4: "un tercio", 6: "medio", 8: "dos tercios", 9: "tres cuartos" };
    const donde = resto ? `tiempo ${tiempo} y ${trozo[resto] ?? "algo"}` : `tiempo ${tiempo}`;
    const cuantas = acordeDe(notas, i).length;
    if (esBateria) return `Compás ${c}, ${donde}: ${nombreGolpe(n.midi)}, ${figura(n.d)}${cuantas > 1 ? ` (con ${cuantas} golpes a la vez)` : ""}`;
    return `Compás ${c}, ${donde}: ${nombreDe(n.midi, t, notacion)}, ${figura(n.d)}${dosManos ? `, mano ${n.izq ? "izquierda" : "derecha"}` : ""}${cuantas > 1 ? ` (en un acorde de ${cuantas} notas)` : ""}`;
  };
  const cambiarVista = (v: Vista) => {
    setVista(v);
    if (v === "notas") setLapiz(false);
    try {
      localStorage.setItem(CLAVE_VISTA, v);
    } catch {
      /* sin almacenamiento */
    }
  };

  const ayuda = error
    ? error
    : !p || escuchando
      ? `${textoProgreso ?? "Escuchando la pista nota a nota…"} ${Math.round(progreso * 100)} %`
      : aviso
        ? aviso
        : hoja
          ? (pdf.hecho ?? `«${archivoPdf}», ${hoja.paginas === 1 ? "una hoja" : `${hoja.paginas} hojas`} A4.${equipo?.yaMandada(archivoPdf) ? " Si la mandas al equipo, sustituye a la que ya mandaste." : ""}`)
        : !notas.length
          ? corregida
            ? "Has borrado todas las notas: con ↶ las recuperas, o «Volver a escuchar»."
            : esBateria
              ? "La gráfica no ha encontrado ningún golpe de batería en esta pista."
              : `No se oye ninguna nota clara como ${REGISTROS[instr].nombre.toLowerCase()}: prueba con otro instrumento.`
          : sel !== null && notas[sel]
            ? `${textoNota(sel)}${dedo ? ` · ${dedo.cuerda + 1}.ª cuerda, ${dedo.traste ? `traste ${dedo.traste}` : "al aire"}` : mastil ? " · no cabe en esta afinación" : ""}. ${penta && !solaTab ? "Arrástrala arriba o abajo, o usa los botones." : "Cámbiala con los botones."}`
            : lapiz
              ? solaTab ? "Toca una cuerda donde quieras poner una nota; con ▲ y ▼ le cambias el traste." : `Toca el pentagrama donde quieras poner una nota${conAcordes ? " (encima de otra, se suma a su acorde)" : ""}.`
              : `${Math.round(p.bpm)} por minuto · ${p.compas}/4 · ${notas.length} notas en ${compases} compases. Toca ${solaTab ? "un número" : esBateria ? "un golpe" : "una nota"} para ${alTocar === "nada" ? "" : solaTab || esBateria ? "oírlo y " : "oírla y "}${solaTab || esBateria ? "cambiarlo" : "cambiarla"}.${sinSitio ? ` ${sinSitio === 1 ? "Una no cabe en esta afinación y va" : `${sinSitio} no caben en esta afinación y van`} ${solaTab ? "con un «?»" : "sin número"}.` : ""}${p.lector ? ` ${p.lector}` : ""}${p.porQueAqui ? ` ${p.porQueAqui}` : ""}`;

  return (
    <section
      className={`vp-notas vp-parti${dosManos ? " dos-manos" : ""}`}
      style={{ "--color": color, "--fila": `${FILA}px`, "--semi": `${semi}px`, "--golpe": `${pxParte * DIVISIONES}px`, "--compas": `${pxParte * partes}px` } as CSSProperties}
      aria-label={`Partitura de ${nombre}`}
    >
      <header className="vp-notas-barra">
        {pestanas}
        <span className="vp-notas-titulo">
          <b>Partitura de «{nombre}»</b>
          <span title={p?.lector}>{!p ? "Escuchando…" : corregida ? "Corregida a mano" : tocada && instr === "piano" ? "Las notas que has tocado" : p.lector ? "Leída en la gráfica" : "Como la oye Galileo"}</span>
        </span>
        <label className="vp-notas-mando">
          <span>Se oye como</span>
          <select value={instr} onChange={(e) => setInstr(e.target.value as InstrumentoPartitura)} aria-label="Qué instrumento es">
            {instrumentos.map((i) => (
              <option key={i} value={i}>
                {REGISTROS[i].nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="vp-notas-mando vp-parti-altocar" title="Qué suena al tocar una nota de la partitura">
          <span>Al tocar</span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={alTocar === "nada" ? "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM16 9.5l5 5M21 9.5l-5 5" : "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.5 4.5 0 0 1 0 6M18.2 6.5a8 8 0 0 1 0 11"} />
          </svg>
          <select value={alTocar} onChange={(e) => cambiarAlTocar(e.target.value as QueSuena)} aria-label="Qué suena al tocar una nota">
            {AL_TOCAR.map((x) => (
              <option key={x.que} value={x.que}>
                {x.nombre}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={`boton-secundario vp-parti-oir${oyendo !== "no" ? " activo" : ""}`} onClick={() => void oir()} disabled={!notas.length}>
          {oyendo === "cargando" ? "Preparando el piano…" : oyendo === "si" ? "■ Parar" : <>▶ Oír<span className="vp-parti-largo"> lo escrito</span></>}
        </button>
        <button
          type="button"
          className={`boton-secundario vp-parti-oir${enBucle ? " activo" : ""}`}
          aria-pressed={enBucle}
          onClick={alternarBucle}
          disabled={!notas.length || escuchando}
          aria-label="Repetir un compás"
          title="Repite un compás, con la grabación y lo escrito a la vez: corrígelo de oído y pasa al siguiente"
        >
          {enBucle ? "■ Compás" : "↻ Compás"}
        </button>
        <button
          type="button"
          className={`boton-secundario vp-parti-oir${pdf.abierto ? " activo" : ""}`}
          aria-expanded={pdf.abierto}
          onClick={() => {
            setLapiz(false);
            setBucle(null);
            // (la que se está viendo)
            setPdf((x) => ({ ...x, abierto: !x.abierto, que: x.abierto ? x.que : solaTab ? "tablatura" : x.que === "tablatura" ? "las-dos" : x.que, hecho: null }));
          }}
          disabled={!notas.length}
          aria-label="La partitura en PDF"
          title="Guardarla en PDF, imprimirla o mandarla al equipo"
        >
          PDF
        </button>
        <span className="vp-notas-zoom">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.6, z / 1.25))} aria-label="Más pequeña" disabled={zoom <= 0.6}>
            −
          </button>
          <button type="button" onClick={() => setZoom((z) => Math.min(2.4, z * 1.25))} aria-label="Más grande" disabled={zoom >= 2.4}>
            +
          </button>
        </span>
        <button type="button" className="vp-notas-cerrar" onClick={onCerrar} aria-label="Cerrar la partitura">
          ✕
        </button>
      </header>
      {hoja && (
        <div className="vp-parti-mandos" role="toolbar" aria-label="La partitura en PDF">
          {mastil && (
            <span className="vp-parti-grupo" role="group" aria-label="Qué lleva el PDF">
              {EN_PDF.map((k) => (
                <button key={k.que} type="button" className={pdf.que === k.que ? "activo" : ""} aria-pressed={pdf.que === k.que} onClick={() => setPdf((x) => ({ ...x, que: k.que, hecho: null }))}>
                  {k.nombre}
                </button>
              ))}
            </span>
          )}
          <button type="button" className="vp-parti-pdf" onClick={() => void guardarPdf()}>
            {movil ? "Guardar o compartir" : "Guardar el PDF"}
          </button>
          {equipo && (
            <button type="button" className="vp-parti-pdf" onClick={() => void mandarPdf()} disabled={pdf.mandando}>
              Mandar al equipo
            </button>
          )}
          <button type="button" className="vp-parti-denuevo" onClick={() => setPdf((x) => ({ ...x, abierto: false, hecho: null }))}>
            Seguir corrigiendo
          </button>
        </div>
      )}
      {p && !hoja && (
        <div className="vp-parti-mandos" role="toolbar" aria-label="Corregir la partitura">
          {!esBateria && (
            <span className="vp-parti-grupo" role="group" aria-label="Cómo verla">
              <button type="button" className={penta && !solaTab ? "activo" : ""} aria-pressed={penta && !solaTab} onClick={() => cambiarVista("pentagrama")}>
                Pentagrama
              </button>
              {mastil && (
                <button type="button" className={solaTab ? "activo" : ""} aria-pressed={solaTab} onClick={() => cambiarVista("tablatura")} title="Solo la tablatura: los números, más grandes, y el ritmo debajo">
                  Tablatura
                </button>
              )}
              <button type="button" className={penta ? "" : "activo"} aria-pressed={!penta} onClick={() => cambiarVista("notas")}>
                Notas
              </button>
            </span>
          )}
          <span className="vp-notas-pasos">
            <button type="button" onClick={deshacer} disabled={!ed?.atras.length} aria-label="Atrás (Ctrl + Z)" title="Atrás (Ctrl + Z)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-3" />
              </svg>
            </button>
            <button type="button" onClick={rehacer} disabled={!ed?.adelante.length} aria-label="Adelante (Ctrl + Y)" title="Adelante (Ctrl + Y)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 7l4.5 4.5L15 16M19 11.5h-9a5 5 0 0 0 0 10h3" />
              </svg>
            </button>
          </span>
          {penta && (
            <button type="button" role="switch" aria-checked={lapiz} className={`vp-notas-iman${lapiz ? " activo" : ""}`} onClick={() => setLapiz(!lapiz)} title={solaTab ? "Pon notas nuevas tocando una cuerda" : "Pon notas nuevas tocando el pentagrama"}>
              Lápiz
            </button>
          )}
          <span className="vp-parti-grupo figuras" role="group" aria-label={elegida ? "Figura de la nota elegida" : "Figura del lápiz"}>
            {FIGURAS.map((f, k) => (
              <button key={f.v} type="button" className={figSel === f.v ? "activo" : ""} aria-pressed={figSel === f.v} onClick={() => ponerFigura(f.v)} aria-label={`${f.nombre} (tecla ${k + 1})`} title={`${f.nombre} (tecla ${k + 1})`}>
                <Figura v={f.v} />
              </button>
            ))}
            <button
              type="button"
              className={puntilloSel ? "activo" : ""}
              aria-pressed={puntilloSel}
              disabled={figSel === 1 || figSel === 16}
              onClick={ponerPuntillo}
              aria-label="Con puntillo (tecla .)"
              title="Con puntillo: dura la mitad más (tecla .)"
            >
              <Figura v={4} puntillo />
            </button>
            <button
              type="button"
              className={enTres ? "activo" : ""}
              aria-pressed={enTres}
              disabled={!conOtraRejilla}
              onClick={cambiarTres}
              aria-label="En tresillo (tecla T)"
              title={
                !elegida
                  ? "Tresillo: elige una nota para pasar su tiempo a tres (tecla T)"
                  : enTres
                    ? "Quitar el tresillo: este tiempo, en corcheas y semicorcheas (tecla T)"
                    : conOtraRejilla
                      ? "Tresillo: este tiempo, en tres partes (tecla T)"
                      : "En este tiempo hay cuatro notas y en un tresillo caben tres: borra una"
              }
            >
              <SignoTresillo />
            </button>
          </span>
          <span className="vp-parti-grupo" role="group" aria-label="La nota elegida">
            <button
              type="button"
              disabled={!elegida}
              onClick={() => subir(1)}
              aria-label={esBateria ? "A la pieza de encima (↑)" : "Subir un semitono (↑)"}
              title={esBateria ? "A la pieza de encima (↑): de caja a tom, de tom a charles…" : "Subir un semitono (↑; con Mayús, una octava)"}
            >
              ▲
            </button>
            <button
              type="button"
              disabled={!elegida}
              onClick={() => subir(-1)}
              aria-label={esBateria ? "A la pieza de debajo (↓)" : "Bajar un semitono (↓)"}
              title={esBateria ? "A la pieza de debajo (↓)" : "Bajar un semitono (↓; con Mayús, una octava)"}
            >
              ▼
            </button>
            <button type="button" disabled={!elegida} onClick={() => mover(-1)} aria-label={`Antes: ${unPaso} (Mayús + ←)`} title={`Antes: ${unPaso} (Mayús + ←)`}>
              ◀
            </button>
            <button type="button" disabled={!elegida} onClick={() => mover(1)} aria-label={`Después: ${unPaso} (Mayús + →)`} title={`Después: ${unPaso} (Mayús + →)`}>
              ▶
            </button>
            <button type="button" disabled={!elegida} onClick={borrar} title="Borrar la nota (Supr)">
              Borrar
            </button>
            {dosManos && (
              <button type="button" disabled={!elegida} onClick={cambiarMano} title="Pasar la nota a la otra mano: al otro pentagrama">
                Otra mano
              </button>
            )}
            {mastil && penta && (
              <button
                type="button"
                disabled={!conOtraCuerda}
                onClick={cambiarCuerda}
                aria-label="Otra cuerda (tecla C)"
                title={elegida && !conOtraCuerda ? "Esta nota no se puede tocar en otra cuerda" : "Pasar la nota a otra cuerda y otro traste: suena igual (tecla C)"}
              >
                Otra cuerda
              </button>
            )}
          </span>
          {/* (la tablatura sola no lleva armadura) */}
          {!esBateria && !solaTab && (
            <label className="vp-notas-mando">
            <span>Tonalidad</span>
            <select
              value={`${t.tonica}:${t.modo}`}
              onChange={(e) => {
                const [tonica, modo] = e.target.value.split(":");
                hacer({ tonalidad: { tonica: Number(tonica), modo: modo as Tonalidad["modo"] } });
              }}
              aria-label="Tonalidad de la partitura"
            >
              {t.modo === "cromatica" && <option value={`${t.tonica}:cromatica`}>Sin tonalidad clara</option>}
              {(["mayor", "menor"] as const).map((modo) =>
                Array.from({ length: 12 }, (_, tonica) => (
                  <option key={`${tonica}:${modo}`} value={`${tonica}:${modo}`}>
                    {nombreTonalidad({ tonica, modo }, notacion)}
                  </option>
                )),
              )}
            </select>
            </label>
          )}
          {conCuerdas && (
            <>
              <label className="vp-notas-mando">
                <span>Afinación</span>
                <select value={afinacionDe(conCuerdas, cuerdasDe[conCuerdas]).id} onChange={(e) => cambiarCuerdas({ afinacion: e.target.value })} disabled={escuchando} aria-label="Afinación de la tablatura">
                  {afinaciones[conCuerdas].map((g) => (
                    <optgroup key={g.grupo} label={g.grupo}>
                      {g.lista.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nombre}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <span className="vp-notas-mando">
                <select value={cuerdasDe[conCuerdas].cejilla} onChange={(e) => cambiarCuerdas({ cejilla: Number(e.target.value) })} disabled={escuchando} aria-label="Cejilla">
                  <option value={0}>Sin cejilla</option>
                  {Array.from({ length: CEJILLA_MAX }, (_, k) => (
                    <option key={k + 1} value={k + 1}>
                      Cejilla en el {k + 1}
                    </option>
                  ))}
                </select>
              </span>
            </>
          )}
          {corregida && (
            <button type="button" className="vp-parti-denuevo" onClick={() => void deNuevo()} disabled={escuchando} title={`Vuelve a ${tocada && instr === "piano" ? "las notas que has tocado" : "lo que oye Galileo"} (con ↶ recuperas lo tuyo)`}>
              Volver a escuchar
            </button>
          )}
        </div>
      )}
      {cBucle !== null && !hoja && (
        <div className="vp-parti-mandos vp-parti-bucle" role="toolbar" aria-label="El compás que se repite">
          <span className="vp-parti-grupo compas">
            <button type="button" disabled={cBucle <= cPrimero} onClick={() => repetirCompas(cBucle - 1)} aria-label="Compás anterior" title="Compás anterior">
              ◀
            </button>
            <output aria-live="polite">
              <span className="vp-parti-largo">Compás </span>
              <b>{cBucle}</b> de {cUltimo}
            </output>
            <button type="button" disabled={cBucle >= cUltimo} onClick={() => repetirCompas(cBucle + 1)} aria-label="Compás siguiente" title="Compás siguiente">
              ▶
            </button>
          </span>
          <span className="vp-parti-grupo" role="group" aria-label="Velocidad">
            {VELOCIDADES.map((v) => (
              <button key={v} type="button" className={vel === v ? "activo" : ""} aria-pressed={vel === v} onClick={() => setVel(v)} title={v === 1 ? "A su velocidad" : "Más despacio, sin cambiar el tono"}>
                {v * 100} %
              </button>
            ))}
          </span>
          <span className="vp-parti-grupo" role="group" aria-label="Qué suena">
            {EN_BUCLE.map((x) => (
              <button key={x.que} type="button" className={queBucle === x.que ? "activo" : ""} aria-pressed={queBucle === x.que} onClick={() => setQueBucle(x.que)}>
                {x.nombre}
              </button>
            ))}
          </span>
        </div>
      )}
      <p className={`vp-notas-ayuda${(!p && !error) || escuchando ? " afinando" : ""}`} aria-live="polite">
        {ayuda}
      </p>
      <div className={`vp-notas-cuerpo${penta ? " pg-papel-fondo" : ""}`} ref={cuerpo} onScroll={alDesplazar}>
        {p && notas.length > 0 && (
          <div className="vp-notas-rejilla" style={{ width: izq + ancho, height: REGLA + altoLienzo }}>
            <div className="vp-parti-regla" style={{ marginLeft: izq, width: ancho }}>
              {inicios.map((k) => (
                <button key={k.c} type="button" className="vp-parti-num" style={{ left: k.x }} onClick={() => (enBucle ? repetirCompas(k.c) : ir(inicioCompas(p, k.c)))} aria-label={enBucle ? `Repetir el compás ${k.c}` : `Ir al compás ${k.c}`}>
                  {k.c}
                </button>
              ))}
            </div>
            {tramoBucle && <div className="vp-parti-tramo" style={{ left: tramoBucle.x, width: tramoBucle.w, height: REGLA + altoLienzo }} aria-hidden="true" />}
            {penta && m && medidas ? (
              <div className="pg-fila" style={{ height: altoLienzo }}>
                <div className="pg-cabecera" style={{ width: cabecera }}>
                  <CabeceraPentagrama instrumento={instr} tonalidad={t} compas={p.compas} esp={esp} medidas={medidas} />
                </div>
                <Pentagrama
                  m={m}
                  notas={estado.notas}
                  instrumento={instr}
                  tonalidad={t}
                  esp={esp}
                  medidas={medidas}
                  trastes={solaTab && mastil && trastes ? conTodas(notas, trastes, mastil.aire) : trastes}
                  desde={ventana.desde - cabecera}
                  hasta={ventana.hasta}
                  sel={sel}
                  lapiz={lapiz ? fig.v : null}
                  texto={textoNota}
                  onElegir={elegir}
                  onPulsar={pulsarNota}
                  onLevantar={levantarNota}
                  onArrastrar={(i, midi) => {
                    setArrastre({ i, midi });
                    oido.current?.cambiar(midi);
                  }}
                  onSoltar={(i, midi) => {
                    cambiarNota(i, { midi });
                    setArrastre(null);
                  }}
                  onAnadir={anadir}
                  enCuerda={enCuerda}
                  onFondo={() => setSel(null)}
                />
              </div>
            ) : (
              <>
                <div className="vp-notas-teclas" style={{ width: TECLAS }} aria-hidden="true">
                  {filas.map((f) => (
                    <span key={f} className={`vp-tecla-piano${esNegra(f) ? " negra" : ""}${((f % 12) + 12) % 12 === 0 ? " do" : ""}`}>
                      {((f % 12) + 12) % 12 === 0 ? `${nombreNota(f, notacion)}${octava(f)}` : ""}
                    </span>
                  ))}
                </div>
                <div className="vp-parti-lienzo" style={{ left: TECLAS, top: REGLA, width: ancho, height: altoLienzo }}>
                  {filas.map((f, k) => (
                    <span key={f} className={`vp-parti-fila${esNegra(f) ? " negra" : ""}`} style={{ top: k * FILA }} aria-hidden="true" />
                  ))}
                  {notas.map((n, i) => {
                    const w = Math.max(3, n.d * pxParte - 2);
                    return (
                      <button
                        key={`${n.q}:${n.midi}:${n.izq ? "i" : "d"}`}
                        type="button"
                        className={`vp-parti-nota${n.izq ? " izq" : ""}${sel === i ? " elegida" : ""}`}
                        style={{ left: (n.q - qIni) * pxParte + 1, top: (alto - n.midi) * FILA + 1, width: w }}
                        {...enNota(i)}
                        onClick={(e) => {
                          // (con el teclado: el ratón y el dedo ya la han elegido al pulsar)
                          if (e.detail) return;
                          elegir(i);
                          oirNota(n);
                        }}
                        aria-label={textoNota(i)}
                        title={textoNota(i)}
                      >
                        {w >= 30 ? nombreDe(n.midi, t, notacion) : ""}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <Cabezal p={p} posicion={posicion} xDe={xDe} izq={izq} alto={REGLA + altoLienzo} />
            <div ref={cabezalPiano} className="vp-parti-cabezal piano" style={{ height: REGLA + altoLienzo, display: "none" }} aria-hidden="true" />
          </div>
        )}
      </div>
    </section>
  );
}

/** La línea de la canción sobre los compases (solo esto se repinta mientras suena); la sigue con la vista */
function Cabezal({ p, posicion, xDe, izq, alto }: { p: Partitura; posicion: Posicion; xDe: (q: number) => number; izq: number; alto: number }) {
  const q = usePosicion(posicion, (s) => Math.round(qDeSegundo(p, s)));
  const x = xDe(q);
  const yo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = yo.current?.closest<HTMLElement>(".vp-notas-cuerpo");
    if (!c) return;
    const visto = x - c.scrollLeft;
    if (visto < izq + 20 || visto > c.clientWidth - 40) c.scrollLeft = Math.max(0, x - izq - c.clientWidth * 0.2);
  }, [x, izq]);
  return <div ref={yo} className="vp-parti-cabezal" style={{ height: alto, transform: `translateX(${x}px)` }} aria-hidden="true" />;
}
