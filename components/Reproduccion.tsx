"use client";

// Reproductor de una canción separada: las 6 pistas a la vez, con mezclas
// rápidas, velocidad sin cambiar el tono, repetir un trozo y guardar la mezcla.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import Navegacion from "./Navegacion";
import Abriendo, { bajarCuandoPuedas } from "./Abriendo";
import { EditorCaratula, FundaCaratula, rehacerConNombre } from "./Caratula";
import Escenario from "./Escenario";
import type { CanalDeMusico, PistasMesa } from "./ConsolaMesa";
import type { MezclasMesa } from "./VersionesMezcla";
import { useHorizontal } from "@/lib/horizontal";
import {
  actualizarCancion,
  borrarAudioToma,
  borrarTomaCancion,
  guardarSonidoUnido,
  guardarTomaCancion,
  leerAudios,
  leerCancion,
  leerSonidoUnido,
  fuentesConNotas,
  leerNotasToma,
  limpiarAudiosSueltos,
  renombrarCancion,
} from "@/lib/pistas/almacen";
import { clipsDeCancion, clipsPorFila, idClip, largoConClips, MINIMO_CLIP, sonDeFabrica, tomaRecortada } from "@/lib/pistas/clips";
import { ESTIRAR_MAX, ESTIRAR_MIN, estirarSonido, MARGEN_ESTIRAR } from "@/lib/pistas/estirar";
import { encimaDe, normalizarBucle, sumarPieza, type Fundidos } from "@/lib/pistas/fundidos";
import { crearWav, leerTrozoWav, leerWav } from "@/lib/pistas/wav";
import { recorte, type LectorTrozos } from "@/lib/pistas/oirPartitura";
import { afinarVoz, analizarVoz, tonalidadDe, type Analisis, type Tonalidad } from "@/lib/pistas/afinarVoz";
import { alturas, cambiarNotas, destinosDeMovidas, formasDeMovidas, notasDeVoz, tonalidadDeEscala } from "@/lib/pistas/notasVoz";
import { esCopiaAlRitmo } from "@/lib/pistas/alRitmo";
import { leerPreferencias } from "@/lib/preferencias";
import { callarSonido, comoBorrar, conCorte, fichaMovida, MINIMO, type Edicion } from "@/lib/pistas/editar";
import { moverTrozoFlex } from "@/lib/pistas/flex";
import { esEspacioParaTocar } from "@/lib/espacio";
import { componer, corridaDe, fichaLoMejor, ponerTrozo, TROZO_MINIMO as TROZO_MINIMO_TOMA } from "@/lib/pistas/comp";
import { esArchivoAudio, gananciaDeToma, guardarTomaGrabada, idNuevo, importarAudioComoToma, leerTomasDeCancion, limitesVentana, MAX_TOMAS_CANCION, queSuenan, sonidoDeToma, nombreDeArchivo, sonidoEntero, tomaDeSonido, ventanaDe } from "@/lib/pistas/tomas";
import { Reproductor } from "@/lib/pistas/reproductor";
import { limpiarAutomatizacion, type Automatizacion } from "@/lib/pistas/automatizacion";
import { sinLimpiarBajo } from "@/lib/pistas/importar";
import { describirMezcla, guardarArchivo, mezclarCancion, nombreArchivo } from "@/lib/pistas/exportar";
import { textoMedida, useVolumenFinal, type VolumenFinal } from "@/lib/pistas/volumenFinal";
import { sesionActual } from "@/lib/nube/cliente";
import { leerMiInstrumento } from "@/lib/miInstrumento";
import { claveMusico, datosInstrumento, deMiInstrumento, instrumentoValido, nombrePistaMusico, pistaDe, pistasDe, repartirPistas, siguienteNumero, vozDeMusico } from "@/lib/pistas/musicos";
import SelectorVolumen from "./SelectorVolumen";
import {
  conArticuloDePista,
  formatoTiempo,
  FRECUENCIA,
  fuenteDeToma,
  grupoDeToma,
  lecturaDeToma,
  MAX_TOMAS_GUARDADAS,
  MAX_VOCES,
  nombreDePista,
  PISTA_DE_CANAL,
  PISTAS,
  pistaVacia,
  salidaDeMusico,
  vozDe,
  type InstrumentoPista,
  type MusicoToma,
  type Cancion,
  type ClipPista,
  type Pista,
  type RecetaAfinar,
  type TomaCancion,
  type Trozo,
} from "@/lib/pistas/tipos";
import { tomaA, type Toma } from "@/lib/mesa/toma";
import { ondaDe, ondasDe, type Ondas } from "@/lib/pistas/onda";
import type { DatosNotas } from "./EditorNotas";
import { AJUSTES_PISTA, conMaestros, EVENTO_AJUSTES, generalCancion, guardarAjustesMesa, guardarAjustesPistas, leerAjustesMesa, leerAjustesPistas, type AjustesCanal } from "@/lib/mesa/ajustes";
import { IconoMarca } from "./TransporteMesa";
import { leerPistasDeCancion, pulsoDeCancion } from "@/lib/pistas/cargar";
import { guardarPartitura, leerPartitura } from "@/lib/pistas/partiturasGuardadas";
import { escuchar, partituraDe, type FuentePartitura, type InstrumentoPartitura, type Partitura } from "@/lib/pistas/partitura";
import { escucharAcordes, partituraDeAcordes, partituraTocada, type Oido } from "@/lib/pistas/acordes";
import { guardarCuerdas, leerCuerdas } from "@/lib/pistas/cuerdas";
import { notasDeLaNube, partituraDeNotasNube, seLeeEnLaNube } from "@/lib/pistas/lectorNube";
import { ErrorNube, nubeDisponible } from "@/lib/estudio/nube";
import { partituraDeGolpes } from "@/lib/pistas/bateria";
import { callarNotas, componerNotas, correrNotas, estirarNotas, juntarNotas, moverNotas, ventanaNotas, type NotaPiano, type NotasPiano } from "@/lib/piano/notas";
import type { AjustesPiano } from "@/lib/piano/ajustes";
import { comoSeGrabo, rehacerPiano } from "@/lib/piano/rehacer";
import type { TomaDePiano } from "./PianoDeToma";
import type { DatosTeclas } from "./EditorTeclas";
import {
  ajustesPorDefecto,
  claveCanalVoz,
  conCanales,
  esCanalPropio,
  guardarAjustesCancion,
  leerAjustesCancion,
  medioTiempo,
  moverUno,
  nombreNuevo,
  NOMBRES_PARTES,
  ponerCompas,
  pulsoAnticuado,
  pulsoDoble,
  pulsoMitad,
  mezclaVoces,
  vozNueva,
  type ClickCancion,
  type Marca,
  type VozCancion,
} from "@/lib/pistas/ajustesCancion";
import { VERSION_PULSO } from "@/lib/pistas/pulso";
import { Posicion, usePosicion } from "@/lib/pistas/posicion";
import { guardarPosicion, leerPosicion } from "@/lib/pistas/posicionGuardada";
import { useRepetir } from "@/lib/repetir";
import { bucleDeCompases, compasesDe, moverBucle, type Bucle } from "@/lib/pistas/compases";
import PracticaBucle, { type Practica } from "./PracticaBucle";
import Plegable from "./Plegable";
import SelectorFormato from "./SelectorFormato";
import { leerFormato, useFormato, type Formato } from "@/lib/pistas/formato";
import { mantenerPantalla, type BloqueoPantalla } from "@/lib/pantalla";
import { colorDe, horaComun, iniciales, useSala, type Compartido, type Mensaje, type Sala } from "@/lib/proyectos/sala";
import { useEdicion, type AplicarEdicion, type CambiosAjenos } from "@/lib/proyectos/useEdicion";
import {
  avisarAjeno,
  claveMusicoValida,
  mezclaMesaAhora,
  mismaMezcla,
  ponerCanalMesa,
  ponerGeneralMesa,
  ponerMezclaMesa,
  sanearCanal,
  sanearGeneral,
  sanearMezcla,
  sanearMusico,
  type MezclaMesa,
  type MusicosMesa,
} from "@/lib/mesa/compartida";
import { guardarVersionesLocales, huellaMezcla, leerVersionesLocales, MAX_VERSIONES, nombreLibre, nuevaVersion, type VersionMezcla } from "@/lib/mesa/versiones";
import SalaProyecto, { type VistaSala } from "./SalaProyecto";
import Llamada, { type VistaLlamada } from "./Llamada";
import AudiosLlamada from "./AudiosLlamada";
import RatonesLlamada from "./RatonesLlamada";
import PanelProyecto, { type VistaProyecto } from "./PanelProyecto";
import EditorLetra from "./EditorLetra";
import { BarraReacciones, ReaccionesEnPantalla } from "./Reacciones";
import { avisarReaccion, type IdReaccion } from "@/lib/proyectos/reacciones";
import { conMomentos, type LineaLetra } from "@/lib/pistas/letra";
import { useCosasProyecto } from "@/lib/proyectos/cosas";
import {
  bajarBase,
  guardarMezclaProyecto,
  idLocal,
  leerMezclaProyecto,
  proponer,
  guardarVersionMezcla,
  quitarDelProyecto,
  resolverComentario,
  responderComentario,
  subirPartitura,
  verProyecto,
  type CosasProyecto,
  type Proyecto as ProyectoEquipo,
  type TipoCosa,
} from "@/lib/proyectos/cliente";
import { bajarToma, compartirToma } from "@/lib/proyectos/tomas";
import { useLlamada } from "@/lib/proyectos/llamada";

// (la Mesa y la vista de pistas son lo más grande: se bajan al abrirlas, o antes, cuando el aparato está libre)
const cargarMesa = () => import("./EstudioMesa");
const cargarVista = () => import("./VistaPistas");
const EstudioMesa = dynamic(cargarMesa, { ssr: false, loading: () => <Abriendo /> });
const VistaPistas = dynamic(cargarVista, { ssr: false, loading: () => <Abriendo /> });

/** Lo compartido en la sesión de un proyecto, siempre en el mismo orden (para compararlo como texto) */
const compartidoDe = (a: Compartido): Compartido => ({
  volumen: a.volumen,
  silencio: a.silencio,
  solo: a.solo,
  soloMusicos: Array.isArray(a.soloMusicos) ? a.soloMusicos.filter(claveMusicoValida).slice(0, MAX_VOCES) : [],
  velocidad: a.velocidad,
  tono: a.tono,
  desde: a.desde,
  hasta: a.hasta,
  repetir: a.repetir,
});

/** Lo que ha cambiado otro en la sesión, para su aviso («Marta ha puesto la velocidad al 80 %») */
function queHaCambiado(antes: Compartido, ahora: Compartido): string | null {
  if (ahora.velocidad !== antes.velocidad) return `ha puesto la velocidad al ${Math.round(ahora.velocidad * 100)} %`;
  if (ahora.tono !== antes.tono) return "ha cambiado el tono";
  if (ahora.desde !== antes.desde || ahora.hasta !== antes.hasta || ahora.repetir !== antes.repetir) {
    if (ahora.repetir && ahora.desde !== null && ahora.hasta !== null) return `repite de ${formatoTiempo(ahora.desde)} a ${formatoTiempo(ahora.hasta)}`;
    if (antes.repetir && !ahora.repetir) return "ha quitado el trozo que se repetía";
    return "está marcando un trozo";
  }
  if (JSON.stringify([antes.volumen, antes.silencio, antes.solo, antes.soloMusicos]) !== JSON.stringify([ahora.volumen, ahora.silencio, ahora.solo, ahora.soloMusicos])) return "ha cambiado la mezcla";
  return null;
}

/** Que lo que llega por la red tenga la forma de lo compartido (si no, no se toca nada) */
const compartidoValido = (a: Compartido | undefined, n: number): a is Compartido =>
  !!a &&
  Array.isArray(a.volumen) &&
  a.volumen.length === n &&
  Array.isArray(a.silencio) &&
  a.silencio.length === n &&
  Array.isArray(a.solo) &&
  a.solo.length === n &&
  typeof a.velocidad === "number" &&
  typeof a.tono === "number";

const MEZCLAS: { nombre: string; sin: Pista | null }[] = [
  { nombre: "Todo", sin: null },
  { nombre: "Sin guitarra", sin: "guitarra" },
  { nombre: "Sin voz", sin: "voz" },
  { nombre: "Sin batería", sin: "bateria" },
  { nombre: "Sin bajo", sin: "bajo" },
  { nombre: "Sin piano", sin: "piano" },
];

const VEL_MIN = 0.5;
const VEL_MAX = 1;
const TROZO_MINIMO = 1; // segundos

type Guardado = { estado: "preparando"; pct?: number } | { estado: "listo"; blob: Blob; nombre: string; aviso?: string } | { estado: "hecho"; texto: string } | { estado: "error"; texto: string };

const esMovil = () => typeof navigator !== "undefined" && /iPhone|iPad|Android/i.test(navigator.userAgent);

/** Lo que se puede deshacer en la vista de pistas: las fichas de tus tomas y los clips de las pistas (su sonido no se borra mientras tanto: lib/pistas/clips) */
interface Estado {
  tomas: TomaCancion[];
  clips: ClipPista[];
  auto: Automatizacion;
  /** Un paso de volumen de las tomas (desde el editor): al deshacerlo, vuelve su volumen y su silencio */
  volumenes?: boolean;
  /** Un paso que borra o recupera pistas de la canción: las borradas de entonces */
  quitadas?: Pista[];
  /** Un paso que borra una voz: las voces, dónde grababa REC y los candados de entonces */
  voces?: { lista: VozCancion[]; rec: number; bloqueadas: string[] };
}
/** Un cambio de la vista de pistas: las tomas, los clips y la automatización nuevos (lo que no viene, igual) */
type CambioVista = { tomas?: TomaCancion[]; clips?: ClipPista[]; auto?: Automatizacion; volumenes?: boolean };
/** La automatización, al reproductor: la de cada fila de pistas y la de cada voz */
const mandarAuto = (r: Reproductor | null | undefined, a: Automatizacion) =>
  r?.ponerAuto(
    PISTAS.map((_, s) => a[`p:${s}`] ?? null),
    Array.from({ length: MAX_VOCES }, (_, v) => a[`v:${v}`] ?? null),
  );
/** Los clips de cada fila (orden de PISTAS), como los quiere el reproductor */
const porFilas = clipsPorFila;
/** Lo que decide cómo suena una toma (si cambia, hay que volver a darle su sonido al reproductor) */
/** Con qué graba este aparato en las canciones de equipo (su pista «Marta · Bajo») */
const CLAVE_INSTRUMENTO_EQUIPO = "galileo:equipo:instrumento";
const claveSonido = (t: TomaCancion) => `${fuenteDeToma(t)}|${lecturaDeToma(t)}|${t.frames}|${t.ver ?? ""}|${vozDe(t)}`;
/** Sus fundidos de entrada y salida, para el reproductor (lib/pistas/fundidos) */
const fundidosDeToma = (t: TomaCancion): Fundidos => ({ fe: t.fe, fs: t.fs, ce: t.ce, cs: t.cs });
const claveFundidos = (t: TomaCancion) => `${t.fe ?? 0}|${t.fs ?? 0}|${t.ce ?? ""}|${t.cs ?? ""}`;

interface Props {
  cancion: Cancion;
  onVolver: () => void;
  onRenombrada: () => void;
  /** Abrir con la Mesa ya en la consola (se ha elegido desde el selector de pistas) */
  mesaAlEntrar?: boolean;
  /** Para el selector de pistas de la Mesa: todas las canciones y abrir otra */
  canciones?: Cancion[];
  onAbrirOtra?: (c: Cancion) => void;
  /** Han cambiado las carpetas de las canciones (se organizan en la Mesa): hay que volver a leerlas */
  onCambiadas?: () => void;
  /** Solo la Mesa, sin la pantalla del reproductor (la pestaña «Mesa»): su ✕ es `onVolver` */
  soloMesa?: boolean;
  /**
   * Con `soloMesa`: no se pinta nada aquí. La Mesa la pinta quien llama (la pestaña «Mesa»), siempre
   * la misma, y por aquí se le entrega lo de la canción cada vez que cambia (`undefined` al quitarla).
   */
  alMesa?: (pistas: PistasMesa | undefined) => void;
  /** En el aviso «Gira el móvil» de la Mesa: abrirla tumbada a mano (el iPhone con el giro bloqueado) */
  alVerTumbada?: () => void;
}

/** La barra de la posición: se repinta ella sola mientras la canción avanza (lib/pistas/posicion) */
function BarraTiempo({ posicion, duracion, cargando, onIr }: { posicion: Posicion; duracion: number; cargando: boolean; onIr: (s: number) => void }) {
  const segundo = usePosicion(posicion);
  return (
    <input
      type="range"
      className="barra-tiempo"
      data-sin-lupa
      min={0}
      max={duracion}
      step={0.1}
      value={Math.min(segundo, duracion)}
      onChange={(e) => onIr(Number(e.target.value))}
      disabled={cargando}
      aria-label="Posición en la canción"
      aria-valuetext={`${formatoTiempo(segundo)} de ${formatoTiempo(duracion)}`}
      style={{ "--hecho": `${(Math.min(segundo, duracion) / Math.max(1, duracion)) * 100}%` } as CSSProperties}
    />
  );
}

/** Por dónde va la canción, en texto (se repinta una vez por segundo) */
function TiempoAhora({ posicion }: { posicion: Posicion }) {
  return usePosicion(posicion, formatoTiempo);
}

export default function Reproduccion({ cancion, onVolver, onRenombrada, mesaAlEntrar = false, canciones, onAbrirOtra, onCambiadas, soloMesa = false, alMesa, alVerTumbada }: Props) {
  const rep = useRef<Reproductor | null>(null);
  useEffect(() => bajarCuandoPuedas(cargarMesa, cargarVista), []);
  const [cargando, setCargando] = useState(true);
  /** Al abrir, siguió donde la dejaste: en qué segundo (para el aviso «Seguías en…») */
  const [seguias, setSeguias] = useState<number | null>(null);
  // Separada en el PC con BS-RoFormer (ya reparte bien los graves) o tus pistas: no se limpia el bajo
  const sinLimpiar = sinLimpiarBajo(cancion);
  const [error, setError] = useState<string | null>(null);
  const [tocando, setTocando] = useState(false);
  // Su carátula (components/Caratula): la funda junto al nombre
  const [caratula, setCaratula] = useState(cancion.caratula);
  const [verCaratula, setVerCaratula] = useState(false);
  // Por dónde va la canción: no es estado de esta pantalla (se repintaría entera 10 veces por
  // segundo, con la Mesa dentro); la leen de aquí las piezas que la enseñan (lib/pistas/posicion)
  const [posicion] = useState(() => new Posicion());
  // Tus tomas añadidas a la canción (lib/pistas/tomas): suenan con ella, como una pista más
  const [tomasCancion, setTomasCancion] = useState<TomaCancion[]>([]);
  /** La lista al día, para los mandos (el estado va un paso por detrás dentro de un mismo toque) */
  const tomasAhora = useRef<TomaCancion[]>([]);
  /** El guardado de sus fichas que espera (mover un volumen no escribe en cada paso) */
  const fichasPendientes = useRef<{ t: ReturnType<typeof setTimeout>; escribir: () => void } | null>(null);
  /** Tomas del proyecto que no caben en la canción (ya tiene MAX_TOMAS_CANCION) */
  const [sinSitio, setSinSitio] = useState(0);
  // Lo que la canción recuerda de la última vez (mezcla, velocidad, marcas de sus partes)
  const [inicial] = useState(() => (typeof window === "undefined" ? ajustesPorDefecto(PISTAS.length) : leerAjustesCancion(cancion.id, PISTAS.length)));
  const [volumen, setVolumen] = useState<number[]>(() => inicial.volumen);
  const [silencio, setSilencio] = useState<boolean[]>(() => inicial.silencio);
  const [solo, setSolo] = useState<boolean[]>(() => PISTAS.map(() => false));
  // En una canción de equipo, la pista de cada músico tiene su propio canal en la Mesa (por su clave:
  // claveMusico): su volumen, su silencio y sus efectos. `deAntes`: la mezcla del proyecto, si es de antes
  // de que lo tuvieran (entonces iban por los canales libres de la canción: siguen sonando como allí)
  const conMusicos = !!cancion.proyecto;
  const [musicos, setMusicos] = useState<MusicosMesa>(inicial.musicos);
  const [deAntes, setDeAntes] = useState<MezclaMesa | null>(null);
  const [soloMusicos, setSoloMusicos] = useState<string[]>([]);
  const [velocidad, setVelocidad] = useState(inicial.velocidad);
  const [tono, setTono] = useState(inicial.tono);
  const [marcas, setMarcas] = useState<Marca[]>(inicial.marcas);
  /** La letra, con el momento de cada línea (lib/pistas/letra) */
  const [letra, setLetra] = useState<LineaLetra[]>(inicial.letra);
  const [editandoLetra, setEditandoLetra] = useState(false);
  /** La marca de inicio (⚑): el espacio toca desde ella y, al parar, la línea vuelve a ella */
  const [inicio, setInicio] = useState<number | null>(inicial.inicio);
  /** Las voces (Voz 1 a 4): cada una con sus tomas y sus carpetas; REC graba en `vozRec` */
  const [voces, setVoces] = useState<VozCancion[]>(inicial.voces);
  const [vozRec, setVozRec] = useState(inicial.vozRec);
  /** En una canción de equipo, con qué grabas (tu pista «Marta · Bajo»): el último que elegiste en este aparato o el tuyo de Galileo */
  const [instrumentoRec, setInstrumentoRec] = useState<InstrumentoPista>(() => {
    try {
      const g = localStorage.getItem(CLAVE_INSTRUMENTO_EQUIPO);
      if (instrumentoValido(g) && g !== "otro") return g;
    } catch {
      /* sin almacenamiento */
    }
    return deMiInstrumento(leerMiInstrumento());
  });
  /** …y en cuál de tus pistas con ese instrumento (la 2.ª: «Marta · Bajo 2») */
  const [numeroRec, setNumeroRec] = useState(1);
  const [click, setClick] = useState<ClickCancion | null>(inicial.click);
  const [oirClick, setOirClick] = useState(false);
  const [buscandoPulso, setBuscandoPulso] = useState<"no" | "buscando" | "sin">("no");
  const [desde, setDesde] = useState<number | null>(null);
  const [hasta, setHasta] = useState<number | null>(null);
  const [repetir, setRepetir] = useState(false);
  // El entrenador de velocidad: en cada vuelta del trozo que se repite, un poco más rápido
  const [entrenar, setEntrenar] = useState(false);
  const [cadaVueltas, setCadaVueltas] = useState(2);
  const [vueltasAqui, setVueltasAqui] = useState(0);
  /** Lo mismo, al día para el aviso de vuelta del reproductor (`n`: vueltas dadas a esta velocidad) */
  const entrenador = useRef({ activo: false, cada: 2, n: 0 });
  const [nombre, setNombre] = useState(cancion.nombre);
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState(cancion.nombre);
  // El crédito (autoría y licencia) va en un globo que abre la «i» junto al título
  const [verCredito, setVerCredito] = useState(false);
  useEffect(() => {
    if (!verCredito) return;
    const cerrar = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(".credito-i")) setVerCredito(false);
    };
    document.addEventListener("pointerdown", cerrar);
    return () => document.removeEventListener("pointerdown", cerrar);
  }, [verCredito]);
  const [guardado, setGuardado] = useState<Guardado | null>(null);
  // La Mesa (estudio y consola) con las 6 pistas como canales 3 a 8
  const [verMesa, setVerMesa] = useState(mesaAlEntrar);
  // Cuándo se pidió «● Grabar» en la vista de pistas: la Mesa ilumina su REC un rato
  const [llamarRec, setLlamarRec] = useState<number | undefined>(undefined);
  // Venir del selector: la Mesa se abre ya en la consola (solo esa vez)
  const [mesaDirecta, setMesaDirecta] = useState(mesaAlEntrar);
  // La onda de la canción, para la pantalla de la Mesa
  const [onda, setOnda] = useState<Float32Array | null>(null);
  // La vista de pistas (cada una en su fila, como en un estudio): la onda de cada pista y la de cada toma
  const [verFilas, setVerFilas] = useState(false);
  const [ondasPistas, setOndasPistas] = useState<Ondas[] | null>(null);
  /** Lo que dura cada sonido unido de las pistas (al unir clips: Cancion.fuentesClips) */
  const [framesUnidas, setFramesUnidas] = useState<number[]>([]);
  /** Qué sonido unido tiene ya el reproductor en cada sitio (para no volver a cargarlo) */
  const unidasEnRep = useRef<(string | null)[]>([]);
  /** Ha llegado el sonido de alguna toma de otro aparato: que la vista vuelva a pedir las ondas que faltaban */
  const [audiosNuevos, setAudiosNuevos] = useState(0);
  /** Los archivos de toma que son de piano (tienen sus notas guardadas: lib/piano/notas) */
  const [, setConNotas] = useState<ReadonlySet<string>>(new Set());
  const conNotasAhora = useRef<ReadonlySet<string>>(new Set());
  const ponerConNotas = useCallback((f: (ya: ReadonlySet<string>) => ReadonlySet<string>) => {
    conNotasAhora.current = f(conNotasAhora.current);
    setConNotas(conNotasAhora.current);
  }, []);
  // (al abrir la canción y cuando llega el sonido de una toma de otro músico)
  useEffect(() => {
    let vivo = true;
    void fuentesConNotas(cancion.id)
      .then((l) => vivo && ponerConNotas((ya) => (l.length === ya.size && l.every((x) => ya.has(x)) ? ya : new Set(l))))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [cancion.id, audiosNuevos, ponerConNotas]);
  const ondasTomas = useRef(new Map<string, Ondas>());
  /** El archivo entero de cada toma (por su fuente): de él sale lo que suena de cada una (su ventana) */
  const fuentesTomas = useRef(new Map<string, Int16Array>());
  /** La nota que cantas en cada toma (para afinarla): se escucha una vez por cada versión */
  const analisisVoz = useRef(new Map<string, Analisis>());
  /** «Lo mejor» se compone de uno en uno (si pasas el dedo dos veces seguidas, la segunda espera) */
  const colaLoMejor = useRef<Promise<unknown>>(Promise.resolve());
  /** Los clips de las pistas de la canción (lib/pistas/clips): qué trozo de cada pista suena y dónde */
  const clipsAhora = useRef<ClipPista[]>([]);
  const [clipsPistas, setClipsPistas] = useState<ClipPista[]>([]);
  /** Donde dos trozos de una fila se pisan: false, suena el de encima; true, suenan los dos (Cancion.juntos) */
  const [juntos, setJuntos] = useState(false);
  /** La automatización de volumen de cada fila (Cancion.automatizacion) */
  const autoAhora = useRef<Automatizacion>({});
  const [auto, setAuto] = useState<Automatizacion>({});
  /** Las filas con candado (Cancion.bloqueadas): nada de ellas cambia */
  const [bloqueadas, setBloqueadas] = useState<string[]>([]);
  /** Las pistas de la canción borradas en la vista de pistas (Cancion.quitadas): no se ven ni suenan */
  const [quitadas, setQuitadas] = useState<Pista[]>([]);
  /** El historial de la vista de pistas (como en un estudio): cada gesto, un paso; deshacer y rehacer */
  const historial = useRef<{ atras: Estado[]; adelante: Estado[] }>({ atras: [], adelante: [] });
  const [pasos, setPasos] = useState({ atras: 0, adelante: 0 });
  // (el sonido de las tomas ocupa: al cambiar de canción, fuera el de la otra)
  useEffect(() => {
    const fuentes = fuentesTomas.current;
    return () => {
      fuentes.clear();
      historial.current = { atras: [], adelante: [] };
    };
  }, [cancion.id]);
  // Un «Solo» en una entrada de la Mesa: las pistas sin «Solo» se callan
  const [soloFuera, setSoloFuera] = useState(false);
  // Otra canción sin desmontar (elegida en la placa de la Mesa): la Mesa se queda montada y lo de la
  // canción se pone como lo dejó la última vez. Desmontar la Mesa entera daba un tirón y un fogonazo
  // oscuro. (Se cambia aquí mismo, al pintar: así nada llega a guardarse con la canción equivocada.)
  // Play pulsado mientras la canción aún carga: se queda apuntado y suena en cuanto esté lista
  // (antes la tecla estaba desactivada sin que se notara: «le doy al play y no funciona»)
  const [esperaTocar, setEsperaTocar] = useState(false);
  const tocarAlCargar = useRef(false);
  // La sesión en directo (canciones de un proyecto): lo último que ha hecho otro y si llegó un play
  // que este aparato aún no puede sonar (el iPhone necesita un toque antes)
  const [avisoSala, setAvisoSala] = useState<{ texto: string; clave: string; n: number } | null>(null);
  const [sinSonido, setSinSonido] = useState(false);
  const [idActual, setIdActual] = useState(cancion.id);
  if (cancion.id !== idActual) {
    setEsperaTocar(false);
    setAvisoSala(null);
    setSinSonido(false);
    const a = leerAjustesCancion(cancion.id, PISTAS.length);
    setIdActual(cancion.id);
    setSeguias(null);
    setCargando(true);
    setError(null);
    setTocando(false);
    setEntrenar(false);
    setVueltasAqui(0);
    setTomasCancion([]);
    setSinSitio(0);
    setVolumen(a.volumen);
    setSilencio(a.silencio);
    setSolo(PISTAS.map(() => false));
    setSoloMusicos([]);
    setMusicos(a.musicos);
    setDeAntes(null);
    setSoloMusicos([]);
    setVelocidad(a.velocidad);
    setTono(a.tono);
    setMarcas(a.marcas);
    setLetra(a.letra);
    setInicio(a.inicio);
    setVoces(a.voces);
    setVozRec(a.vozRec);
    setClick(a.click);
    setBuscandoPulso("no");
    setDesde(null);
    setHasta(null);
    setRepetir(false);
    setNombre(cancion.nombre);
    setEditando(false);
    setBorrador(cancion.nombre);
    setVerCredito(false);
    setGuardado(null);
    setOnda(null);
    setOndasPistas(null);
    setFramesUnidas([]);
    setVerFilas(false);
    setPasos({ atras: 0, adelante: 0 });
    setClipsPistas([]);
    setJuntos(false);
    setAuto({});
    setBloqueadas([]);
    setQuitadas([]);
  }
  const cerrarMesa = useCallback(() => {
    setVerMesa(false);
    setMesaDirecta(false);
    setSoloFuera(false);
  }, [setVerMesa, setSoloFuera]);
  const ultimo = useRef({ segundo: -1, tocando: false });
  /** El último aviso del reproductor, sin redondear y con cuándo llegó (para saber el punto exacto) */
  const reloj = useRef({ s: 0, t: 0, tocando: false });
  /** Lo que espera en la sesión en directo: un play que empieza luego y mirar si de verdad suena */
  const esperas = useRef<{ arranque?: ReturnType<typeof setTimeout>; sonido?: ReturnType<typeof setTimeout> }>({});
  // Dónde acaban los instrumentos del escenario y lo de arriba: el panel de mandos empieza debajo.
  const [pie, setPie] = useState(0);
  const [finArriba, setFinArriba] = useState(0);
  const arriba = useRef<HTMLDivElement>(null);
  // PC e iPad tumbado: el estudio entero a la izquierda y los mandos en una columna a la derecha.
  const horizontal = useHorizontal() === true;
  const bloqueo = useRef<BloqueoPantalla | null>(null);

  // Las voces de la canción: las apuntadas y las de sus tomas (aunque este aparato no las tuviera)
  const nVoces = Math.min(MAX_VOCES, Math.max(voces.length, ...tomasCancion.map((t) => vozDe(t) + 1)));
  const vocesTodas = nVoces > voces.length ? [...voces, ...Array.from({ length: nVoces - voces.length }, (_, i) => vozNueva(voces.length + i))] : voces;
  // Las pistas de los músicos (en un equipo) y el canal de cada una
  // (los canales libres de la canción, en el orden de la Mesa: las pistas que no tiene y, después, las que
  // borraste en la vista, para que las voces que ya tenían canal no cambien de canal)
  const libres = [...PISTA_DE_CANAL.filter((i) => pistaVacia(cancion, PISTAS[i].id)), ...PISTA_DE_CANAL.filter((i) => !pistaVacia(cancion, PISTAS[i].id) && quitadas.includes(PISTAS[i].id))];
  const suyas = conMusicos ? voces.flatMap((v, i) => (v.musico ? [{ voz: i, musico: v.musico, clave: claveMusico(v.musico) }] : [])) : [];
  const canalMusico = (clave: string, voz: number): AjustesCanal => {
    if (musicos[clave]) return musicos[clave];
    const l = deAntes ? libres[voz] : undefined;
    if (!deAntes || l === undefined || !deAntes.pistas[l]) return AJUSTES_PISTA;
    return { ...deAntes.pistas[l], volumen: (deAntes.volumen?.[l] ?? 1) ** 2, silencio: deAntes.silencio?.[l] ?? false };
  };
  /** Los canales de los músicos como están ahora (también los de pistas borradas, por si vuelven) */
  const musicosTodos: MusicosMesa = conMusicos ? Object.fromEntries(Object.entries(musicos).filter(([k]) => !esCanalPropio(k))) : { ...musicos };
  for (const s of suyas) musicosTodos[s.clave] = canalMusico(s.clave, s.voz);
  // En un equipo, la pista de cada músico va por su propio canal. Las demás voces, cada una por el canal
  // de una pista libre de la Mesa (con su fader), por orden; si no quedan libres (una canción separada no
  // tiene), en una canción tuya va por uno suyo y en un equipo, junto a las demás tomas (en el orden de la
  // Mesa: la Voz 1 justo al lado de la canción)
  const sinDueno = vocesTodas.flatMap((v, i) => (conMusicos && v.musico ? [] : [i]));
  const canalesVoces = Array.from({ length: MAX_VOCES }, (_, v) =>
    v >= vocesTodas.length ? -1 : conMusicos && vocesTodas[v].musico ? salidaDeMusico(v) : (libres[sinDueno.indexOf(v)] ?? (conMusicos ? -1 : salidaDeMusico(v))),
  );
  /**
   * En una canción tuya, los efectos de cada voz son suyos y de esta canción: van con los canales de los músicos,
   * por su clave (claveCanalVoz). `efectos`: null mientras no los toques (los del canal libre por el que va o, si no
   * va por ninguno, ninguno)
   */
  const propias = conMusicos ? [] : vocesTodas.map((v, voz) => ({ voz, clave: v.canal ? claveCanalVoz(v.canal) : null, efectos: (v.canal && musicosTodos[claveCanalVoz(v.canal)]) || null }));

  const algunSolo = solo.some(Boolean) || suyas.some((s) => soloMusicos.includes(s.clave)) || propias.some((p) => p.clave && soloMusicos.includes(p.clave));
  const callada = (conSolo: boolean) => (algunSolo || soloFuera) && !conSolo;
  const efectivas = PISTAS.map((_, i) => (silencio[i] || callada(solo[i]) ? 0 : volumen[i] * volumen[i]));
  /** Las de las pistas y, detrás, las de los músicos y las de tus voces con canal suyo (por su número de voz: salidaDeMusico) */
  const ganancias = [...efectivas, ...Array.from({ length: MAX_VOCES }, () => 0)];
  // (el volumen de una voz tuya y su silencio van con sus tomas: mezclaVoces)
  for (const p of propias) if (canalesVoces[p.voz] === salidaDeMusico(p.voz)) ganancias[salidaDeMusico(p.voz)] = callada(!!p.clave && soloMusicos.includes(p.clave)) ? 0 : 1;
  for (const s of suyas) ganancias[salidaDeMusico(s.voz)] = musicosTodos[s.clave].silencio || callada(soloMusicos.includes(s.clave)) ? 0 : musicosTodos[s.clave].volumen;
  const claveGanancias = ganancias.join(",");
  const trozoValido = desde !== null && hasta !== null && hasta - desde >= TROZO_MINIMO;
  // La marca de inicio manda al tocar y al parar, salvo si se repite un trozo (entonces manda el trozo)
  const marcaVale = inicio !== null && !(repetir && trozoValido);
  /** Lo mismo, al día para cuando acaba de cargar la canción */
  const marcaAhora = useRef<number | null>(null);
  useEffect(() => {
    marcaAhora.current = marcaVale ? inicio : null;
  });
  // Luz de cada foco del escenario: apagado si la pista no suena, y más tenue con menos volumen.
  const luces = PISTAS.map((_, i) => (efectivas[i] === 0 ? 0 : 0.35 + 0.65 * Math.min(1, volumen[i])));

  useEffect(() => {
    const el = arriba.current;
    if (!el) return;
    const medir = () => setFinArriba(el.offsetTop + el.offsetHeight);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cargar las pistas del aparato y montar el reproductor.
  useEffect(() => {
    const r = new Reproductor(true);
    rep.current = r;
    tocarAlCargar.current = false;
    posicion.poner(0);
    tomasAhora.current = [];
    clipsAhora.current = [];
    autoAhora.current = {};
    entrenador.current = { ...entrenador.current, activo: false, n: 0 };
    let vivo = true;
    // El entrenador: cada tantas vueltas del trozo, un 5 % más rápido, hasta la velocidad de la canción
    r.alDarVuelta = () => {
      const e = entrenador.current;
      if (!e.activo) return;
      e.n += 1;
      if (e.n >= e.cada) {
        e.n = 0;
        setVelocidad((v) => Math.round(Math.min(VEL_MAX, v + 0.05) * 100) / 100);
      }
      setVueltasAqui(e.n);
    };
    r.alCambiar = ({ tocando: t, segundo: s }) => {
      // Al detalle (llega unas 60 veces por segundo): para la sesión en directo
      reloj.current = { s, t: performance.now(), tocando: t };
      if (t !== ultimo.current.tocando || Math.abs(s - ultimo.current.segundo) >= 0.1) {
        ultimo.current = { tocando: t, segundo: s };
        setTocando(t);
        posicion.poner(s);
      }
    };
    (async () => {
      try {
        // Que la canción anterior suelte antes sus pistas: las dos a la vez no caben en un móvil
        await Reproductor.libre();
        if (!vivo) return;
        const datos = await leerPistasDeCancion(cancion, () => vivo);
        if (!datos || !vivo) return;
        // Antes de cargar: al reproductor las pistas pasan al hilo de audio y dejan de valer aquí
        setOnda(ondaDe(datos, cancion.frames));
        setOndasPistas(datos.map((d) => ondasDe(d, cancion.frames)));
        await r.cargar(datos, cancion.frames, ganancias);
        if (!vivo) return;
        // Los clips de las pistas, como se dejaron (si nunca se tocaron, cada pista entera en su fila)
        const guardada = await leerCancion(cancion.id).catch(() => null);
        if (!vivo) return;
        const clips = clipsDeCancion({ frames: cancion.frames, vacias: cancion.vacias, clipsPistas: guardada?.clipsPistas });
        clipsAhora.current = clips;
        setClipsPistas(clips);
        // (los sonidos unidos que usan los clips: al reproductor y a la vista, con su onda)
        const unidas = guardada?.fuentesClips ?? [];
        const framesU: number[] = [];
        const ondasU: Ondas[] = [];
        unidasEnRep.current = [];
        for (let i = 0; i < unidas.length; i++) {
          const clave = unidas[i];
          if (!clave || !clips.some((c) => c.fuente === PISTAS.length + i)) continue;
          const blob = await leerSonidoUnido(cancion.id, clave).catch(() => null);
          if (!vivo) return;
          if (!blob) continue;
          const d = await leerWav(blob);
          framesU[i] = d.length >> 1;
          ondasU[PISTAS.length + i] = ondasDe(d);
          r.ponerUnida(PISTAS.length, i, d);
          unidasEnRep.current[i] = clave;
        }
        if (framesU.length) {
          setFramesUnidas(framesU);
          setOndasPistas((o) => (o ? Object.assign([...o], ondasU) : o));
        }
        // (donde se pisan dos trozos: lo que diga la canción; sin dato, suena el de encima)
        setJuntos(!!guardada?.juntos);
        r.solape(!!guardada?.juntos);
        // (la automatización de volumen y los candados, como se dejaron)
        const au = limpiarAutomatizacion(guardada?.automatizacion);
        autoAhora.current = au;
        setAuto(au);
        mandarAuto(r, au);
        setBloqueadas(Array.isArray(guardada?.bloqueadas) ? guardada.bloqueadas.filter((k) => typeof k === "string") : []);
        setQuitadas(Array.isArray(guardada?.quitadas) ? guardada.quitadas.filter((k) => PISTAS.some((p) => p.id === k)) : []);
        if (!sonDeFabrica(clips, cancion)) r.ponerClips(porFilas(clips));
        // Tus tomas añadidas: al reproductor, después de las pistas (si alguna falla, sin ella)
        // (de las apartadas en su grupo, solo la ficha: suenan al elegirlas)
        const guardadas = await leerTomasDeCancion(cancion.id).catch(() => null);
        if (!vivo) return;
        if (guardadas?.suenan.length) r.ponerTomas(guardadas.suenan.map(({ ficha, datos: d }) => ({ id: ficha.id, datos: d, desde: ficha.desde, ganancia: gananciaDeToma(ficha), voz: vozDe(ficha) })));
        tomasAhora.current = guardadas?.fichas ?? [];
        setTomasCancion(tomasAhora.current);
        r.ponerLargo(largoConClips(cancion.frames, clips, tomasAhora.current));
        setCargando(false);
        // (el sonido de tomas que ya no usa nadie: borradas, o de antes de un cambio)
        void limpiarAudiosSueltos(cancion.id).catch(() => undefined);
        // Con marca de inicio, la canción se abre en ella (de ahí tocará el espacio)
        const m = marcaAhora.current;
        if (m !== null && m < cancion.duracion) {
          r.ir(m);
          posicion.poner(m);
          reloj.current = { ...reloj.current, s: m, t: performance.now() };
        } else if (!cancion.proyecto && !soloMesa && !tocarAlCargar.current) {
          // Sin marca: sigue donde la dejaste (lib/pistas/posicionGuardada), con un aviso para volver al principio
          const s = leerPosicion(cancion.id);
          if (s !== null && s > 5 && s < cancion.duracion - 10) {
            r.ir(s);
            posicion.poner(s);
            reloj.current = { ...reloj.current, s, t: performance.now() };
            setSeguias(s);
          }
        }
        if (tocarAlCargar.current) {
          tocarAlCargar.current = false;
          setEsperaTocar(false);
          void r.tocar();
        }
      } catch (e) {
        if (vivo) setError((e as Error).message || "No se han podido abrir las pistas.");
      }
    })();
    const espera = esperas.current;
    return () => {
      vivo = false;
      // Un play de la sesión que iba a empezar luego ya no es para esta canción
      clearTimeout(espera.arranque);
      clearTimeout(espera.sonido);
      // Lo que quedara por guardar de las tomas de esta canción, ya
      if (fichasPendientes.current) {
        clearTimeout(fichasPendientes.current.t);
        fichasPendientes.current.escribir();
      }
      r.cerrar();
      rep.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancion.id, cancion.frames, sinLimpiar]);

  useEffect(() => {
    rep.current?.ganancias(claveGanancias.split(",").map(Number));
  }, [claveGanancias]);

  useEffect(() => {
    if (!cargando) rep.current?.velocidad(velocidad);
  }, [velocidad, cargando]);

  useEffect(() => {
    if (!cargando) rep.current?.tono(tono);
  }, [tono, cargando]);

  useEffect(() => {
    if (!cargando) rep.current?.tempoClick(click);
  }, [click, cargando]);

  useEffect(() => {
    if (!cargando) rep.current?.rutaClick(oirClick && click ? "juntos" : "no");
  }, [oirClick, click, cargando]);

  useEffect(() => {
    if (cargando) return;
    if (repetir && trozoValido) rep.current?.bucle(desde, hasta as number);
    else rep.current?.bucle(null);
  }, [repetir, trozoValido, desde, hasta, cargando]);

  // Pantalla encendida mientras suena.
  useEffect(() => {
    if (!tocando) return;
    let vivo = true;
    mantenerPantalla().then((b) => {
      if (vivo) bloqueo.current = b;
      else b?.release().catch(() => undefined);
    });
    return () => {
      vivo = false;
      bloqueo.current?.release().catch(() => undefined);
      bloqueo.current = null;
    };
  }, [tocando]);

  // Al parar la canción se para también la toma que estuvieras escuchando
  useEffect(() => {
    if (!tocando) rep.current?.pararToma();
  }, [tocando]);

  // Se guarda lo de esta canción (para la próxima vez y para el repertorio)
  useEffect(() => {
    guardarAjustesCancion(cancion.id, { volumen, silencio, velocidad, tono, marcas, click, inicio, voces, vozRec, letra, musicos });
  }, [cancion.id, volumen, silencio, velocidad, tono, marcas, click, inicio, voces, vozRec, letra, musicos]);

  /** Las voces, al día (al grabar dos pistas seguidas, antes de repintar) */
  const vocesAhora = useRef(vocesTodas);
  useEffect(() => {
    vocesAhora.current = vocesTodas;
  });
  // Cuánto suena cada voz y a qué lado: al reproductor (y al guardar la mezcla)
  const sonidoVoces = JSON.stringify(mezclaVoces(vocesTodas));
  useEffect(() => {
    if (!cargando) rep.current?.ponerVoces(JSON.parse(sonidoVoces));
  }, [sonidoVoces, cargando]);
  const claveCanales = canalesVoces.join(",");
  useEffect(() => {
    if (!cargando) rep.current?.ponerCanalesVoces(claveCanales.split(",").map(Number));
  }, [claveCanales, cargando]);
  // Los efectos del canal de cada músico y de cada voz tuya, al reproductor (solo los que cambian). También al moverse REV o
  // DELAY MASTER, aquí o en otro aparato, que tocan los de todos los canales
  const efectosPuestos = useRef<{ rep: Reproductor | null; de: Map<number, string> }>({ rep: null, de: new Map() });
  const sonarMusicos = () => {
    const r = rep.current;
    if (!r || cargando) return;
    if (efectosPuestos.current.rep !== r) efectosPuestos.current = { rep: r, de: new Map() };
    const puestos = efectosPuestos.current.de;
    const maestros = leerAjustesMesa().maestros;
    const poner = (salida: number, canal: AjustesCanal) => {
      const a = conMaestros({ ...canal, volumen: 1, silencio: false }, maestros);
      const huella = JSON.stringify(a);
      if (puestos.get(salida) === huella) return;
      puestos.set(salida, huella);
      r.aplicarPista(salida, a);
    };
    for (const s of suyas) poner(salidaDeMusico(s.voz), musicosTodos[s.clave]);
    const enLibre = new Set<number>();
    for (const p of propias) {
      const c = canalesVoces[p.voz];
      if (c >= PISTAS.length) poner(c, p.efectos ?? AJUSTES_PISTA);
      else if (c >= 0 && p.efectos) {
        enLibre.add(c);
        poner(c, p.efectos);
      }
    }
    // (un canal de la canción por el que ya no va una voz con sus efectos: vuelven los suyos)
    for (const c of [...puestos.keys()]) {
      if (c >= PISTAS.length || enLibre.has(c)) continue;
      puestos.delete(c);
      r.aplicarPista(c, conMaestros(leerAjustesPistas(PISTAS.length)[c], maestros));
    }
  };
  const claveMusicos = JSON.stringify([musicosTodos, propias.map((p) => p.clave)]);
  useEffect(() => {
    sonarMusicos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveMusicos, claveCanales, cargando]);
  const alMoverMaestros = useRef<() => void>(() => undefined);
  /** Los canales de los músicos, al día (varios cambios seguidos, antes de repintar) */
  const musicosAhora = useRef<MusicosMesa>({});
  useEffect(() => {
    alMoverMaestros.current = sonarMusicos;
    musicosAhora.current = musicosTodos;
  });
  useEffect(() => {
    const f = () => {
      // (quien avisa ha podido poner los de la pista en el canal de una voz con los suyos: se ponen otra vez)
      const { de } = efectosPuestos.current;
      for (const c of de.keys()) if (c < PISTAS.length) de.set(c, "");
      alMoverMaestros.current();
    };
    window.addEventListener(EVENTO_AJUSTES, f);
    return () => window.removeEventListener(EVENTO_AJUSTES, f);
  }, []);
  /** Los canales que llegan (del proyecto, de otro aparato o de una mezcla guardada): mandan sobre los de aquí */
  const ponerMusicos = useCallback((nuevos: MusicosMesa) => {
    musicosAhora.current = { ...musicosAhora.current, ...nuevos };
    setMusicos(musicosAhora.current);
  }, []);
  /** Mueves tú algo del canal de un músico: suena aquí y en los demás aparatos */
  const cambiarMusico = (clave: string, f: (a: AjustesCanal) => AjustesCanal) => {
    const a = f(musicosAhora.current[clave] ?? AJUSTES_PISTA);
    ponerMusicos({ [clave]: a });
    compartirMusico(clave, a);
  };
  /** El número de canal de una voz tuya; si aún no tiene, se le da (y a las demás) */
  const claveDeVoz = (v: number): string | null => {
    const lista = conCanales(vocesAhora.current, Object.keys(musicosAhora.current));
    if (lista !== vocesAhora.current) {
      vocesAhora.current = lista;
      setVoces(lista);
    }
    const canal = lista[v]?.canal;
    return canal ? claveCanalVoz(canal) : null;
  };
  /** Cambias los efectos de una voz tuya: la primera vez, a partir de los que se le oyen */
  const cambiarEfectosVoz = (v: number, f: (a: AjustesCanal) => AjustesCanal) => {
    const clave = claveDeVoz(v);
    if (!clave) return;
    const c = canalesVoces[v];
    const antes = musicosAhora.current[clave] ?? (c >= 0 && c < PISTAS.length ? leerAjustesPistas(PISTAS.length)[c] : AJUSTES_PISTA);
    ponerMusicos({ [clave]: { ...f(antes), volumen: 1, silencio: false } });
  };
  /** Lo de una voz tuya que no está en su fila: sus efectos (null: los del canal por el que va) y su solo */
  const deVozPropia = (v: number) => {
    const p = propias[v];
    if (!p) return null;
    const c = canalesVoces[v];
    const enPista = c >= 0 && c < PISTAS.length;
    return {
      efectos: p.efectos ?? (enPista ? null : AJUSTES_PISTA),
      onEfectos: (f: (a: AjustesCanal) => AjustesCanal) => cambiarEfectosVoz(v, f),
      solo: enPista ? !!solo[c] : !!p.clave && soloMusicos.includes(p.clave),
      onSolo: () => {
        if (enPista) return setSolo((s) => cambiar(s, c));
        const clave = claveDeVoz(v);
        if (clave) soloDeMusico(clave);
      },
    };
  };
  /** La voz que va por el canal de la pista `i` (o −1) */
  const vozDeCanal = (i: number) => canalesVoces.indexOf(i);
  const nombreVoz = (v: number) => vocesTodas[v]?.nombre.trim() || `Voz ${v + 1}`;
  /** REC graba en esa voz (si es la siguiente a la última, se añade) */
  const elegirVozRec = (i: number) => {
    const v = Math.max(0, Math.min(MAX_VOCES - 1, Math.floor(i)));
    if (v >= vocesTodas.length) setVoces([...vocesTodas, ...Array.from({ length: v + 1 - vocesTodas.length }, (_, k) => vozNueva(vocesTodas.length + k))]);
    else if (vocesTodas !== voces) setVoces(vocesTodas);
    setVozRec(v);
  };
  const cambiarVoz = (i: number, cambio: Partial<VozCancion>) => setVoces(vocesTodas.map((v, k) => (k === i ? { ...v, ...cambio } : v)));
  /** La pista de un músico, callada o no: lo mismo en su canal de la Mesa y en su fila de la vista de pistas */
  const musicoCallado = (voz: number, clave: string) => musicosTodos[clave].silencio || !!voces[voz]?.silencio;
  const callarMusico = (voz: number, clave: string) => {
    if (!musicoCallado(voz, clave)) return cambiarMusico(clave, (a) => ({ ...a, silencio: true }));
    if (voces[voz]?.silencio) cambiarVoz(voz, { silencio: false });
    if (musicosTodos[clave].silencio) cambiarMusico(clave, (a) => ({ ...a, silencio: false }));
  };
  const soloDeMusico = (clave: string) => setSoloMusicos((l) => (l.includes(clave) ? l.filter((k) => k !== clave) : [...l, clave]));
  /** Las pistas de los músicos como canales, para la Mesa */
  const musicosEnMesa: CanalDeMusico[] | undefined = conMusicos
    ? suyas.map((s) => ({
        clave: s.clave,
        nombre: nombreVoz(s.voz),
        quien: { iniciales: iniciales(s.musico.nombre), color: colorDe(s.musico.uid) },
        salida: salidaDeMusico(s.voz),
        c: { ...musicosTodos[s.clave], silencio: musicoCallado(s.voz, s.clave) },
        solo: soloMusicos.includes(s.clave),
        onCanal: (f) => cambiarMusico(s.clave, f),
        onSilencio: () => callarMusico(s.voz, s.clave),
        onSolo: () => soloDeMusico(s.clave),
      }))
    : undefined;
  /** Las voces para la vista de pistas: las de los músicos, calladas también si lo está su canal */
  const vocesVista = suyas.length ? vocesTodas.map((v, i) => (conMusicos && v.musico ? { ...v, silencio: musicoCallado(i, claveMusico(v.musico)) } : v)) : vocesTodas;
  const cambiarVozEnVista = (i: number, cambio: Partial<VozCancion>) => {
    const s = suyas.find((x) => x.voz === i);
    if (!s || cambio.silencio === undefined) return cambiarVoz(i, cambio);
    if (cambio.silencio !== musicoCallado(i, s.clave)) callarMusico(i, s.clave);
  };

  // ---- El click: el pulso sale de la batería (los golpes y el compás) y del bajo (el 1) ----
  // La canción que hay ahora: si se cambia mientras se busca el pulso de otra, ese ya no vale
  const idVivo = useRef(cancion.id);
  useEffect(() => {
    idVivo.current = cancion.id;
  }, [cancion.id]);
  // `oir`: que suene ya (al pedirlo con el botón); el que busca solo la Mesa no lo enciende.
  const sacarElPulso = async (oir = true) => {
    const id = cancion.id;
    const habia = click;
    setBuscandoPulso("buscando");
    await new Promise((r) => setTimeout(r, 40)); // que se vea «Buscando…» antes de la cuenta
    let p: ClickCancion | null = null;
    try {
      p = await pulsoDeCancion(cancion);
    } catch {
      /* sin pulso */
    }
    if (idVivo.current !== id) return;
    if (p) {
      setClick(p);
      if (oir) setOirClick(true);
      setBuscandoPulso("no");
    } else if (habia) {
      // No sale otro: se queda el que había (apuntado como visto, para no buscarlo cada vez)
      setClick({ ...habia, v: VERSION_PULSO });
      setBuscandoPulso("no");
    } else setBuscandoPulso("sin");
  };
  // En la Mesa, el metrónomo va con el ritmo y el compás de la canción: si aún no los tiene (o los
  // sacó un análisis anterior, que no miraba el compás ni el bajo), se buscan solos (en otro hilo, un
  // momento después de abrirla para no estorbar a la entrada)
  const faltaPulso = !click || pulsoAnticuado(click, VERSION_PULSO);
  useEffect(() => {
    // (también al abrir la vista de pistas: sus líneas del compás y el imán de la cuadrícula lo usan)
    if (!(verMesa || verFilas) || cargando || !faltaPulso || buscandoPulso !== "no") return;
    // (en el móvil, algo más tarde: que antes se haya devuelto la memoria que pidió abrir la canción)
    const t = setTimeout(() => void sacarElPulso(false), esMovil() ? 3000 : 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verMesa, verFilas, cargando, faltaPulso, buscandoPulso]);
  const SIGUIENTE_COMPAS: Record<number, number> = { 4: 3, 3: 2, 2: 6, 6: 4 };
  // ---- Tus tomas añadidas a la canción ----
  const ponerTomas = (lista: TomaCancion[]) => {
    tomasAhora.current = lista;
    setTomasCancion(lista);
  };
  /** Guarda las fichas (volumen, silencio) en el aparato; con `espera`, cuando dejes de mover el mando. */
  const apuntarFichas = (lista: TomaCancion[], espera = 0) => {
    const id = cancion.id;
    if (fichasPendientes.current) clearTimeout(fichasPendientes.current.t);
    const escribir = () => {
      fichasPendientes.current = null;
      void actualizarCancion(id, { tomas: lista }).catch(() => undefined);
    };
    if (!espera) return escribir();
    fichasPendientes.current = { t: setTimeout(escribir, espera), escribir };
  };
  /** Antes de añadir o borrar: que lo pendiente quede escrito (y no pise después la lista nueva) */
  const soltarFichas = () => {
    const p = fichasPendientes.current;
    if (!p) return;
    clearTimeout(p.t);
    p.escribir();
  };
  const cambiarToma = (idToma: string, cambio: (t: TomaCancion) => TomaCancion, espera = 0) => {
    const lista = tomasAhora.current.map((t) => (t.id === idToma ? cambio(t) : t));
    ponerTomas(lista);
    const t = lista.find((x) => x.id === idToma);
    if (t) rep.current?.gananciaToma(idToma, gananciaDeToma(t));
    apuntarFichas(lista, espera);
  };
  const volumenToma = (idToma: string, v: number) => cambiarToma(idToma, (t) => ({ ...t, volumen: Math.max(0, Math.min(1.5, v)) }), 400);
  const silencioToma = (idToma: string) => cambiarToma(idToma, (t) => ({ ...t, silencio: !t.silencio }));
  const nombreToma = (idToma: string, nombreNuevoToma: string) => {
    const limpio = nombreNuevoToma.trim().slice(0, 40);
    if (limpio) cambiarToma(idToma, (t) => ({ ...t, nombre: limpio }));
  };
  /** Lleva la toma a otro sitio (fotograma de la canción): arrastrándola en la vista de pistas */
  /** Lleva tomas a otro sitio (arrastrándolas en la vista de pistas): una, o una carpeta entera. Apunta cuánto se han movido desde donde se grabaron. */
  const sitioTomas = (cambios: { id: string; desde: number }[]) => {
    // (lo que se mueve cada una: «Lo mejor» corre sus trozos lo mismo que las tomas de las que salen)
    const paso = new Map(cambios.map((c) => [c.id, Math.max(0, Math.round(c.desde)) - (tomasAhora.current.find((t) => t.id === c.id)?.desde ?? 0)]));
    const lista = tomasAhora.current.map((t) => {
      const c = cambios.find((x) => x.id === t.id);
      if (!c) return t;
      const original = t.desde - Math.round(((t.movida ?? 0) / 1000) * FRECUENCIA);
      const desde = Math.max(0, Math.round(c.desde));
      const corre = t.trozos?.map((z) => paso.get(z.toma)).find((v) => v !== undefined) ?? 0;
      return {
        ...t,
        desde,
        movida: Math.round(((desde - original) / FRECUENCIA) * 1000),
        ...(t.trozos && corre ? { trozos: t.trozos.map((z) => ({ ...z, desde: z.desde + corre, hasta: z.hasta + corre })) } : {}),
      };
    });
    ponerTomas(lista);
    for (const c of cambios) {
      const t = lista.find((x) => x.id === c.id);
      if (t) rep.current?.moverToma(t.id, t.desde);
    }
    apuntarFichas(lista);
  };
  /** Mueve la toma `ms` milisegundos (positivo: suena después); con 0, vuelve a donde se grabó. */
  const moverToma = (idToma: string, ms: number) => {
    const antes = tomasAhora.current.find((t) => t.id === idToma);
    if (!antes) return;
    const ya = antes.movida ?? 0;
    // (de 10 en 10 ms, hasta medio segundo; si se llevó más lejos arrastrándola, desde ahí)
    const movida = ms === 0 ? 0 : Math.abs(ya) > 500 ? ya + ms : Math.max(-500, Math.min(500, ya + ms));
    const paso = Math.round(((movida - (antes.movida ?? 0)) / 1000) * FRECUENCIA);
    const desde = Math.max(0, antes.desde + paso);
    cambiarToma(idToma, (t) => ({ ...t, desde, movida }), 400);
    rep.current?.moverToma(idToma, desde);
  };
  /** El equipo de la canción está terminado: ya no se graba ni se cambia nada (se pone al saberlo, más abajo) */
  const cerradoRef = useRef(false);
  /**
   * Guarda con la canción una toma grabada con ella. Si se pisa con lo tuyo que suena (y no es otra capa),
   * va a su carpeta: si lo tapa entero, como «la buena» (lo de antes se aparta, sin borrarse); si solo un
   * trozo, «Lo mejor» se compone con la nueva en su trozo y lo de antes en lo demás (como en Logic).
   */
  const grabarToma = async (
    toma: Toma,
    capa: boolean,
    grupo?: string,
    conPiano = false,
  ): Promise<{ error: string } | { enGrupo: boolean; grupo: string; enTrozo: boolean; aviso: string | null; pista: string }> => {
    if (cerradoRef.current) return { error: "Este equipo está terminado: ya no se puede grabar." };
    const id = cancion.id;
    soltarFichas();
    try {
      const yo = miMusico?.uid ?? cosasProyecto?.yo;
      // En un equipo, a tu pista: si aún no la tienes con este instrumento, sale ahora. Lo tocado en el
      // piano va a la pista del piano y, si estaba enchufado, lo de la otra entrada, a la suya
      const d = toma.notas ? destinoDe("piano", vocesAhora.current) : conPiano ? destinoDe("otra", vocesAhora.current) : destinoDe("rec", vocesAhora.current);
      const { voz, musico } = d;
      if (voz >= MAX_VOCES) return { error: `Ya hay ${MAX_VOCES} pistas en la canción: borra alguna que no uses en la vista de pistas.` };
      const nombrePista = d.nombre;
      if (d.nuevas) {
        vocesAhora.current = d.nuevas;
        setVoces(d.nuevas);
      }
      const mia = (t: TomaCancion) => (t.musico ? t.musico.uid === yo : !t.proyecto || t.proyecto.autor === yo);
      const { ficha, datos, apartadas, enTrozo } = await guardarTomaGrabada(id, toma, tomasAhora.current, { capa, grupo, voz, mia, musico });
      if (idVivo.current !== id) return { enGrupo: false, grupo: grupoDeToma(ficha), enTrozo: false, aviso: null, pista: nombrePista };
      if (toma.notas) ponerConNotas((ya) => new Set([...ya, fuenteDeToma(ficha)]));
      for (const a of apartadas) rep.current?.quitarToma(a);
      if (!ficha.aparte) rep.current?.ponerToma({ id: ficha.id, datos, desde: ficha.desde, ganancia: gananciaDeToma(ficha), voz: vozDe(ficha), fundidos: fundidosDeToma(ficha) });
      ponerTomas([...tomasAhora.current.map((t) => (apartadas.includes(t.id) ? { ...t, aparte: true } : t)), ficha]);
      // Solo un trozo: «Lo mejor» con ella en lo que grabaste (si no se puede, se queda guardada aparte en su carpeta)
      const motivo = enTrozo && ficha.grupo ? await entrarEnTrozo(ficha.grupo, ficha) : null;
      return { enGrupo: !!ficha.grupo, grupo: grupoDeToma(ficha), enTrozo, aviso: motivo ? `Guardada aparte en su carpeta, pero no ha podido sonar: ${motivo}` : null, pista: nombrePista };
    } catch (e) {
      const m = (e as Error).message || "";
      return { error: /quota|QuotaExceeded/i.test(m) ? "No cabe en el aparato: borra tomas o canciones que no uses." : m || "No se ha podido guardar la toma." };
    }
  };
  /**
   * Pone a sonar una toma apartada: con `sola`, en lugar de la de su grupo (pasa a ser «la buena» y la
   * otra se aparta); si no, además de ella (sale del grupo: otra capa). Devuelve el motivo si no se puede.
   */
  const sonarToma = async (idToma: string, sola: boolean): Promise<string | null> => {
    const t = tomasAhora.current.find((x) => x.id === idToma);
    if (!t || !t.aparte) return null;
    const grupo = grupoDeToma(t);
    const ocupa = sola && tomasAhora.current.some((x) => !x.aparte && grupoDeToma(x) === grupo);
    if (!ocupa && queSuenan(tomasAhora.current).length >= MAX_TOMAS_CANCION) return `Ya suenan ${MAX_TOMAS_CANCION} tomas en esta canción: borra o calla alguna para que suene otra.`;
    const id = cancion.id;
    let datos: Int16Array;
    try {
      datos = await sonidoDeToma(id, t);
    } catch (e) {
      return (e as Error).message || "No se ha podido leer esa toma.";
    }
    if (idVivo.current !== id) return null;
    // (con la lista de ahora: puede haber cambiado mientras se leía)
    const apartadas = sola ? tomasAhora.current.filter((x) => x.id !== idToma && !x.aparte && grupoDeToma(x) === grupo).map((x) => x.id) : [];
    const capa = idNuevo();
    const lista = tomasAhora.current.map((x) =>
      x.id === idToma ? { ...x, aparte: false, frames: datos.length >> 1, ...(sola ? {} : { grupo: capa }) } : apartadas.includes(x.id) ? { ...x, aparte: true } : x,
    );
    const elegida = lista.find((x) => x.id === idToma);
    if (!elegida) return null;
    for (const a of apartadas) rep.current?.quitarToma(a);
    rep.current?.ponerToma({ id: idToma, datos, desde: elegida.desde, ganancia: gananciaDeToma(elegida), voz: vozDe(elegida), fundidos: fundidosDeToma(elegida) });
    soltarFichas();
    ponerTomas(lista);
    apuntarFichas(lista);
    return null;
  };
  /** Lo que cambia el sonido de las tomas va de uno en uno (si tocas dos cosas seguidas, la segunda espera) */
  const enCola = <T,>(hacer: () => Promise<T>): Promise<T> => {
    const vez = colaLoMejor.current.then(hacer, hacer);
    colaLoMejor.current = vez.catch(() => undefined);
    return vez;
  };
  /** El archivo entero de una toma (guardado a mano: varias tomas pueden salir del mismo) */
  const enteraDe = async (t: TomaCancion) => {
    const clave = `${cancion.id}:${fuenteDeToma(t)}`;
    let datos = fuentesTomas.current.get(clave);
    if (!datos) {
      datos = await sonidoEntero(cancion.id, t);
      fuentesTomas.current.set(clave, datos);
    }
    return datos;
  };
  /** Lo que suena de una toma: su ventana en su archivo (no pasarlo al reproductor: puede ser el guardado) */
  const fuenteDe = async (t: TomaCancion) => ventanaDe(await enteraDe(t), t).datos;
  /** Las notas de lo que suena de una toma de piano (null: no es de piano) */
  const notasDe = async (t: TomaCancion): Promise<NotasPiano | null> => {
    const n = await leerNotasToma(cancion.id, fuenteDeToma(t)).catch(() => null);
    return n && ventanaNotas(n, lecturaDeToma(t), lecturaDeToma(t) + t.frames);
  };
  /** Las partituras ya escuchadas (por toma o pista, instrumento y pulso): volver a la pestaña no las repite */
  const partituras = useRef(new Map<string, Partitura>());
  /** Lo que se le ha oído a la última guitarra: con otra afinación o cejilla se escribe otra vez sin volver a escucharla */
  const guitarraOida = useRef<{ clave: string; o: Oido } | null>(null);
  /** Escucha un sonido y lo escribe en los compases de la canción */
  const escribirPartitura = async (
    datos: Int16Array,
    instrumento: InstrumentoPartitura,
    empieza: number,
    c: ClickCancion,
    la4: number,
    progreso: (p: number, texto?: string) => void,
    claveNube: string,
    aire?: number[],
  ): Promise<Partitura> => {
    // (la guitarra toca varias notas a la vez: la escucha el lector de acordes)
    if (instrumento === "guitarra") {
      const ya = guitarraOida.current;
      const o = ya?.clave === claveNube ? ya.o : await escucharAcordes(datos, progreso);
      guitarraOida.current = { clave: claveNube, o };
      return partituraDeAcordes(o, instrumento, empieza, c, la4, aire);
    }
    if (instrumento === "piano") return partituraDeAcordes(await escucharAcordes(datos, progreso), instrumento, empieza, c, la4);
    // (la batería, solo en la gráfica gratis: el oído del aparato no sabe de golpes)
    if (instrumento === "bateria") {
      if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("La partitura de la batería se lee en la gráfica gratis, y para eso hace falta conexión.");
      if (!nubeDisponible()) throw new Error("Se han acabado tus usos gratis de hoy en la gráfica: la partitura de la batería tendrá que esperar a mañana.");
      try {
        const { notas, credito } = await notasDeLaNube(claveNube, datos, instrumento, progreso);
        return partituraDeGolpes(notas, empieza, c, credito);
      } catch (e) {
        if (e instanceof ErrorNube && e.motivo === "cupo") throw new Error("Se han acabado tus usos gratis de hoy en la gráfica: la partitura de la batería tendrá que esperar a mañana.");
        throw new Error("La gráfica no ha podido leer la batería ahora: vuelve a probar en un rato.");
      }
    }
    // (el bajo, mejor en la gráfica gratis; sin conexión o sin minutos, con el oído de aquí)
    if (seLeeEnLaNube(instrumento))
      try {
        const { notas, credito } = await notasDeLaNube(claveNube, datos, instrumento, progreso);
        return partituraDeNotasNube(notas, instrumento, empieza, c, credito);
      } catch (e) {
        // (lo de siempre, con el aviso de por qué no va en la gráfica)
        const porQue = e instanceof ErrorNube && e.motivo === "cupo" ? "Se han acabado tus usos gratis de hoy en la gráfica" : "La gráfica no ha podido";
        const conAviso = (x: number) => progreso(x, `${porQue}: la escucho en este aparato…`);
        conAviso(0);
        const { f0, ataques } = await escuchar(datos, instrumento, conAviso);
        return { ...partituraDe(f0, ataques, instrumento, empieza, c, la4), porQueAqui: `${porQue}: la he escrito con el oído de este aparato.` };
      }
    const { f0, ataques } = await escuchar(datos, instrumento, progreso);
    return partituraDe(f0, ataques, instrumento, empieza, c, la4);
  };
  /** La partitura de una toma (como suena: afinada, si lo está) o de una pista de la canción, en sus compases */
  const partituraDeFuente = async (fuente: FuentePartitura, instrumento: InstrumentoPartitura, progreso: (p: number, texto?: string) => void, deNuevo = false, aire?: number[]): Promise<Partitura | string> => {
    // (la corregida a mano, si la hay; «Volver a escuchar» se la salta)
    const corregida = deNuevo ? null : leerPartitura(cancion.id, fuente, instrumento);
    if (corregida) return corregida;
    const c = click;
    if (!c || c.golpes.length < 2)
      return buscandoPulso === "buscando"
        ? "Estoy sacando el pulso de la canción: en un momento podrás ver la partitura (vuelve a tocar «Partitura»)."
        : "Para escribir la partitura hace falta el pulso de la canción, y esta no tiene un pulso claro.";
    const la4 = leerPreferencias().la4;
    const pulsoClave = `${c.golpes.length}:${c.golpes[0]}:${c.uno}:${c.compas}${aire ? `:${aire.join()}` : ""}`;
    try {
      if ("toma" in fuente) {
        const t = tomasAhora.current.find((x) => x.id === fuente.toma);
        if (!t) return "Esa toma ya no está.";
        const clave = `${cancion.id}:t:${fuenteDeToma(t)}:${lecturaDeToma(t)}:${t.frames}:${t.desde}:${t.ver ?? ""}:${instrumento}:${pulsoClave}`;
        const ya = partituras.current.get(clave);
        if (ya) return ya;
        // (tocada en el piano de Galileo: sus notas se saben, sin escucharla)
        const tocadas = instrumento === "piano" ? await notasDe(t) : null;
        const p = tocadas
          ? partituraTocada(tocadas, t.desde / FRECUENCIA, c)
          : await escribirPartitura(await fuenteDe(t), instrumento, t.desde / FRECUENCIA, c, la4, progreso, `${cancion.id}:t:${fuenteDeToma(t)}:${lecturaDeToma(t)}:${t.frames}:${t.ver ?? ""}`, aire);
        partituras.current.set(clave, p);
        return p;
      }
      const id = PISTAS[fuente.pista]?.id;
      if (!id || pistaVacia(cancion, id)) return "Esa pista está vacía.";
      const clave = `${cancion.id}:p:${id}:${instrumento}:${pulsoClave}`;
      const ya = partituras.current.get(clave);
      if (ya) return ya;
      const audios = await leerAudios(cancion.id, [id]);
      const blob = audios[id];
      if (!blob) return "No encuentro esa pista en este aparato.";
      const datos = await leerWav(blob, cancion.frames);
      const p = await escribirPartitura(datos, instrumento, 0, c, la4, progreso, `${cancion.id}:p:${id}:${cancion.frames}`, aire);
      partituras.current.set(clave, p);
      return p;
    } catch (err) {
      return motivoDe(err, "No se ha podido escuchar esa pista.");
    }
  };
  /** La grabación de esa toma o pista, para oírla a trozos al corregir su partitura */
  const sonidoDeFuente = async (fuente: FuentePartitura): Promise<LectorTrozos> => {
    const m = (s: number) => Math.round(s * FRECUENCIA);
    if ("toma" in fuente) {
      const t = tomasAhora.current.find((x) => x.id === fuente.toma);
      if (!t) throw new Error("Esa toma ya no está.");
      const datos = await fuenteDe(t);
      return async (desde, hasta) => recorte(datos, m(desde) - t.desde, m(hasta) - t.desde);
    }
    const id = PISTAS[fuente.pista]?.id;
    const blob = id && (await leerAudios(cancion.id, [id]))[id];
    if (!blob) throw new Error("No encuentro esa pista en este aparato.");
    // (las que guarda el aparato se leen a trozos; las que llegan en MP3, enteras)
    let entera: Int16Array | null = null;
    if (!(await leerTrozoWav(blob, 0, 1))) entera = await leerWav(blob, cancion.frames);
    return async (desde, hasta) => {
      const [a, b] = [m(desde), m(hasta)];
      const trozo = entera ? null : await leerTrozoWav(blob, a, b);
      return trozo ? recorte(trozo, Math.min(0, a), Math.min(0, a) + b - a) : recorte(entera ?? new Int16Array(0), a, b);
    };
  };
  const motivoDe = (e: unknown, si: string) => {
    const m = (e as Error)?.message || "";
    return /quota|QuotaExceeded/i.test(m) ? "No cabe en el aparato: borra tomas o canciones que no uses." : m || si;
  };
  /**
   * Compone y guarda «Lo mejor» de una carpeta con esos trozos (en lugar de `antes`, si lo había).
   * Con `sonar`, pasa a ser la que suena de la carpeta; si no, se queda como estaba `antes`.
   */
  const montarLoMejor = async (grupo: string, trozos: Trozo[], antes: TomaCancion | undefined, sonar: boolean, igualado?: boolean): Promise<string | null> => {
    const id = cancion.id;
    const g = tomasAhora.current.filter((t) => grupoDeToma(t) === grupo);
    // (las de piano, con su fuerza tal cual: tocar un trozo más suave es tocar, no grabar flojo)
    const igualar = igualado ?? (antes ? antes.igualado !== false : !g.some((t) => conNotasAhora.current.has(fuenteDeToma(t))));
    const fuentes = new Map<string, { datos: Int16Array; desde: number; notas: NotasPiano | null }>();
    try {
      for (const z of trozos) {
        if (fuentes.has(z.toma)) continue;
        const t = g.find((x) => x.id === z.toma);
        if (t) fuentes.set(t.id, { datos: await fuenteDe(t), desde: t.desde, notas: await notasDe(t) });
      }
    } catch (e) {
      return motivoDe(e, "No se ha podido leer esa toma.");
    }
    if (idVivo.current !== id) return null;
    // (cada trozo, al nivel de los demás: que no se note que uno se cantó más bajito)
    const { datos, desde } = componer(trozos, fuentes, igualar);
    if (datos.length < 2) return null;
    const notas = componerNotas(trozos, fuentes);
    soltarFichas();
    const ficha: TomaCancion = {
      ...fichaLoMejor(idNuevo(), grupo, Math.max(0, desde + (antes ? corridaDe(antes) : 0)), datos.length >> 1, trozos, antes),
      // (en la voz de su carpeta)
      ...(g.length && vozDe(g[0]) > 0 ? { voz: vozDe(g[0]) } : {}),
      igualado: igualar,
      ...(sonar ? {} : { aparte: antes?.aparte }),
    };
    const apartar = (t: TomaCancion) => sonar && grupoDeToma(t) === grupo && !t.aparte;
    try {
      await guardarTomaCancion(
        id,
        ficha,
        crearWav(datos, FRECUENCIA),
        sonar ? MAX_TOMAS_CANCION : Infinity,
        (lista) => lista.filter((t) => t.id !== antes?.id).map((t) => (apartar(t) ? { ...t, aparte: true } : t)),
        notas,
      );
      if (notas) ponerConNotas((ya) => new Set([...ya, fuenteDeToma(ficha)]));
    } catch (e) {
      return motivoDe(e, "No se ha podido guardar «Lo mejor».");
    }
    if (antes) await borrarTomaCancion(id, antes.id).catch(() => undefined);
    if (idVivo.current !== id) return null;
    for (const t of tomasAhora.current) if (apartar(t) || t.id === antes?.id) rep.current?.quitarToma(t.id);
    if (!ficha.aparte) rep.current?.ponerToma({ id: ficha.id, datos, desde: ficha.desde, ganancia: gananciaDeToma(ficha), voz: vozDe(ficha), fundidos: fundidosDeToma(ficha) });
    ponerTomas([...tomasAhora.current.filter((t) => t.id !== antes?.id).map((t) => (apartar(t) ? { ...t, aparte: true } : t)), ficha]);
    return null;
  };
  /**
   * «Lo mejor» de una carpeta: ese trozo de esa toma sube y se suma a lo elegido (si pisa algo, lo
   * sustituye ahí). Empieza vacío: solo suenan los trozos que eliges, lo demás en silencio. Se compone su
   * sonido, se guarda como una toma más de la carpeta y suena en lugar de las demás. Devuelve el motivo si no se puede.
   */
  const componerTrozo = (grupo: string, nuevo: Trozo): Promise<string | null> =>
    enCola(async () => {
      const g = tomasAhora.current.filter((t) => grupoDeToma(t) === grupo);
      const fuente = g.find((t) => t.id === nuevo.toma && !t.trozos);
      if (!fuente) return null;
      const trozo = { toma: fuente.id, desde: Math.max(Math.round(nuevo.desde), fuente.desde), hasta: Math.min(Math.round(nuevo.hasta), fuente.desde + fuente.frames) };
      if (trozo.hasta - trozo.desde < TROZO_MINIMO_TOMA) return null;
      const antes = g.find((t) => t.trozos);
      const trozos = ponerTrozo(antes?.trozos ?? [], trozo);
      // (sin «Lo mejor» todavía y con la toma entera: que suene esa, sin más)
      if (!antes && trozos.length === 1 && trozos[0].desde <= fuente.desde && trozos[0].hasta >= fuente.desde + fuente.frames) return fuente.aparte ? sonarToma(fuente.id, true) : null;
      if (!g.some((t) => !t.aparte) && queSuenan(tomasAhora.current).length >= MAX_TOMAS_CANCION)
        return `Ya suenan ${MAX_TOMAS_CANCION} tomas en esta canción: borra o calla alguna para que suene otra.`;
      return montarLoMejor(grupo, trozos, antes, true);
    });
  /**
   * Una toma grabada sobre un trozo de lo que suena en su carpeta (como un pinchazo en un estudio):
   * «Lo mejor» con ella en ese trozo y, en lo demás, lo que sonaba (la buena o el «Lo mejor» de antes).
   */
  const entrarEnTrozo = (grupo: string, nueva: TomaCancion): Promise<string | null> =>
    enCola(async () => {
      const g = tomasAhora.current.filter((t) => grupoDeToma(t) === grupo);
      const suena = g.find((t) => !t.aparte && t.id !== nueva.id);
      const base = suena?.trozos ?? (suena ? [{ toma: suena.id, desde: suena.desde, hasta: suena.desde + suena.frames }] : []);
      const trozos = ponerTrozo(base, { toma: nueva.id, desde: nueva.desde, hasta: nueva.desde + nueva.frames });
      // (un «Lo mejor» apartado se sustituye por el nuevo, sin lo que se hubiera movido él por su cuenta)
      const comp = g.find((t) => t.trozos);
      const antes = comp?.trozos && comp !== suena ? { ...comp, desde: Math.min(...comp.trozos.map((z) => z.desde)) } : comp;
      if (!suena && queSuenan(tomasAhora.current).length >= MAX_TOMAS_CANCION) return `Ya suenan ${MAX_TOMAS_CANCION} tomas en esta canción: borra o calla alguna para que suene otra.`;
      return montarLoMejor(grupo, trozos, antes, true);
    });
  /** Igualar (o no) el volumen de los trozos de «Lo mejor»: se vuelve a componer, sin cambiar si suena */
  const igualarLoMejor = (grupo: string, si: boolean): Promise<string | null> =>
    enCola(async () => {
      const comp = tomasAhora.current.find((t) => t.trozos && grupoDeToma(t) === grupo);
      if (!comp?.trozos) return null;
      return montarLoMejor(grupo, comp.trozos, comp, false, si);
    });
  /** Quita un trozo de «Lo mejor» (ahí queda en silencio); si era el último, «Lo mejor» se borra y suena la más nueva */
  const quitarDeLoMejor = (grupo: string, z: Trozo): Promise<string | null> =>
    enCola(async () => {
      const comp = tomasAhora.current.find((t) => t.trozos && grupoDeToma(t) === grupo);
      if (!comp?.trozos) return null;
      const trozos = comp.trozos.filter((x) => !(x.toma === z.toma && x.desde === z.desde && x.hasta === z.hasta));
      if (trozos.length === comp.trozos.length) return null;
      if (!trozos.length) return borrarTomaAnadida(comp.id);
      return montarLoMejor(grupo, trozos, comp, !comp.aparte);
    });
  /** Si «Lo mejor» de su carpeta usa esta toma, se rehace con su sonido nuevo */
  const rehacerLoMejorDe = async (t: TomaCancion) => {
    const grupo = grupoDeToma(t);
    const comp = tomasAhora.current.find((x) => x.trozos && grupoDeToma(x) === grupo && x.trozos.some((z) => z.toma === t.id));
    return comp?.trozos ? montarLoMejor(grupo, comp.trozos, comp, false) : null;
  };

  // ---- El historial de la vista de pistas: cada gesto, un paso (deshacer y rehacer, como en un estudio) ----
  /** Cómo está todo ahora; `como`: un paso que también cambió las pistas borradas o las voces (se apunta también eso) */
  const fotoEstado = (como?: Estado): Estado => ({
    tomas: tomasAhora.current,
    clips: clipsAhora.current,
    auto: autoAhora.current,
    ...(como?.quitadas ? { quitadas } : {}),
    ...(como?.voces ? { voces: { lista: vocesTodas, rec: vozRec, bloqueadas } } : {}),
  });
  const contarPasos = () => setPasos({ atras: historial.current.atras.length, adelante: historial.current.adelante.length });
  /** Apunta cómo estaba todo antes de un cambio (lo que se podía rehacer se olvida) */
  const apuntarPaso = (antes: Estado = fotoEstado()) => {
    historial.current = { atras: [...historial.current.atras, antes].slice(-60), adelante: [] };
    contarPasos();
  };
  /** Un cambio desde la vista: si cambia algo, es un paso que se puede deshacer */
  const conPaso =
    <A extends unknown[]>(hacer: (...a: A) => Promise<string | null>) =>
    async (...a: A): Promise<string | null> => {
      const antes = fotoEstado();
      const motivo = await hacer(...a);
      if (tomasAhora.current !== antes.tomas || clipsAhora.current !== antes.clips || autoAhora.current !== antes.auto) apuntarPaso(antes);
      return motivo;
    };
  /**
   * Tus archivos de audio (WAV, MP3…) en la canción, como tomas, desde `desde`: el primero, en la voz donde
   * lo sueltas (si lo sueltas sobre una); los demás, cada uno en una voz con su nombre (las vacías de
   * fábrica se aprovechan). En un equipo, en tu pista. Todo es un solo paso para deshacer. Devuelve el
   * motivo si alguno no ha entrado.
   */
  const importarAudios = (archivos: File[], donde: { voz?: number; desde: number }): Promise<string | null> =>
    enCola(async () => {
      if (cerradoRef.current) return "Este equipo está terminado: ya no se puede añadir nada.";
      const audios = archivos.filter(esArchivoAudio);
      if (!audios.length) return "Eso no es un archivo de audio: elige un WAV, un MP3, un M4A, un AIFF o un FLAC.";
      const caben = MAX_TOMAS_CANCION - queSuenan(tomasAhora.current).length;
      if (caben <= 0) return `Ya suenan ${MAX_TOMAS_CANCION} tomas en esta canción: borra o calla alguna para añadir otra.`;
      const id = cancion.id;
      soltarFichas();
      const vocesAntes = vocesAhora.current;
      const antes: Estado = { ...fotoEstado(), voces: { lista: vocesAntes, rec: vozRec, bloqueadas } };
      // A qué voz va cada uno
      let lista = vocesAntes;
      const destinos: { voz: number; musico?: MusicoToma }[] = [];
      for (const [k, a] of audios.slice(0, caben).entries()) {
        if (miMusico) {
          const d = destinoDe("rec", lista);
          if (d.nuevas) lista = d.nuevas;
          destinos.push({ voz: d.voz, musico: d.musico });
          continue;
        }
        if (k === 0 && donde.voz !== undefined && donde.voz >= 0 && donde.voz < lista.length) {
          destinos.push({ voz: donde.voz });
          continue;
        }
        const usadas = new Set(destinos.map((d) => d.voz));
        const vacia = lista.findIndex(
          (v, i) => !usadas.has(i) && !v.musico && (!v.nombre.trim() || v.nombre.trim() === `Voz ${i + 1}`) && !tomasAhora.current.some((t) => vozDe(t) === i),
        );
        const voz = vacia >= 0 ? vacia : lista.length;
        if (voz >= MAX_VOCES) break;
        const nueva = { ...(lista[voz] ?? vozNueva(voz)), nombre: nombreDeArchivo(a.name) };
        lista = voz < lista.length ? lista.map((v, i) => (i === voz ? nueva : v)) : [...lista, nueva];
        destinos.push({ voz });
      }
      if (!destinos.length) return `Ya hay ${MAX_VOCES} voces en la canción: borra alguna que no uses.`;
      if (lista !== vocesAntes) {
        vocesAhora.current = lista;
        setVoces(lista);
      }
      let entran = 0;
      const fallos: string[] = [];
      for (const [k, d] of destinos.entries()) {
        try {
          const { ficha, datos } = await importarAudioComoToma(id, audios[k], { ...d, desde: donde.desde, creada: Date.now() + k });
          if (idVivo.current !== id) return null;
          rep.current?.ponerToma({ id: ficha.id, datos, desde: ficha.desde, ganancia: gananciaDeToma(ficha), voz: vozDe(ficha), fundidos: fundidosDeToma(ficha) });
          ponerTomas([...tomasAhora.current, ficha]);
          entran++;
        } catch (e) {
          const m = (e as Error).message || "";
          fallos.push(/quota|QuotaExceeded/i.test(m) ? "No cabe en el aparato: borra tomas o canciones que no uses." : m || `No se ha podido añadir «${audios[k].name}».`);
        }
      }
      if (entran) apuntarPaso(antes);
      else if (lista !== vocesAntes) {
        vocesAhora.current = vocesAntes;
        setVoces(vocesAntes);
      }
      const fuera = audios.length - destinos.length;
      if (fuera > 0) fallos.push(`${fuera === 1 ? "Uno no ha entrado" : `${fuera} no han entrado`}: ya suenan ${MAX_TOMAS_CANCION} tomas o hay ${MAX_VOCES} voces.`);
      return fallos.length ? fallos.join(" ") : null;
    });
  /** Los clips de las pistas: en la vista, en lo que suena y guardados con la canción */
  const ponerClipsAqui = (clips: ClipPista[]) => {
    clipsAhora.current = clips;
    setClipsPistas(clips);
    const fabrica = sonDeFabrica(clips, cancion);
    rep.current?.ponerClips(fabrica ? null : porFilas(clips));
    void actualizarCancion(cancion.id, { clipsPistas: fabrica ? undefined : clips }).catch(() => undefined);
  };
  /** La automatización de volumen: en la vista, en lo que suena y guardada con la canción */
  const ponerAutoAqui = (a: Automatizacion) => {
    autoAhora.current = a;
    setAuto(a);
    mandarAuto(rep.current, a);
    void actualizarCancion(cancion.id, { automatizacion: Object.keys(a).length ? a : undefined }).catch(() => undefined);
  };
  /** Pone o quita el candado de una fila (no es un paso: se guarda con la canción) */
  const bloquearFila = (fila: string, si: boolean) => ponerBloqueadas(si ? [...new Set([...bloqueadas, fila])] : bloqueadas.filter((k) => k !== fila));
  const ponerBloqueadas = (n: string[]) => {
    setBloqueadas(n);
    void actualizarCancion(cancion.id, { bloqueadas: n.length ? n : undefined }).catch(() => undefined);
  };
  /** Las pistas de la canción borradas: en la vista y guardadas con la canción */
  const ponerQuitadas = (q: Pista[]) => {
    setQuitadas(q);
    void actualizarCancion(cancion.id, { quitadas: q.length ? q : undefined }).catch(() => undefined);
  };
  /**
   * Pone esta lista de tomas: en la vista, guardada, y en el reproductor solo lo que cambia (las que se
   * mueven, se mueven; las que cambian de sonido o de voz, o empiezan a sonar, reciben su sonido).
   */
  const sincronizarTomas = async (nuevas: TomaCancion[]) => {
    const id = cancion.id;
    const antes = new Map(queSuenan(tomasAhora.current).map((t) => [t.id, t]));
    soltarFichas();
    ponerTomas(nuevas);
    apuntarFichas(nuevas);
    const suenan = queSuenan(nuevas);
    for (const [idT, t] of antes) {
      const n = suenan.find((x) => x.id === idT);
      if (!n || claveSonido(n) !== claveSonido(t)) rep.current?.quitarToma(idT);
    }
    for (const n of suenan) {
      const a = antes.get(n.id);
      if (a && claveSonido(a) === claveSonido(n)) {
        if (a.desde !== n.desde) rep.current?.moverToma(n.id, n.desde);
        if (gananciaDeToma(a) !== gananciaDeToma(n)) rep.current?.gananciaToma(n.id, gananciaDeToma(n));
        if (claveFundidos(a) !== claveFundidos(n)) rep.current?.fundidosToma(n.id, fundidosDeToma(n));
        continue;
      }
      try {
        // (una copia: el reproductor se queda lo que recibe y el archivo entero sigue guardado aquí)
        const datos = (await fuenteDe(n)).slice();
        if (idVivo.current !== id) return;
        const ahora = tomasAhora.current.find((x) => x.id === n.id);
        if (!ahora || ahora.aparte || claveSonido(ahora) !== claveSonido(n)) continue;
        rep.current?.ponerToma({ id: n.id, datos, desde: ahora.desde, ganancia: gananciaDeToma(ahora), voz: vozDe(ahora), fundidos: fundidosDeToma(ahora) });
      } catch {
        /* sin su sonido en el aparato: se ve, pero no suena */
      }
    }
  };
  /** Vuelve a como estaba (de las que siguen: su volumen, su silencio, su nombre y lo del proyecto, como estén ahora) */
  const restaurar = async (e: Estado) => {
    const ahora = new Map(tomasAhora.current.map((t) => [t.id, t]));
    const tomas = e.tomas.map((t) => {
      const y = ahora.get(t.id);
      // (si el paso fue de volumen, vuelve el de entonces)
      if (y && e.volumenes) return { ...t, nombre: y.nombre, proyecto: y.proyecto };
      if (y) return { ...t, volumen: y.volumen, silencio: y.silencio, nombre: y.nombre, proyecto: y.proyecto };
      // (una que se quitó del proyecto vuelve solo a este aparato)
      const { proyecto: _fuera, ...resto } = t;
      void _fuera;
      return resto;
    });
    await sincronizarTomas(tomas);
    if (e.clips !== clipsAhora.current) ponerClipsAqui(e.clips);
    if (e.auto !== autoAhora.current) ponerAutoAqui(e.auto);
    if (e.quitadas) ponerQuitadas(e.quitadas);
    if (e.voces) {
      setVoces(e.voces.lista);
      setVozRec(e.voces.rec);
      ponerBloqueadas(e.voces.bloqueadas);
    }
  };
  const deshacerPaso = (): Promise<string | null> =>
    enCola(async () => {
      const h = historial.current;
      const e = h.atras[h.atras.length - 1];
      if (!e) return null;
      historial.current = { atras: h.atras.slice(0, -1), adelante: [...h.adelante, { ...fotoEstado(e), volumenes: e.volumenes }] };
      contarPasos();
      await restaurar(e);
      return null;
    });
  const rehacerPaso = (): Promise<string | null> =>
    enCola(async () => {
      const h = historial.current;
      const e = h.adelante[h.adelante.length - 1];
      if (!e) return null;
      historial.current = { atras: [...h.atras, { ...fotoEstado(e), volumenes: e.volumenes }], adelante: h.adelante.slice(0, -1) };
      contarPasos();
      await restaurar(e);
      return null;
    });
  /**
   * Un cambio de la vista de pistas (mover, copiar, recortar, borrar clips y tomas…): las fichas y los
   * clips nuevos, de una vez y en un solo paso. Si se quita una toma compartida, se quita del proyecto.
   * (Ya en la cola; `antes`: lo que se apunta para deshacerlo.)
   */
  const aplicarCambio = async (cambio: CambioVista, antes: Estado = fotoEstado()): Promise<string | null> => {
    let tomas = cambio.tomas;
    if (tomas) {
      if (tomas.length > MAX_TOMAS_GUARDADAS) return `Ya hay ${MAX_TOMAS_GUARDADAS} tomas guardadas en esta canción: borra alguna antes de copiar más.`;
      const suenan = queSuenan(tomas).length;
      if (suenan > MAX_TOMAS_CANCION && suenan > queSuenan(antes.tomas).length) return `Ya suenan ${MAX_TOMAS_CANCION} tomas en esta canción: borra o calla alguna para que suene otra.`;
      const pid = cancion.proyecto;
      const ids = new Set(tomas.map((t) => t.id));
      for (const t of antes.tomas) {
        if (ids.has(t.id) || !t.proyecto || !pid) continue;
        try {
          await quitarDelProyecto(pid, "toma", t.proyecto.id);
        } catch (e) {
          return (e as Error).message || "No se ha podido quitar del proyecto. Comprueba la conexión.";
        }
        cambiado("ha quitado una toma");
      }
      // (en cada carpeta que se quede sin ninguna sonando, suena la más nueva: como al borrar la buena)
      const sinBuena = new Set<string>();
      for (const t of tomas) sinBuena.add(grupoDeToma(t));
      for (const t of tomas) if (!t.aparte) sinBuena.delete(grupoDeToma(t));
      if (sinBuena.size) {
        const nuevas = new Set([...sinBuena].map((g) => tomas!.filter((t) => grupoDeToma(t) === g).reduce((a, b) => (b.creada > a.creada ? b : a)).id));
        tomas = tomas.map((t) => (nuevas.has(t.id) ? { ...t, aparte: false } : t));
      }
    }
    apuntarPaso(cambio.volumenes ? { ...antes, volumenes: true } : antes);
    if (tomas) await sincronizarTomas(tomas);
    if (cambio.clips) ponerClipsAqui(cambio.clips);
    if (cambio.auto) ponerAutoAqui(cambio.auto);
    return null;
  };
  const cambiarEstado = (cambio: CambioVista): Promise<string | null> => enCola(() => aplicarCambio(cambio));

  /**
   * Borrar una pista de la canción desde la vista de pistas: sus trozos se van y su fila deja de verse
   * (su sonido sigue guardado: ↶ o «Recuperar» la devuelven). Un solo paso.
   */
  const borrarPista = (id: Pista): Promise<string | null> =>
    enCola(async () => {
      const i = PISTAS.findIndex((p) => p.id === id);
      if (i < 0 || quitadas.includes(id)) return null;
      if (bloqueadas.includes(`p:${i}`)) return `«${nombreDePista(cancion, id)}» tiene el candado puesto: quítalo para borrarla.`;
      const motivo = await aplicarCambio({ clips: clipsAhora.current.filter((c) => c.pista !== i) }, { ...fotoEstado(), quitadas });
      if (motivo) return motivo;
      ponerQuitadas([...quitadas, id]);
      // (si tenía el «Solo», callaría a las demás sin verse)
      setSolo((s) => s.map((x, j) => (j === i ? false : x)));
      return null;
    });
  /** Vuelve a poner una pista borrada, entera en su fila (como al abrir la canción). Un solo paso. */
  const recuperarPista = (id: Pista): Promise<string | null> =>
    enCola(async () => {
      const i = PISTAS.findIndex((p) => p.id === id);
      if (i < 0 || !quitadas.includes(id)) return null;
      const entera: ClipPista = { id: idClip(), pista: i, fuente: i, inicio: 0, lectura: 0, largo: Math.max(1, cancion.frames) };
      const motivo = await aplicarCambio({ clips: [...clipsAhora.current.filter((c) => c.pista !== i), entera] }, { ...fotoEstado(), quitadas });
      if (motivo) return motivo;
      ponerQuitadas(quitadas.filter((q) => q !== id));
      return null;
    });
  /**
   * Borrar una voz con todas sus tomas: las de debajo suben (la Voz 3 pasa a ser la 2), con su
   * automatización y su candado. Si es la única, se queda vacía (REC necesita dónde grabar). Un solo paso.
   */
  const borrarVoz = (i: number): Promise<string | null> =>
    enCola(async () => {
      // (cada una con su canal ya puesto: al deshacer, vuelve con sus efectos)
      const lista = conMusicos ? vocesTodas : conCanales(vocesTodas, Object.keys(musicosAhora.current));
      if (i < 0 || i >= lista.length) return null;
      if (bloqueadas.includes(`v:${i}`)) return `«${nombreVoz(i)}» tiene el candado puesto: quítalo para borrarla.`;
      // (en un equipo, la pista de otro músico solo la borra él)
      const de = lista[i].musico;
      if (de && miMusico && de.uid !== miMusico.uid) return `«${nombreVoz(i)}» es la pista de ${de.nombre.split(" ")[0] || "otro músico"}: solo la puede borrar quien la grabó.`;
      const sola = lista.length === 1;
      /** La clave de una fila de voz, una más arriba si estaba debajo de la borrada (null: la borrada) */
      const subir = (k: string): string | null => {
        const m = /^v:(\d+)$/.exec(k);
        if (!m) return k;
        const v = Number(m[1]);
        return v === i ? null : v > i ? `v:${v - 1}` : k;
      };
      const tomas = tomasAhora.current.filter((t) => vozDe(t) !== i).map((t) => (vozDe(t) > i ? { ...t, voz: vozDe(t) - 1 } : t));
      const auto: Automatizacion = {};
      for (const [k, p] of Object.entries(autoAhora.current)) {
        const n = subir(k);
        if (n) auto[n] = p;
      }
      const antes: Estado = { ...fotoEstado(), voces: { lista, rec: vozRec, bloqueadas } };
      const motivo = await aplicarCambio({ tomas, auto }, antes);
      if (motivo) return motivo;
      if (!sola) {
        // (las que suben y siguen con el nombre de fábrica, «Voz 3», pasan a llamarse por su puesto nuevo, «Voz 2»)
        setVoces(lista.flatMap((v, k) => (k === i ? [] : k > i && v.nombre.trim() === `Voz ${k + 1}` ? [{ ...v, nombre: `Voz ${k}` }] : [v])));
        setVozRec(vozRec > i ? vozRec - 1 : vozRec === i ? Math.max(0, i - 1) : vozRec);
        ponerBloqueadas(bloqueadas.flatMap((k) => subir(k) ?? []));
      } else {
        // (la única: se queda guardada para grabar, pero deja de verse; vuelve con tomas o con «＋ Instrumento»)
        setVoces(lista.map((v, k) => (k === i ? { ...v, oculta: true } : v)));
      }
      return null;
    });

  /**
   * Une en un sonido nuevo (J): clips de una fila (tal cual suenan, con sus huecos; el mezclador los mezcla
   * y queda un clip que lee de ese sonido) o tomas sueltas de una misma voz (una toma nueva con su mezcla).
   * Un solo paso: deshacer vuelve a lo de antes, y los sonidos de antes siguen guardados.
   */
  const unirAqui = (c: { clips?: string[]; tomas?: string[] }): Promise<string | null> =>
    enCola(async () => {
      const id = cancion.id;
      const antes = fotoEstado();
      if (c.clips?.length) {
        const cs = clipsAhora.current.filter((x) => c.clips!.includes(x.id));
        const r = rep.current;
        if (cs.length < 2 || !r) return null;
        if (new Set(cs.map((x) => x.pista)).size > 1) return "Para unir, los trozos tienen que estar en la misma fila.";
        const fila = cs[0].pista;
        const ini = Math.min(...cs.map((x) => x.inicio));
        const fin = Math.max(...cs.map((x) => x.inicio + x.largo));
        if (fin - ini > FRECUENCIA * 60 * 20) return "Es demasiado largo para unirlo de una vez: une trozos más cortos.";
        let datos: Int16Array;
        let fuente: number;
        try {
          datos = await r.unirClips(porFilas(cs)[fila] ?? [], ini, fin - ini);
          if (idVivo.current !== id) return null;
          fuente = await guardarSonidoUnido(id, idNuevo(), crearWav(datos, FRECUENCIA));
        } catch (e) {
          return motivoDe(e, "No se ha podido unir.");
        }
        if (idVivo.current !== id || fuente < PISTAS.length) return null;
        const i = fuente - PISTAS.length;
        const largo = datos.length >> 1;
        setFramesUnidas((f) => Object.assign([...f], { [i]: largo }));
        setOndasPistas((o) => (o ? Object.assign([...o], { [fuente]: ondasDe(datos) }) : o));
        r.ponerUnida(PISTAS.length, i, datos);
        const ids = new Set(cs.map((x) => x.id));
        apuntarPaso(antes);
        ponerClipsAqui([...clipsAhora.current.filter((x) => !ids.has(x.id)), { id: idClip(), pista: fila, fuente, inicio: ini, lectura: 0, largo }]);
        return null;
      }
      const ts = tomasAhora.current.filter((t) => c.tomas?.includes(t.id));
      if (ts.length < 2) return null;
      if (ts.some((t) => t.trozos || tomasAhora.current.some((o) => o.id !== t.id && grupoDeToma(o) === grupoDeToma(t)))) return "Solo se unen tomas sueltas: las de una carpeta, no.";
      if (ts.some((t) => t.proyecto)) return "Una toma compartida en el proyecto no se une: quítala del proyecto antes.";
      if (new Set(ts.map((t) => vozDe(t))).size > 1) return "Para unir tus tomas, tienen que ser de la misma voz.";
      const ini = Math.min(...ts.map((t) => t.desde));
      const n = Math.max(...ts.map((t) => t.desde + t.frames)) - ini;
      if (n > FRECUENCIA * 60 * 20) return "Es demasiado largo para unirlo de una vez: une tomas más cortas.";
      // (tal cual suenan: con sus fundidos y, donde se pisan, la de encima)
      const L = new Float32Array(n);
      const R = new Float32Array(n);
      const orden = [...ts].sort((a, b) => a.desde - b.desde || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const piezas = orden.map((t) => ({ inicio: t.desde, largo: t.frames, fe: t.fe, fs: t.fs, ce: t.ce, cs: t.cs }));
      const encima = encimaDe(piezas, juntos);
      // Si son todas de piano, la unida también: con las notas de todas (menos las tapadas)
      const partes: NotasPiano[] = [];
      let dePiano = true;
      try {
        for (let i = 0; i < orden.length; i++) {
          const g = gananciaDeToma(orden[i]);
          if (!g) continue;
          const d = await fuenteDe(orden[i]);
          const suyas = dePiano ? await notasDe(orden[i]) : null;
          if (suyas) partes.push(correrNotas(encima[i].reduce((x, k) => callarNotas(x, piezas[k].inicio - orden[i].desde, piezas[k].inicio + piezas[k].largo - orden[i].desde), suyas), orden[i].desde - ini));
          else dePiano = false;
          sumarPieza(
            L,
            R,
            { ...piezas[i], datos: d, lectura: 0 },
            encima[i].map((k) => piezas[k]),
            g,
            g,
            0,
            ini,
          );
        }
      } catch (e) {
        return motivoDe(e, "No se ha podido leer esa toma.");
      }
      if (idVivo.current !== id) return null;
      const datos = new Int16Array(n * 2);
      for (let k = 0; k < n; k++) {
        datos[2 * k] = Math.max(-32768, Math.min(32767, Math.round(L[k] * 32768)));
        datos[2 * k + 1] = Math.max(-32768, Math.min(32767, Math.round(R[k] * 32768)));
      }
      const base = ts.reduce((a, b) => (b.desde < a.desde ? b : a));
      const {
        proyecto: _p,
        grupo: _g,
        trozos: _z,
        igualado: _i,
        movida: _m,
        cortes: _c,
        fuente: _f,
        lectura: _l,
        total: _t,
        ver: _v,
        fe: _fe,
        fs: _fs,
        ce: _ce,
        cs: _cs,
        afinado: _af,
        ...resto
      } = base;
      void [_p, _g, _z, _i, _m, _c, _f, _l, _t, _v, _fe, _fs, _ce, _cs, _af];
      const ficha: TomaCancion = {
        ...resto,
        id: idNuevo(),
        nombre: `${base.nombre} unida`.slice(0, 40),
        desde: ini,
        frames: n,
        volumen: 1,
        silencio: false,
        aparte: false,
        creada: Math.max(...ts.map((t) => t.creada)) + 1,
      };
      const ids = new Set(ts.map((t) => t.id));
      soltarFichas();
      try {
        const notas = dePiano && partes.length ? juntarNotas(partes) : null;
        await guardarTomaCancion(id, ficha, crearWav(datos, FRECUENCIA), Infinity, (lista) => lista.filter((t) => !ids.has(t.id)), notas);
        if (notas) ponerConNotas((ya) => new Set([...ya, fuenteDeToma(ficha)]));
      } catch (e) {
        return motivoDe(e, "No se ha podido guardar la toma unida.");
      }
      if (idVivo.current !== id) return null;
      fuentesTomas.current.set(`${id}:${fuenteDeToma(ficha)}`, datos);
      apuntarPaso(antes);
      await sincronizarTomas([...tomasAhora.current.filter((t) => !ids.has(t.id)), ficha]);
      return null;
    });

  /**
   * Estira (o encoge) un clip de pista o una toma suelta hasta `largo` fotogramas, cambiando su sonido de verdad
   * (lib/pistas/estirar): conservando el tono o, si no, como una cinta. Un clip se estira siempre desde su
   * sonido de antes de estirar (Estiro), así no pierde calidad al estirarlo varias veces; estirarlo a lo que
   * duraba lo deja como estaba. Con bucle, se estira lo que se repite. Un solo paso para deshacer.
   */
  const estirarAqui = (clave: string, largo: number, tono: boolean, alProgreso: (hecho: number) => void): Promise<string | null> =>
    enCola(async () => {
      const id = cancion.id;
      const antes = fotoEstado();
      if (clave.startsWith("p:")) {
        const c = clipsAhora.current.find((x) => `p:${x.id}` === clave);
        const r = rep.current;
        if (!c || !r) return null;
        const k = largo / c.largo;
        const S = c.semilla && c.semilla > 0 ? c.semilla : 0;
        // Lo que había antes de estirar (si ya estaba estirado, en su sonido de antes)
        const e = c.estiro;
        const f0 = e?.factor ?? 1;
        const oFuente = e ? e.fuente : c.fuente;
        const oLectura = e ? e.lectura + Math.round(c.lectura / f0) : c.lectura;
        const oLargo = Math.max(MINIMO_CLIP, Math.round((S || c.largo) / f0));
        const f = f0 * k;
        if (f < ESTIRAR_MIN * 0.995 || f > ESTIRAR_MAX * 1.005) return `Se puede estirar hasta el doble o encoger hasta la mitad de lo que duraba (ahora iría a ×${f.toFixed(2).replace(".", ",")}).`;
        const escala = (v: number | undefined) => (v ? Math.max(0, Math.round(v * k)) : undefined);
        const fundidos = { fe: escala(c.fe), fs: escala(c.fs) };
        // A lo que duraba: el de antes, sin estirar
        if (Math.abs(f - 1) < 0.002) {
          const vuelta: ClipPista = { ...c, ...fundidos, fuente: oFuente, lectura: oLectura, largo: Math.max(MINIMO_CLIP, Math.round(c.largo / f0)) };
          delete vuelta.estiro;
          if (S) Object.assign(vuelta, { semilla: oLargo, desfase: Math.round((c.desfase ?? 0) / f0) % oLargo });
          apuntarPaso(antes);
          ponerClipsAqui(clipsAhora.current.map((x) => (x.id === c.id ? normalizarBucle(vuelta) : x)));
          return null;
        }
        const totalO = oFuente < PISTAS.length ? cancion.frames : (framesUnidas[oFuente - PISTAS.length] ?? 0);
        const margen = Math.max(0, Math.min(MARGEN_ESTIRAR, totalO - oLectura - oLargo));
        if (oLargo + margen > FRECUENCIA * 60 * 20) return "Es demasiado largo para estirarlo de una vez: córtalo antes en trozos más cortos.";
        let datos: Int16Array;
        let fuente: number;
        const n = Math.max(MINIMO_CLIP, Math.round(oLargo * f));
        try {
          // (el sonido tal cual, sin fundidos: lo lee el hilo de audio, que tiene las pistas)
          const crudo = await r.unirClips([{ inicio: 0, lectura: oLectura, largo: oLargo + margen, fuente: oFuente, pi: true, pd: true }], 0, oLargo + margen);
          if (idVivo.current !== id) return null;
          datos = await estirarSonido(crudo, f, tono, n, alProgreso);
          if (idVivo.current !== id) return null;
          fuente = await guardarSonidoUnido(id, idNuevo(), crearWav(datos, FRECUENCIA));
        } catch (e) {
          return motivoDe(e, "No se ha podido estirar.");
        }
        if (idVivo.current !== id || fuente < PISTAS.length) return null;
        const i = fuente - PISTAS.length;
        setFramesUnidas((fr) => Object.assign([...fr], { [i]: n }));
        setOndasPistas((o) => (o ? Object.assign([...o], { [fuente]: ondasDe(datos) }) : o));
        r.ponerUnida(PISTAS.length, i, datos);
        const nuevo: ClipPista = {
          ...c,
          ...fundidos,
          fuente,
          lectura: 0,
          largo: Math.max(MINIMO_CLIP, Math.round(largo)),
          estiro: { fuente: oFuente, lectura: oLectura, largo: oLargo, factor: f, tono },
        };
        if (S) Object.assign(nuevo, { semilla: n, desfase: Math.round(((c.desfase ?? 0) / f0) * f) % n });
        else nuevo.largo = Math.min(nuevo.largo, n);
        apuntarPaso(antes);
        ponerClipsAqui(clipsAhora.current.map((x) => (x.id === c.id ? normalizarBucle(nuevo) : x)));
        return null;
      }
      // Una toma suelta: su sonido estirado, como una versión nueva de la toma (la de antes sigue guardada para deshacer)
      const t = tomasAhora.current.find((x) => `t:${x.id}` === clave);
      if (!t) return null;
      if (t.trozos || tomasAhora.current.some((o) => o.id !== t.id && grupoDeToma(o) === grupoDeToma(t)))
        return "Solo se estiran tomas sueltas: las de una carpeta, no (elige la buena y sácala, o únelas antes).";
      if (t.proyecto) return "Una toma compartida en el proyecto no se estira: quítala del proyecto antes.";
      const k = largo / t.frames;
      if (k < ESTIRAR_MIN * 0.995 || k > ESTIRAR_MAX * 1.005) return "Una toma se puede estirar hasta el doble o encoger hasta la mitad de lo que dura.";
      if (Math.abs(k - 1) < 0.002) return null;
      const lectura = lecturaDeToma(t);
      let datos: Int16Array;
      try {
        // (su archivo entero: lo que suena y, si hay, un poco de después para que acabe limpio)
        const d = await enteraDe(t);
        if (!d) return "No se ha podido leer esa toma.";
        const margen = Math.max(0, Math.min(MARGEN_ESTIRAR, (d.length >> 1) - lectura - t.frames));
        datos = await estirarSonido(d.subarray(lectura * 2, (lectura + t.frames + margen) * 2), k, tono, Math.round(t.frames * k), alProgreso);
      } catch (e) {
        return motivoDe(e, "No se ha podido estirar la toma.");
      }
      if (idVivo.current !== id) return null;
      const escala = (v: number | undefined) => (v ? Math.max(0, Math.round(v * k)) : undefined);
      const cortes = (t.cortes ?? []).map((x) => Math.round(x * k)).filter((x) => x >= MINIMO_CLIP && x <= datos.length / 2 - MINIMO_CLIP);
      apuntarPaso(antes);
      try {
        const notas = await notasDe(t);
        await guardarConSonido(t, datos, { fe: escala(t.fe), fs: escala(t.fs), cortes: cortes.length ? cortes : undefined }, notas && estirarNotas(notas, k, tono));
      } catch (e) {
        return motivoDe(e, "No se ha podido guardar la toma estirada.");
      }
      return null;
    });

  // ---- Editar una toma: recortar sus bordes, cortarla y borrar el trozo que sobra (lib/pistas/editar) ----
  /** Una toma con sonido nuevo (callar un trozo, mover un trozo): se guarda como un archivo nuevo, sin tocar el de antes (para deshacer) */
  const guardarConSonido = async (t: TomaCancion, datos: Int16Array, cambio: Partial<TomaCancion>, notas: NotasPiano | null) => {
    // (lo afinado queda dentro del sonido nuevo: «Como estaba» ya no sabría volver)
    const ficha: TomaCancion = { ...t, ...cambio, fuente: idNuevo(), lectura: undefined, total: undefined, frames: datos.length >> 1, ver: idNuevo(), afinado: undefined };
    soltarFichas();
    await guardarTomaCancion(cancion.id, ficha, crearWav(datos, FRECUENCIA), Infinity, undefined, notas);
    if (notas) ponerConNotas((ya) => new Set([...ya, fuenteDeToma(ficha)]));
    fuentesTomas.current.set(`${cancion.id}:${fuenteDeToma(ficha)}`, datos);
    await sincronizarTomas(tomasAhora.current.map((x) => (x.id === t.id ? ficha : x)));
    return ficha;
  };
  const editarToma = (idToma: string, e: Edicion): Promise<string | null> =>
    enCola(async () => {
      const t = tomasAhora.current.find((x) => x.id === idToma);
      if (!t || t.trozos) return null;
      if (e.tipo === "cortar") {
        const nueva = conCorte(t, e.en);
        if (!nueva) return "Ahí no se puede cortar: está muy cerca del borde o de otro corte.";
        await sincronizarTomas(tomasAhora.current.map((x) => (x.id === idToma ? nueva : x)));
        return null;
      }
      if (e.tipo === "mover") {
        // (entero, sin estirarlo; nada antes del principio de la canción)
        const paso = Math.max(-(t.desde + e.ini), Math.round(e.d));
        if (!paso) return "Ya está al principio de la canción: no puede entrar antes.";
        let datos: Int16Array;
        let notas: NotasPiano | null;
        try {
          datos = await fuenteDe(t);
          notas = await notasDe(t);
        } catch (err) {
          return motivoDe(err, "No se ha podido leer esa toma.");
        }
        // (el trozo va tal cual; lo de al lado se estira o encoge un poco para que no queden huecos. En
        // una de piano no: se mueve y ya)
        let r: Awaited<ReturnType<typeof moverTrozoFlex>>;
        try {
          r = await moverTrozoFlex(datos, t.cortes ?? [], e.ini, e.fin, paso, !!notas);
        } catch (err) {
          return motivoDe(err, "No se ha podido mover ese trozo.");
        }
        const movida = fichaMovida(t, e.ini, e.fin, paso, r.empieza, r.datos.length >> 1, idNuevo());
        try {
          const ficha = await guardarConSonido(t, r.datos, { desde: movida.desde, cortes: movida.cortes }, notas && moverNotas(notas, e.ini, e.fin, paso, r.empieza));
          return rehacerLoMejorDe(ficha);
        } catch (err) {
          return motivoDe(err, "No se ha podido guardar el cambio.");
        }
      }
      const como = e.tipo === "recortar" ? { tipo: "recortar" as const, ini: e.ini, fin: e.fin } : comoBorrar(t, e.ini, e.fin);
      if (!como) return "Ese trozo es la toma entera: para quitarla, toca «Borrar … entera» aquí abajo.";
      if (como.tipo === "recortar") {
        if (como.fin - como.ini < MINIMO) return "Así se quedaría sin nada.";
        // (como un clip: su sonido no se toca, y sacando el borde otra vez se recupera)
        const ficha = tomaRecortada(tomaRecortada(t, "izq", como.ini), "der", como.fin - t.frames);
        await sincronizarTomas(tomasAhora.current.map((x) => (x.id === idToma ? ficha : x)));
        return rehacerLoMejorDe(ficha);
      }
      let datos: Int16Array;
      try {
        datos = await fuenteDe(t);
      } catch (err) {
        return motivoDe(err, "No se ha podido leer esa toma.");
      }
      try {
        const notas = await notasDe(t);
        const ficha = await guardarConSonido(t, callarSonido(datos, como.ini, como.fin), {}, notas && callarNotas(notas, como.ini, como.fin));
        return rehacerLoMejorDe(ficha);
      } catch (err) {
        return motivoDe(err, "No se ha podido guardar el cambio.");
      }
    });
  // ---- El afinador: la voz se afina en su sitio (la misma toma); la que grabaste se guarda aparte ----
  /** La toma tal como la grabaste (sin afinar): la misma ficha, con su archivo original */
  const sinAfinar = (t: TomaCancion): TomaCancion => (t.afinado ? { ...t, fuente: t.afinado.fuente } : t);
  /** Lo que suena de la toma sin afinar, sin fundidos en los bordes, y dónde está en su archivo (para afinarlo y volver a ponerlo en su sitio) */
  const vozOriginal = async (t: TomaCancion) => {
    const entera = await enteraDe(sinAfinar(t));
    const { a, b } = limitesVentana(entera.length >> 1, t);
    return { entera, a, b, datos: entera.subarray(a * 2, b * 2) };
  };
  /** La nota que cantas en una toma, cada 10 ms (de la voz sin afinar; se escucha una vez por cada trozo de cada archivo) */
  const analisisDe = async (t: TomaCancion, progreso?: (p: number) => void) => {
    const o = await vozOriginal(t);
    const clave = `${cancion.id}:${fuenteDeToma(sinAfinar(t))}:${o.a}:${o.b}`;
    let a = analisisVoz.current.get(clave);
    if (!a) {
      a = await analizarVoz(o.datos, progreso);
      analisisVoz.current.set(clave, a);
    }
    return { analisis: a, ...o };
  };
  /** La tonalidad en la que cantas en una toma (null si no se puede leer) */
  const tonalidadToma = async (idToma: string): Promise<Tonalidad | null> => {
    const t = tomasAhora.current.find((x) => x.id === idToma);
    if (!t) return null;
    try {
      return tonalidadDe((await analisisDe(t)).analisis, leerPreferencias().la4);
    } catch {
      return null;
    }
  };
  /** El archivo entero de la toma con su voz afinada según la receta (siempre desde la original; fuera de lo que suena, igual) */
  const rehacerAfinada = async (t: TomaCancion, receta: RecetaAfinar, progreso?: (p: number) => void): Promise<Int16Array> => {
    const la4 = leerPreferencias().la4;
    const { analisis, entera, a, datos } = await analisisDe(t, (p) => progreso?.(p * 0.5));
    if (!analisis.f0.some(Boolean)) throw new Error("No se oye ninguna nota clara en esta toma: no hay nada que afinar.");
    const sola = tonalidadDe(analisis, la4);
    let voz: Int16Array;
    if (receta.tipo === "auto") {
      const ton: Tonalidad = receta.escala === "sola" ? sola : { tonica: receta.tonica, modo: receta.modo };
      voz = await afinarVoz(datos, analisis, ton, receta.fuerza, la4, (p) => progreso?.(0.5 + p * 0.5));
    } else {
      const notas = notasDeVoz(analisis, la4);
      const destinos = destinosDeMovidas(notas, receta.notas, a);
      const extra = { formas: formasDeMovidas(notas, receta.notas, a), suavidad: receta.suavidad ?? 0, la4 };
      voz = await cambiarNotas(datos, analisis, notas, destinos, receta.correccion, tonalidadDeEscala(receta.escala, sola), extra, (p) => progreso?.(0.5 + p * 0.5));
    }
    const nueva = entera.slice();
    nueva.set(voz.subarray(0, Math.min(voz.length, datos.length)), a * 2);
    return nueva;
  };
  // ---- El piano de una toma: con sus notas se vuelve a sacar su sonido, con otro piano o con otros efectos (lib/piano/rehacer) ----
  /** Las notas de lo que suena de una toma y con qué piano se grabó, para oírla antes de cambiárselo */
  const pianoDeToma = async (idToma: string): Promise<TomaDePiano | string> => {
    const t = tomasAhora.current.find((x) => x.id === idToma);
    const notas = t && (await notasDe(t));
    return notas ? { notas, como: comoSeGrabo(notas) } : "Esta toma no guarda las notas que tocaste.";
  };
  /**
   * Le cambia el piano (o los efectos) a una toma: su sonido sale entero de sus notas, como una versión
   * nueva de la toma (la de antes sigue guardada para deshacer). En «Lo mejor», a cada toma de la que
   * salen sus trozos, y se vuelve a componer.
   */
  const cambiarPiano = (idToma: string, piano: AjustesPiano, progreso: (p: number) => void): Promise<string | null> =>
    enCola(async () => {
      const id = cancion.id;
      const t = tomasAhora.current.find((x) => x.id === idToma);
      if (!t) return "Esa toma ya no está.";
      const trozos = t.trozos;
      const cuales = trozos ? tomasAhora.current.filter((x) => !x.trozos && trozos.some((z) => z.toma === x.id)) : [t];
      const antes = fotoEstado();
      const nuevas: { ficha: TomaCancion; datos: Int16Array; notas: NotasPiano }[] = [];
      try {
        for (const x of cuales) {
          const notas = await leerNotasToma(id, fuenteDeToma(x));
          if (!notas) return "Esta toma no guarda las notas que tocaste.";
          const como = { ...comoSeGrabo(notas), piano };
          const datos = await rehacerPiano(notas, (await enteraDe(x)).length >> 1, como, (p) => progreso((nuevas.length + p) / cuales.length));
          if (idVivo.current !== id) return null;
          nuevas.push({ ficha: { ...x, fuente: idNuevo(), ver: idNuevo() }, datos, notas: { ...notas, canal: como } });
        }
      } catch (e) {
        return motivoDe(e, "No se ha podido sacar el sonido con ese piano: comprueba la conexión.");
      }
      if (!nuevas.length) return null;
      try {
        soltarFichas();
        for (const n of nuevas) await guardarTomaCancion(id, n.ficha, crearWav(n.datos, FRECUENCIA), Infinity, undefined, n.notas);
      } catch (e) {
        // (si alguna ya se había guardado, se vuelve a como estaba)
        apuntarFichas(tomasAhora.current);
        return motivoDe(e, "No se ha podido guardar la toma con ese piano.");
      }
      if (idVivo.current !== id) return null;
      for (const n of nuevas) fuentesTomas.current.set(`${id}:${fuenteDeToma(n.ficha)}`, n.datos);
      ponerConNotas((ya) => new Set([...ya, ...nuevas.map((n) => fuenteDeToma(n.ficha))]));
      apuntarPaso(antes);
      await sincronizarTomas(tomasAhora.current.map((x) => nuevas.find((n) => n.ficha.id === x.id)?.ficha ?? x));
      return rehacerLoMejorDe(nuevas[0].ficha);
    });
  /** Las notas de una toma de piano para corregirlas: todas las de su archivo, lo que se oye de él y con qué se grabó */
  const teclasDeToma = async (idToma: string): Promise<DatosTeclas | string> => {
    const t = tomasAhora.current.find((x) => x.id === idToma);
    if (!t) return "Esa toma ya no está.";
    if (t.trozos) return "«Lo mejor» se hace con trozos de las demás tomas: corrige las notas en ellas.";
    const notas = await leerNotasToma(cancion.id, fuenteDeToma(t)).catch(() => null);
    if (!notas) return "Esta toma no guarda las notas que tocaste.";
    return { notas, lectura: lecturaDeToma(t), frames: t.frames, como: comoSeGrabo(notas) };
  };
  /** Lo que va del editor de notas abierto: la toma como estaba al abrirlo, sus notas, si ya es un paso y los archivos que ha ido guardando */
  const sesionTeclas = useRef<{ id: string; original: TomaCancion; notas: string; apuntado: boolean; archivos: string[] } | null>(null);
  const claveNotas = (l: readonly NotaPiano[]) =>
    l
      .map((n) => `${n.ini}:${n.fin}:${n.midi}:${n.fuerza}`)
      .sort()
      .join(",");
  /**
   * Corrige las notas de una toma de piano: su sonido sale entero de las notas nuevas, con el piano y los
   * efectos con que se grabó, como una versión nueva de la toma. Cada vez que se abre el editor (`sesion`)
   * es un solo paso para deshacer desde la vista; si las notas vuelven a ser las de al abrirlo, vuelve a
   * sonar la toma de antes tal cual (sin sacarla otra vez).
   */
  const corregirNotas = (idToma: string, sesion: string, lista: NotaPiano[], progreso?: (p: number) => void): Promise<string | null> =>
    enCola(async () => {
      const id = cancion.id;
      const t = tomasAhora.current.find((x) => x.id === idToma);
      if (!t) return "Esa toma ya no está.";
      if (t.trozos) return "«Lo mejor» se hace con trozos de las demás tomas: corrige las notas en ellas.";
      const antes = fotoEstado();
      const notas = await leerNotasToma(id, fuenteDeToma(t)).catch(() => null);
      if (!notas) return "Esta toma no guarda las notas que tocaste.";
      if (sesionTeclas.current?.id !== sesion) sesionTeclas.current = { id: sesion, original: t, notas: claveNotas(notas.notas), apuntado: false, archivos: [] };
      const s = sesionTeclas.current;
      let ficha: TomaCancion;
      if (claveNotas(lista) === s.notas) {
        if (fuenteDeToma(t) === fuenteDeToma(s.original)) return null;
        ficha = { ...t, fuente: fuenteDeToma(s.original), ver: idNuevo() };
      } else {
        const corregidas: NotasPiano = { ...notas, notas: lista };
        let datos: Int16Array;
        try {
          datos = await rehacerPiano(corregidas, (await enteraDe(t)).length >> 1, comoSeGrabo(notas), progreso);
        } catch (e) {
          return motivoDe(e, "No se ha podido sacar el sonido de las notas: comprueba la conexión.");
        }
        if (idVivo.current !== id) return null;
        ficha = { ...t, fuente: idNuevo(), ver: idNuevo() };
        try {
          soltarFichas();
          await guardarTomaCancion(id, ficha, crearWav(datos, FRECUENCIA), Infinity, undefined, corregidas);
        } catch (e) {
          apuntarFichas(tomasAhora.current);
          return motivoDe(e, "No se ha podido guardar la toma con las notas corregidas.");
        }
        fuentesTomas.current.set(`${id}:${fuenteDeToma(ficha)}`, datos);
        ponerConNotas((ya) => new Set([...ya, fuenteDeToma(ficha)]));
      }
      if (idVivo.current !== id) return null;
      // (lo primero que cambia cada vez que se abre el editor: un paso para deshacer desde la vista)
      if (!s.apuntado) {
        s.apuntado = true;
        apuntarPaso(antes);
      }
      await sincronizarTomas(tomasAhora.current.map((x) => (x.id === idToma ? ficha : x)));
      // Los archivos de pasos anteriores de este rato en el editor ya no los usa nadie: fuera
      const viejos = s.archivos;
      s.archivos = fuenteDeToma(ficha) === fuenteDeToma(s.original) ? [] : [fuenteDeToma(ficha)];
      for (const f of viejos) {
        if (tomasAhora.current.some((x) => fuenteDeToma(x) === f)) continue;
        fuentesTomas.current.delete(`${id}:${f}`);
        void borrarAudioToma(id, f).catch(() => undefined);
      }
      return rehacerLoMejorDe(ficha);
    });
  /** Lo que va del afinador abierto: los archivos que ha ido guardando (solo el último sigue haciendo falta) */
  const sesionAfinar = useRef<{ id: string; archivos: string[] } | null>(null);
  /**
   * Afina una toma en su sitio con esta receta (null: vuelve a como la grabaste) y la pone a sonar. Cada
   * vez que se abre el afinador (`sesion`) es un solo paso para deshacer desde la vista; dentro, el
   * afinador tiene sus propios ↶ ↷ (que vuelven a llamar aquí con la receta de antes).
   */
  const afinarEnSitio = (idToma: string, receta: RecetaAfinar | null, sesion: string, progreso?: (p: number) => void): Promise<string | null> =>
    enCola(async () => {
      const id = cancion.id;
      const t = tomasAhora.current.find((x) => x.id === idToma);
      if (!t) return "Esa toma ya no está.";
      if (!receta && !t.afinado) return null;
      const antes = fotoEstado();
      let ficha: TomaCancion;
      if (!receta) {
        ficha = { ...t, fuente: t.afinado!.fuente, afinado: undefined, ver: idNuevo() };
      } else {
        let entera: Int16Array;
        try {
          entera = await rehacerAfinada(t, receta, progreso);
        } catch (err) {
          return motivoDe(err, "No se ha podido afinar esa toma.");
        }
        if (idVivo.current !== id) return null;
        ficha = { ...t, fuente: idNuevo(), afinado: { fuente: fuenteDeToma(sinAfinar(t)), receta }, ver: idNuevo() };
        try {
          soltarFichas();
          await guardarTomaCancion(id, ficha, crearWav(entera, FRECUENCIA));
        } catch (err) {
          return motivoDe(err, "No se ha podido guardar la toma afinada.");
        }
        fuentesTomas.current.set(`${id}:${fuenteDeToma(ficha)}`, entera);
      }
      if (idVivo.current !== id) return null;
      // (lo primero que cambia cada vez que se abre el afinador: un paso para deshacer desde la vista)
      if (sesionAfinar.current?.id !== sesion) {
        sesionAfinar.current = { id: sesion, archivos: [] };
        apuntarPaso(antes);
      }
      await sincronizarTomas(tomasAhora.current.map((x) => (x.id === idToma ? ficha : x)));
      // Los archivos de pasos anteriores de este mismo rato en el afinador ya no los usa nadie: fuera
      const s = sesionAfinar.current;
      const viejos = s.archivos;
      s.archivos = receta ? [fuenteDeToma(ficha)] : [];
      for (const f of viejos) {
        if (tomasAhora.current.some((x) => fuenteDeToma(x) === f || x.afinado?.fuente === f)) continue;
        fuentesTomas.current.delete(`${id}:${f}`);
        void borrarAudioToma(id, f).catch(() => undefined);
      }
      return null;
    });
  /** «Afinar la voz»: la misma toma, afinada en la tonalidad con esa fuerza (en su sitio; «Como estaba» la deja como la grabaste) */
  const afinarToma = (idToma: string, escala: string, tonalidad: Tonalidad, fuerza: number, progreso: (p: number) => void): Promise<string | null> =>
    afinarEnSitio(idToma, { tipo: "auto", escala, tonica: tonalidad.tonica, modo: tonalidad.modo, fuerza }, idNuevo(), progreso);
  /** Las notas que cantas en una toma (sin afinar), para el afinador: su altura cada 10 ms, las notas, la tonalidad y lo que ya hiciste */
  const notasToma = async (idToma: string, progreso: (p: number) => void): Promise<DatosNotas | string> => {
    const t = tomasAhora.current.find((x) => x.id === idToma);
    if (!t) return "Esa toma ya no está.";
    try {
      const { analisis, a, datos } = await analisisDe(t, progreso);
      const la4 = leerPreferencias().la4;
      const notas = notasDeVoz(analisis, la4);
      if (!notas.length) return "No se oye ninguna nota clara en esta toma.";
      const r = t.afinado?.receta;
      return {
        alturas: alturas(analisis.f0, la4),
        notas,
        tonalidad: tonalidadDe(analisis, la4),
        inicial:
          r?.tipo === "notas"
            ? { destinos: destinosDeMovidas(notas, r.notas, a), formas: formasDeMovidas(notas, r.notas, a), correccion: r.correccion, suavidad: r.suavidad ?? 0, escala: r.escala }
            : null,
        auto: r?.tipo === "auto" ? r : null,
        desde: a,
        voz: datos,
        analisis,
        la4,
      };
    } catch (err) {
      return motivoDe(err, "No se ha podido escuchar esa toma.");
    }
  };
  /** Quita «Al ritmo» de toda la canción: en cada carpeta vuelve a sonar la toma de la que salió y las copias «… al ritmo» se borran */
  const quitarAlRitmo = (): Promise<string | null> =>
    enCola(async () => {
      const limpio = (n: string) => n.replace(/^★\s*/, "").replace(/ al ritmo.*$/, "");
      for (const c of tomasAhora.current.filter((t) => esCopiaAlRitmo(t.nombre))) {
        const ahora = tomasAhora.current.find((x) => x.id === c.id);
        if (!ahora) continue;
        if (!ahora.aparte) {
          const original = tomasAhora.current.find((x) => x.id !== c.id && !esCopiaAlRitmo(x.nombre) && grupoDeToma(x) === grupoDeToma(ahora) && limpio(x.nombre) === limpio(ahora.nombre));
          if (original?.aparte) {
            const motivo = await sonarToma(original.id, true);
            if (motivo) return motivo;
          }
        }
        const motivo = await borrarTomaAnadida(c.id);
        if (tomasAhora.current.some((x) => x.id === c.id)) return motivo ?? "No se ha podido quitar una de las tomas «al ritmo».";
      }
      return null;
    });
  /** Borra una toma entera desde la vista de pistas (se puede deshacer mientras sigas en la canción: su sonido no se borra hasta que la vuelvas a abrir) */
  const borrarTomaEnVista = (idToma: string): Promise<string | null> =>
    enCola(async () => {
      const motivo = await borrarTomaAnadida(idToma);
      if (tomasAhora.current.some((x) => x.id === idToma)) return motivo ?? "No se ha podido borrar esa toma.";
      return motivo;
    });
  /** Mientras grabas otra toma de una parte: calla las de esa parte (`null`: que vuelvan a sonar) */
  const callarTomas = (ids: string[] | null) => {
    for (const t of queSuenan(tomasAhora.current)) rep.current?.gananciaToma(t.id, ids?.includes(t.id) ? 0 : gananciaDeToma(t));
  };
  /** Una toma guardada, para exportarla sola */
  const leerTomaGuardada = async (idToma: string): Promise<Toma> => {
    const t = tomasAhora.current.find((x) => x.id === idToma);
    if (!t) throw new Error("Esa toma ya no está.");
    return tomaDeSonido(await sonidoDeToma(cancion.id, t), t.desde);
  };
  /** Quita una toma de la canción en este aparato (no del proyecto) */
  const quitarTomaAqui = async (idToma: string) => {
    const id = cancion.id;
    soltarFichas();
    rep.current?.quitarToma(idToma);
    ponerTomas(tomasAhora.current.filter((t) => t.id !== idToma));
    await borrarTomaCancion(id, idToma).catch(() => undefined);
  };

  const cambiarCompas = () => setClick((c) => (c ? ponerCompas(c, SIGUIENTE_COMPAS[c.compas] ?? 4) : c));
  const puedeDoble = !!click && click.bpm * 2 <= 260;
  const puedeMitad = !!click && click.bpm / 2 >= 40 && click.golpes.length >= 8;

  // ---- Partes de la canción (marcas) ----
  const marcar = (nombre: string) => {
    const s = Math.round(posicion.leer() * 10) / 10;
    setMarcas((ms) => [...ms.filter((m) => Math.abs(m.segundo - s) > 0.5), { segundo: s, nombre: nombreNuevo(ms, nombre) }].sort((a, b) => a.segundo - b.segundo));
  };
  const quitarMarca = (i: number) => setMarcas((ms) => ms.filter((_, j) => j !== i));
  const repetirParte = (i: number) => {
    const ini = marcas[i].segundo;
    const fin = marcas[i + 1]?.segundo ?? cancion.duracion;
    setDesde(ini);
    setHasta(fin);
    setRepetir(true);
    ir(ini);
  };

  // Si cambias la mezcla, el archivo preparado ya no vale.
  useEffect(() => {
    setGuardado((g) => (g && g.estado !== "preparando" ? null : g));
  }, [claveGanancias]);

  /** Moverse en la canción solo en este aparato */
  const irAqui = (s: number) => {
    const v = Math.max(0, Math.min(cancion.duracion, s));
    rep.current?.ir(v);
    posicion.poner(v);
    reloj.current = { ...reloj.current, s: v, t: performance.now() };
    return v;
  };

  // ---- La sesión en directo del proyecto (lib/proyectos/sala) ----
  // Si la canción es la base de un proyecto, los que la tienen abierta a la vez la llevan juntos:
  // tocar, parar, moverse, el trozo que se repite, la velocidad, el tono y la mezcla cambian en todos
  // los aparatos. Se entra al acabar de cargar (antes no hay nada que poner en marcha).
  const conSala = !!cancion.proyecto && !error;
  const pidSala = conSala && !cargando ? (cancion.proyecto ?? null) : null;
  const compartido = compartidoDe({ volumen, silencio, solo, soloMusicos, velocidad, tono, desde, hasta, repetir });
  const claveCompartido = JSON.stringify(compartido);
  /** Lo último mandado o recibido: lo que llega de otro no se vuelve a mandar */
  const claveSala = useRef<string | null>(null);
  /** Por dónde va ahora mismo, al detalle (lo que enseña la pantalla va redondeado) */
  const segundoAhora = () => {
    const k = reloj.current;
    return k.tocando ? Math.min(cancion.duracion, k.s + ((performance.now() - k.t) / 1000) * velocidad) : k.s;
  };
  const avisar = (m: Mensaje, que: string) => {
    const clave = `${m.de}|${m.tipo}`;
    // Lo mismo seguido (arrastrar la barra, mover un fader) cambia el texto sin volver a aparecer
    setAvisoSala((a) => ({ texto: `${m.quien} ${que}`, clave, n: a?.clave === clave ? a.n : (a?.n ?? 0) + 1 }));
  };
  const tocarAqui = () => {
    const r = rep.current;
    if (!r) return;
    void r.tocar();
    clearTimeout(esperas.current.sonido);
    esperas.current.sonido = setTimeout(() => {
      if (rep.current === r && !r.suena()) setSinSonido(true);
    }, 900);
  };
  /** Que suene (o no) desde `segundo`, contando lo que ha pasado desde la hora común `hora` */
  const moverAqui = (suena: boolean, segundo: number, hora: number, vel: number) => {
    const r = rep.current;
    if (!r) return;
    clearTimeout(esperas.current.arranque);
    if (!suena) {
      r.pausar();
      irAqui(segundo);
      return;
    }
    const falta = hora - horaComun();
    if (falta > 20) {
      // Quien graba con la cuenta de entrada empieza un poco después: aquí, a la vez que él
      r.pausar();
      irAqui(segundo);
      esperas.current.arranque = setTimeout(tocarAqui, falta);
      return;
    }
    // Ya sonaba allí: se salta lo que se ha perdido por el camino
    irAqui(segundo + (-falta / 1000) * vel);
    tocarAqui();
  };
  const ponerCompartido = (a: Compartido) => {
    const c = compartidoDe(a);
    claveSala.current = JSON.stringify(c);
    setVolumen(c.volumen);
    setSilencio(c.silencio);
    setSolo(c.solo);
    setSoloMusicos(c.soloMusicos ?? []);
    setVelocidad(c.velocidad);
    setTono(c.tono);
    setDesde(c.desde);
    setHasta(c.hasta);
    setRepetir(c.repetir);
  };
  // ---- La Mesa compartida (lib/mesa/compartida): sus efectos y su sección general son de todos ----
  /** Ya se ha puesto una mezcla más nueva que la guardada en el proyecto (de otro o tuya) */
  const mezclaTocada = useRef(false);
  /** La huella de la última versión puesta: si no has tocado nada desde entonces, no hay nada que perder */
  const ultimaPuesta = useRef<string | null>(null);
  /** La inicial de quien ha movido algo de la Mesa, un momento junto a ello */
  const ajenoEnMesa = (m: Mensaje, donde: number | "general" | `m:${string}`) => {
    const uid = sala.aparatos.find((a) => a.aparato === m.de)?.uid;
    avisarAjeno({ donde, texto: iniciales(m.quien || "?"), color: colorDe(uid || m.de) });
  };
  /** Lo último para guardar la mezcla en el proyecto (se guarda un poco después del último cambio) */
  const paraGuardar = useRef<{ t: ReturnType<typeof setTimeout> | null; pid: string | null; volumen: number[]; silencio: boolean[]; musicos: MusicosMesa }>({
    t: null,
    pid: null,
    volumen: [],
    silencio: [],
    musicos: {},
  });
  const ultimoCompartido = useRef(compartido);
  useEffect(() => {
    paraGuardar.current.volumen = volumen;
    paraGuardar.current.silencio = silencio;
    paraGuardar.current.musicos = musicosTodos;
    ultimoCompartido.current = compartido;
  });
  const guardarMezclaYa = () => {
    const g = paraGuardar.current;
    if (g.t) clearTimeout(g.t);
    g.t = null;
    if (g.pid) void guardarMezclaProyecto(g.pid, { ...mezclaMesaAhora(PISTAS.length), volumen: g.volumen, silencio: g.silencio, musicos: g.musicos }).catch(() => undefined);
  };
  const guardarMezclaPronto = () => {
    if (!pidSala || cerradoRef.current) return;
    const g = paraGuardar.current;
    g.pid = pidSala;
    if (g.t) clearTimeout(g.t);
    g.t = setTimeout(guardarMezclaYa, 1500);
  };
  // (si se sale de la canción con algo por guardar, se guarda ya)
  useEffect(() => () => guardarMezclaYa(), []);
  /** Has movido algo de la Mesa: sale para los demás y se guarda en el proyecto */
  const compartirMesa = (que: number | "general") => {
    if (!pidSala || cerradoRef.current) return;
    mezclaTocada.current = true;
    guardarMezclaPronto();
    if (sala.estado !== "directo") return;
    if (que === "general") {
      const a = leerAjustesMesa();
      enviarSala({ tipo: "mesa-general", general: a.general, maestros: { cancion: a.maestros.cancion, reverb: a.maestros.reverb, delay: a.maestros.delay } }, "mesa-general");
    } else enviarSala({ tipo: "mesa", canal: que, ajustes: leerAjustesPistas(PISTAS.length)[que] }, `mesa:${que}`);
  };
  /** Has movido algo del canal de un músico: lo mismo */
  const compartirMusico = (clave: string, ajustes: AjustesCanal) => {
    if (!pidSala || cerradoRef.current) return;
    mezclaTocada.current = true;
    guardarMezclaPronto();
    if (sala.estado === "directo") enviarSala({ tipo: "mesa-musico", clave, ajustes }, `mesa-musico:${clave}`);
  };
  // Al entrar en la canción del proyecto: la mezcla que dejó el último que la tocó (si nadie te cuenta
  // otra antes: quien ya estaba manda)
  useEffect(() => {
    if (!pidSala) return;
    let vivo = true;
    mezclaTocada.current = false;
    void leerMezclaProyecto(pidSala)
      .then((x) => {
        const mz = sanearMezcla(x, PISTAS.length);
        if (!vivo || !mz || mezclaTocada.current) return;
        ponerMezclaMesa(mz, PISTAS.length, rep.current);
        // (una de antes de que cada músico tuviera su canal: siguen como sonaban, por el canal libre que les tocaba)
        if (mz.musicos) ponerMusicos(mz.musicos);
        else setDeAntes(mz);
        if (mz.volumen && mz.silencio) {
          // (sin volverlo a mandar: si hay alguien, lo suyo es más nuevo y te lo cuenta él)
          claveSala.current = JSON.stringify(compartidoDe({ ...ultimoCompartido.current, volumen: mz.volumen, silencio: mz.silencio }));
          setVolumen(mz.volumen);
          setSilencio(mz.silencio);
        }
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [pidSala, ponerMusicos]);
  /** La edición compartida (más abajo: va con la sala) */
  const edicionSala = useRef<{ recibir: (m: Mensaje) => boolean; alEntrarAlguien: () => void } | null>(null);
  const recibirDeSala = (m: Mensaje, s: Sala) => {
    if (!rep.current || cargando) return;
    const pasado = (hora: number) => Math.max(0, (horaComun() - hora) / 1000);
    if (edicionSala.current?.recibir(m)) return;
    switch (m.tipo) {
      case "hola":
        // (lo que este aparato tenga de la edición sin guardar, al proyecto: el que entra lo lee de ahí)
        edicionSala.current?.alEntrarAlguien();
        // Al que entra se lo cuenta el que más tiempo lleva (uno solo)
        if (s.soyElPrimero())
          s.enviar({ tipo: "todo", para: m.de, tocando: reloj.current.tocando, segundo: segundoAhora(), hora: horaComun(), ajustes: compartido, mesa: { ...mezclaMesaAhora(PISTAS.length), musicos: musicosTodos } });
        return;
      case "todo": {
        if (m.para !== s.aparato) return;
        // (lo que cuenta quien ya estaba manda sobre la mezcla guardada en el proyecto)
        mezclaTocada.current = true;
        const mesa = m.mesa ? sanearMezcla(m.mesa, PISTAS.length) : null;
        if (mesa) ponerMezclaMesa(mesa, PISTAS.length, rep.current);
        if (mesa?.musicos) ponerMusicos(mesa.musicos);
        if (compartidoValido(m.ajustes, PISTAS.length)) ponerCompartido(m.ajustes);
        moverAqui(m.tocando, m.segundo, m.hora, compartidoValido(m.ajustes, PISTAS.length) ? m.ajustes.velocidad : velocidad);
        return;
      }
      case "tocar":
        moverAqui(true, m.segundo, m.hora, velocidad);
        avisar(m, "ha dado al play");
        return;
      case "pausa":
        moverAqui(false, m.segundo, 0, velocidad);
        avisar(m, "ha parado");
        return;
      case "ir":
        irAqui(reloj.current.tocando ? m.segundo + pasado(m.hora) * velocidad : m.segundo);
        avisar(m, `ha ido al ${formatoTiempo(m.segundo)}`);
        return;
      case "pulso": {
        // Solo corrige si se ha separado (y no arranca a nadie: eso lo hace el play)
        if (!reloj.current.tocando) return;
        const t = m.segundo + pasado(m.hora) * velocidad;
        if (Math.abs(t - segundoAhora()) > 0.1) irAqui(t);
        return;
      }
      case "cambios":
        // Ha subido o quitado algo: se vuelve a leer lo del proyecto
        recargarCosas();
        if (typeof m.aviso === "string") avisar(m, m.aviso.slice(0, 80));
        return;
      case "mesa": {
        // Ha movido los efectos de un canal de la canción en la Mesa
        const a = sanearCanal(m.ajustes);
        if (!a || !Number.isInteger(m.canal) || m.canal < 0 || m.canal >= PISTAS.length) return;
        mezclaTocada.current = true;
        ponerCanalMesa(m.canal, a, PISTAS.length, rep.current);
        ajenoEnMesa(m, 2 + PISTA_DE_CANAL.indexOf(m.canal));
        return;
      }
      case "mesa-musico": {
        // Ha movido el canal de la pista de un músico
        const a = sanearMusico(m.ajustes);
        if (!a || !claveMusicoValida(m.clave)) return;
        mezclaTocada.current = true;
        ponerMusicos({ [m.clave]: a });
        ajenoEnMesa(m, `m:${m.clave}`);
        return;
      }
      case "mesa-general": {
        const g = sanearGeneral(m);
        if (!g) return;
        mezclaTocada.current = true;
        ponerGeneralMesa(g, PISTAS.length, rep.current);
        ajenoEnMesa(m, "general");
        return;
      }
      case "mesa-entera": {
        // Ha puesto una versión guardada de la mezcla (su volumen y su silencio llegan con los ajustes)
        const mz = sanearMezcla(m.mesa, PISTAS.length);
        if (!mz) return;
        mezclaTocada.current = true;
        ponerMezclaMesa(mz, PISTAS.length, rep.current);
        if (mz.musicos) ponerMusicos(mz.musicos);
        ultimaPuesta.current = null;
        ajenoEnMesa(m, "general");
        avisar(m, `ha puesto la mezcla «${String(m.nombre ?? "").slice(0, 40)}»`);
        return;
      }
      case "ajustes": {
        if (!compartidoValido(m.ajustes, PISTAS.length)) return;
        mezclaTocada.current = true;
        const que = queHaCambiado(compartido, compartidoDe(m.ajustes));
        ponerCompartido(m.ajustes);
        if (que) avisar(m, que);
        return;
      }
    }
  };
  // Las propuestas, las partituras y las tomas del proyecto
  const { cosas: cosasProyecto, error: errorCosas, recargar: recargarCosas } = useCosasProyecto(pidSala);
  const sala = useSala(pidSala);
  // El equipo de la canción: su canal (quién está en qué canción y la videollamada, que no se corta al
  // pasar a otra canción del equipo desde la Mesa) y sus canciones. Mientras se abre otra canción se
  // queda el de antes: si es del mismo equipo, nada cambia.
  const proyectoCancion = conSala ? (cancion.proyecto ?? null) : null;
  const [equipoCancion, setEquipoCancion] = useState<{
    id: string;
    nombre: string;
    canciones: ProyectoEquipo[];
    terminado: number | null;
    obra: boolean;
    /** Tú en el equipo (tu cuenta y tu nombre en él): para tu pista */
    yo: { uid: string; nombre: string } | null;
  } | null>(null);
  useEffect(() => {
    if (!proyectoCancion) return;
    let vivo = true;
    Promise.all([verProyecto(proyectoCancion), sesionActual().catch(() => null)])
      .then(([v, sesion]) => {
        const e = v.equipo ?? v.proyecto;
        const uid = sesion?.user.id ?? null;
        const yo = uid ? { uid, nombre: v.miembros.find((m) => m.uid === uid)?.nombre ?? "" } : null;
        if (vivo) setEquipoCancion({ id: e.id, nombre: e.nombre, canciones: v.canciones ?? [v.proyecto], terminado: e.terminado ?? null, obra: !!e.obra, yo });
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [proyectoCancion]);
  const pidEquipo = proyectoCancion ? (equipoCancion?.id ?? null) : null;
  /** Terminado: se ve y se oye, pero no se graba, ni se edita, ni se añade ni se quita nada */
  const terminado = !!proyectoCancion && !!equipoCancion?.terminado;
  useEffect(() => {
    cerradoRef.current = terminado;
  }, [terminado]);
  const salaEquipo = useSala(pidEquipo, { equipo: true, cancion: proyectoCancion });

  // ---- La pista de cada músico (lib/pistas/musicos) ----
  // En una canción de equipo, lo que grabas va a TU pista («Marta · Bajo»): la primera vez que grabas
  // con un instrumento, sale sola. Solo grabas en las tuyas.
  const yoEnEquipo = proyectoCancion && equipoCancion?.yo ? equipoCancion.yo : null;
  const miMusico: MusicoToma | null = yoEnEquipo
    ? { uid: yoEnEquipo.uid, nombre: yoEnEquipo.nombre || "Yo", instrumento: instrumentoRec, ...(numeroRec > 1 ? { n: numeroRec } : {}) }
    : null;
  const miPista = miMusico ? pistaDe(vocesTodas, miMusico.uid, miMusico.instrumento, miMusico.n ?? 1) : -1;
  /** Dónde graba REC: en un equipo, tu pista (o la que se va a crear, la siguiente a la última) */
  const vozRecAhora = miMusico ? (miPista >= 0 ? miPista : vocesTodas.length) : vozRec;
  const vozMia = (v: number) => !!miMusico && vocesTodas[v]?.musico?.uid === miMusico.uid;
  const elegirInstrumentoRec = (i: InstrumentoPista, n = 1) => {
    setInstrumentoRec(i);
    setNumeroRec(n);
    if (i === "otro") return;
    try {
      localStorage.setItem(CLAVE_INSTRUMENTO_EQUIPO, i);
    } catch {
      /* sin almacenamiento */
    }
  };
  /** En la vista: grabar en una de tus pistas */
  const elegirVozRecAqui = (v: number) => {
    if (!miMusico) return elegirVozRec(v);
    const m = vocesTodas[v]?.musico;
    if (m && m.uid === miMusico.uid) {
      setInstrumentoRec(m.instrumento);
      setNumeroRec(m.n ?? 1);
    }
  };
  /**
   * La pista donde cae una toma: `rec`, la elegida para REC; `piano`, lo tocado en el piano; `otra`, lo que
   * entra por la otra entrada con el piano enchufado. El piano va a la pista elegida si está vacía o ya es
   * de piano y, si no, a la suya («Piano»): nunca encima de lo que has cantado. `nuevas`: la lista con ella,
   * si hay que crearla (o ponerle su nombre).
   */
  const destinoDe = (que: "rec" | "piano" | "otra", lista: VozCancion[]): { voz: number; nombre: string; musico?: MusicoToma; nuevas?: VozCancion[] } => {
    const tomasDe = (v: number) => tomasAhora.current.filter((t) => vozDe(t) === v);
    if (miMusico) {
      const mio = deMiInstrumento(leerMiInstrumento());
      const instrumento = que === "piano" ? "piano" : que === "otra" && miMusico.instrumento === "piano" ? (mio === "piano" ? "voz" : mio) : miMusico.instrumento;
      const musico: MusicoToma = instrumento === miMusico.instrumento ? miMusico : { uid: miMusico.uid, nombre: miMusico.nombre, instrumento };
      const ya = pistaDe(lista, musico.uid, musico.instrumento, musico.n ?? 1);
      return ya >= 0 ? { voz: ya, nombre: lista[ya].nombre, musico } : { voz: lista.length, nombre: nombrePistaMusico(musico), musico, nuevas: [...lista, vozDeMusico(musico)] };
    }
    const rec = Math.min(vozRec, lista.length - 1);
    const de = (v: number) => ({ voz: v, nombre: lista[v]?.nombre.trim() || `Voz ${v + 1}` });
    if (que === "rec") return de(vozRec);
    const dePiano = (v: number) => /piano/i.test(lista[v].nombre) || tomasDe(v).some((t) => conNotasAhora.current.has(fuenteDeToma(t)));
    if (que === "otra") {
      if (!dePiano(rec)) return de(rec);
      const i = lista.findIndex((v, k) => !v.musico && !dePiano(k));
      return i >= 0 ? de(i) : { voz: lista.length, nombre: `Voz ${lista.length + 1}`, nuevas: [...lista, vozNueva(lista.length)] };
    }
    if (dePiano(rec)) return de(rec);
    if (!tomasDe(rec).length) {
      // (vacía y con el nombre de fábrica: pasa a llamarse «Piano»)
      if (lista[rec].nombre.trim() && lista[rec].nombre.trim() !== `Voz ${rec + 1}`) return de(rec);
      return { voz: rec, nombre: "Piano", nuevas: lista.map((v, k) => (k === rec ? { ...v, nombre: "Piano" } : v)) };
    }
    const i = lista.findIndex((v, k) => !v.musico && dePiano(k));
    return i >= 0 ? de(i) : { voz: lista.length, nombre: "Piano", nuevas: [...lista, { ...vozNueva(lista.length), nombre: "Piano" }] };
  };
  const musicoMesa = miMusico
    ? {
        corto: datosInstrumento(miMusico.instrumento).corto,
        /** Donde graba REC ahora: una tuya, o la que sale al grabar */
        nombre: miPista >= 0 ? vocesTodas[miPista].nombre : nombrePistaMusico(miMusico),
        nueva: miPista < 0,
        mias: pistasDe(vocesTodas, miMusico.uid).map(({ voz, musico }) => ({
          voz,
          nombre: vocesTodas[voz].nombre,
          tomas: tomasCancion.filter((t) => vozDe(t) === voz).length,
          rec: voz === miPista,
          onElegir: () => elegirInstrumentoRec(musico.instrumento, musico.n ?? 1),
        })),
        /** El nombre de tu siguiente pista con ese instrumento («Marta · Bajo 2») */
        otra: (i: InstrumentoPista) => nombrePistaMusico({ ...miMusico, instrumento: i, n: siguienteNumero(vocesTodas, miMusico.uid, i) }),
        onOtra: (i: InstrumentoPista) => elegirInstrumentoRec(i, siguienteNumero(vocesTodas, miMusico.uid, i)),
        llena: vocesTodas.length >= MAX_VOCES,
      }
    : undefined;
  // ---- «＋ Instrumento» en la vista de pistas: una pista nueva para ese instrumento, lista para grabar ----
  // En un equipo, tu pista («Leonardo · Bajo»); en una canción tuya, «Bajo» (o «Bajo 2»). Si hay una voz
  // vacía y con su nombre de fábrica («Voz 1»), se aprovecha esa en vez de añadir otra (22-dic-2026).
  const vozVaciaDeFabrica = () =>
    vocesTodas.findIndex((v, k) => !v.musico && !v.instrumento && v.nombre.trim() === `Voz ${k + 1}` && !tomasCancion.some((t) => vozDe(t) === k));
  const nombreNuevaPista = (i: InstrumentoPista): string => {
    if (miMusico) return nombrePistaMusico({ ...miMusico, instrumento: i, n: siguienteNumero(vocesTodas, miMusico.uid, i) });
    const hueco = vozVaciaDeFabrica();
    if (i === "voz") return `Voz ${(hueco >= 0 ? hueco : vocesTodas.length) + 1}`;
    const base = datosInstrumento(i).nombre;
    const usados = new Set(vocesTodas.map((v) => v.nombre.trim().toLowerCase()));
    let n = 1;
    while (usados.has((n === 1 ? base : `${base} ${n}`).toLowerCase())) n++;
    return n === 1 ? base : `${base} ${n}`;
  };
  const nuevaPista = (i: InstrumentoPista): number | null => {
    if (miMusico) {
      if (vocesTodas.length >= MAX_VOCES) return null;
      const n = siguienteNumero(vocesTodas, miMusico.uid, i);
      const musico: MusicoToma = { uid: miMusico.uid, nombre: miMusico.nombre, instrumento: i, ...(n > 1 ? { n } : {}) };
      setVoces([...vocesTodas, vozDeMusico(musico)]);
      elegirInstrumentoRec(i, n);
      return vocesTodas.length;
    }
    const nombre = nombreNuevaPista(i);
    const hueco = vozVaciaDeFabrica();
    const conInstrumento = i === "voz" ? {} : { instrumento: i };
    if (hueco >= 0) {
      setVoces(vocesTodas.map((v, k) => (k === hueco ? { ...v, nombre, ...conInstrumento, canal: undefined, oculta: false } : v)));
      setVozRec(hueco);
      return hueco;
    }
    if (vocesTodas.length >= MAX_VOCES) return null;
    setVoces([...vocesTodas, { ...vozNueva(vocesTodas.length), nombre, ...conInstrumento }]);
    setVozRec(vocesTodas.length);
    return vocesTodas.length;
  };
  const escucharSala = sala.escuchar;
  useEffect(() => {
    escucharSala(recibirDeSala);
  });
  const enviarSala = sala.enviar;
  const soyElPrimero = sala.soyElPrimero;

  // ---- La edición compartida de la vista de pistas (lib/proyectos/useEdicion) ----
  // Lo que no tiene una referencia propia (para leerlo al momento, también justo después de poner lo que llega)
  const editAhora = useRef({ bloqueadas, quitadas, juntos, voces, marcas, inicio, letra });
  const editPrevio = useRef({ bloqueadas, quitadas, juntos, voces, marcas, inicio, letra });
  /** Los sonidos unidos que usan los clips: al reproductor y a la vista, si están en el aparato y no estaban ya */
  const cargarUnidas = async (clips: ClipPista[], lista: (string | null)[]) => {
    const r = rep.current;
    const id = cancion.id;
    if (!r) return;
    const framesU: Record<number, number> = {};
    const ondasU: Record<number, Ondas> = {};
    for (let i = 0; i < lista.length; i++) {
      const clave = lista[i];
      if (!clave || unidasEnRep.current[i] === clave || !clips.some((c) => c.fuente === PISTAS.length + i)) continue;
      const blob = await leerSonidoUnido(id, clave).catch(() => null);
      if (!blob || idVivo.current !== id) continue;
      const d = await leerWav(blob);
      framesU[i] = d.length >> 1;
      ondasU[PISTAS.length + i] = ondasDe(d);
      r.ponerUnida(PISTAS.length, i, d);
      unidasEnRep.current[i] = clave;
    }
    if (Object.keys(framesU).length) {
      setFramesUnidas((f) => Object.assign([...f], framesU));
      setOndasPistas((o) => (o ? Object.assign([...o], ondasU) : o));
    }
  };
  /** Lo que cambia otro, también en el historial de aquí: deshacer lo tuyo no deshace lo suyo */
  const parchearHistorial = (c: CambiosAjenos) => {
    const parchear = (e: Estado): Estado => {
      let tomas = e.tomas;
      if (c.tomas.size) {
        tomas = e.tomas.flatMap((t) => {
          if (!c.tomas.has(t.id)) return [t];
          const n = c.tomas.get(t.id);
          return n ? [n] : [];
        });
        for (const [idT, t] of c.tomas) if (t && !tomas.some((x) => x.id === idT)) tomas.push(t);
      }
      const voces = e.voces && (c.voces || c.bloqueadas) ? { ...e.voces, lista: c.voces ?? e.voces.lista, bloqueadas: c.bloqueadas ?? e.voces.bloqueadas } : e.voces;
      return { ...e, tomas, voces, ...(c.clips ? { clips: c.clips } : {}), ...(c.auto ? { auto: c.auto } : {}), ...(c.quitadas && e.quitadas ? { quitadas: c.quitadas } : {}) };
    };
    historial.current = { atras: historial.current.atras.map(parchear), adelante: historial.current.adelante.map(parchear) };
  };
  const aplicarEdicion: AplicarEdicion = {
    tomas: (lista) => sincronizarTomas(lista),
    clips: async (clips, unidos) => {
      const id = cancion.id;
      const antes = (await leerCancion(id).catch(() => null))?.fuentesClips ?? [];
      const lista: (string | null)[] = [...antes];
      unidos.forEach((k, i) => {
        if (k) lista[i] = k;
      });
      for (let i = 0; i < lista.length; i++) lista[i] ??= null;
      if (lista.length !== antes.length || lista.some((k, i) => k !== antes[i])) await actualizarCancion(id, { fuentesClips: lista }).catch(() => undefined);
      if (idVivo.current !== id) return clipsAhora.current;
      const nuevos = clips ?? clipsDeCancion({ frames: cancion.frames, vacias: cancion.vacias });
      await cargarUnidas(nuevos, lista);
      if (idVivo.current !== id) return clipsAhora.current;
      ponerClipsAqui(nuevos);
      return nuevos;
    },
    auto: (a) => ponerAutoAqui(a),
    bloqueadas: (b) => {
      editAhora.current = { ...editAhora.current, bloqueadas: b };
      ponerBloqueadas(b);
    },
    quitadas: (q) => {
      editAhora.current = { ...editAhora.current, quitadas: q };
      ponerQuitadas(q);
    },
    juntos: (v) => {
      editAhora.current = { ...editAhora.current, juntos: v };
      ponerJuntos(v);
    },
    voces: (v) => {
      editAhora.current = { ...editAhora.current, voces: v };
      setVoces(v);
    },
    marcas: (m) => {
      editAhora.current = { ...editAhora.current, marcas: m };
      setMarcas(m);
    },
    inicio: (i) => {
      editAhora.current = { ...editAhora.current, inicio: i };
      setInicio(i);
    },
    letra: (l) => {
      editAhora.current = { ...editAhora.current, letra: l };
      setLetra(l);
    },
    sonido: async (clave, tipo) => {
      const id = cancion.id;
      if (tipo === "toma") {
        for (const t of queSuenan(tomasAhora.current)) {
          if (fuenteDeToma(t) !== clave) continue;
          try {
            const datos = (await fuenteDe(t)).slice();
            if (idVivo.current !== id) return;
            const ahora = tomasAhora.current.find((x) => x.id === t.id);
            if (!ahora || ahora.aparte || claveSonido(ahora) !== claveSonido(t)) continue;
            rep.current?.quitarToma(t.id);
            rep.current?.ponerToma({ id: t.id, datos, desde: ahora.desde, ganancia: gananciaDeToma(ahora), voz: vozDe(ahora), fundidos: fundidosDeToma(ahora) });
          } catch {
            /* aún no: suena cuando llegue */
          }
        }
      } else {
        const lista = (await leerCancion(id).catch(() => null))?.fuentesClips ?? [];
        if (idVivo.current !== id) return;
        unidasEnRep.current = unidasEnRep.current.map((k) => (k === clave ? null : k));
        await cargarUnidas(clipsAhora.current, lista);
      }
      setAudiosNuevos((n) => n + 1);
    },
    ajenos: parchearHistorial,
  };
  const edicion = useEdicion({
    pid: pidSala,
    cancionId: cancion.id,
    conectado: sala.estado === "directo",
    estado: () => ({
      tomas: tomasAhora.current,
      clips: sonDeFabrica(clipsAhora.current, cancion) ? null : clipsAhora.current,
      auto: autoAhora.current,
      ...editAhora.current,
    }),
    unidos: async () => (await leerCancion(cancion.id))?.fuentesClips ?? [],
    aplicar: aplicarEdicion,
    enCola,
    enviar: enviarSala,
    soloLeer: terminado,
  });
  useEffect(() => {
    edicionSala.current = edicion;
  });
  // Cada cambio de la canción en este aparato: a la edición compartida (lo que llega de otros ya está apuntado y no vuelve a salir)
  const avisarCambio = edicion.cambio;
  useEffect(() => {
    const ahora = { bloqueadas, quitadas, juntos, voces, marcas, inicio, letra };
    const antes = editPrevio.current;
    const e = { ...editAhora.current };
    for (const k of Object.keys(ahora) as (keyof typeof ahora)[]) {
      // (solo lo que ha cambiado en esta pintada: lo recién llegado de otro ya está puesto)
      if (ahora[k] !== antes[k]) (e as Record<string, unknown>)[k] = ahora[k];
    }
    editAhora.current = e;
    editPrevio.current = ahora;
    avisarCambio();
  }, [tomasCancion, clipsPistas, auto, bloqueadas, quitadas, juntos, voces, marcas, inicio, letra, avisarCambio]);
  // Cada toma de un músico, en su pista (lib/pistas/musicos): si dos crearon su pista a la vez y se
  // perdió una, vuelve; las tomas compartidas de antes van a la de su autor. Cuando ya se ha leído lo
  // de todos (si no, se arreglaría lo que aún no ha llegado). Todos los aparatos acaban igual.
  const repartir = useRef<() => void>(() => undefined);
  useEffect(() => {
    repartir.current = () => {
      const r = repartirPistas(vocesTodas, tomasAhora.current);
      if (!r) return;
      if (r.voces !== vocesTodas) setVoces(r.voces);
      if (r.tomas === tomasAhora.current) return;
      const vs = r.voces;
      void enCola(async () => {
        const otra = repartirPistas(vs, tomasAhora.current);
        if (otra && otra.tomas !== tomasAhora.current) await sincronizarTomas(otra.tomas);
      }).catch(() => undefined);
    };
  });
  const claveReparto =
    proyectoCancion && edicion.alDia && !terminado && !cargando
      ? `${vocesTodas.map((v) => (v.musico ? claveMusico(v.musico) : "-")).join(",")}|${tomasCancion.map((t) => `${t.id}:${vozDe(t)}:${t.musico ? claveMusico(t.musico) : (t.proyecto?.autor ?? "")}`).join(",")}`
      : null;
  useEffect(() => {
    if (claveReparto) repartir.current();
  }, [claveReparto]);
  // La videollamada: es del equipo (va por su canal)
  const llamada = useLlamada({
    pid: pidEquipo,
    estado: salaEquipo.estado,
    aparatos: salaEquipo.aparatos,
    enviarLlamada: salaEquipo.enviarLlamada,
    escucharLlamada: salaEquipo.escucharLlamada,
    ponerLlamada: salaEquipo.ponerLlamada,
  });
  // Grabas con REC en la Mesa: lo ven todos (los de la canción y la llamada del equipo); al acabar,
  // el micro de la llamada vuelve si lo perdió
  const ponerGrabando = sala.ponerGrabando;
  const ponerGrabandoEquipo = salaEquipo.ponerGrabando;
  const revisarMicro = llamada.revisarMicro;
  const alGrabar = useCallback(
    (si: boolean) => {
      ponerGrabando(si);
      ponerGrabandoEquipo(si);
      if (!si) revisarMicro();
    },
    [ponerGrabando, ponerGrabandoEquipo, revisarMicro],
  );
  // Los ratones, solo de los que están en esta misma canción
  const enEstaCancion = new Set(salaEquipo.aparatos.filter((a) => a.cancion === proyectoCancion).map((a) => a.aparato));
  const ventanasAqui = llamada.ventanas.filter((v) => v.yo || enEstaCancion.has(v.aparato));
  // La Mesa en pantalla (la de aquí o la pestaña «Mesa»): allí se entra solo en la llamada, sin cámara
  // ni micro, salvo que hayas colgado en ella (hasta que salgas de la Mesa)
  const enLaMesa = soloMesa || verMesa;
  const colgasteEnMesa = useRef(false);
  const vistaLlamada: VistaLlamada = {
    ...llamada,
    enLlamada: salaEquipo.gente.filter((p) => p.llamada && !p.yo).map((p) => p.nombre),
    entrar: () => void llamada.entrar(),
    entrarCallado: () => {
      colgasteEnMesa.current = false;
      void llamada.entrar(true);
    },
    salir: () => {
      if (enLaMesa) colgasteEnMesa.current = true;
      llamada.salir();
    },
  };
  const enDirecto = pidSala !== null && sala.estado === "directo";
  const equipoEnDirecto = pidEquipo !== null && salaEquipo.estado === "directo";
  const entrarLlamada = llamada.entrar;
  useEffect(() => {
    if (!enLaMesa) {
      colgasteEnMesa.current = false;
      return;
    }
    if (!equipoEnDirecto || llamada.dentro || llamada.entrando || colgasteEnMesa.current) return;
    void entrarLlamada(true);
  }, [enLaMesa, equipoEnDirecto, llamada.dentro, llamada.entrando, entrarLlamada]);
  // El sonido de la llamada (siempre el mismo, vayas donde vayas) y, fuera de la Mesa (o con la vista
  // de pistas encima de ella), las ventanitas
  // (el sonido de la llamada y los ratones de los demás, siempre los mismos mientras se está en ella)
  const sonidoLlamada =
    conSala && llamada.dentro ? (
      <>
        <AudiosLlamada ventanas={llamada.ventanas} />
        <RatonesLlamada ventanas={ventanasAqui} mandar={llamada.mandarDatos} escuchar={llamada.escucharDatos} />
      </>
    ) : null;
  const ventanitas = conSala && (!enLaMesa || verFilas) && (llamada.dentro || llamada.invitacion) ? <Llamada llamada={vistaLlamada} /> : null;

  // Las reacciones del equipo (components/Reacciones): la fila de abajo para lanzarlas (con la sesión en
  // directo; no encima de la vista de pistas) y, en mitad de la pantalla, las que llegan. Mientras
  // alguien graba, no suenan.
  const yoEquipo = salaEquipo.gente.find((p) => p.yo);
  const alguienGraba = salaEquipo.gente.some((p) => p.grabando);
  const enviarEquipo = salaEquipo.enviar;
  const lanzarReaccion = (r: IdReaccion) => {
    if (!yoEquipo) return;
    const x = { r, uid: yoEquipo.uid, nombre: yoEquipo.nombre };
    enviarEquipo({ tipo: "reaccion", ...x });
    avisarReaccion({ ...x, yo: true });
  };
  const reacciones =
    proyectoCancion && pidEquipo ? (
      <>
        <ReaccionesEnPantalla silencio={alguienGraba} />
        {equipoEnDirecto && yoEquipo && !verFilas && <BarraReacciones onLanzar={lanzarReaccion} />}
      </>
    ) : null;

  // Lo que cambias tú de lo compartido sale para los demás (lo que llega de ellos, no)
  useEffect(() => {
    if (claveSala.current === claveCompartido) return;
    const antes = claveSala.current;
    claveSala.current = claveCompartido;
    if (enDirecto) enviarSala({ tipo: "ajustes", ajustes: JSON.parse(claveCompartido) as Compartido }, true);
    // (el volumen y el silencio de las pistas van también en la mezcla guardada en el proyecto)
    if (antes !== null && pidSala) guardarMezclaPronto();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveCompartido, enDirecto, enviarSala]);

  // Mientras suena, el que hace de reloj dice cada poco por dónde va (los demás se corrigen si hace falta)
  useEffect(() => {
    if (!enDirecto || !tocando) return;
    const t = setInterval(() => {
      const k = reloj.current;
      if (!k.tocando || !soyElPrimero()) return;
      enviarSala({ tipo: "pulso", segundo: k.s + ((performance.now() - k.t) / 1000) * velocidad, hora: horaComun() });
    }, 4000);
    return () => clearInterval(t);
  }, [enDirecto, tocando, velocidad, enviarSala, soyElPrimero]);

  // En el iPhone el sonido no arranca hasta un toque: cualquier toque en la pantalla lo deja listo,
  // para que el play de otro suene aquí
  useEffect(() => {
    if (!conSala) return;
    const despertar = () => {
      const r = rep.current;
      if (r && !r.suena()) r.desbloquear();
    };
    document.addEventListener("pointerup", despertar, true);
    document.addEventListener("keydown", despertar, true);
    return () => {
      document.removeEventListener("pointerup", despertar, true);
      document.removeEventListener("keydown", despertar, true);
    };
  }, [conSala]);

  // El aviso de lo que ha hecho otro se va solo
  useEffect(() => {
    if (!avisoSala) return;
    const t = setTimeout(() => setAvisoSala(null), 3500);
    return () => clearTimeout(t);
  }, [avisoSala]);

  /** Tras subir o quitar algo: se vuelve a leer y se avisa a los de la sesión */
  const cambiado = (aviso: string) => {
    recargarCosas();
    enviarSala({ tipo: "cambios", aviso });
  };
  const QUITADO: Record<TipoCosa, string> = {
    propuesta: "ha quitado un comentario",
    respuesta: "ha quitado una respuesta",
    partitura: "ha quitado una partitura",
    toma: "ha quitado una toma",
    mezcla: "ha quitado una mezcla guardada",
  };
  /** Las partituras en PDF que he mandado yo con ese nombre de archivo */
  const misPartituras = (archivo: string) => cosasProyecto?.partituras.filter((p) => p.autor === cosasProyecto.yo && p.ext === "pdf" && `${p.nombre}.pdf` === archivo) ?? [];
  /** Desde el pentagrama: la partitura en PDF, con las demás del equipo (la mía de antes con el mismo nombre se quita cuando la nueva ya ha subido) */
  const partituraAlEquipo = {
    yaMandada: (archivo: string) => misPartituras(archivo).length > 0,
    mandar: async (pdf: File) => {
      const pid = cancion.proyecto;
      if (!pid) return;
      if (cerradoRef.current) throw new Error("Este equipo está terminado: ya no se puede cambiar nada.");
      const viejas = misPartituras(pdf.name);
      await subirPartitura(pid, pdf);
      await Promise.all(viejas.map((v) => quitarDelProyecto(pid, "partitura", v.id).catch(() => undefined)));
      cambiado(viejas.length ? "ha corregido una partitura" : "ha subido una partitura");
    },
  };
  const vistaProyecto: VistaProyecto = {
    cosas: cosasProyecto,
    error: errorCosas,
    posicion,
    onIr: (s) => ir(s),
    onProponer: async (segundo, texto) => {
      if (!cancion.proyecto) return;
      if (cerradoRef.current) throw new Error("Este equipo está terminado: ya no se puede cambiar nada.");
      await proponer(cancion.proyecto, segundo, texto);
      cambiado(`ha comentado en el ${formatoTiempo(segundo)}`);
    },
    onResponder: async (propuesta, texto) => {
      if (!cancion.proyecto) return;
      if (cerradoRef.current) throw new Error("Este equipo está terminado: ya no se puede cambiar nada.");
      await responderComentario(cancion.proyecto, propuesta.id, texto);
      cambiado(`ha respondido al comentario del ${formatoTiempo(propuesta.segundo)}`);
    },
    onResolver: async (propuesta, si) => {
      if (!cancion.proyecto) return;
      if (cerradoRef.current) throw new Error("Este equipo está terminado: ya no se puede cambiar nada.");
      await resolverComentario(cancion.proyecto, propuesta.id, si);
      cambiado(si ? `ha dado por resuelto el comentario del ${formatoTiempo(propuesta.segundo)}` : `ha vuelto a abrir el comentario del ${formatoTiempo(propuesta.segundo)}`);
    },
    onSubirPartitura: async (archivo) => {
      if (!cancion.proyecto) return;
      if (cerradoRef.current) throw new Error("Este equipo está terminado: ya no se puede cambiar nada.");
      await subirPartitura(cancion.proyecto, archivo);
      cambiado("ha subido una partitura");
    },
    onQuitar: async (tipo, id) => {
      if (!cancion.proyecto) return;
      if (cerradoRef.current) throw new Error("Este equipo está terminado: ya no se puede cambiar nada.");
      await quitarDelProyecto(cancion.proyecto, tipo, id);
      const t = tipo === "toma" && cosasProyecto ? tomasAhora.current.find((x) => x.proyecto?.id === id) : undefined;
      if (t && cosasProyecto) await fueraDelProyecto(t, cosasProyecto.yo);
      cambiado(QUITADO[tipo]);
    },
  };

  // ---- Versiones de la mezcla de la Mesa (lib/mesa/versiones): guardarlas y compararlas (A/B) ----
  const [versionesAqui, setVersionesAqui] = useState<VersionMezcla[]>(() => (cancion.proyecto ? [] : leerVersionesLocales(cancion.id)));
  const versiones: VersionMezcla[] = cancion.proyecto ? (cosasProyecto?.mezclas ?? []) : versionesAqui;
  /** La mezcla como suena ahora (canales de la canción y sección general, con volumen y silencio) */
  const conCanalesPropios = suyas.length > 0 || Object.keys(musicosTodos).length > 0;
  const mezclaAhora = () => ({ ...mezclaMesaAhora(PISTAS.length), volumen, silencio, ...(conCanalesPropios ? { musicos: musicosAhora.current } : {}) });
  /** Cómo sonaba antes de poner una versión, si no estaba guardada (para volver a ella) */
  const [antesDeProbar, setAntesDeProbar] = useState<object | null>(null);
  const ponerMezclaEntera = (mezcla: unknown, nombreVersion: string): string | null => {
    const mz = sanearMezcla(mezcla, PISTAS.length);
    if (!mz) return "Esa mezcla no se puede poner.";
    const ahora = mezclaAhora();
    const huella = huellaMezcla(ahora, PISTAS.length);
    if (huella !== ultimaPuesta.current && !versiones.some((v) => mismaMezcla(v.mezcla, ahora, PISTAS.length))) setAntesDeProbar(ahora);
    mezclaTocada.current = true;
    ponerMezclaMesa(mz, PISTAS.length, rep.current);
    if (mz.volumen) setVolumen(mz.volumen);
    if (mz.silencio) setSilencio(mz.silencio);
    // (en una canción tuya, los de tus voces; en un equipo, los de los músicos)
    if (mz.musicos) ponerMusicos(Object.fromEntries(Object.entries(mz.musicos).filter(([k]) => esCanalPropio(k) !== conMusicos)));
    ultimaPuesta.current = huellaMezcla(conCanalesPropios || mz.musicos ? { ...mz, musicos: musicosAhora.current } : mz, PISTAS.length);
    // En el equipo, para todos los que están en la canción (su volumen y su silencio van solos, con los ajustes)
    if (pidSala && !cerradoRef.current) {
      guardarMezclaPronto();
      if (sala.estado === "directo") enviarSala({ tipo: "mesa-entera", mesa: { pistas: mz.pistas, general: mz.general, maestros: mz.maestros, ...(mz.musicos ? { musicos: mz.musicos } : {}) }, nombre: nombreVersion.slice(0, 40) }, "mesa-entera");
    }
    return null;
  };
  const volverAntesDeProbar = () => {
    if (!antesDeProbar) return;
    ponerMezclaEntera(antesDeProbar, "como estaba");
    ultimaPuesta.current = null;
    setAntesDeProbar(null);
  };
  const guardarVersionMesa = async (nombreVersion: string) => {
    const n =
      nombreVersion
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 40) || nombreLibre(versiones);
    const mezcla = mezclaAhora();
    if (cancion.proyecto) {
      if (cerradoRef.current) throw new Error("Este equipo está terminado: ya no se puede cambiar nada.");
      await guardarVersionMezcla(cancion.proyecto, n, mezcla);
      cambiado(`ha guardado la mezcla «${n}»`);
    } else {
      if (versionesAqui.length >= MAX_VERSIONES) throw new Error(`Ya hay ${MAX_VERSIONES} mezclas guardadas: quita alguna antes.`);
      const lista = [...versionesAqui, nuevaVersion(n, mezcla)];
      if (!guardarVersionesLocales(cancion.id, lista)) throw new Error("No queda sitio en este aparato para guardarla.");
      setVersionesAqui(lista);
    }
    ultimaPuesta.current = JSON.stringify(sanearMezcla(mezcla, PISTAS.length));
    setAntesDeProbar(null);
  };
  const quitarVersionMesa = async (v: VersionMezcla) => {
    if (cancion.proyecto) {
      if (cerradoRef.current) throw new Error("Este equipo está terminado: ya no se puede cambiar nada.");
      await quitarDelProyecto(cancion.proyecto, "mezcla", v.id);
      cambiado(`ha quitado la mezcla «${v.nombre}»`);
    } else {
      const lista = versionesAqui.filter((x) => x.id !== v.id);
      guardarVersionesLocales(cancion.id, lista);
      setVersionesAqui(lista);
    }
  };
  const queSuenaMesa = () => {
    const ahora = mezclaAhora();
    return versiones.find((v) => mismaMezcla(v.mezcla, ahora, PISTAS.length))?.id ?? null;
  };
  const mezclasMesa: MezclasMesa = {
    lista: versiones,
    equipo: !!cancion.proyecto,
    cargando: !!cancion.proyecto && !cosasProyecto,
    soloLeer: terminado ? "Equipo terminado: las mezclas solo se escuchan." : undefined,
    nombreNuevo: nombreLibre(versiones),
    queSuena: queSuenaMesa,
    hayAntes: !!antesDeProbar,
    volverAntes: volverAntesDeProbar,
    poner: (v) => ponerMezclaEntera(v.mezcla, v.nombre),
    guardar: guardarVersionMesa,
    quitar: quitarVersionMesa,
    puedeQuitar: (v) => !cancion.proyecto || (!!cosasProyecto && (v.autor === cosasProyecto.yo || cosasProyecto.dueno === cosasProyecto.yo)),
  };

  // ---- Las tomas compartidas del proyecto (lib/proyectos/tomas) ----
  /** Ya no está en el proyecto: la tuya se queda en la canción (sin compartir); la de otro se va */
  const fueraDelProyecto = async (t: TomaCancion, yo: string) => {
    if (t.proyecto?.autor === yo) cambiarToma(t.id, (x) => ({ ...x, proyecto: undefined }));
    else await quitarTomaAqui(t.id);
  };
  /** Sube al proyecto una toma tuya añadida a la canción. Devuelve el motivo si no se puede. */
  const compartirTomaAnadida = async (idToma: string): Promise<string | null> => {
    const pid = cancion.proyecto;
    const id = cancion.id;
    const t = tomasAhora.current.find((x) => x.id === idToma);
    if (!pid || !t || t.proyecto) return null;
    if (cerradoRef.current) return "Este equipo está terminado: ya no se puede compartir nada.";
    soltarFichas();
    try {
      const subida = await compartirToma(pid, id, t);
      if (idVivo.current === id) cambiarToma(idToma, (x) => ({ ...x, proyecto: { id: subida.id, autor: subida.autor, autorNombre: subida.autorNombre, creada: subida.creada } }));
      cambiado("ha compartido una toma");
      return null;
    } catch (e) {
      return (e as Error).message || "No se ha podido compartir la toma. Comprueba la conexión.";
    }
  };
  /** Borra una toma añadida; si está en el proyecto, se quita también de él (para todos) */
  const borrarTomaAnadida = async (idToma: string): Promise<string | null> => {
    const t = tomasAhora.current.find((x) => x.id === idToma);
    const pid = cancion.proyecto;
    if (t?.proyecto && pid) {
      try {
        await quitarDelProyecto(pid, "toma", t.proyecto.id);
      } catch (e) {
        return (e as Error).message || "No se ha podido quitar del proyecto. Comprueba la conexión.";
      }
      cambiado("ha quitado una toma");
    }
    await quitarTomaAqui(idToma);
    // Si era «la buena» de su grupo, suena la más nueva de las que quedan
    if (t && !t.aparte) {
      const grupo = grupoDeToma(t);
      const resto = tomasAhora.current.filter((x) => grupoDeToma(x) === grupo);
      if (resto.length && !resto.some((x) => !x.aparte)) return sonarToma(resto.reduce((a, b) => (b.creada > a.creada ? b : a)).id, true);
    }
    return null;
  };
  /** Pone al día las tomas de la canción con las del proyecto: baja las nuevas y quita las quitadas */
  const traerTomas = async () => {
    const lista = cosasAhora.current;
    const id = idVivo.current;
    if (!lista || !rep.current) return;
    const enProyecto = new Set(lista.tomas.map((t) => t.id));
    for (const t of tomasAhora.current) {
      if (!t.proyecto || enProyecto.has(t.proyecto.id)) continue;
      // (la tuya recién compartida puede no estar aún en una lista leída antes)
      if (t.proyecto.autor === lista.yo && horaComun() - t.proyecto.creada < 120_000) continue;
      await fueraDelProyecto(t, lista.yo);
      if (idVivo.current !== id) return;
    }
    // Las que faltan aquí (también las tuyas compartidas desde otro aparato), de la más antigua a la más nueva
    const aqui = new Set(tomasAhora.current.flatMap((t) => (t.proyecto ? [t.proyecto.id] : [])));
    const nuevas = lista.tomas.filter((t) => !aqui.has(t.id) && t.url).sort((a, b) => a.creada - b.creada);
    let fuera = 0;
    for (const t of nuevas) {
      if (queSuenan(tomasAhora.current).length >= MAX_TOMAS_CANCION) {
        fuera++;
        continue;
      }
      try {
        const { ficha, datos } = await bajarToma(id, t);
        if (idVivo.current !== id) return;
        if (tomasAhora.current.some((x) => x.proyecto?.id === t.id)) continue;
        soltarFichas();
        await guardarTomaCancion(id, ficha, crearWav(datos, FRECUENCIA), MAX_TOMAS_CANCION);
        if (idVivo.current !== id) return;
        rep.current?.ponerToma({ id: ficha.id, datos, desde: ficha.desde, ganancia: gananciaDeToma(ficha), voz: vozDe(ficha), fundidos: fundidosDeToma(ficha) });
        ponerTomas([...tomasAhora.current, ficha]);
      } catch {
        /* esa no ha llegado: se prueba otra vez la próxima vez que se lea el proyecto */
      }
    }
    setSinSitio(fuera);
  };
  // Una puesta al día cada vez (si llega otra lista mientras tanto, se hace otra vuelta al acabar)
  const sincronia = useRef({ corriendo: false, otra: false });
  const cosasAhora = useRef<CosasProyecto | null>(null);
  const ponerAlDiaTomas = async () => {
    const s = sincronia.current;
    if (s.corriendo) {
      s.otra = true;
      return;
    }
    s.corriendo = true;
    try {
      do {
        s.otra = false;
        await traerTomas();
      } while (s.otra);
    } finally {
      s.corriendo = false;
    }
  };
  useEffect(() => {
    cosasAhora.current = cosasProyecto;
    if (cosasProyecto && !cargando && !error) void ponerAlDiaTomas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cosasProyecto, cargando, error]);

  // (Solo se enseña con `conSala`)
  // (quién está en la llamada lo dice el canal del equipo)
  const enLaLlamada = new Set(salaEquipo.gente.filter((p) => p.llamada).map((p) => p.uid));
  const vistaSala: VistaSala = {
    proyecto: vistaProyecto,
    llamada: vistaLlamada,
    // El chat del equipo (components/ChatEquipo): llega al momento por el canal del equipo
    chat:
      proyectoCancion && pidEquipo && cosasProyecto
        ? {
            pid: proyectoCancion,
            eid: pidEquipo,
            yo: cosasProyecto.yo,
            dueno: cosasProyecto.dueno,
            soloLeer: terminado ? "Equipo terminado: el chat ya solo se lee." : undefined,
            enviarDirecto: (o) => salaEquipo.enviar(o),
          }
        : undefined,
    gente: sala.gente.map((p) => ({ ...p, llamada: enLaLlamada.has(p.uid) })),
    equipo:
      equipoCancion && pidEquipo
        ? {
            nombre: equipoCancion.nombre,
            canciones: equipoCancion.canciones,
            gente: salaEquipo.gente,
            aparatos: salaEquipo.aparatos,
            actual: proyectoCancion,
            abrir: async (c, alProgreso) => {
              if (!onAbrirOtra) return;
              const ya = canciones?.find((x) => x.id === idLocal(c.id));
              const nueva = ya ?? (await bajarBase(c, alProgreso, equipoCancion.nombre));
              if (!ya) onCambiadas?.();
              onAbrirOtra(nueva);
            },
          }
        : undefined,
    estado: pidSala ? sala.estado : "conectando",
    motivo: pidSala ? sala.motivo : null,
    aviso: avisoSala,
    sinSonido,
    onOir: () => {
      rep.current?.desbloquear();
      setSinSonido(false);
      // Que el que hace de reloj diga otra vez cómo va (lo de antes del toque no ha sonado)
      enviarSala({ tipo: "hola" });
    },
  };

  const alternar = () => {
    const r = rep.current;
    if (!r) return;
    if (cargando) {
      // Aún carga: se apunta (otro toque lo quita) y el sonido se desbloquea ya, con este toque
      const apuntar = !tocarAlCargar.current;
      tocarAlCargar.current = apuntar;
      setEsperaTocar(apuntar);
      if (apuntar) r.desbloquear();
      return;
    }
    if (tocando) {
      // Con la marca de inicio, al parar la línea vuelve a ella (como en un estudio)
      const s = marcaVale && inicio !== null ? inicio : segundoAhora();
      r.pausar();
      // (en la sesión del proyecto, todos se quedan en el mismo punto)
      if (conSala || marcaVale) irAqui(s);
      if (conSala) enviarSala({ tipo: "pausa", segundo: s });
    } else {
      if (marcaVale && inicio !== null) irAqui(inicio);
      void r.tocar();
      enviarSala({ tipo: "tocar", segundo: segundoAhora(), hora: horaComun() });
    }
  };

  /** Donde se pisan dos trozos de una fila: suena el de encima o los dos (se guarda con la canción) */
  const ponerJuntos = (v: boolean) => {
    setJuntos(v);
    rep.current?.solape(v);
    void actualizarCancion(cancion.id, { juntos: v || undefined }).catch(() => undefined);
  };
  /** El ciclo (lo que se repite), en segundos: se pone y se enciende; sin «hasta», se apaga */
  const ponerCiclo = (a: number, b: number | null) => {
    if (b === null || b - a < TROZO_MINIMO) return setRepetir(false);
    setDesde(Math.max(0, a));
    setHasta(Math.min(cancion.duracion, b));
    setRepetir(true);
  };
  // ---- Mayús + Espacio: toca solo un tramo (el rango elegido) y para al final, volviendo a su principio ----
  const pararEn = useRef<{ fin: number; vuelta: number } | null>(null);
  const tocarTramo = (a: number, b: number) => {
    const r = rep.current;
    if (!r || cargando) return;
    if (tocando) {
      pararEn.current = null;
      r.pausar();
      irAqui(a);
      return;
    }
    irAqui(a);
    pararEn.current = { fin: b, vuelta: a };
    void r.tocar();
  };
  useEffect(() => {
    if (!tocando) {
      pararEn.current = null;
      return;
    }
    const id = setInterval(() => {
      const p = pararEn.current;
      if (!p || posicion.leer() < p.fin) return;
      pararEn.current = null;
      rep.current?.pausar();
      irAqui(p.vuelta);
    }, 25);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tocando]);

  // La barra espaciadora: tocar y parar (en la Mesa, si grabas, la usa ella antes para parar de grabar)
  const alternarAhora = useRef(alternar);
  useEffect(() => {
    alternarAhora.current = alternar;
  });
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!esEspacioParaTocar(e)) return;
      // (también quita que la página baje y que el botón que tenga el foco se pulse a la vez)
      e.preventDefault();
      if (!e.repeat) alternarAhora.current();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);

  /** ⚑: la marca de inicio donde está la línea; si ya está ahí, se quita. Devuelve la que queda */
  const pulsarMarca = (): number | null => {
    const s = Math.round(Math.max(0, Math.min(cancion.duracion, posicion.leer())) * 100) / 100;
    const nueva = inicio !== null && Math.abs(inicio - s) < 0.05 ? null : s;
    setInicio(nueva);
    return nueva;
  };
  /** Antes de grabar: la línea a la marca (si la hay y manda), para que la toma empiece en ella */
  const alMarca = () => {
    if (marcaVale && inicio !== null && !tocando) irAqui(inicio);
  };

  /** Moverse en la canción (en la sesión de un proyecto, en todos los aparatos) */
  const ir = (s: number) => {
    const v = irAqui(s);
    enviarSala({ tipo: "ir", segundo: v, hora: horaComun() }, true);
  };

  // ← y → (y RePág / AvPág, las de un pedal Bluetooth de pasar páginas): 10 segundos atrás o adelante, como los botones. No con la Mesa o la vista de pistas abiertas (tienen
  // sus teclas), ni en una casilla o un deslizador (ahí las flechas son suyas), ni con una hoja encima.
  // Dónde la dejas (al salir, al cambiar de canción o al cerrar la app), para seguir ahí la próxima vez.
  // Solo con la canción ya abierta, y no en las de un proyecto (ahí manda la sesión) ni en la Mesa suelta.
  const sePuedeGuardar = useRef(false);
  useEffect(() => {
    sePuedeGuardar.current = !cargando && !error;
  });
  useEffect(() => {
    if (cancion.proyecto || soloMesa) return;
    const id = cancion.id;
    const dur = cancion.duracion;
    const guardar = () => {
      if (sePuedeGuardar.current) guardarPosicion(id, posicion.leer(), dur);
    };
    const alOcultar = () => {
      if (document.visibilityState === "hidden") guardar();
    };
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", guardar);
    return () => {
      document.removeEventListener("visibilitychange", alOcultar);
      window.removeEventListener("pagehide", guardar);
      guardar();
    };
  }, [cancion.id, cancion.duracion, cancion.proyecto, soloMesa, posicion]);
  // El aviso «Seguías en…» se va solo al rato
  useEffect(() => {
    if (seguias === null) return;
    const t = setTimeout(() => setSeguias(null), 9000);
    return () => clearTimeout(t);
  }, [seguias]);

  const flechas = useRef({ ir, libre: false, cargando });
  useEffect(() => {
    flechas.current = { ir, libre: !soloMesa && !verMesa && !verFilas, cargando };
  });
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const atras = e.key === "ArrowLeft" || e.key === "PageUp";
      if ((!atras && e.key !== "ArrowRight" && e.key !== "PageDown") || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const { ir: saltar, libre, cargando: aunNo } = flechas.current;
      const el = e.target instanceof Element ? e.target : null;
      if (!libre || aunNo || el?.closest("input, textarea, select, [contenteditable='true'], [role='slider']") || document.querySelector("[aria-modal='true']")) return;
      e.preventDefault();
      saltar(posicion.leer() + (atras ? -10 : 10));
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [posicion]);

  const aplicarMezcla = (sin: Pista | null) => {
    setSolo(PISTAS.map(() => false));
    setSilencio(PISTAS.map((p) => p.id === sin));
    setVolumen(PISTAS.map(() => 1));
  };
  const mezclaActiva = (sin: Pista | null) => !algunSolo && volumen.every((v) => v === 1) && PISTAS.every((p, i) => silencio[i] === (p.id === sin));
  const cambiar = (lista: boolean[], i: number) => lista.map((v, j) => (j === i ? !v : v));
  // Tocar un instrumento del escenario: lo quita o lo vuelve a poner (con algún «Solo», lo añade o lo saca del solo).
  // El aviso «Toca un instrumento…», hasta que lo has hecho una vez (se recuerda en este aparato). La canción
  // se abre al tocarla, después de cargar la página: aquí ya se puede leer lo guardado.
  const [sabeInstrumentos, setSabeInstrumentos] = useState(() => {
    try {
      return typeof localStorage !== "undefined" && localStorage.getItem("galileo-sabe-instrumentos") === "1";
    } catch {
      return false;
    }
  });
  const tocarInstrumento = (pista: Pista) => {
    if (!sabeInstrumentos) {
      setSabeInstrumentos(true);
      try {
        localStorage.setItem("galileo-sabe-instrumentos", "1");
      } catch {
        // (sin sitio o en privado: el aviso se va igual en esta canción)
      }
    }
    const i = PISTAS.findIndex((p) => p.id === pista);
    if (algunSolo) setSolo((s) => cambiar(s, i));
    else setSilencio((s) => cambiar(s, i));
  };

  // ---- Repetir un trozo ----
  const marcarInicio = () => {
    const s = Math.round(posicion.leer() * 10) / 10;
    setDesde(s);
    if (hasta !== null && hasta - s < TROZO_MINIMO) setHasta(null);
  };
  const marcarFin = () => {
    const s = Math.round(posicion.leer() * 10) / 10;
    const ini = desde ?? 0;
    if (s - ini < TROZO_MINIMO) return;
    if (desde === null) setDesde(0);
    setHasta(s);
    setRepetir(true);
  };
  const quitarTrozo = () => {
    setDesde(null);
    setHasta(null);
    setRepetir(false);
  };

  // ---- El bucle por compases y el entrenador de velocidad (lib/pistas/compases, PracticaBucle) ----
  const ponerBucle = (b: Bucle | null) => {
    if (!b || b.hasta - b.desde < TROZO_MINIMO) return;
    setDesde(b.desde);
    setHasta(b.hasta);
    setRepetir(true);
  };
  const ponerEntrenador = (activo: boolean, cada: number) => {
    entrenador.current = { activo, cada, n: 0 };
    setEntrenar(activo);
    setCadaVueltas(cada);
    setVueltasAqui(0);
  };
  const practica: Practica = {
    conCompases: !!click,
    buscando: buscandoPulso === "buscando",
    sinRitmo: buscandoPulso === "sin",
    onBuscar: () => void sacarElPulso(false),
    compasesDelBucle: click && desde !== null && hasta !== null ? (compasesDe(click, desde, hasta, cancion.duracion)?.cuantos ?? null) : null,
    onCompases: (n) => {
      if (click) ponerBucle(bucleDeCompases(click, posicion.leer(), n, cancion.duracion));
    },
    onMover: (pasos) => {
      if (click && desde !== null && hasta !== null) ponerBucle(moverBucle(click, desde, hasta, pasos, cancion.duracion));
    },
    entrenar,
    cada: cadaVueltas,
    vuelta: vueltasAqui,
    onEntrenar: (si) => ponerEntrenador(si, cadaVueltas),
    onCada: (n) => ponerEntrenador(entrenar, n),
  };

  // ---- Velocidad ----
  const cambiarVelocidad = (delta: number) => setVelocidad((v) => Math.round(Math.max(VEL_MIN, Math.min(VEL_MAX, v + delta)) * 100) / 100);
  // − y + de Velocidad y Tono: mantenidos pulsados, siguen solos (lib/repetir)
  const masLento = useRepetir(() => cambiarVelocidad(-0.05));
  const masRapido = useRepetir(() => cambiarVelocidad(0.05));
  const bajarTono = useRepetir(() => setTono((t) => Math.max(-6, t - 1)), 420, 260);
  const subirTono = useRepetir(() => setTono((t) => Math.min(6, t + 1)), 420, 260);

  // ---- Guardar la mezcla ----
  /** Los que suenan, para el nombre del archivo */
  const propiasSuenan = vocesTodas.flatMap((v, i) => {
    if ((conMusicos && v.musico) || v.silencio || v.volumen <= 0 || (canalesVoces[i] >= 0 && !(ganancias[canalesVoces[i]] > 0))) return [];
    return tomasCancion.some((t) => !t.aparte && vozDe(t) === i) ? [nombreVoz(i)] : [];
  });
  const musicosSuenan = [
    ...suyas.filter((s) => ganancias[salidaDeMusico(s.voz)] > 0 && !voces[s.voz]?.silencio).map((s) => nombreVoz(s.voz)),
    ...(propiasSuenan.length > 2 ? ["tus pistas"] : propiasSuenan),
  ];
  /** El canal de cada músico, en el orden de sus salidas (detrás de las pistas), para que la mezcla guardada suene igual */
  const canalesMusicos = Array.from({ length: MAX_VOCES }, (_, v) => musicosTodos[suyas.find((s) => s.voz === v)?.clave ?? ""] ?? propias[v]?.efectos ?? AJUSTES_PISTA);
  /** Los efectos de tus voces que van por el canal de una pista libre (en el orden de PISTAS; null: los de la pista) */
  const canalesConVoz = PISTAS.map((_, i) => propias[vozDeCanal(i)]?.efectos ?? null);
  const prepararMezcla = async () => {
    setGuardado({ estado: "preparando" });
    try {
      const hecho = await mezclarCancion(
        cancion,
        ganancias,
        undefined,
        leerFormato(),
        (h) => setGuardado({ estado: "preparando", pct: Math.round(h * 100) }),
        mezclaVoces(vocesTodas),
        canalesVoces,
        undefined,
        undefined,
        canalesMusicos,
        canalesConVoz,
      );
      const { blob, formato: salio } = hecho;
      // (lo que mide y cómo ha salido el volumen final, con el aviso si lo hay)
      const aviso = [hecho.medida ? textoMedida(hecho.medida, hecho.medida.volumen) : "", hecho.aviso ?? ""].filter(Boolean).join(" ") || undefined;
      const archivo = nombreArchivo({ ...cancion, nombre }, efectivas, salio, null, musicosSuenan);
      if (esMovil()) {
        // En el móvil el menú de compartir necesita un toque nuevo.
        setGuardado({ estado: "listo", blob, nombre: archivo, aviso });
      } else {
        const r = await guardarArchivo(blob, archivo);
        setGuardado({ estado: "hecho", texto: `${r === "descargado" ? `Descargado: ${archivo}` : `Listo: ${archivo}`}${aviso ? ` · ${aviso}` : ""}` });
      }
    } catch (e) {
      setGuardado({ estado: "error", texto: (e as Error).message || "No se ha podido preparar la mezcla." });
    }
  };
  /** Exportar desde la vista de pistas: toda la canción o un trozo (segundos), con sus efectos */
  const exportarDesdeVista = async (tramo: { desde: number; hasta: number } | null, formato: Formato, alProgreso: (hecho: number) => void, volumen: VolumenFinal) => {
    const a = await mezclarCancion(
      cancion,
      ganancias,
      undefined,
      formato,
      alProgreso,
      mezclaVoces(vocesTodas),
      canalesVoces,
      tramo ? { desde: tramo.desde * FRECUENCIA, hasta: tramo.hasta * FRECUENCIA } : undefined,
      volumen,
      canalesMusicos,
      canalesConVoz,
    );
    const medida = a.medida ? textoMedida(a.medida, a.medida.volumen) : "";
    return { ...a, nombre: nombreArchivo({ ...cancion, nombre }, efectivas, a.formato, tramo, musicosSuenan), aviso: [medida, a.aviso ?? ""].filter(Boolean).join(" ") || undefined };
  };
  const entregar = async () => {
    if (guardado?.estado !== "listo") return;
    const r = await guardarArchivo(guardado.blob, guardado.nombre);
    if (r !== "cancelado") setGuardado({ estado: "hecho", texto: r === "compartido" ? "Guardado." : `Descargado: ${guardado.nombre}` });
  };

  // ---- Cambiar el nombre ----
  const guardarNombre = async () => {
    const limpio = borrador.trim();
    setEditando(false);
    if (!limpio || limpio === nombre) {
      setBorrador(nombre);
      return;
    }
    setNombre(limpio);
    await renombrarCancion(cancion.id, limpio);
    // (con el nombre impreso en la carátula: se vuelve a hacer con el nuevo)
    setCaratula(await rehacerConNombre(cancion.id, limpio).catch(() => caratula));
    onRenombrada();
  };

  const pct = (s: number) => `${(Math.min(s, cancion.duracion) / Math.max(1, cancion.duracion)) * 100}%`;
  const pistasMesa: PistasMesa = {
    id: cancion.id,
    llamarRec,
    // (tus pistas: cada una con su nombre; un canal sin nada, el de una voz o «Libre»)
    nombres: PISTAS.map((p, i) => (vozDeCanal(i) >= 0 ? nombreVoz(vozDeCanal(i)) : pistaVacia(cancion, p.id) || quitadas.includes(p.id) ? "Libre" : nombreDePista(cancion, p.id))),
    conArticulo: PISTAS.map((p, i) => (vozDeCanal(i) >= 0 ? `«${nombreVoz(vozDeCanal(i))}»` : conArticuloDePista(cancion, p.id))),
    propias: !!cancion.nombres,
    volumen,
    silencio,
    solo,
    onVolumen: (i, v) => setVolumen((vs) => vs.map((x, j) => (j === i ? v : x))),
    onSilencio: (i) => setSilencio((s) => cambiar(s, i)),
    onSolo: (i) => setSolo((s) => cambiar(s, i)),
    onSoloFuera: setSoloFuera,
    musicos: musicosEnMesa,
    deVoces: PISTAS.map((_, i) => {
      const p = propias[vozDeCanal(i)];
      return p?.efectos ? { ajustes: p.efectos, onAjustes: (f) => cambiarEfectosVoz(p.voz, f) } : null;
    }),
    alMoverMaestros: sonarMusicos,
    transporte: {
      tocando,
      cargando,
      error,
      esperaTocar,
      posicion,
      duracion: cancion.duracion,
      // (lo que dura lo que suena: más que la canción si una toma o un clip acaba después)
      largo: largoConClips(cancion.frames, clipsPistas, tomasCancion) / FRECUENCIA,
      onda,
      desde,
      hasta,
      repetir,
      onAlternar: alternar,
      onIr: ir,
      onTrozo: (d, h) => {
        setDesde(d);
        setHasta(h);
        if (d === null || h === null) setRepetir(false);
      },
      onRepetir: setRepetir,
      velocidad,
      velocidadMin: VEL_MIN,
      velocidadMax: VEL_MAX,
      onVelocidad: (v) => setVelocidad(Math.round(Math.max(VEL_MIN, Math.min(VEL_MAX, v)) * 100) / 100),
      practica,
      inicio,
      onMarca: pulsarMarca,
      alMarca,
      letra,
    },
    letra,
    retrasoSalida: () => rep.current?.retrasoSalida() ?? 0,
    oidaEnMesa: async (segundo, inicio) => (await rep.current?.oidaEnMesa(segundo, inicio)) ?? null,
    escucharToma: async (toma: Toma) => {
      const r = rep.current;
      if (!r || cargando || toma.desde === null) return;
      irAqui(toma.desde);
      // En la sesión, la canción va a ese punto para todos (tu toma solo suena aquí)
      enviarSala({ tipo: "tocar", segundo: toma.desde, hora: horaComun() });
      if (!tocando) await r.tocar();
      r.tocarToma(tomaA(toma, FRECUENCIA), FRECUENCIA);
    },
    pararToma: () => rep.current?.pararToma(),
    sala: conSala ? vistaSala : undefined,
    alGrabar: conSala ? alGrabar : undefined,
    tomas: {
      lista: tomasCancion,
      tope: MAX_TOMAS_CANCION,
      voces: vocesTodas,
      vozRec: vozRecAhora,
      canales: canalesVoces,
      onVozRec: elegirVozRec,
      musico: musicoMesa,
      pistaPiano: () => {
        const d = destinoDe("piano", vocesTodas);
        return { voz: d.voz, nombre: d.nombre };
      },
      grabar: grabarToma,
      sinGrabar: terminado ? "Equipo terminado: ya no se graba" : undefined,
      elegir: (idToma: string) => sonarToma(idToma, true),
      tambien: (idToma: string) => sonarToma(idToma, false),
      // La canción, desde un poco antes de donde empieza esa toma
      escuchar: async (idToma: string) => {
        const r = rep.current;
        const t = tomasAhora.current.find((x) => x.id === idToma);
        if (!r || cargando || !t) return;
        const segundo = irAqui(Math.max(0, t.desde / FRECUENCIA - 1));
        enviarSala({ tipo: "tocar", segundo, hora: horaComun() });
        if (!tocando) await r.tocar();
      },
      callar: callarTomas,
      leer: leerTomaGuardada,
      filas: ondasPistas ? () => setVerFilas(true) : undefined,
      partes: marcas,
      onVolumen: volumenToma,
      onSilencio: silencioToma,
      onMover: moverToma,
      onNombre: nombreToma,
      borrar: borrarTomaAnadida,
      proyecto: conSala && cosasProyecto ? { yo: cosasProyecto.yo, dueno: cosasProyecto.dueno, compartir: compartirTomaAnadida, sinSitio, alDia: true } : undefined,
    },
    mezclaConToma: async (toma: Toma, formato: Formato, alProgreso?: (hecho: number) => void) => {
      const a = await mezclarCancion(
        cancion,
        ganancias,
        { muestras: tomaA(toma, FRECUENCIA), desde: (toma.desde ?? 0) * FRECUENCIA },
        formato,
        alProgreso,
        mezclaVoces(vocesTodas),
        canalesVoces,
        undefined,
        undefined,
        canalesMusicos,
        canalesConVoz,
      );
      const medida = a.medida ? textoMedida(a.medida, a.medida.volumen) : "";
      return { ...a, aviso: [medida, a.aviso ?? ""].filter(Boolean).join(" ") || undefined, nombre: nombreArchivo({ ...cancion, nombre }, efectivas, a.formato, null, musicosSuenan).replace(/\.(\w+)$/, " + mi toma.$1") };
    },
    aplicar: (i, a) => rep.current?.aplicarPista(i, a),
    volumenGeneral: (v) => rep.current?.volumenGeneral(v),
    alCambiarMesa: conSala ? compartirMesa : undefined,
    mezclas: mezclasMesa,
    niveles: () => rep.current?.niveles() ?? { pistas: [], general: 0 },
    reducciones: () => rep.current?.reducciones() ?? [],
    espectros: () => rep.current?.espectros() ?? null,
    metronomo: {
      pulso: click,
      buscando: buscandoPulso === "buscando",
      sinPulso: buscandoPulso === "sin",
      oir: oirClick,
      onOir: setOirClick,
      onBuscar: () => void sacarElPulso(false),
      onCompas: (compas) => setClick((c) => (c ? ponerCompas(c, compas) : c)),
      onMoverUno: () => setClick((c) => (c ? moverUno(c) : c)),
      onMedio: () => setClick((c) => (c ? medioTiempo(c) : c)),
      onDoble: () => setClick((c) => (c && puedeDoble ? pulsoDoble(c) : c)),
      onMitad: () => setClick((c) => (c && puedeMitad ? pulsoMitad(c) : c)),
      puedeDoble,
      puedeMitad,
      tocarConCuenta: async (segundos) => {
        const r = rep.current;
        if (!r || cargando) return 0;
        const antes = horaComun();
        const desdeAqui = segundoAhora();
        const cuenta = await r.tocar({ cuenta: true, segundosCuenta: segundos, forzarCuenta: true });
        // En la sesión, a los demás les empieza cuando acaba tu cuenta: a la vez que a ti
        enviarSala({ tipo: "tocar", segundo: desdeAqui, hora: antes + cuenta * 1000 });
        return cuenta;
      },
    },
  };
  const queda = describirMezcla(efectivas, musicosSuenan);
  const formato = useFormato();
  const volumenFinal = useVolumenFinal();

  // La pestaña «Mesa» pinta ella la Mesa (ver `alMesa`): se le da lo de la canción tras cada cambio,
  // antes de que la pantalla se pinte. Quien llama no vuelve a pintar esta pieza por ello (va con
  // memo): si no, no acabaría nunca.
  useLayoutEffect(() => {
    alMesa?.(pistasMesa);
  });
  useLayoutEffect(() => () => alMesa?.(undefined), [alMesa]);

  // Hasta dónde llega lo que suena: la canción, o más si un clip o una toma acaba después
  const largoAhora = largoConClips(cancion.frames, clipsPistas, tomasCancion);
  useEffect(() => {
    if (!cargando) rep.current?.ponerLargo(largoAhora);
  }, [largoAhora, cargando]);

  // La vista de pistas (cada pista en su fila, tus tomas en carpetas): desde Pistas o desde la Mesa
  const vistaPistas =
    verFilas && ondasPistas ? (
      <VistaPistas
        nombre={nombre}
        duracion={largoAhora / FRECUENCIA}
        clips={clipsPistas}
        ondasFuentes={ondasPistas}
        framesPistas={cancion.frames}
        framesUnidas={framesUnidas}
        juntos={juntos}
        onJuntos={ponerJuntos}
        ciclo={{ desde, hasta, activo: repetir && trozoValido }}
        onCiclo={ponerCiclo}
        onTocarTramo={tocarTramo}
        onExportar={exportarDesdeVista}
        onNombreToma={nombreToma}
        onUnir={(c) => unirAqui(c)}
        onEstirar={(clave, largo, tono, alProgreso) => estirarAqui(clave, largo, tono, alProgreso)}
        onCambiar={cambiarEstado}
        auto={auto}
        bloqueadas={bloqueadas}
        terminado={terminado}
        comentarios={
          cancion.proyecto && cosasProyecto
            ? { lista: cosasProyecto.propuestas, onComentar: vistaProyecto.onProponer, onResponder: vistaProyecto.onResponder, onResolver: vistaProyecto.onResolver }
            : undefined
        }
        avisoEquipo={conSala ? avisoSala : null}
        onBloquear={bloquearFila}
        posicion={posicion}
        tocando={tocando}
        onAlternar={alternar}
        onIr={ir}
        pistas={PISTAS.flatMap((p, i) =>
          pistaVacia(cancion, p.id) || quitadas.includes(p.id)
            ? []
            : [
                {
                  id: p.id,
                  nombre: nombreDePista(cancion, p.id),
                  onda: ondasPistas[i] ?? null,
                  apagada: efectivas[i] === 0,
                  silencio: silencio[i],
                  onSilencio: () => setSilencio((s) => cambiar(s, i)),
                  solo: solo[i],
                  onSolo: () => setSolo((s) => cambiar(s, i)),
                  volumen: volumen[i],
                  onVolumen: (v: number) => setVolumen((vs) => vs.map((x, j) => (j === i ? v : x))),
                },
              ],
        )}
        tomas={tomasCancion}
        partes={marcas}
        letra={letra}
        onLetra={terminado ? undefined : setLetra}
        audiosNuevos={audiosNuevos}
        ondaToma={async (t) => {
          // (la de su archivo entero: la toma enseña su ventana, y al sacar un borde se ve lo que vuelve)
          const clave = `${cancion.id}:${fuenteDeToma(t)}:${t.ver ?? ""}`;
          const ya = ondasTomas.current.get(clave);
          if (ya) return ya;
          try {
            const [sonido, notas] = await Promise.all([sonidoEntero(cancion.id, t), leerNotasToma(cancion.id, fuenteDeToma(t)).catch(() => null)]);
            const o: Ondas = { ...ondasDe(sonido), ...(notas ? { notas } : {}) };
            ondasTomas.current.set(clave, o);
            return o;
          } catch {
            return null;
          }
        }}
        onSitio={(c) => void conPaso(async () => (sitioTomas(c), null))()}
        onSilencioToma={silencioToma}
        onElegir={(idToma) => conPaso((x: string) => sonarToma(x, true))(idToma)}
        onTrozo={(g, z) => conPaso(componerTrozo)(g, z)}
        onQuitarTrozo={(g, z) => conPaso(quitarDeLoMejor)(g, z)}
        onIgualar={(g, si) => conPaso(igualarLoMejor)(g, si)}
        inicio={inicio}
        marcaVale={marcaVale}
        onMarca={pulsarMarca}
        voces={vocesVista}
        vozRec={vozRecAhora}
        onVozRec={elegirVozRecAqui}
        vozMia={miMusico ? vozMia : undefined}
        onNuevaPista={nuevaPista}
        nombreNuevaPista={nombreNuevaPista}
        onVoz={cambiarVozEnVista}
        onBorrarVoz={borrarVoz}
        onBorrarPista={(id) => borrarPista(id as Pista)}
        quitadas={quitadas.map((id) => ({ id, nombre: nombreDePista(cancion, id) }))}
        onRecuperarPista={(id) => recuperarPista(id as Pista)}
        canalesVoces={canalesVoces}
        mezcla={{
          volumen,
          silencio,
          solo,
          onVolumen: (i, v) => setVolumen((vs) => vs.map((x, j) => (j === i ? v : x))),
          onSilencio: (i) => setSilencio((s) => cambiar(s, i)),
          onSolo: (i) => setSolo((s) => cambiar(s, i)),
          // (se guarda, suena al momento y, si la Mesa está abierta debajo, se entera)
          onAjustes: (i: number, a: AjustesCanal) => {
            const lista = leerAjustesPistas(PISTAS.length);
            lista[i] = a;
            guardarAjustesPistas(lista);
            rep.current?.aplicarPista(i, conMaestros(a, leerAjustesMesa().maestros));
            window.dispatchEvent(new Event(EVENTO_AJUSTES));
            compartirMesa(i);
          },
          onGeneral: (v: number) => {
            const a = { ...leerAjustesMesa(), general: v };
            guardarAjustesMesa(a);
            rep.current?.volumenGeneral(generalCancion(a));
            window.dispatchEvent(new Event(EVENTO_AJUSTES));
            compartirMesa("general");
          },
          niveles: () => rep.current?.niveles() ?? null,
          reducciones: () => rep.current?.reducciones() ?? [],
          espectro: (i: number) => rep.current?.espectroPista(i) ?? null,
          deVoz: deVozPropia,
          deMusico: (v: number) => {
            const s = suyas.find((x) => x.voz === v);
            if (!s) return null;
            return {
              ajustes: musicosTodos[s.clave],
              onAjustes: (f) => cambiarMusico(s.clave, f),
              silencio: musicoCallado(v, s.clave),
              onSilencio: () => callarMusico(v, s.clave),
              solo: soloMusicos.includes(s.clave),
              onSolo: () => soloDeMusico(s.clave),
            };
          },
        }}
        onEditar={(idT, e) => conPaso(editarToma)(idT, e)}
        onTonalidad={tonalidadToma}
        onAfinar={afinarToma}
        onNotas={notasToma}
        onPartitura={partituraDeFuente}
        onSonido={sonidoDeFuente}
        onGuardarPartitura={(fuente, p) => guardarPartitura(cancion.id, fuente, p)}
        cuerdasPartitura={{ leer: (fuente, i) => leerCuerdas(cancion.id, fuente, i), guardar: (fuente, i, c) => guardarCuerdas(cancion.id, fuente, i, c) }}
        partituraAlEquipo={cancion.proyecto && cosasProyecto && !terminado ? partituraAlEquipo : undefined}
        onAfinarNotas={(idT, sesion, receta, p) => afinarEnSitio(idT, receta, sesion, p)}
        onPiano={pianoDeToma}
        onCambiarPiano={cambiarPiano}
        onTeclas={teclasDeToma}
        onCorregirNotas={corregirNotas}
        pulso={click}
        buscandoPulso={buscandoPulso}
        onBuscarPulso={() => void sacarElPulso(false)}
        onDoble={puedeDoble ? () => setClick((c) => (c ? pulsoDoble(c) : c)) : undefined}
        onMitad={puedeMitad ? () => setClick((c) => (c ? pulsoMitad(c) : c)) : undefined}
        onQuitarAlRitmo={() => conPaso(quitarAlRitmo)()}
        onBorrar={(idT) => conPaso(borrarTomaEnVista)(idT)}
        onImportar={terminado ? undefined : importarAudios}
        deshacer={pasos.atras}
        rehacer={pasos.adelante}
        onDeshacer={deshacerPaso}
        onRehacer={rehacerPaso}
        onCerrar={() => setVerFilas(false)}
        onGrabar={() => {
          // (desde la Mesa, la Mesa ya está debajo: basta con cerrar la vista)
          setVerFilas(false);
          setLlamarRec(Date.now());
          if (!soloMesa) setVerMesa(true);
        }}
      />
    ) : null;

  // (en la pantalla «Mesa», la Mesa la pinta ella: aquí solo la vista de pistas, si se abre)
  if (soloMesa && alMesa)
    return (
      <>
        {vistaPistas}
        {sonidoLlamada}
        {ventanitas}
        {reacciones}
      </>
    );
  if (soloMesa) {
    return (
      <>
        <EstudioMesa
          pagina
          onCerrar={onVolver}
          pistas={pistasMesa}
          enConsola={mesaDirecta}
          selector={canciones && onAbrirOtra ? { canciones, actual: cancion.id, onElegir: onAbrirOtra, onCambiadas: onCambiadas ?? (() => undefined) } : undefined}
        />
        {vistaPistas}
        {sonidoLlamada}
        {ventanitas}
        {reacciones}
      </>
    );
  }

  return (
    <main className="app app-pistas con-escenario">
      <Escenario luces={luces} nombres={PISTAS.map((p) => nombreDePista(cancion, p.id))} onTocar={tocarInstrumento} onMedir={setPie} horizontal={horizontal} />
      {seguias !== null && !cargando && (
        <p className="seguias" role="status">
          Seguías en {formatoTiempo(seguias)}
          <button
            type="button"
            className="boton-texto"
            onClick={() => {
              setSeguias(null);
              ir(0);
            }}
          >
            Desde el principio
          </button>
        </p>
      )}

      <div className="reproductor-arriba" ref={arriba}>
        <header className="cabecera">
          <Navegacion actual="estudio" sobreOscuro />
        </header>

        <button type="button" className="volver" onClick={onVolver}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M10 3 L5 8 L10 13" />
          </svg>
          Tus pistas
        </button>

        {editando ? (
          <form
            className="renombrar"
            onSubmit={(e) => {
              e.preventDefault();
              guardarNombre();
            }}
          >
            <input
              autoFocus
              value={borrador}
              onChange={(e) => setBorrador(e.target.value)}
              maxLength={80}
              aria-label="Nombre de la canción"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setBorrador(nombre);
                  setEditando(false);
                }
              }}
            />
            <button type="submit" className="boton-texto">
              Guardar
            </button>
          </form>
        ) : (
          <div className="titulo-fila">
            <FundaCaratula caratula={caratula} tocando={tocando} onAbrir={() => setVerCaratula(true)} />
            <h1 className="reproductor-titulo">{nombre}</h1>
            <button type="button" className="boton-lapiz" onClick={() => setEditando(true)} aria-label="Cambiar el nombre">
              <svg viewBox="0 0 24 24" className="icono" aria-hidden="true">
                <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />
              </svg>
            </button>
            {cancion.credito && (
              <button type="button" className="credito-i" onClick={() => setVerCredito((v) => !v)} aria-expanded={verCredito} aria-label="Autoría y licencia de la canción">
                i
              </button>
            )}
            {verCredito && cancion.credito && (
              <p className="credito-globo" role="note">
                {cancion.credito}
              </p>
            )}
          </div>
        )}

        <EditorCaratula
          cancion={cancion}
          nombre={nombre}
          abierta={verCaratula}
          onCerrar={() => setVerCaratula(false)}
          onGuardada={(c) => {
            setCaratula(c);
            onRenombrada();
          }}
        />
        <EditorLetra
          abierta={editandoLetra}
          letra={letra}
          onCambiar={setLetra}
          onCerrar={() => setEditandoLetra(false)}
          posicion={posicion}
          tocando={tocando}
          cargando={cargando}
          onAlternar={alternar}
          onIr={ir}
          soloLeer={terminado}
        />

        {conSala && <SalaProyecto sala={vistaSala} />}
        {terminado && (
          <p className="cancion-terminada" role="status">
            Equipo terminado{equipoCancion?.obra ? " y cedido" : ""}: solo para escuchar.
          </p>
        )}

        {!error && (
          <section className="transporte" aria-label="Reproducción">
            <div className="barra-envoltura">
              {desde !== null && (
                <span
                  className={`barra-trozo ${repetir && trozoValido ? "activo" : ""}`}
                  style={{ left: pct(desde), width: hasta !== null ? `calc(${pct(hasta)} - ${pct(desde)})` : "2px" }}
                  aria-hidden="true"
                />
              )}
              {conSala &&
                cosasProyecto?.propuestas.map((p) => (
                  <span key={p.id} className="barra-propuesta" style={{ left: pct(p.segundo) }} title={`${formatoTiempo(p.segundo)}: ${p.texto}`} aria-hidden="true" />
                ))}
              {inicio !== null && <span className={`barra-marca${marcaVale ? "" : " apagada"}`} style={{ left: pct(inicio) }} aria-hidden="true" />}
              <BarraTiempo posicion={posicion} duracion={cancion.duracion} cargando={cargando} onIr={ir} />
            </div>
            <div className="tiempos">
              <span>
                <TiempoAhora posicion={posicion} />
              </span>
              <button
                type="button"
                className={`boton-marca${inicio !== null ? " on" : ""}`}
                onClick={pulsarMarca}
                disabled={cargando}
                aria-pressed={inicio !== null}
                aria-label={
                  inicio !== null
                    ? `Marca de inicio en ${formatoTiempo(inicio)}: el espacio toca desde ella. Toca para ponerla donde está la línea; si ya está ahí, se quita`
                    : "Poner la marca de inicio donde está la línea: el espacio tocará desde ella"
                }
              >
                <IconoMarca />
                <span>{inicio !== null ? formatoTiempo(inicio) : "Marca"}</span>
              </button>
              <span>{formatoTiempo(cancion.duracion)}</span>
            </div>
            <div className="mandos">
              <button type="button" className="boton-salto" onClick={() => ir(posicion.leer() - 10)} disabled={cargando} aria-label="Atrás 10 segundos">
                <IconoSalto atras />
              </button>
              <button
                type="button"
                className={`boton-tocar${esperaTocar ? " espera" : ""}`}
                onClick={alternar}
                aria-label={cargando ? (esperaTocar ? "Cargando: sonará en cuanto esté lista (toca para quitarlo)" : "Tocar en cuanto cargue") : tocando ? "Pausa" : "Tocar"}
              >
                {cargando ? <span className="girando" aria-hidden="true" /> : tocando ? <IconoPausa /> : <IconoTocar />}
              </button>
              <button type="button" className="boton-salto" onClick={() => ir(posicion.leer() + 10)} disabled={cargando} aria-label="Adelante 10 segundos">
                <IconoSalto />
              </button>
            </div>
          </section>
        )}
      </div>

      {/* En vertical, el panel empieza bajo ▶ y la línea de tiempo: un hueco transparente deja ver (y tocar) los
          instrumentos, y al deslizar la mezcla sube por encima de ellos */}
      <div
        className={`reproductor-panel${horizontal ? "" : " sube"}`}
        style={horizontal ? undefined : ({ top: finArriba + 8, "--hueco": `${Math.max(0, pie - finArriba - 8)}px` } as CSSProperties)}
      >
        {!horizontal && <div className="reproductor-hueco" aria-hidden="true" />}
        <div className="reproductor-contenido">
        {error ? (
          <div className="tarjeta tarjeta-error" role="alert">
            <p>{error}</p>
          </div>
        ) : (
          <>
            {conSala && (
              <section className="practica pp-seccion" aria-label="El proyecto">
                <PanelProyecto proyecto={vistaProyecto} />
              </section>
            )}

            {/* Lo que más se usa, lo primero: editar en la vista de pistas, o tocar y grabar en la Mesa */}
            <div className="cancion-ir">
              <button type="button" className="boton-secundario ancho boton-filas" onClick={() => setVerFilas(true)} disabled={cargando || !ondasPistas}>
                <IconoFilas />
                <span className="cancion-ir-textos">
                  <span>Vista de pistas</span>
                  <small>Editar y montar</small>
                </span>
              </button>
              <button type="button" className="boton-mesa-pistas" onClick={() => setVerMesa(true)}>
                <IconoMesa />
                <span className="cancion-ir-textos">
                  <span>La Mesa</span>
                  <small>Tocar y grabar</small>
                </span>
              </button>
            </div>

            {/* (con una sola pista tuya no hay nada que quitar) */}
            {(!cancion.nombres || PISTAS.filter((p) => !pistaVacia(cancion, p.id) && !quitadas.includes(p.id)).length > 1) && (
              <section aria-label="Mezclas rápidas">
                <div className="mezclas">
                  {/* (tus pistas: «Sin» cada una de las que hay, con su nombre) */}
                  {(cancion.nombres
                    ? [MEZCLAS[0], ...PISTAS.filter((p) => !pistaVacia(cancion, p.id) && !quitadas.includes(p.id)).map((p) => ({ nombre: `Sin ${nombreDePista(cancion, p.id)}`, sin: p.id }))]
                    : MEZCLAS
                  ).map((m) => (
                    <button key={m.sin ?? "todo"} type="button" className="chip" aria-pressed={mezclaActiva(m.sin)} onClick={() => aplicarMezcla(m.sin)}>
                      {m.nombre}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {!sabeInstrumentos && <p className="escenario-ayuda">Toca un instrumento del estudio para quitarlo o volver a ponerlo.</p>}

            <section className="mesa" aria-label="Pistas">
              {PISTAS.map((p, i) => {
                // (tus pistas: un canal sin nada no sale)
                if (pistaVacia(cancion, p.id) || quitadas.includes(p.id)) return null;
                const nombre = nombreDePista(cancion, p.id);
                const apagada = efectivas[i] === 0;
                return (
                  <div key={p.id} className={`canal ${apagada ? "apagado" : ""}`}>
                    <div className="canal-cabeza">
                      <span className="canal-nombre">{nombre}</span>
                      <button type="button" className="canal-boton" aria-pressed={solo[i]} onClick={() => setSolo((s) => cambiar(s, i))} aria-label={`Solo ${nombre}`}>
                        Solo
                      </button>
                      <button
                        type="button"
                        className="canal-boton silencio"
                        aria-pressed={silencio[i]}
                        onClick={() => setSilencio((s) => cambiar(s, i))}
                        aria-label={silencio[i] ? `Volver a oír ${nombre}` : `Quitar ${nombre}`}
                      >
                        {silencio[i] ? <IconoMudo /> : <IconoSuena />}
                      </button>
                    </div>
                    <input
                      type="range"
                      className="cuerda-volumen"
                      min={0}
                      max={1}
                      step={0.01}
                      value={Math.min(1, volumen[i])}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setVolumen((vs) => vs.map((x, j) => (j === i ? v : x)));
                      }}
                      aria-label={`Volumen de ${nombre}`}
                      style={{ "--hecho": `${Math.min(1, volumen[i]) * 100}%` } as CSSProperties}
                    />
                  </div>
                );
              })}
              {/* Tus tomas añadidas en la Mesa: suenan con la canción, como una pista más */}
              {queSuenan(tomasCancion).map((t) => (
                <div key={t.id} className={`canal canal-toma ${t.silencio || t.volumen < 0.005 ? "apagado" : ""}`}>
                  <div className="canal-cabeza">
                    <span className="canal-nombre">
                      {t.nombre}{" "}
                      <small>
                        {t.proyecto && cosasProyecto && t.proyecto.autor !== cosasProyecto.yo ? `de ${t.proyecto.autorNombre}, ` : ""}desde {formatoTiempo(t.desde / FRECUENCIA)}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="canal-boton silencio"
                      aria-pressed={t.silencio}
                      onClick={() => silencioToma(t.id)}
                      aria-label={t.silencio ? `Volver a oír ${t.nombre}` : `Quitar ${t.nombre}`}
                    >
                      {t.silencio ? <IconoMudo /> : <IconoSuena />}
                    </button>
                  </div>
                  <input
                    type="range"
                    className="cuerda-volumen"
                    min={0}
                    max={1.5}
                    step={0.01}
                    value={Math.min(1.5, t.volumen)}
                    onChange={(e) => volumenToma(t.id, Number(e.target.value))}
                    aria-label={`Volumen de ${t.nombre}`}
                    style={{ "--hecho": `${(Math.min(1.5, t.volumen) / 1.5) * 100}%` } as CSSProperties}
                  />
                </div>
              ))}
            </section>

            <section className="practica" aria-label="Para practicar">
              <div className="practica-fila">
                <span className="practica-titulo">Velocidad</span>
                <div className="paso-a-paso">
                  <button type="button" className="boton-redondo" {...masLento} disabled={velocidad <= VEL_MIN} aria-label="Más lento">
                    −
                  </button>
                  <output className="paso-valor" aria-live="polite">
                    {Math.round(velocidad * 100)} %
                  </output>
                  <button type="button" className="boton-redondo" {...masRapido} disabled={velocidad >= VEL_MAX} aria-label="Más rápido">
                    +
                  </button>
                </div>
                {velocidad !== 1 && (
                  <button type="button" className="boton-texto" onClick={() => setVelocidad(1)}>
                    Normal
                  </button>
                )}
              </div>
              {velocidad !== 1 && <p className="practica-ayuda">Más lenta pero en el mismo tono, para sacarla con calma.</p>}

              <div className="practica-fila">
                <span className="practica-titulo">Tono</span>
                <div className="paso-a-paso">
                  <button type="button" className="boton-redondo" {...bajarTono} disabled={tono <= -6} aria-label="Bajar un semitono">
                    −
                  </button>
                  <output className="paso-valor tono-valor" aria-live="polite">
                    {tono === 0 ? "Original" : `${tono > 0 ? "+" : "−"}${Math.abs(tono)}`}
                  </output>
                  <button type="button" className="boton-redondo" {...subirTono} disabled={tono >= 6} aria-label="Subir un semitono">
                    +
                  </button>
                </div>
                {tono !== 0 && (
                  <button type="button" className="boton-texto" onClick={() => setTono(0)}>
                    Original
                  </button>
                )}
              </div>
              {tono !== 0 && (
                <p className="practica-ayuda">
                  {Math.abs(tono)} {Math.abs(tono) === 1 ? "semitono" : "semitonos"} más {tono > 0 ? "agudo" : "grave"}, a la misma velocidad: para que el cantante llegue cómodo.
                </p>
              )}

              <Plegable id="partes" titulo="Partes" resumen={marcas.length ? `${marcas.length} ${marcas.length === 1 ? "marca" : "marcas"}` : "Sin marcas"} siempre={horizontal}>
              <div className="practica-fila partes">
                <span className="practica-titulo">Partes</span>
                {marcas.length > 0 ? (
                  <ul className="partes-lista">
                    {marcas.map((m, i) => (
                      <li key={`${m.segundo}-${m.nombre}`} className="parte">
                        <button type="button" className="chip" onClick={() => ir(m.segundo)} disabled={cargando} aria-label={`Ir a ${m.nombre} (${formatoTiempo(m.segundo)})`}>
                          {m.nombre} <small>{formatoTiempo(m.segundo)}</small>
                        </button>
                        <button type="button" className="boton-texto suave parte-boton" onClick={() => repetirParte(i)} disabled={cargando} aria-label={`Repetir ${m.nombre}`}>
                          ↻
                        </button>
                        <button type="button" className="boton-texto suave parte-boton" onClick={() => quitarMarca(i)} aria-label={`Quitar la marca ${m.nombre}`}>
                          ✕
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="practica-ayuda">Sin marcas todavía</span>
                )}
              </div>
              <div className="partes-nueva">
                <span>
                  Marcar aquí (<TiempoAhora posicion={posicion} />
                  ):
                </span>
                {NOMBRES_PARTES.map((n) => (
                  <button key={n} type="button" className="chip" onClick={() => marcar(n)} disabled={cargando}>
                    {n}
                  </button>
                ))}
              </div>
              <p className="practica-ayuda">
                Pon la canción donde empieza cada parte y toca su nombre. Luego, tocar la parte va a ella y ↻ la repite. Esta canción lo recuerda, igual que su mezcla y su velocidad.
              </p>
              </Plegable>

              <Plegable id="letra" titulo="Letra" resumen={letra.length ? `${letra.length} ${letra.length === 1 ? "línea" : "líneas"}` : "Sin letra"} siempre={horizontal}>
              <div className="practica-fila letra-fila">
                <span className="practica-titulo">Letra</span>
                <span className="practica-ayuda">
                  {letra.length === 0
                    ? "Sin letra todavía"
                    : `${letra.length} ${letra.length === 1 ? "línea" : "líneas"}, ${letra.filter((x) => x.segundo !== null).length} con su momento`}
                </span>
                {(!terminado || letra.length > 0) && (
                  <button type="button" className="chip" onClick={() => setEditandoLetra(true)}>
                    {terminado ? "Ver la letra" : letra.length ? (conMomentos(letra) ? "Editar la letra" : "Marcar la letra") : "Poner la letra"}
                  </button>
                )}
              </div>
              <p className="practica-ayuda">
                {proyectoCancion
                  ? "La letra avanza con la canción en la Mesa mientras grabas, como un karaoke. La ven todos los del equipo."
                  : "La letra avanza con la canción en la Mesa mientras grabas, como un karaoke."}
              </p>
              </Plegable>

              <Plegable id="click" titulo="Click" resumen={click ? `${Math.round(click.bpm)} BPM${oirClick ? " · sonando" : ""}` : "Sin click"} siempre={horizontal}>
              <div className="practica-fila click-cancion">
                <span className="practica-titulo">Click</span>
                {click ? (
                  <div className="click-botones">
                    <output className="click-tempo">{Math.round(click.bpm)} BPM</output>
                    <button type="button" className="chip" onClick={() => setClick(moverUno(click))}>
                      Mover el 1
                    </button>
                    <button type="button" className="chip" onClick={() => setClick(medioTiempo(click))} aria-label="Correr el click medio tiempo">
                      Medio tiempo
                    </button>
                    <button type="button" className="chip" onClick={cambiarCompas}>
                      Compás de {click.compas}
                    </button>
                    <button type="button" className="chip" onClick={() => setClick(pulsoDoble(click))} disabled={!puedeDoble} aria-label="Pulso al doble de rápido">
                      Al doble
                    </button>
                    <button type="button" className="chip" onClick={() => setClick(pulsoMitad(click))} disabled={!puedeMitad} aria-label="Pulso a la mitad">
                      A la mitad
                    </button>
                    <button type="button" className={`interruptor-mini ${oirClick ? "on" : ""}`} role="switch" aria-checked={oirClick} onClick={() => setOirClick((o) => !o)} disabled={cargando}>
                      <span className="interruptor-pista" aria-hidden="true">
                        <span className="interruptor-bola" />
                      </span>
                      <span>Oírlo</span>
                    </button>
                    <button
                      type="button"
                      className="boton-texto suave"
                      onClick={() => {
                        setClick(null);
                        setOirClick(false);
                      }}
                    >
                      Quitar
                    </button>
                  </div>
                ) : (
                  <button type="button" className="chip" onClick={() => void sacarElPulso()} disabled={cargando || buscandoPulso === "buscando"}>
                    {buscandoPulso === "buscando" ? "Buscando el pulso…" : "Sacar el pulso de la batería"}
                  </button>
                )}
              </div>
              <p className="practica-ayuda">
                {click
                  ? "Suena en cada golpe de la batería; el agudo es el 1 del compás. Si va el doble de rápido (o de lento) de lo que cuentas, «A la mitad» (o «Al doble»); si el 1 no cae donde debe, «Mover el 1»; si suena justo entre golpe y golpe, «Medio tiempo». En el directo puede ir solo a tus cascos."
                  : buscandoPulso === "sin"
                    ? "No he encontrado un pulso claro en la batería de esta canción."
                    : "Para tocar en directo con click: lo saca de la batería y esta canción lo recuerda."}
              </p>
              </Plegable>

              <Plegable
                id="trozo"
                titulo="Repetir un trozo"
                resumen={trozoValido && desde !== null && hasta !== null ? `${formatoTiempo(desde)} – ${formatoTiempo(hasta)}${repetir ? " · repitiendo" : ""}` : "Y por compases"}
                siempre={horizontal}
              >
              <div className="practica-fila trozo">
                <span className="practica-titulo">Repetir un trozo</span>
                <div className="trozo-botones">
                  <button type="button" className="chip" onClick={marcarInicio} disabled={cargando}>
                    {desde !== null ? `Desde ${formatoTiempo(desde)}` : "Empieza aquí"}
                  </button>
                  <button type="button" className="chip" onClick={marcarFin} disabled={cargando}>
                    {hasta !== null ? `Hasta ${formatoTiempo(hasta)}` : "Acaba aquí"}
                  </button>
                  {trozoValido && (
                    <button type="button" className={`interruptor-mini ${repetir ? "on" : ""}`} role="switch" aria-checked={repetir} onClick={() => setRepetir((r) => !r)}>
                      <span className="interruptor-pista" aria-hidden="true">
                        <span className="interruptor-bola" />
                      </span>
                      <span>Repetir</span>
                    </button>
                  )}
                  {desde !== null && (
                    <button type="button" className="boton-texto suave" onClick={quitarTrozo}>
                      Quitar
                    </button>
                  )}
                </div>
              </div>
              <p className="practica-ayuda">
                {desde === null
                  ? "Pon la canción donde empieza el trozo y toca «Empieza aquí»; luego, donde acaba, «Acaba aquí»."
                  : hasta === null
                    ? "Ahora llévala a donde acaba el trozo y toca «Acaba aquí»."
                    : repetir
                      ? `Se repite de ${formatoTiempo(desde)} a ${formatoTiempo(hasta)}.`
                      : "Activa «Repetir» para que suene en bucle."}
              </p>
              <PracticaBucle p={practica} hayTrozo={trozoValido} repitiendo={repetir && trozoValido} velocidad={velocidad} />
              </Plegable>
            </section>

            <section className="guardar" aria-label="Guardar la mezcla">
              <Plegable id="guardar" titulo="Guardar mi mezcla" resumen={guardado?.estado === "preparando" ? "Preparando…" : guardado?.estado === "listo" ? "Lista" : formato === "mp3" ? "MP3" : "WAV"} siempre={horizontal}>
              {guardado?.estado === "listo" ? (
                <button type="button" className="boton-principal ancho" onClick={entregar}>
                  Guardar o compartir el archivo
                </button>
              ) : (
                <button type="button" className="boton-principal ancho" onClick={prepararMezcla} disabled={cargando || guardado?.estado === "preparando"}>
                  {guardado?.estado === "preparando" ? (formato === "mp3" ? `Preparando el MP3…${guardado.pct ? ` ${guardado.pct} %` : ""}` : "Preparando la mezcla…") : "Guardar mi mezcla"}
                </button>
              )}
              <p className="practica-ayuda">
                {guardado?.estado === "hecho" || guardado?.estado === "error"
                  ? guardado.texto
                  : guardado?.estado === "listo" && guardado.aviso
                    ? guardado.aviso
                    : `Se guarda como está ahora (${queda}), a velocidad normal, en un archivo ${formato === "mp3" ? "MP3" : "WAV"}${volumenFinal === "plataformas" ? ", con el volumen para plataformas" : volumenFinal === "fuerte" ? ", más fuerte" : ""}.`}
              </p>
              <SelectorFormato />
              <SelectorVolumen />
              </Plegable>
            </section>
          </>
        )}
        </div>
      </div>

      {verMesa && (
        <EstudioMesa
          onCerrar={cerrarMesa}
          alVerTumbada={alVerTumbada}
          pistas={pistasMesa}
          enConsola={mesaDirecta}
          selector={canciones && onAbrirOtra ? { canciones, actual: cancion.id, onElegir: onAbrirOtra, onCambiadas: onCambiadas ?? (() => undefined) } : undefined}
        />
      )}

      {vistaPistas}

      {/* La videollamada: su sonido y, fuera de la Mesa, sus ventanitas (en la Mesa, sus pantallas) */}
      {sonidoLlamada}
      {ventanitas}
      {reacciones}
    </main>
  );
}

function IconoMesa() {
  return (
    <svg className="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M6 4v16M12 4v16M18 4v16" opacity="0.55" />
      <rect x="3.6" y="12.5" width="4.8" height="3.4" rx="1" fill="currentColor" stroke="none" />
      <rect x="9.6" y="6.5" width="4.8" height="3.4" rx="1" fill="currentColor" stroke="none" />
      <rect x="15.6" y="10" width="4.8" height="3.4" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IconoTocar() {
  return (
    <svg viewBox="0 0 24 24" className="icono-relleno" aria-hidden="true">
      <path d="M8 5.5v13l10.5-6.5z" />
    </svg>
  );
}

function IconoPausa() {
  return (
    <svg viewBox="0 0 24 24" className="icono-relleno" aria-hidden="true">
      <rect x="6.5" y="5.5" width="4" height="13" rx="1" />
      <rect x="13.5" y="5.5" width="4" height="13" rx="1" />
    </svg>
  );
}

function IconoSalto({ atras }: { atras?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="icono" aria-hidden="true" style={atras ? { transform: "scaleX(-1)" } : undefined}>
      <path d="M19 12a7 7 0 1 1-2.05-4.95" />
      <path d="M19 4.5v3.5h-3.5" />
      <text x="12" y="15.2" textAnchor="middle" className="icono-texto" style={atras ? { transform: "scaleX(-1)", transformOrigin: "12px 12px" } : undefined}>
        10
      </text>
    </svg>
  );
}

function IconoFilas() {
  return (
    <svg viewBox="0 0 24 24" className="icono" aria-hidden="true">
      <path d="M3 6.5h4M3 12h4M3 17.5h4" />
      <rect x="9" y="4.5" width="9" height="4" rx="1" />
      <rect x="12" y="10" width="9" height="4" rx="1" />
      <rect x="9" y="15.5" width="6" height="4" rx="1" />
    </svg>
  );
}

function IconoSuena() {
  return (
    <svg viewBox="0 0 24 24" className="icono" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4 4 0 0 1 0 6" />
    </svg>
  );
}

function IconoMudo() {
  return (
    <svg viewBox="0 0 24 24" className="icono" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    </svg>
  );
}
