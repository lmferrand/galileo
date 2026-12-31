// Las 6 pistas que saca el separador, en el orden en que se muestran.

import type { Automatizacion } from "./automatizacion";
import type { Fundidos } from "./fundidos";

export type Pista = "voz" | "guitarra" | "bajo" | "bateria" | "piano" | "resto";

export const PISTAS: { id: Pista; nombre: string; /** «la voz», «el bajo»… */ conArticulo: string }[] = [
  { id: "voz", nombre: "Voz", conArticulo: "la voz" },
  { id: "guitarra", nombre: "Guitarra", conArticulo: "la guitarra" },
  { id: "bajo", nombre: "Bajo", conArticulo: "el bajo" },
  { id: "bateria", nombre: "Batería", conArticulo: "la batería" },
  { id: "piano", nombre: "Piano", conArticulo: "el piano" },
  { id: "resto", nombre: "Resto", conArticulo: "el resto" },
];

/** Canales 3 a 8 de la Mesa (VOCALS, DRUMS, BASS, GUITAR, PIANO, OTHER) → su pista (orden de PISTAS) */
export const PISTA_DE_CANAL = [0, 3, 2, 1, 4, 5];
/** El número del canal de la Mesa (3 a 8) de la pista `i` (orden de PISTAS) */
export const canalDePista = (i: number) => 3 + PISTA_DE_CANAL.indexOf(i);
/**
 * En una canción de equipo, la pista de cada músico (una voz con dueño: lib/pistas/musicos) tiene su
 * propia salida en el reproductor, detrás de las seis de la canción, con su canal de la Mesa: la de la voz `v`.
 * En una canción tuya, la usan las voces a las que no les queda un canal libre: así cada una lleva sus efectos
 */
export const salidaDeMusico = (v: number) => PISTAS.length + v;

export const FRECUENCIA = 44100;

/** El «motor» de una canción hecha con tus propias pistas, sin separar (lib/pistas/importar: juntarPistas) */
export const MOTOR_PROPIAS = "propias";

/** Una toma tuya añadida a la canción: suena con ella desde su sitio (lib/pistas/tomas) */
export interface TomaCancion extends Fundidos {
  id: string;
  nombre: string;
  /** Fotograma de la canción (a FRECUENCIA) en que empieza */
  desde: number;
  /** Milisegundos que la has movido a mano desde donde se grabó (positivo: suena después) */
  movida?: number;
  frames: number;
  /** De 0 a 1,5 (1 = como se grabó) */
  volumen: number;
  silencio: boolean;
  creada: number;
  /** Las que grabaste en la misma parte de la canción van juntas (el id de la primera): suena una, «la buena» */
  grupo?: string;
  /** Guardada en su grupo sin sonar (no es «la buena»): ni se carga en el reproductor */
  aparte?: boolean;
  /** En qué voz se grabó (0 = Voz 1, hasta MAX_VOCES): cada voz tiene sus tomas y sus carpetas; sin el dato, la Voz 1 */
  voz?: number;
  /** En una canción de equipo: quién la grabó y con qué (va en su pista: lib/pistas/musicos) */
  musico?: MusicoToma;
  /** Compartida en el proyecto de la canción (tuya) o llegada de otro músico (lib/proyectos/tomas) */
  proyecto?: { id: string; autor: string; autorNombre: string; creada: number };
  /** «Lo mejor» de su carpeta: hecha con estos trozos de las demás tomas (lib/pistas/comp) */
  trozos?: Trozo[];
  /** «Lo mejor» con el volumen de sus trozos igualado (lib/pistas/comp, ganancias); sin el dato, hecho sin igualar */
  igualado?: boolean;
  /** Dónde la has cortado (fotogramas desde su principio): sus trozos, para borrar el que sobra */
  cortes?: number[];
  /** Cambia cada vez que se edita su sonido (para no enseñar la onda de antes) */
  ver?: string;
  /**
   * Como un clip de un estudio: la toma es una ventana sobre su archivo, que no se toca nunca. `fuente`: la
   * clave de su audio en el aparato (sin el dato, la de su id); `lectura`: el fotograma de ese archivo en que
   * empieza a sonar (sin el dato, 0); `total`: lo que dura el archivo (sin el dato, lectura + frames). Así,
   * recortar un borde y volver a sacarlo recupera lo que había, y una copia usa el mismo archivo.
   */
  fuente?: string;
  lectura?: number;
  total?: number;
  /**
   * Afinada en su sitio (el afinador): suena el archivo afinado (`fuente`), del mismo largo que el que
   * grabaste, que se guarda aparte (`afinado.fuente`) para «Como estaba»; `afinado.receta`: lo que hiciste,
   * para volver a abrir el afinador igual y rehacer la voz siempre desde la original.
   */
  afinado?: AfinadoToma;
}

/**
 * Una nota cambiada en el afinador: `t`, su centro (puntos de 10 ms desde el principio del archivo); `a`, la
 * altura a la que va (nota MIDI, con céntimos; sin ella, la suya); y su forma: `e` y `s`, cuánto se
 * endereza al entrar y al salir (0 a 1), y `v`, su vibrato (0 a 2; 1 = como lo cantaste).
 */
export interface NotaMovida {
  t: number;
  a?: number;
  e?: number;
  s?: number;
  v?: number;
}
/** Lo que se hizo en el afinador: notas a mano (y la corrección del resto, y la suavidad entre notas), o «Afinar la voz» (tonalidad y fuerza) */
export type RecetaAfinar =
  | { tipo: "notas"; escala: string; correccion: number; suavidad?: number; notas: NotaMovida[] }
  | { tipo: "auto"; escala: string; tonica: number; modo: "mayor" | "menor" | "cromatica"; fuerza: number };
export interface AfinadoToma {
  /** El archivo de la voz tal como la grabaste */
  fuente: string;
  receta: RecetaAfinar;
}

/** La clave del audio de una toma en el aparato (lib/pistas/almacen) */
export const fuenteDeToma = (t: Pick<TomaCancion, "id" | "fuente">) => t.fuente ?? t.id;
/** Dónde empieza a sonar en su archivo (fotogramas) */
export const lecturaDeToma = (t: Pick<TomaCancion, "lectura">) => Math.max(0, Math.round(t.lectura ?? 0));
/** Lo que dura su archivo entero (fotogramas): hasta dónde se puede sacar el borde */
export const totalDeToma = (t: Pick<TomaCancion, "lectura" | "frames" | "total">) => Math.max(lecturaDeToma(t) + t.frames, Math.round(t.total ?? 0));

/**
 * Un clip de una pista de la canción (la base o una de las separadas), como en un estudio: un trozo de su
 * sonido puesto en una fila. El sonido de la pista no se toca: el clip dice qué parte suena y dónde.
 */
export interface ClipPista extends Fundidos {
  id: string;
  /** La fila en que está (índice de PISTAS): suena por el canal de esa fila */
  pista: number;
  /** De qué pista sale su sonido (índice de PISTAS; desde PISTAS.length, un sonido unido: Cancion.fuentesClips) */
  fuente: number;
  /** Fotograma de la canción en que empieza */
  inicio: number;
  /** Fotograma de su pista en que empieza a sonar */
  lectura: number;
  /** Lo que dura (fotogramas) */
  largo: number;
  /**
   * Bucle: lo que se repite (fotogramas de su sonido, desde `lectura`). El clip lo repite, vuelta tras vuelta,
   * hasta su `largo` (la última vuelta puede quedar a medias). Sin él, el clip lee seguido.
   */
  semilla?: number;
  /** Con bucle: en qué punto de lo que se repite empieza el clip (0 ≤ desfase < semilla; al cortar dentro de una vuelta) */
  desfase?: number;
  /** Estirado: lo que había antes de estirarlo (para quitarlo o estirarlo otra vez sin perder calidad) */
  estiro?: Estiro;
  /** Su ganancia en dB (sin el dato, 0): sube o baja solo este trozo, antes del volumen de su fila */
  ganancia?: number;
  /** Callado: no suena (ni tapa lo que tenga debajo), pero sigue ahí */
  callado?: boolean;
  /** Su nombre (F2 o el botón derecho); sin él, el de su pista */
  nombre?: string;
}

/** Un clip estirado: de qué sonido salió su sonido estirado y cómo */
export interface Estiro {
  /** El sonido de antes (índice de PISTAS o un sonido unido), desde dónde y cuánto (lo que se estiró) */
  fuente: number;
  lectura: number;
  largo: number;
  /** Cuánto se estiró: lo que dura ahora ÷ lo que duraba (2 = el doble de largo) */
  factor: number;
  /** ¿Conserva el tono? (si no, cambia la velocidad y el tono, como una cinta) */
  tono: boolean;
}

/** Un trozo de una toma (fotogramas de la canción, donde está esa toma): de `desde` a `hasta` */
export interface Trozo {
  toma: string;
  desde: number;
  hasta: number;
}

/** Cuántas tomas caben guardadas en una canción (las que suenan y las apartadas) */
export const MAX_TOMAS_GUARDADAS = 40;
/** Las tomas de la misma parte van juntas: el grupo de una (las de antes no tenían, cada una el suyo) */
export const grupoDeToma = (t: TomaCancion) => t.grupo ?? t.id;
/** Cuántas voces puede tener una canción (Voz 1 a Voz 16): cada una con sus tomas, como varias pistas de voz (en un equipo, las de cada músico) */
export const MAX_VOCES = 16;

/** El instrumento de la pista de un músico («otro»: no se sabe, una toma de antes compartida a mano) */
export type InstrumentoPista = "voz" | "acustica" | "electrica" | "bajo" | "piano" | "bateria" | "otro";
/** De quién es una pista o una toma en una canción de equipo */
export interface MusicoToma {
  uid: string;
  nombre: string;
  instrumento: InstrumentoPista;
  /** Su 2.ª, 3.ª… pista con ese instrumento («Marta · Bajo 2»); sin el dato, la 1.ª */
  n?: number;
}
/** La voz de una toma (0 = Voz 1) */
export const vozDe = (t: Pick<TomaCancion, "voz">) => (typeof t.voz === "number" && t.voz >= 0 && t.voz < MAX_VOCES ? Math.floor(t.voz) : 0);

export interface Cancion {
  id: string;
  nombre: string;
  /** segundos */
  duracion: number;
  frames: number;
  creada: number;
  /** bytes que ocupan sus pistas en el aparato */
  bytes: number;
  /** cómo se separó: con la gráfica (webgpu) o solo con el procesador (wasm) */
  motor?: string;
  segundosSeparando?: number;
  /** Autoría y licencia (la canción de ejemplo). */
  credito?: string;
  /** Ya está subida a la nube (para tenerla en el móvil). */
  nube?: boolean;
  /** Su grupo en el selector de pistas (artista, álbum, proyecto…); sin poner, uno automático (lib/pistas/grupos). */
  grupo?: string;
  /** Es la canción base de un proyecto compartido (su id en la nube) */
  proyecto?: string;
  /** Tus tomas añadidas a la canción (su audio va aparte, en el almacén del aparato) */
  tomas?: TomaCancion[];
  /** Su carátula, como la funda de un disco (lib/pistas/caratula): JPEG pequeño en un data URL */
  caratula?: string;
  /** Cómo se sacó de la foto (solo en este aparato, para volver a encuadrarla) */
  ajusteCaratula?: import("./caratula").AjusteCaratula;
  /** Hecha con tus propias pistas (sin separar): el nombre de cada una, el de su archivo */
  nombres?: Partial<Record<Pista, string>>;
  /** Hecha con tus propias pistas: los canales que se quedaron sin nada (menos de 6 archivos) */
  vacias?: Pista[];
  /** Los clips de sus pistas (movidos, recortados, copiados…); sin el dato, cada pista entera en su fila (lib/pistas/clips) */
  clipsPistas?: ClipPista[];
  /**
   * Los sonidos nuevos de las pistas (al unir clips de pistas distintas): el clip con `fuente` = PISTAS.length + i
   * suena del i-ésimo (su clave en el aparato: lib/pistas/almacen, «<id>:clip:<clave>»); null, ya no lo usa nadie
   */
  fuentesClips?: (string | null)[];
  /** Donde dos trozos de una fila se pisan: sin el dato, suena el de encima (lib/pistas/fundidos); true, suenan los dos */
  juntos?: boolean;
  /** La automatización de volumen de cada fila (lib/pistas/automatizacion) */
  automatizacion?: Automatizacion;
  /** Las filas con candado ("p:0"…, "v:0"…): nada de ellas se mueve, se corta ni se cambia */
  bloqueadas?: string[];
  /** Las pistas de la canción borradas en la vista de pistas: no se ven ni suenan (su sonido sigue guardado para recuperarlas) */
  quitadas?: Pista[];
}

const PISTA = Object.fromEntries(PISTAS.map((p) => [p.id, p])) as Record<Pista, (typeof PISTAS)[number]>;

/** El nombre de una pista en esta canción: el tuyo si son tus pistas; si no, «Voz», «Bajo»… */
export const nombreDePista = (c: Pick<Cancion, "nombres"> | null | undefined, p: Pista) => c?.nombres?.[p] || PISTA[p].nombre;
/** Para los títulos: «la voz», «el bajo»… o «Coros» (entre comillas) si son tus pistas */
export const conArticuloDePista = (c: Pick<Cancion, "nombres"> | null | undefined, p: Pista) => (c?.nombres?.[p] ? `«${c.nombres[p]}»` : PISTA[p].conArticulo);
/** Un canal sin nada en una canción hecha con tus pistas */
export const pistaVacia = (c: Pick<Cancion, "vacias"> | null | undefined, p: Pista) => !!c?.vacias?.includes(p);

export function formatoTiempo(segundos: number): string {
  if (!Number.isFinite(segundos) || segundos < 0) segundos = 0;
  const m = Math.floor(segundos / 60);
  const s = Math.floor(segundos % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function formatoMB(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toLocaleString("es-ES", { maximumFractionDigits: 1 })} GB`;
  return `${Math.round(bytes / 1e6).toLocaleString("es-ES")} MB`;
}
