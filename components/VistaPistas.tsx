"use client";

// La vista de pistas, como en un estudio: cada pista de la canción en una fila con su onda, tus tomas
// como bloques en su sitio y la línea que avanza con la canción. Las tomas de una misma parte van en
// una carpeta (como las carpetas de tomas de Logic): cerrada, se ve la que suena (★); al tocarla se
// abre y sale cada toma en su fila, y la que tocas pasa a ser la que suena. Pasando el dedo por un
// trozo de una toma, ese trozo sube a «Lo mejor» y se junta con los demás que elijas (empieza vacío;
// tocando uno iluminado, se quita): lo mejor de cada toma (lib/pistas/comp).
// Arrastrar una carpeta (o una toma suelta) la hace entrar antes o después. Tocar la regla o una pista
// lleva la canción ahí. Una toma elegida se edita (lib/pistas/editar): sus bordes se arrastran para
// recortarla, «✂ Cortar aquí» la parte en la línea, tocando dentro se elige un trozo y se borra; y
// todo se puede deshacer. Las tomas van por voces (Voz 1 a 4, como varias pistas de voz): cada voz con
// su cabecera (tocándola: grabar en ella, su volumen, su lado, callarla) y, debajo, sus carpetas.
// Se acerca con dos dedos, con Ctrl + rueda o con − y + (hasta 1 píxel por milisegundo, con la onda al
// detalle) y las tomas se empujan de milisegundo en milisegundo con ◀ ▶ para que caigan a tiempo.
// «Afinar la voz» (lib/pistas/afinarVoz) y el afinador nota a nota (EditorNotas) afinan la misma toma, en
// su sitio; la voz que grabaste se guarda aparte y «Como estaba» vuelve a ella.

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent as EventoRaton, type PointerEvent as EventoPuntero, type ReactNode } from "react";
import {
  canalDePista,
  formatoTiempo,
  FRECUENCIA,
  fuenteDeToma,
  grupoDeToma,
  lecturaDeToma,
  MAX_VOCES,
  PISTAS,
  totalDeToma,
  vozDe,
  type ClipPista,
  type InstrumentoPista,
  type RecetaAfinar,
  type TomaCancion,
  type Trozo,
} from "@/lib/pistas/tipos";
import { clipConBucle, clipRecortado, GANANCIA_MAX, GANANCIA_MIN, gananciaDeClip, idClip, limitarBorde, MAX_BUCLE, MINIMO_CLIP, tomaRecortada, vueltasSueltas } from "@/lib/pistas/clips";
import { aDb, AUTO_MAX, alturaDe, correrAutomatizacion, deAltura, deDb, forma, limpiarPuntos, textoDb, type Automatizacion, type PuntoAuto } from "@/lib/pistas/automatizacion";
import { ESTIRAR_MAX, ESTIRAR_MIN } from "@/lib/pistas/estirar";
import { ACEPTA_AUDIO, esArchivoAudio, idNuevo, nombreDeArchivo } from "@/lib/pistas/tomas";
import { aislarClips, aislarTomas, copiaDeToma, cortesIguales, juntarClips, MIN_TROZO, moverRango, partesIguales, partirClipsEn, quitarRango, type Rango } from "@/lib/pistas/rango";
import { CRUZADO_CORTO, cruzar, curva, vueltasDe, type Curva, type Fundidos } from "@/lib/pistas/fundidos";
import { borrarCerrando, correrDesde, juntarTramos, MODOS_ARRASTRE, resolverSolapes, type Ambito, type ModoArrastre } from "@/lib/pistas/modos";
import type { ClickCancion, Marca, VozCancion } from "@/lib/pistas/ajustesCancion";
import { INSTRUMENTOS_PISTA } from "@/lib/pistas/musicos";
import { colorDe, iniciales } from "@/lib/proyectos/sala";
import { usePosicion, type Posicion } from "@/lib/pistas/posicion";
import { paraDedo, useTactil } from "@/lib/tactil";
import BarraDedo, { BarraAncha, Dibujo, type AccionDedo, type DibujoDedo } from "./BarraDedo";
import { conMomentos, finDe, lineaEn, type LineaLetra } from "@/lib/pistas/letra";
import { usePasoAtras } from "@/lib/atras";
import type { AjustesPiano } from "@/lib/piano/ajustes";
import { PIANOS } from "@/lib/piano/pianos";
import PianoDeToma, { type TomaDePiano } from "./PianoDeToma";
import { conCorte, piezasDe, trozoMovido, type Edicion } from "@/lib/pistas/editar";
import { ONDA_DETALLE_POR_SEGUNDO, ONDA_POR_SEGUNDO, type Ondas } from "@/lib/pistas/onda";
import { alturaDeNotas, FUERZAS, grupoDeFuerza, type NotasPiano } from "@/lib/piano/notas";
import { nombreTonalidad, type Modo as ModoEscala, type Tonalidad } from "@/lib/pistas/afinarVoz";
import { esCopiaAlRitmo, puntosRejilla, REJILLAS, type Rejilla } from "@/lib/pistas/alRitmo";
import { leerPreferencias } from "@/lib/preferencias";
import type { Notacion } from "@/lib/notas";
import { IconoMarca } from "./TransporteMesa";
import EfectosFaciles from "./EfectosFaciles";
import InspectorPistas, { type CanalInspector } from "./InspectorPistas";
import EditorNotas, { type DatosNotas } from "./EditorNotas";
import EditorTeclas, { type DatosTeclas } from "./EditorTeclas";
import type { NotaPiano } from "@/lib/piano/notas";
import EditorCorte, { type PiezaCorte } from "./EditorCorte";
import EditorPartitura, { esTeclaDePartitura, type PartituraAlEquipo } from "./EditorPartitura";
import type { ConCuerdas, Cuerdas } from "@/lib/pistas/cuerdas";
import type { LectorTrozos } from "@/lib/pistas/oirPartitura";
import { instrumentoDe, type FuentePartitura, type InstrumentoPartitura, type Partitura } from "@/lib/pistas/partitura";
import { EVENTO_AJUSTES, leerAjustesMesa, leerAjustesPistas, type AjustesCanal } from "@/lib/mesa/ajustes";
import { llevaEfectos, type Familia } from "@/lib/mesa/faciles";
import { atajosDeFabrica, choques, guardarAtajos, leerAtajos, MENU_HERRAMIENTAS, ORDENES, ordenDe, RESERVADAS, teclasDe, textoTeclas, type IdOrden, type MapaAtajos } from "@/lib/pistas/atajos";
import { guardarArchivo } from "@/lib/pistas/exportar";
import { OPCIONES_VOLUMEN, ponerVolumenFinal, useVolumenFinal, type VolumenFinal } from "@/lib/pistas/volumenFinal";
import { leerFormato, type Formato } from "@/lib/pistas/formato";
import { esMovil } from "@/lib/pistas/aparato";
import type { Propuesta } from "@/lib/proyectos/cliente";

export interface FilaPista {
  id: string;
  nombre: string;
  onda: Ondas | null;
  /** Si no se oye (por M, o por el S de otra) */
  apagada: boolean;
  /** M: callada a mano */
  silencio: boolean;
  onSilencio: () => void;
  /** S: solo ella (y las demás con S) */
  solo: boolean;
  onSolo: () => void;
  /** 0 a 1 */
  volumen: number;
  onVolumen: (v: number) => void;
}

interface Props {
  nombre: string;
  /** Segundos: hasta donde llega lo que suena (la canción, o más si un clip o una toma acaba después) */
  duracion: number;
  /** Los clips de las pistas (lib/pistas/clips): qué trozo de cada pista suena, en qué fila y dónde */
  clips: ClipPista[];
  /** La onda del sonido entero de cada pista (orden de PISTAS): cada clip enseña su trozo */
  ondasFuentes: (Ondas | null)[];
  /** Lo que dura el sonido de las pistas (fotogramas): hasta dónde se puede sacar el borde de un clip */
  framesPistas: number;
  /** Lo que dura cada sonido unido (la fuente PISTAS.length + i de los clips) */
  framesUnidas: number[];
  /** Un cambio de clips o tomas (mover, copiar, recortar, borrar…), de una vez y en un solo paso que se puede deshacer; el motivo si no se puede */
  onCambiar: (c: Cambio) => Promise<string | null>;
  /** La automatización de volumen de cada fila (lib/pistas/automatizacion): se cambia con onCambiar */
  auto: Automatizacion;
  /** Las filas con candado ("p:0"…, "v:0"…): nada de ellas cambia */
  bloqueadas: string[];
  /** Equipo terminado: todas las filas con candado, que no se quita (solo se ve y se oye) */
  terminado?: boolean;
  /** En una canción de equipo: sus comentarios (banderitas en la regla) y cómo dejar, responder y resolver */
  comentarios?: {
    lista: Propuesta[];
    onComentar: (segundo: number, texto: string) => Promise<void>;
    onResponder: (c: Propuesta, texto: string) => Promise<void>;
    onResolver: (c: Propuesta, si: boolean) => Promise<void>;
  };
  /** Lo último que ha hecho otro del equipo («Marta ha comentado en el 1:23»): sale como nota */
  avisoEquipo?: { texto: string; n: number } | null;
  onBloquear: (fila: string, si: boolean) => void;
  posicion: Posicion;
  tocando: boolean;
  onAlternar: () => void;
  onIr: (s: number) => void;
  /** Las pistas de la canción que tienen algo */
  pistas: FilaPista[];
  /** Tus tomas: las que suenan y las apartadas en su grupo */
  tomas: TomaCancion[];
  partes: Marca[];
  /** La letra con el momento de cada línea: su fila «Letra» bajo la regla (las líneas se arrastran) */
  letra?: LineaLetra[];
  /** Cambiar la letra (sin él, solo se ve: equipo terminado) */
  onLetra?: (l: LineaLetra[]) => void;
  /** La onda de una toma (se lee al abrir la vista) */
  ondaToma: (t: TomaCancion) => Promise<Ondas | null>;
  /** Cambia cuando llega al aparato el sonido de alguna toma (de otro músico del proyecto): las ondas que faltaban se vuelven a pedir */
  audiosNuevos?: number;
  /** Llevar tomas a otro sitio (fotograma de la canción): una, o una carpeta entera */
  onSitio: (cambios: { id: string; desde: number }[]) => void;
  onSilencioToma: (id: string) => void;
  /** Una apartada pasa a ser la que suena en su carpeta; el motivo si no se puede */
  onElegir: (id: string) => Promise<string | null>;
  /** Ese trozo de esa toma sube a «Lo mejor» de su carpeta (se suma a lo elegido); el motivo si no se puede */
  onTrozo: (grupo: string, trozo: Trozo) => Promise<string | null>;
  /** Quitar un trozo de «Lo mejor» (ahí queda en silencio); el motivo si no se puede */
  onQuitarTrozo: (grupo: string, trozo: Trozo) => Promise<string | null>;
  /** Igualar (o no) el volumen de los trozos de «Lo mejor» de esa carpeta; el motivo si no se puede */
  onIgualar: (grupo: string, si: boolean) => Promise<string | null>;
  /** Editar una toma: recortarla, cortarla o borrar un trozo (fotogramas desde su principio); el motivo si no se puede */
  onEditar: (id: string, e: Edicion) => Promise<string | null>;
  /** La tonalidad en la que se canta en una toma (para proponerla al afinar) */
  onTonalidad: (id: string) => Promise<Tonalidad | null>;
  /** La partitura de una toma o de una pista de la canción, escuchada como ese instrumento */
  onPartitura: (fuente: FuentePartitura, instrumento: InstrumentoPartitura, progreso: (p: number, texto?: string) => void, deNuevo?: boolean, aire?: number[]) => Promise<Partitura | string>;
  /** Guarda una partitura corregida a mano (false: no cabe en el aparato) */
  onGuardarPartitura: (fuente: FuentePartitura, p: Partitura) => boolean;
  /** La grabación de una pista o de una toma, para oírla a trozos al corregir su partitura */
  onSonido: (fuente: FuentePartitura) => Promise<LectorTrozos>;
  /** Con qué afinación y cejilla se toca (guitarra y bajo) */
  cuerdasPartitura: { leer: (fuente: FuentePartitura, i: ConCuerdas) => Cuerdas; guardar: (fuente: FuentePartitura, i: ConCuerdas, c: Cuerdas) => void };
  /** En una canción de equipo: mandarle una partitura en PDF */
  partituraAlEquipo?: PartituraAlEquipo;
  /** «Afinar la voz»: la misma toma, afinada en la tonalidad (`escala`: «sola», «cromatica» o «tónica:modo») con esa fuerza */
  onAfinar: (id: string, escala: string, tonalidad: Tonalidad, fuerza: number, progreso: (p: number) => void) => Promise<string | null>;
  /** Las notas que se cantan en una toma, sin afinar (para el afinador); el motivo si no se puede */
  onNotas: (id: string, progreso: (p: number) => void) => Promise<DatosNotas | string>;
  /** El afinador: afina la toma en su sitio con esta receta (null: como la grabaste); `sesion`, cada vez que se abre */
  onAfinarNotas: (id: string, sesion: string, receta: RecetaAfinar | null, progreso?: (p: number) => void) => Promise<string | null>;
  /** Una toma de piano: sus notas y con qué piano se grabó (o el motivo si no se puede) */
  onPiano: (id: string) => Promise<TomaDePiano | string>;
  /** Le cambia el piano o sus efectos (se puede deshacer); el motivo si no se puede */
  onCambiarPiano: (id: string, a: AjustesPiano, progreso: (p: number) => void) => Promise<string | null>;
  /** Una toma de piano: todas sus notas, para corregirlas (o el motivo si no se puede) */
  onTeclas: (id: string) => Promise<DatosTeclas | string>;
  /** Le pone esas notas (su sonido se vuelve a sacar); `sesion`, cada vez que se abre el editor */
  onCorregirNotas: (id: string, sesion: string, notas: NotaPiano[], progreso?: (p: number) => void) => Promise<string | null>;
  /** El pulso de la base (las líneas del compás y la cuadrícula con imán); null si aún no se sabe */
  pulso: ClickCancion | null;
  buscandoPulso: "no" | "buscando" | "sin";
  onBuscarPulso: () => void;
  /** El pulso al doble o a la mitad (si lo ha cogido a la mitad o al doble); sin ellos, no se puede */
  onDoble?: () => void;
  onMitad?: () => void;
  /** Quitar «Al ritmo» de toda la canción: vuelven a sonar las tomas de las que salieron y las copias se borran; el motivo si no se puede */
  onQuitarAlRitmo: () => Promise<string | null>;
  /** Borrar una toma entera (se puede deshacer); el motivo si no se puede */
  onBorrar: (id: string) => Promise<string | null>;
  /** Tus archivos de audio (WAV, MP3…) a la canción, como tomas: desde `desde` y, si los sueltas sobre una voz, en esa; el motivo si alguno no entra */
  onImportar?: (archivos: File[], donde: { voz?: number; desde: number }) => Promise<string | null>;
  /** Cuántos cambios se pueden deshacer y rehacer (Ctrl + Z; Ctrl + Mayús + Z o Ctrl + Y) */
  deshacer: number;
  rehacer: number;
  onDeshacer: () => Promise<string | null>;
  /** Une en un sonido nuevo (J) clips de una fila que no se pueden juntar sin más, o tomas sueltas de una voz */
  onUnir: (c: { clips?: string[]; tomas?: string[] }) => Promise<string | null>;
  /** Estira un clip de pista o una toma suelta hasta `largo` fotogramas, cambiando su sonido (conservando el tono o como una cinta) */
  onEstirar: (clave: string, largo: number, tono: boolean, alProgreso: (hecho: number) => void) => Promise<string | null>;
  /** Hace la mezcla (toda la canción o de `tramo.desde` a `tramo.hasta`, en segundos) como suena, con sus efectos */
  onExportar: (tramo: { desde: number; hasta: number } | null, formato: Formato, alProgreso: (hecho: number) => void, volumen: VolumenFinal) => Promise<{ blob: Blob; formato: Formato; aviso?: string; nombre: string }>;
  /** Cambia el nombre de una toma */
  onNombreToma: (id: string, nombre: string) => void;
  onRehacer: () => Promise<string | null>;
  /** La marca de inicio (⚑, en segundos): el espacio toca desde ella y, al parar, vuelve; null = sin marca */
  inicio: number | null;
  /** Si manda (repitiendo un trozo, manda el trozo) */
  marcaVale: boolean;
  /** ⚑: la marca donde está la línea (si ya está ahí, se quita); devuelve la que queda */
  onMarca: () => number | null;
  /** Las voces de la canción (Voz 1 a 4): cada una con sus tomas */
  voces: VozCancion[];
  /** En qué voz graba REC */
  vozRec: number;
  /** Grabar en esa voz (si es la siguiente a la última, se añade) */
  onVozRec: (i: number) => void;
  /** En una canción de equipo: si esa pista es tuya (solo grabas en las tuyas; las de cada uno salen solas al grabar) */
  vozMia?: (i: number) => boolean;
  /** «＋ Instrumento»: una pista nueva para ese instrumento, lista para grabar; su número de voz (o null si no cabe) */
  onNuevaPista: (i: InstrumentoPista) => number | null;
  /** Cómo se llamará la pista nueva de ese instrumento («Bajo», «Leonardo · Bajo 2») */
  nombreNuevaPista: (i: InstrumentoPista) => string;
  onVoz: (i: number, cambio: Partial<VozCancion>) => void;
  /** Borrar una voz con sus tomas (las de debajo suben; la única se queda vacía); se puede deshacer; el motivo si no se puede */
  onBorrarVoz: (i: number) => Promise<string | null>;
  /** Borrar una pista de la canción (deja de verse y de sonar); se puede deshacer; el motivo si no se puede */
  onBorrarPista: (id: string) => Promise<string | null>;
  /** Las pistas de la canción borradas (para recuperarlas) */
  quitadas: { id: string; nombre: string }[];
  /** Vuelve a poner una pista borrada, entera; el motivo si no se puede */
  onRecuperarPista: (id: string) => Promise<string | null>;
  /** El canal de la Mesa (pista libre: 0 a 5) por el que va cada voz; −1: con las demás tomas */
  canalesVoces: number[];
  /** La mezcla de cada canal de pista (orden de PISTAS), para el inspector */
  mezcla: MezclaVista;
  onCerrar: () => void;
  /** «● Grabar»: cierra la vista y abre la Mesa con REC iluminado (sin él, no sale el botón) */
  onGrabar?: () => void;
  /** Donde dos trozos de una fila se pisan: false, suena el de encima; true, suenan los dos */
  juntos: boolean;
  onJuntos: (v: boolean) => void;
  /** El ciclo (el trozo que se repite), en segundos */
  ciclo: { desde: number | null; hasta: number | null; activo: boolean };
  /** Pone el ciclo y lo enciende (segundos); sin «hasta», lo apaga */
  onCiclo: (desde: number, hasta: number | null) => void;
  /** Toca solo ese tramo (segundos) y para al final */
  onTocarTramo: (desde: number, hasta: number) => void;
}

/** Lo que el inspector necesita de la mezcla: volumen, M, S y efectos de cada canal de pista, niveles y salida */
export interface MezclaVista {
  /** Como en Pistas: el multiplicador del canal es su cuadrado */
  volumen: number[];
  silencio: boolean[];
  solo: boolean[];
  onVolumen: (i: number, v: number) => void;
  onSilencio: (i: number) => void;
  onSolo: (i: number) => void;
  /** Los efectos de un canal cambian: se guardan, suenan y la Mesa se entera */
  onAjustes: (i: number, a: AjustesCanal) => void;
  /** El volumen general (multiplicador) */
  onGeneral: (v: number) => void;
  niveles: () => { pistas: number[]; general: number; izq: number; der: number } | null;
  reducciones: () => number[];
  espectro: (i: number) => AnalyserNode | null;
  /** En una canción tuya: los efectos de la voz `v`, que son suyos (null: aún los del canal por el que va), y su solo; null: no es tuya */
  deVoz: (v: number) => {
    efectos: AjustesCanal | null;
    onEfectos: (f: (a: AjustesCanal) => AjustesCanal) => void;
    solo: boolean;
    onSolo: () => void;
  } | null;
  /** En un equipo: el canal propio de la pista de un músico (la voz `v`), con su volumen (multiplicador) dentro; null: no es de nadie */
  deMusico: (v: number) => {
    ajustes: AjustesCanal;
    onAjustes: (f: (a: AjustesCanal) => AjustesCanal) => void;
    silencio: boolean;
    onSilencio: () => void;
    solo: boolean;
    onSolo: () => void;
  } | null;
}

type SelCanal = { k: "pista"; id: string } | { k: "voz"; v: number };

// ——— El aspecto de estudio: cada pista con su icono y su color de cinta, y la pantalla de arriba ———

type TipoPista = "bateria" | "bajo" | "guitarra" | "piano" | "voz" | "resto" | "cinta";

/** Los colores de cinta antigua de cada clase de pista (y de cada voz) */
const COLOR_TIPO: Record<TipoPista, string> = {
  bateria: "#c9a03a",
  bajo: "#a8456b",
  guitarra: "#8a64b0",
  piano: "#4f9a6a",
  voz: "#4d7fb8",
  resto: "#3f8f96",
  cinta: "#c0703a",
};
const COLOR_VOZ = ["#5a86c4", "#3d9a8b", "#c56b3c", "#b0607e", "#8a7a3a", "#6b62b8", "#4f8f4a", "#a5533f"];
const colorVoz = (v: number) => COLOR_VOZ[v % COLOR_VOZ.length];

/** Qué es una pista: por su nombre si es tuya (el del archivo) y, si no, por la pista de la que sale */
function tipoDePista(id: string, nombre: string): TipoPista {
  const n = nombre.toLowerCase();
  if (/bater|drum|kick|bombo|caja|snare|perc|loop/.test(n)) return "bateria";
  if (/bajo|bass/.test(n)) return "bajo";
  if (/guit|gtr/.test(n)) return "guitarra";
  if (/pian|tecl|key|synth|sinte|organ|órgano|pad/.test(n)) return "piano";
  if (/voz|voces|vocal|voice|coro|choir|lead/.test(n)) return "voz";
  const propio = PISTAS.find((p) => p.id === id);
  if (propio && propio.nombre === nombre) return id as TipoPista;
  return "cinta";
}

/** Las iniciales de quien grabó, en su color (el de su ratón y su cara en la llamada) */
function Iniciales({ nombre, uid }: { nombre: string; uid: string }) {
  return (
    <b className="vp-ini" style={{ "--color-m": colorDe(uid) } as CSSProperties} title={`Grabado por ${nombre}`}>
      {iniciales(nombre || "?")}
    </b>
  );
}

/** El icono de una voz: en un equipo, el del instrumento de su músico (lib/pistas/musicos); si no, un micro (o un piano, si es lo que hay grabado) */
const ICONO_INSTRUMENTO: Record<string, TipoPista> = { voz: "voz", acustica: "guitarra", electrica: "guitarra", bajo: "bajo", piano: "piano", bateria: "bateria", otro: "cinta" };
const iconoDeVoz = (v: VozCancion | undefined, conPiano = false): TipoPista => {
  const i = v?.musico?.instrumento ?? v?.instrumento;
  return i ? (ICONO_INSTRUMENTO[i] ?? "voz") : conPiano ? "piano" : "voz";
};

/** El icono de cada clase de pista (dibujado a trazo, como grabado en una placa) */
function IconoPista({ tipo }: { tipo: TipoPista }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {tipo === "bateria" && (
        <>
          <ellipse cx="12" cy="10" rx="8" ry="3" />
          <path d="M4 10v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
          <path d="M7 12.6v5.6M17 12.6v5.6M12 13v6" />
          <path d="m9 2 3 6M17 3l-3 5" />
        </>
      )}
      {(tipo === "guitarra" || tipo === "bajo") && (
        <>
          <path d={tipo === "bajo" ? "M12.5 11.5 21 3" : "M12.5 11.5 19 5"} />
          <path d={tipo === "bajo" ? "m19.5 1.8 2.7 2.7" : "m17.6 3.6 2.8 2.8"} />
          <path d="M10.8 9.6c-1-1-2.8-.9-3.6.3-.5.7-1.2 1-2 1.2-2 .5-3 2.6-2 4.6 1.2 2.4 4 3.8 6.1 3.3 1.8-.4 2.8-1.8 2.9-3.6 0-.8.4-1.5 1-2 1.2-.9 1.3-2.6.3-3.6" />
          <circle cx="8.5" cy="14.5" r="1.4" />
          <path d="m5.6 13.3 3 3" />
        </>
      )}
      {tipo === "piano" && (
        <>
          <rect x="3" y="5" width="18" height="14" rx="1.5" />
          <path d="M7.5 13v6M12 13v6M16.5 13v6" />
          <path d="M6.3 5v8h2.4V5M10.8 5v8h2.4V5M15.3 5v8h2.4V5" />
        </>
      )}
      {tipo === "voz" && (
        <>
          <rect x="9" y="2.5" width="6" height="11" rx="3" />
          <path d="M5.5 10.5a6.5 6.5 0 0 0 13 0M12 17v4M8.5 21h7" />
        </>
      )}
      {tipo === "resto" && (
        <>
          <path d="M9 18V6l11-2v12" />
          <circle cx="6.5" cy="18" r="2.5" />
          <circle cx="17.5" cy="16" r="2.5" />
        </>
      )}
      {tipo === "cinta" && (
        <>
          <rect x="2.5" y="5.5" width="19" height="13" rx="2" />
          <circle cx="8" cy="11.5" r="2.2" />
          <circle cx="16" cy="11.5" r="2.2" />
          <path d="M8 13.7h8M6 18.5l1.5-2.5h9l1.5 2.5" />
        </>
      )}
    </svg>
  );
}

/** Dónde cae el segundo `s` en el pulso: compás, tiempo, semicorchea y tic (de 240), como en los estudios */
function compasDe(s: number, pulso: ClickCancion): { compas: number; tiempo: number; division: number; tic: number } | null {
  const g = pulso.golpes;
  if (g.length < 2) return null;
  let k: number;
  let frac: number;
  if (s < g[0]) {
    const d = g[1] - g[0];
    const atras = (g[0] - s) / d;
    k = -Math.ceil(atras);
    frac = Math.ceil(atras) - atras;
  } else {
    let lo = 0;
    let hi = g.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (g[m] <= s) lo = m;
      else hi = m - 1;
    }
    k = lo;
    const d = k + 1 < g.length ? g[k + 1] - g[k] : g[k] - g[k - 1];
    frac = Math.min(0.9999, (s - g[k]) / d);
    if (k === g.length - 1 && frac > 0) {
      const mas = Math.floor((s - g[k]) / d);
      k += mas;
      frac = Math.min(0.9999, (s - g[g.length - 1]) / d - mas);
    }
  }
  const rel = k - pulso.uno;
  const n = Math.max(1, pulso.compas);
  const q = frac * 4;
  return { compas: Math.floor(rel / n) + 1, tiempo: (((rel % n) + n) % n) + 1, division: Math.floor(q) + 1, tic: Math.floor((q % 1) * 240) + 1 };
}

/** Lo que pone la pantalla: «52 3 3 202» con el pulso; «1:23.4» sin él */
function textoPantalla(s: number, pulso: ClickCancion | null): string {
  const c = pulso ? compasDe(s, pulso) : null;
  if (c) return `${c.compas} ${c.tiempo} ${c.division} ${c.tic}`;
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, "0")}`;
}

/** «La m», «Do», «Crom.»: la tonalidad corta, para la pantalla */
function tonoCorto(t: Tonalidad, notacion: Notacion): string {
  if (t.modo === "cromatica") return "Crom.";
  return nombreTonalidad(t, notacion)
    .replace(/ mayor$/, "")
    .replace(/ menor$/, " m");
}

/**
 * La pantalla ámbar de arriba (como las de válvulas): por dónde va la canción (en compases si se sabe
 * el pulso) y, debajo, cuánto dura («1:23 de 3:45»), el tempo, el tono y el compás. Solo ella se
 * repinta mientras suena.
 */
function Pantalla({
  posicion,
  duracion,
  pulso,
  buscandoPulso,
  onBuscarPulso,
  tono,
  leyendoTono,
  onTono,
  notacion,
}: {
  posicion: Posicion;
  /** Lo que dura la canción, en segundos */
  duracion: number;
  pulso: ClickCancion | null;
  buscandoPulso: "no" | "buscando" | "sin";
  onBuscarPulso: () => void;
  tono: Tonalidad | null;
  leyendoTono: boolean;
  onTono: () => void;
  notacion: Notacion;
}) {
  // (con el pulso, debajo de los compases van también los minutos: «1:23 de 3:45»)
  const [texto, minutos] = usePosicion(posicion, (s) => `${textoPantalla(s, pulso)}|${pulso ? formatoTiempo(s) : ""}`).split("|");
  const partes = texto.split(" ");
  const total = formatoTiempo(duracion);
  return (
    <div className="vp-lcd" role="group" aria-label="Pantalla">
      <div
        className="vp-lcd-celda vp-lcd-pos"
        aria-label={pulso ? `Compás ${partes[0]}, tiempo ${partes[1]}; ${minutos} de ${total}` : `Tiempo ${texto} de ${total}`}
        title={pulso ? "Compás · tiempo · división · tic" : undefined}
      >
        <b className={pulso ? "compases" : ""}>
          {pulso
            ? partes.map((x, i) => (
                <span key={i} className={i === 3 ? "tic" : ""}>
                  {x}
                </span>
              ))
            : texto}
        </b>
        <small className="vp-lcd-dura">{pulso ? `${minutos} de ${total}` : `de ${total}`}</small>
      </div>
      {pulso || buscandoPulso !== "no" ? (
        <div className="vp-lcd-celda">
          <b>{pulso ? Math.round(pulso.bpm) : buscandoPulso === "buscando" ? "…" : "—"}</b>
          <small>tempo</small>
        </div>
      ) : (
        <button type="button" className="vp-lcd-celda" onClick={onBuscarPulso} title="Sacar el pulso de la base">
          <b>—</b>
          <small>tempo</small>
        </button>
      )}
      <button type="button" className="vp-lcd-celda" onClick={onTono} disabled={leyendoTono} title="Leer el tono de tu voz">
        <b>{tono ? tonoCorto(tono, notacion) : leyendoTono ? "…" : "—"}</b>
        <small>tono</small>
      </button>
      <div className="vp-lcd-celda">
        <b>{pulso ? `${pulso.compas}/4` : "—"}</b>
        <small>compás</small>
      </div>
    </div>
  );
}

/** «Centro», «Izquierda 40 %»… */
const ladoDe = (p: number) => (Math.abs(p) < 0.03 ? "Centro" : `${p < 0 ? "Izquierda" : "Derecha"} ${Math.round(Math.abs(p) * 100)} %`);

/** Para guardar la onda de cada versión de una toma (al editarla cambia) */
/** La onda de una toma es la de su archivo entero (varias tomas pueden salir del mismo): enseña su ventana */
const claveOnda = (t: TomaCancion) => `${fuenteDeToma(t)}:${t.ver ?? ""}`;

/** Lo más cerca que se puede ver: píxeles por segundo (1 píxel, 1 milisegundo) */
const PX_MAX = 1000;
/** Lo que hay que mantener pulsado con el dedo para que salga el menú (el del botón derecho) */
const MS_PULSADO = 550;
/** Lo más alta que se hace una fila de audio cuando sobra sitio debajo (el doble de la de siempre) */
const FILA_MAX = 112;
/** Desde cuántos píxeles por segundo se dibuja la onda al detalle (y solo los trozos que se ven) */
const PX_DETALLE = 50;
/** Puntos de la onda al detalle en cada trozo que se dibuja (5 segundos) */
const TROZO = ONDA_DETALLE_POR_SEGUNDO * 5;
/** Lo que hay que mover el dedo para que sea arrastrar y no tocar */
const UMBRAL = 6;

/** El dibujo de una onda (de arriba abajo, simétrica): se estira con el zoom */
function caminoDe(onda: Float32Array): string {
  const n = onda.length;
  if (!n) return "";
  const arriba: string[] = [];
  const abajo: string[] = [];
  for (let k = 0; k < n; k++) {
    const v = Math.max(0.015, onda[k]);
    arriba.push(`L${k} ${(1 - v).toFixed(3)}L${k + 1} ${(1 - v).toFixed(3)}`);
    abajo.push(`L${k + 1} ${(1 + v).toFixed(3)}L${k} ${(1 + v).toFixed(3)}`);
  }
  return `M0 1${arriba.join("")}${abajo.reverse().join("")}Z`;
}

/** Los dibujos ya hechos, por onda y por trozo (−1: la onda entera) */
const caminos = new WeakMap<Float32Array, Map<number, string>>();
function caminoGuardado(onda: Float32Array, k: number): string {
  let m = caminos.get(onda);
  if (!m) {
    m = new Map();
    caminos.set(onda, m);
  }
  let c = m.get(k);
  if (c === undefined) {
    c = caminoDe(k < 0 ? onda : onda.subarray(k * TROZO, (k + 1) * TROZO));
    m.set(k, c);
  }
  return c;
}

/** Cada cuántos segundos se parten las notas de una toma de piano al verlas de cerca, y lo que mide un segundo en su dibujo */
const TROZO_NOTAS = 5;
const PUNTOS_NOTA = 200;
const dibujosNotas = new WeakMap<NotasPiano, Map<number, string[]>>();
/** El dibujo de las notas del trozo `k` (−1: todas): una barra por nota, más arriba la más aguda, en tres grupos según su fuerza */
function dibujoDeNotas(x: NotasPiano, k: number): string[] {
  let m = dibujosNotas.get(x);
  if (!m) {
    m = new Map();
    dibujosNotas.set(x, m);
  }
  const ya = m.get(k);
  if (ya) return ya;
  const { max } = alturaDeNotas(x);
  const d = Array.from({ length: FUERZAS }, () => "");
  const a = k < 0 ? 0 : k * TROZO_NOTAS;
  const b = k < 0 ? Infinity : a + TROZO_NOTAS;
  for (const n of x.notas) {
    const ini = Math.max(a, n.ini / FRECUENCIA);
    const fin = Math.min(b, n.fin / FRECUENCIA);
    if (fin <= ini) continue;
    const ancho = Math.max(1, Math.round((fin - ini) * PUNTOS_NOTA));
    d[grupoDeFuerza(n.fuerza)] += `M${Math.round((ini - a) * PUNTOS_NOTA)} ${max - n.midi + 0.08}h${ancho}v.84h-${ancho}z`;
  }
  m.set(k, d);
  return d;
}

/** Las notas de una toma de piano, como barras (como en el rollo de un piano), en la misma ventana que su onda */
function Notas({ notas, pxs, desde, ini, fin, lectura, largo }: { notas: NotasPiano; pxs: number; desde: number; ini: number; fin: number; lectura: number; largo: number }) {
  const { min, max } = alturaDeNotas(notas);
  const alto = max - min + 1;
  const ultima = notas.notas.reduce((m, n) => Math.max(m, n.fin), 0) / FRECUENCIA;
  const de = (k: number, izq: number, dura: number) => (
    <svg key={k} className="vp-teclas" style={{ left: (izq - lectura) * pxs, width: dura * pxs }} viewBox={`0 0 ${Math.max(1, dura * PUNTOS_NOTA)} ${alto}`} preserveAspectRatio="none" aria-hidden="true">
      {dibujoDeNotas(notas, k).map((d, f) => d && <path key={f} className={`f${f}`} d={d} />)}
    </svg>
  );
  if (pxs < PX_DETALLE) return de(-1, 0, ultima);
  const k0 = Math.max(0, Math.floor((Math.max(0, ini - desde) + lectura) / TROZO_NOTAS));
  const k1 = Math.min(Math.floor(ultima / TROZO_NOTAS), Math.floor((Math.min(fin - desde, largo) + lectura) / TROZO_NOTAS));
  const trozos: number[] = [];
  for (let k = k0; k <= k1; k++) trozos.push(k);
  return <>{trozos.map((k) => de(k, k * TROZO_NOTAS, TROZO_NOTAS))}</>;
}

/**
 * La onda de una pista o toma: de lejos, entera; de cerca, al detalle y solo los trozos que se ven.
 * `desde`: dónde empieza en la canción; `ini`–`fin`: lo que se ve (segundos de la canción). Un clip
 * enseña solo su ventana del sonido: desde `lectura` (segundos del sonido) y `largo` segundos.
 */
function Onda({
  ondas,
  pxs,
  desde,
  ini,
  fin,
  lectura = 0,
  largo,
  k = 1,
}: {
  ondas: Ondas;
  pxs: number;
  desde: number;
  ini: number;
  fin: number;
  lectura?: number;
  largo?: number;
  /** Cuánto más alta se ve (la altura de la onda y la ganancia del trozo): solo el dibujo */
  k?: number;
}) {
  // (más alta: se mira solo la parte del medio; lo que se sale, no se ve)
  const kk = Math.max(0.05, Math.min(16, k));
  const y0 = (1 - 1 / kk).toFixed(4);
  const alto = (2 / kk).toFixed(4);
  if (pxs < PX_DETALLE) {
    const o = ondas.gruesa;
    const dura = o.length / ONDA_POR_SEGUNDO;
    const entera = lectura <= 0.001 && (largo === undefined || Math.abs(largo - dura) < 0.06);
    return (
      <svg
        className="vp-onda"
        style={entera ? undefined : { left: -lectura * pxs, right: "auto", width: dura * pxs }}
        viewBox={`0 ${y0} ${Math.max(1, o.length)} ${alto}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d={caminoGuardado(o, -1)} />
      </svg>
    );
  }
  const o = ondas.fina;
  const seg = TROZO / ONDA_DETALLE_POR_SEGUNDO;
  const k0 = Math.max(0, Math.floor((Math.max(0, ini - desde) + lectura) / seg));
  const k1 = Math.min(Math.ceil(o.length / TROZO) - 1, Math.floor((Math.min(fin - desde, largo ?? Infinity) + lectura) / seg));
  const trozos: number[] = [];
  for (let k = k0; k <= k1; k++) trozos.push(k);
  return (
    <>
      {trozos.map((k) => {
        const puntos = Math.min(TROZO, o.length - k * TROZO);
        return (
          <svg
            key={k}
            className="vp-onda"
            style={{ left: (k * seg - lectura) * pxs, width: (puntos / ONDA_DETALLE_POR_SEGUNDO) * pxs }}
            viewBox={`0 ${y0} ${puntos} ${alto}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d={caminoGuardado(o, k)} />
          </svg>
        );
      })}
    </>
  );
}

/** Cada cuántos segundos una marca en la regla, para que no se pisen */
function pasoDeRegla(pxs: number) {
  for (const p of [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60]) if (p * pxs >= 56) return p;
  return 120;
}

/** Lo que pone una marca de la regla: con décimas o centésimas si las marcas van tan juntas */
function textoRegla(s: number, paso: number) {
  if (paso >= 1) return formatoTiempo(s);
  const cifras = paso < 0.1 ? 2 : 1;
  const m = Math.floor(s / 60 + 1e-9);
  return `${m}:${Math.max(0, s - m * 60)
    .toFixed(cifras)
    .padStart(3 + cifras, "0")
    .replace(".", ",")}`;
}

/** «1:05,3»: con décimas, para ver lo que se mueve una toma */
function tiempoFino(s: number) {
  const d = Math.floor(Math.max(0, s) * 10) / 10;
  return `${Math.floor(d / 60)}:${String(Math.floor(d % 60)).padStart(2, "0")},${Math.round((d % 1) * 10) % 10}`;
}
/** La hora de ahora (para las copias que se hacen al soltar: nunca al pintar) */
const horaDeAhora = () => Date.now();
/** Al milisegundo: «1:05,250» */
function tiempoMs(s: number) {
  const ms = Math.round(Math.max(0, s) * 1000);
  return `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
}

/** Lo fuerte que afina: de «Natural» a «Robot» */
function textoFuerza(f: number) {
  const p = `${Math.round(f * 100)} %`;
  return f < 0.25 ? `Natural · ${p}` : f < 0.6 ? `Media · ${p}` : f < 0.9 ? `Fuerte · ${p}` : `Robot · ${p}`;
}

/** «+120 ms», «−1,3 s» */
function textoMovida(ms: number) {
  const signo = ms > 0 ? "+" : "−";
  const a = Math.abs(ms);
  return a < 1000 ? `${signo}${a} ms` : `${signo}${(a / 1000).toLocaleString("es", { maximumFractionDigits: 1 })} s`;
}

/** Dónde se grabó (antes de moverla) */
const origenDe = (t: TomaCancion) => t.desde - Math.round(((t.movida ?? 0) / 1000) * FRECUENCIA);

/** Lo que se arrastra: una toma o una carpeta entera (todas juntas, sin descolocarse entre ellas) */
interface Arrastre {
  id: string;
  carpeta: string | null;
  ids: string[];
  desde0: number[];
  /** El grupo de la toma (para «Lo mejor») */
  grupo: string;
  /** mover: se lleva a otro sitio; barrer: se elige ese trozo («Lo mejor»); fijo: solo se toca; asa: se recorta un borde; trozo: se mueve el trozo elegido */
  modo: Modo;
  /** El trozo que se arrastra (fotogramas desde el principio de la toma) */
  trozo?: { ini: number; fin: number };
  /** Con el asa: qué borde y cuánto dura la toma */
  lado?: "izq" | "der";
  frames?: number;
  x0: number;
  y0: number;
  /** Dónde estaba el principio de la canción en la pantalla al empezar, y lo desplazada que estaba la vista */
  lienzoX: number;
  scroll0: number;
  movido: boolean;
  /** Qué hace si no se arrastra: abrir la carpeta, que suene esa toma, ver sus mandos o elegir el clip */
  toque: Toque;
  /** grupo: lo elegido se mueve junto (o, con Alt al empezar, se copia); `clave`, lo que agarras */
  clave?: string;
  claves?: string[];
  copia?: boolean;
  /** La fila en que empezó (para llevarlo a otra) y el principio de lo que agarras (para el imán) */
  filaEl?: HTMLElement | null;
  ancla?: number;
  minimo?: number;
  /** Con el asa de un clip de pista: ese clip */
  clip?: ClipPista;
  /** El final de lo que agarras (también se pega a lo que haya cerca) y, con el imán relativo, lo que estaba fuera de la cuadrícula */
  anclaFin?: number;
  desfase?: number;
  /** Un fundido: de entrada (fe), de salida (fs) o cruzado entre dos (cruce: `otra`, el de al lado; `junta`, dónde se tocan) */
  fundido?: { lado: "fe" | "fs" | "cruce"; clave: string; otra?: string; junta?: number };
  /** Bucle o estirar: lo que agarras (p: o t:), dónde empieza y lo que dura al empezar */
  alargar?: { clave: string; inicio: number; largo: number };
}
type Toque = "carpeta" | "dentro" | "suelta" | "clip";
type Modo = "mover" | "barrer" | "fijo" | "asa" | "trozo" | "cortar" | "grupo" | "fundido" | "bucle" | "estirar";

// ---- Lo que se guarda en el aparato del editor: cómo se suelta, el imán y las zonas del Puntero ----
const CLAVE_PREF = "galileo:vista:editor";
interface PrefEditor {
  /** Qué pasa al soltar encima de otro trozo (lib/pistas/modos) */
  modo: ModoArrastre;
  /** El imán encendido (tecla G) y a qué se pega */
  imanActivo: boolean;
  division: Rejilla;
  rejilla: boolean;
  cabezal: boolean;
  marcas: boolean;
  bordes: boolean;
  /** A la cuadrícula conservando lo que estaba fuera de ella al empezar */
  relativo: boolean;
  /** Con el Puntero: asas de fundido en las esquinas de arriba, y rango en la mitad de abajo */
  zonaFundido: boolean;
  zonaRango: boolean;
  /** Al estirar: conservando el tono (si no, cambia la velocidad y el tono, como una cinta) */
  tono: boolean;
}
const PREF_INICIAL: PrefEditor = {
  modo: "solapar",
  imanActivo: true,
  division: 2,
  rejilla: true,
  cabezal: true,
  marcas: true,
  bordes: true,
  relativo: false,
  zonaFundido: true,
  zonaRango: false,
  tono: true,
};
function leerPrefEditor(): PrefEditor {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE_PREF) ?? "null") as Partial<PrefEditor> | null;
    if (!x || typeof x !== "object") return PREF_INICIAL;
    const r = { ...PREF_INICIAL, ...x };
    if (!MODOS_ARRASTRE.some((m) => m.id === r.modo)) r.modo = "solapar";
    if (![1, 2, 3, 4].includes(r.division)) r.division = 2;
    return r;
  } catch {
    return PREF_INICIAL;
  }
}
function guardarPrefEditor(p: PrefEditor): PrefEditor {
  try {
    localStorage.setItem(CLAVE_PREF, JSON.stringify(p));
  } catch {
    /* sin sitio: vale para esta vez */
  }
  return p;
}
/** A cuántos píxeles atrae el imán lo que haya cerca (igual con cualquier zoom) */
const TOLERANCIA_IMAN = 8;
/** Sin pulso, la cuadrícula es de tiempo (segundos) */
const PASOS_TIEMPO: Record<Rejilla, number> = { 1: 1, 2: 0.5, 3: 0.25, 4: 0.1 };
const NOMBRES_TIEMPO: Record<Rejilla, string> = { 1: "1 s", 2: "½ s", 3: "¼ s", 4: "0,1 s" };
/** Un fundido dibujado: lo que tapa (por encima de su curva) y la curva, en un cuadro de 100 × 100 */
function caminoFundido(c: Curva | undefined, entrada: boolean): { tapa: string; linea: string } {
  const puntos: string[] = [];
  for (let k = 0; k <= 16; k++) {
    const x = k / 16;
    const y = 100 * (1 - curva(c, entrada ? x : 1 - x));
    puntos.push(`${(x * 100).toFixed(2)},${y.toFixed(2)}`);
  }
  return { tapa: `M0,0 L${puntos.join(" L")} L100,0 Z`, linea: `M${puntos.join(" L")}` };
}

/** Lo que admite fundidos: un clip de una pista o una toma suelta (sin carpeta ni «Lo mejor»), con su fila */
interface Fundible {
  clave: string;
  fila: string;
  inicio: number;
  largo: number;
  f: Fundidos;
  clip: ClipPista | null;
  toma: TomaCancion | null;
}

/** Lo que se elige y se mueve de una vez: un clip de pista, una toma suelta o una carpeta de tomas */
interface Unidad {
  clave: string;
  /** Las tomas que se mueven con ella (una toma de una carpeta abierta mueve la carpeta entera) */
  ts: TomaCancion[];
  /** Las que se quitan al borrarla, y la que se copia con Alt */
  quita: TomaCancion[];
  copia: TomaCancion | null;
  clip: ClipPista | null;
  nombre: string;
  ini: number;
  fin: number;
}
/** El arrastre en grupo que se ve: cuánto se mueve (fotogramas, ya con el imán) y a qué fila */
interface Grupo {
  clave: string;
  claves: string[];
  d: number;
  /** Filas (o voces) que baja; y cuántos píxeles */
  filas: number;
  dy: number;
  copia: boolean;
  prohibido: string | null;
  /** Empujado con las flechas: siempre se suelta tal cual (sin cerrar huecos) */
  empuje?: boolean;
}
/** Las herramientas, como en un estudio: mover (la mano), cortar (la tijera) y elegir lo mejor de cada toma */
type Herramienta = "mover" | "cortar" | "rango" | "fundido" | "bucle" | "estirar" | "mejor";
/** Las herramientas de la barra, con su orden (para su tecla) */
const HERRAMIENTAS: { h: Herramienta; orden: IdOrden | null; icono: string; nombre: string; ayuda: string }[] = [
  { h: "mover", orden: "herrMover", icono: "✋", nombre: "Mover", ayuda: "Arrastra tomas, carpetas y trozos cortados" },
  { h: "cortar", orden: "herrCortar", icono: "✂", nombre: "Cortar", ayuda: "Toca donde quieras cortar (con Alt, en trozos iguales)" },
  { h: "rango", orden: "herrRango", icono: "⇹", nombre: "Rango", ayuda: "Arrastra para marcar un trozo de tiempo en una o varias filas (o Ctrl + arrastrar con cualquier herramienta)" },
  { h: "fundido", orden: "herrFundido", icono: "◢", nombre: "Fundido", ayuda: "Arrastra desde un borde: fundido de entrada o de salida; junto al de al lado, fundido cruzado. Alt + clic lo quita" },
  { h: "bucle", orden: "herrBucle", icono: "↻", nombre: "Bucle", ayuda: "Arrastra un trozo de pista hacia la derecha para que se repita (hacia la izquierda, quitas vueltas)" },
  { h: "estirar", orden: "herrEstirar", icono: "⇔", nombre: "Estirar", ayuda: "Arrastra un trozo de pista o una toma suelta para que dure más o menos: el sonido se estira de verdad" },
  { h: "mejor", orden: null, icono: "★", nombre: "Lo mejor", ayuda: "En una carpeta abierta, pasa el dedo por los trozos buenos de cada toma" },
];
const enDb = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1).replace(".", ",")} dB`;
/** La ayuda del ratón: gesto y lo que hace (con la mano ✋) */
const AYUDA_RATON: [string, string][] = [
  ["Clic en un trozo o una toma", "Elegirlo. Con Mayús, añadirlo o quitarlo de lo elegido."],
  ["Arrastrar la mitad de arriba", "Moverlo, también a otra fila. Con Alt al empezar, sale una copia."],
  ["Arrastrar la mitad de abajo", "Marcar un rango de tiempo (en ⚙ se quita: entonces también mueve)."],
  ["Arrastrar en un sitio vacío", "Un rectángulo para elegir varios."],
  ["Esquinas de abajo", "Recortar o recuperar el principio o el final. Alt en la de la derecha: estirar."],
  ["Esquinas de arriba", "Fundido de entrada o de salida. Alt en la de la derecha: bucle."],
  ["Doble clic en una toma", "El editor de notas."],
  ["Botón derecho", "Un menú con lo que se puede hacer ahí."],
  ["Clic en la regla", "Poner ahí la línea. En su franja fina de arriba, arrastrar marca el ciclo."],
  ["Ctrl + arrastrar", "Un rango, con cualquier herramienta."],
  ["Mayús mientras arrastras", "Sin imán, libre."],
  ["Esc mientras arrastras", "Cancelar: todo queda como estaba."],
  ["Rueda", "Subir y bajar. Con Mayús, a los lados. Con Ctrl o Alt, acercar o alejar donde está el ratón."],
  ["Con los dedos", "Dos dedos: acercar o alejar. Tocar y mantener: como el botón derecho (en Android)."],
];
/** Lo que se cuenta abajo al coger una herramienta */
function notaHerramienta(h: Herramienta, tono: boolean): string {
  switch (h) {
    case "mover":
      return "✋ Mover: arrastra una toma o una carpeta; en una toma cortada, arrastra un trozo y su principio se pega al imán.";
    case "cortar":
      return "✂ Cortar: toca justo donde quieras cortar (si lo tocado está elegido, se cortan todos los elegidos). Con Alt, en trozos iguales.";
    case "rango":
      return "⇹ Rango: arrastra sobre una o varias filas para marcar un trozo de tiempo. Luego: Supr lo borra, Mayús + Supr cierra el hueco, arrastra su franja para moverlo (con Alt, copiarlo).";
    case "fundido":
      return "◢ Fundido: en la mitad izquierda de un trozo, arrastra para el fundido de entrada; en la derecha, el de salida. Junto al trozo de al lado, un fundido cruzado. Alt + clic lo quita.";
    case "bucle":
      return "↻ Bucle: arrastra un trozo de pista hacia la derecha y lo que se ve se repite, vuelta tras vuelta (la última puede quedar a medias). Hacia la izquierda quitas vueltas.";
    case "estirar":
      return `⇔ Estirar: arrastra un trozo de pista o una toma suelta para que dure más o menos (de la mitad al doble). El sonido se estira de verdad, ${tono ? "conservando el tono" : "cambiando la velocidad y el tono, como una cinta"} (se cambia en ⚙).`;
    default:
      return "★ Lo mejor: abre una carpeta y pasa el dedo por los trozos buenos de cada toma; toca uno iluminado para quitarlo.";
  }
}
/** Un bloque: `ts`, lo que se mueve con él (la carpeta entera o él solo) */
interface ComoBloque {
  ts: TomaCancion[];
  carpeta: string | null;
  toque: Toque;
  modo: Modo;
  clase?: string;
  rotulo: string;
  cuenta?: number;
  etiqueta: string;
  abierta?: boolean;
}

/** Lo que es cada fila de tomas */
interface FilaTomas {
  clave: string;
  nombre: ReactNode;
  /** La toma del bloque y cómo se pinta (se pinta en la lista: ver `bloque`) */
  toma: TomaCancion;
  como: ComoBloque;
  /** Una toma dentro de una carpeta abierta */
  dentro?: boolean;
  aparte?: boolean;
  /** Lo que se ha cogido de ella para «Lo mejor» (se ilumina) */
  cogido?: Trozo[];
}

/** El candado de una fila (cerrado o abierto) */
function IconoCandado({ cerrado }: { cerrado: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
      <path d={cerrado ? "M5 7V5a3 3 0 0 1 6 0v2" : "M5 7V5a3 3 0 0 1 5.6-1.5"} fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/** Un cambio de la vista, de una vez y en un solo paso: clips, tomas y automatización */
type Cambio = { tomas?: TomaCancion[]; clips?: ClipPista[]; auto?: Automatizacion; volumenes?: boolean };

export default function VistaPistas({
  nombre,
  duracion,
  clips,
  ondasFuentes,
  framesPistas,
  framesUnidas,
  juntos,
  onJuntos,
  ciclo,
  onCiclo,
  onTocarTramo,
  onCambiar: onCambiarFuera,
  posicion,
  tocando,
  onAlternar,
  onIr,
  pistas,
  tomas,
  partes,
  letra,
  onLetra,
  ondaToma,
  audiosNuevos = 0,
  onSitio: onSitioFuera,
  onSilencioToma: onSilencioTomaFuera,
  onElegir: onElegirFuera,
  onTrozo: onTrozoFuera,
  onQuitarTrozo: onQuitarTrozoFuera,
  onIgualar: onIgualarFuera,
  inicio,
  marcaVale,
  onMarca,
  onEditar: onEditarFuera,
  onTonalidad,
  onPartitura,
  onGuardarPartitura,
  onSonido,
  cuerdasPartitura,
  partituraAlEquipo,
  onAfinar: onAfinarFuera,
  onNotas,
  onAfinarNotas: onAfinarNotasFuera,
  onPiano,
  onCambiarPiano: onCambiarPianoFuera,
  onTeclas,
  onCorregirNotas: onCorregirNotasFuera,
  pulso,
  buscandoPulso,
  onBuscarPulso,
  onDoble,
  onMitad,
  onQuitarAlRitmo,
  onBorrar: onBorrarFuera,
  onImportar,
  deshacer,
  rehacer,
  onUnir: onUnirFuera,
  onEstirar: onEstirarFuera,
  onExportar,
  onNombreToma,
  onDeshacer,
  onRehacer,
  voces,
  vozRec,
  onVozRec,
  vozMia,
  onNuevaPista,
  nombreNuevaPista,
  onVoz,
  onBorrarVoz,
  onBorrarPista,
  quitadas,
  onRecuperarPista,
  canalesVoces,
  mezcla,
  onCerrar,
  onGrabar,
  auto,
  bloqueadas: bloqueadasFuera,
  onBloquear,
  terminado = false,
  comentarios,
  avisoEquipo = null,
}: Props) {
  // (por encima de todo lo de la Mesa: se puede abrir encima de ella)
  usePasoAtras(true, 7, onCerrar);
  // Con el dedo, las ayudas sin teclas ni ratón (ver paraDedo)
  const tactil = useTactil();
  const dedo = (texto: string) => (tactil ? paraDedo(texto) : texto);
  /** El ajuste abierto en la barra de botones del dedo (de lo elegido entonces: al elegir otra cosa, se cierra) */
  const [panelDedo, setPanelDedo] = useState<{ con: string; id: string | null } | null>(null);

  // ---- El candado: en una fila con candado no cambia nada (ni sus trozos, ni sus tomas, ni su automatización) ----
  // (con el equipo terminado, todas: las pistas, las voces y lo que tenga automatización)
  const bloqueadas = terminado
    ? [...PISTAS.map((_, i) => `p:${i}`), ...Array.from({ length: Math.max(4, voces.length) }, (_, i) => `v:${i}`), ...Object.keys(auto)]
    : bloqueadasFuera;
  const nombreFila = (k: string) => {
    const n = Number(k.slice(2));
    if (k[0] === "v") return voces[n]?.nombre.trim() || `Voz ${n + 1}`;
    return pistas.find((p) => PISTAS.findIndex((x) => x.id === p.id) === n)?.nombre ?? `Pista ${n + 1}`;
  };
  const avisoCandado = (k: string) =>
    terminado ? "Este equipo está terminado: ya no se puede cambiar nada." : `«${nombreFila(k)}» tiene el candado puesto: ahí no se cambia nada. Quítalo en su cabecera y vuelve a probar.`;
  const filaDeToma = (id: string) => {
    const t = tomas.find((x) => x.id === id);
    return t ? `v:${vozDe(t)}` : null;
  };
  const filaDeGrupo = (g: string) => {
    const t = tomas.find((x) => grupoDeToma(x) === g);
    return t ? `v:${vozDe(t)}` : null;
  };
  const filaDeClave = (clave: string): string | null => {
    if (clave.startsWith("p:")) {
      const c = clips.find((x) => x.id === clave.slice(2));
      return c ? `p:${c.pista}` : null;
    }
    if (clave.startsWith("t:")) return filaDeToma(clave.slice(2));
    if (clave.startsWith("c:")) return filaDeGrupo(clave.slice(2));
    return null;
  };
  const conCandado = (fila: string | null) => !!fila && bloqueadas.includes(fila);
  /** El aviso si `fila` tiene candado (si no, null) */
  const bloqueo = (fila: string | null) => (fila && bloqueadas.includes(fila) ? avisoCandado(fila) : null);
  /** Si un cambio toca alguna fila con candado: su aviso */
  const tocaCandado = (c: Cambio): string | null => {
    if (!bloqueadas.length) return null;
    const tocadas = new Set<string>();
    const igual = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
    if (c.clips) {
      const antes = new Map(clips.map((x) => [x.id, x]));
      const ids = new Set<string>();
      for (const d of c.clips) {
        ids.add(d.id);
        const a = antes.get(d.id);
        if (!a) tocadas.add(`p:${d.pista}`);
        else if (!igual(a, d)) {
          tocadas.add(`p:${a.pista}`);
          tocadas.add(`p:${d.pista}`);
        }
      }
      for (const a of clips) if (!ids.has(a.id)) tocadas.add(`p:${a.pista}`);
    }
    if (c.tomas) {
      const antes = new Map(tomas.map((x) => [x.id, x]));
      const ids = new Set<string>();
      for (const d of c.tomas) {
        ids.add(d.id);
        const a = antes.get(d.id);
        if (!a) tocadas.add(`v:${vozDe(d)}`);
        else if (!igual(a, d)) {
          tocadas.add(`v:${vozDe(a)}`);
          tocadas.add(`v:${vozDe(d)}`);
        }
      }
      for (const a of tomas) if (!ids.has(a.id)) tocadas.add(`v:${vozDe(a)}`);
    }
    if (c.auto) for (const k of new Set([...Object.keys(auto), ...Object.keys(c.auto)])) if (!igual(auto[k] ?? [], c.auto[k] ?? [])) tocadas.add(k);
    const k = [...tocadas].find((f) => bloqueadas.includes(f));
    return k ? avisoCandado(k) : null;
  };
  const onCambiar = (c: Cambio) => {
    const m = tocaCandado(c);
    return m ? Promise.resolve(m) : onCambiarFuera(c);
  };
  const conAviso = (m: string | null, hacer: () => Promise<string | null>) => (m ? Promise.resolve(m) : hacer());
  const onSitio: Props["onSitio"] = (cs) => {
    const m = cs.map((c) => bloqueo(filaDeToma(c.id))).find((x) => !!x);
    if (m) return setAviso(m);
    onSitioFuera(cs);
  };
  const onSilencioToma: Props["onSilencioToma"] = (id) => {
    const m = bloqueo(filaDeToma(id));
    if (m) return setAviso(m);
    onSilencioTomaFuera(id);
  };
  const onElegir: Props["onElegir"] = (id) => conAviso(bloqueo(filaDeToma(id)), () => onElegirFuera(id));
  const onTrozo: Props["onTrozo"] = (g, z) => conAviso(bloqueo(filaDeGrupo(g)), () => onTrozoFuera(g, z));
  const onQuitarTrozo: Props["onQuitarTrozo"] = (g, z) => conAviso(bloqueo(filaDeGrupo(g)), () => onQuitarTrozoFuera(g, z));
  const onIgualar: Props["onIgualar"] = (g, si) => conAviso(bloqueo(filaDeGrupo(g)), () => onIgualarFuera(g, si));
  const onEditar: Props["onEditar"] = (id, e) => conAviso(bloqueo(filaDeToma(id)), () => onEditarFuera(id, e));
  const onAfinar: Props["onAfinar"] = (id, ...r) => conAviso(bloqueo(filaDeToma(id)), () => onAfinarFuera(id, ...r));
  const onAfinarNotas: Props["onAfinarNotas"] = (id, ...r) => conAviso(bloqueo(filaDeToma(id)), () => onAfinarNotasFuera(id, ...r));
  const onCambiarPiano: Props["onCambiarPiano"] = (id, ...r) => conAviso(bloqueo(filaDeToma(id)), () => onCambiarPianoFuera(id, ...r));
  const onCorregirNotas: Props["onCorregirNotas"] = (id, ...r) => conAviso(bloqueo(filaDeToma(id)), () => onCorregirNotasFuera(id, ...r));
  const onBorrar: Props["onBorrar"] = (id) => conAviso(bloqueo(filaDeToma(id)), () => onBorrarFuera(id));
  const onEstirar: Props["onEstirar"] = (clave, ...r) => conAviso(bloqueo(filaDeClave(clave)), () => onEstirarFuera(clave, ...r));
  const onUnir: Props["onUnir"] = (c) =>
    conAviso([...(c.clips ?? []).map((id) => filaDeClave(`p:${id}`)), ...(c.tomas ?? []).map(filaDeToma)].map(bloqueo).find((x) => !!x) ?? null, () => onUnirFuera(c));
  const carriles = useRef<HTMLDivElement>(null);
  const linea = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  /** Cuánto se acerca: veces la canción entera en la pantalla (de 1 hasta 1 píxel por milisegundo) */
  const [escala, setEscala] = useState(1);
  /** Cuánto más alta se ve la onda (×1, ×2, ×4): solo el dibujo, lo que suena no cambia */
  const [altoOnda, setAltoOnda] = useState(1);
  const base = ancho > 0 ? ancho / Math.max(1, duracion) : 0;
  const maxEscala = base > 0 ? Math.max(1, PX_MAX / base) : 1;
  const ahora = Math.min(escala, maxEscala);
  const pxs = base * ahora;
  const lienzo = Math.ceil(duracion * pxs);
  // Lo que se ve de las pistas, a cuartos de pantalla (para no volver a pintar a cada píxel que se
  // desplaza): la regla y las ondas al detalle se pintan solo ahí y una pantalla a cada lado
  const [desplazado, setDesplazado] = useState(0);
  const verIni = pxs > 0 ? (desplazado - ancho) / pxs : 0;
  const verFin = pxs > 0 ? (desplazado + 2 * ancho) / pxs : duracion;

  // Lo que se ve de las pistas (para que la canción entera quepa con el zoom más lejano)
  useEffect(() => {
    const el = carriles.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAncho(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Las pistas llenan el alto que sobra: con el iPad de pie quedaba media pantalla vacía debajo (22-dic-2026).
  // Cada fila de audio crece por igual hasta FILA_MAX; con muchas filas se quedan en su alto de siempre.
  // Se mide sobre lo que hay pintado (el alto de una fila de verdad), así medir después de crecer da lo mismo.
  const cuerpo = useRef<HTMLDivElement>(null);
  const [filaAuto, setFilaAuto] = useState<number | null>(null);
  useEffect(() => {
    const el = cuerpo.current;
    const lienzo = carriles.current;
    if (!el || !lienzo) return;
    const medir = () => {
      // (el alto de siempre de una fila: --vp-fila-base, en pistas.css; con el dedo, más alta)
      const estilo = getComputedStyle(el);
      const base = parseFloat(estilo.getPropertyValue("--vp-fila-base")) || 56;
      // (con el dedo, la voz vacía crece como las demás: sin contarla, el alto iba y venía un píxel sin parar)
      const conVoz = estilo.getPropertyValue("--vp-voz-crece").trim() === "1";
      const filas = [...lienzo.querySelectorAll<HTMLElement>(conVoz ? ".vp-carril[data-fila], .vp-carril-voz" : ".vp-carril[data-fila]")];
      if (!filas.length || !el.clientHeight) return;
      const ahora = filas[0].offsetHeight;
      const iguales = filas.filter((f) => Math.abs(f.offsetHeight - ahora) < 1).length;
      // (sin las barras de desplazamiento y dejándoles sitio: si no, al crecer salía una, la medida
      // cambiaba y las filas se ponían a crecer y encoger sin parar)
      const natural = lienzo.clientHeight - iguales * (ahora - base);
      const libre = el.clientHeight - natural - 18;
      const nueva = Math.min(FILA_MAX, Math.max(base, Math.floor(base + libre / iguales)));
      setFilaAuto((antes) => {
        const valor = nueva > base ? nueva : null;
        return antes === valor ? antes : valor;
      });
    };
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    ro.observe(lienzo);
    return () => ro.disconnect();
  }, []);

  // La línea que avanza: fuera de React (la posición cambia muchas veces por segundo). Sonando, la
  // vista la sigue si se sale por la derecha (salvo mientras arrastras una toma).
  const arrastre = useRef<Arrastre | null>(null);
  useEffect(() => {
    const pintar = () => {
      const x = posicion.leer() * pxs;
      if (linea.current) linea.current.style.transform = `translateX(${x}px)`;
      const el = carriles.current;
      if (tocando && el && !arrastre.current && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 16)) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.15);
    };
    pintar();
    return posicion.suscribir(pintar);
  }, [posicion, pxs, tocando]);

  // Al acercar o alejar se queda quieto lo que hay bajo los dedos o el ratón (`ancla`: ese segundo, a
  // esos píxeles del borde); al abrir una carpeta, la carpeta (`irA`); si no, lo que había a la izquierda
  const pxsVisto = useRef(pxs);
  const ancla = useRef<{ s: number; x: number } | null>(null);
  const irA = useRef<number | null>(null);
  useLayoutEffect(() => {
    const antes = pxsVisto.current;
    pxsVisto.current = pxs;
    const a = ancla.current;
    const ir = irA.current;
    ancla.current = null;
    irA.current = null;
    const el = carriles.current;
    if (!el || antes === pxs || antes <= 0 || pxs <= 0) return;
    el.scrollLeft = Math.max(0, a ? a.s * pxs - a.x : ir !== null ? ir * pxs - el.clientWidth * 0.1 : (el.scrollLeft / antes) * pxs);
  }, [pxs]);
  /** Acercar o alejar con los botones: queda quieta la línea si se ve; si no, el centro */
  const zoomBoton = (veces: number) => {
    const el = carriles.current;
    if (!el || pxs <= 0) return;
    const e = Math.max(1, Math.min(maxEscala, ahora * veces));
    if (e === ahora) return;
    const lx = posicion.leer() * pxs - el.scrollLeft;
    const x = lx >= 0 && lx <= el.clientWidth ? lx : el.clientWidth / 2;
    ancla.current = { s: (el.scrollLeft + x) / pxs, x };
    setEscala(e);
  };
  /** Que se vea bien un trozo (de `ini` a `fin` segundos): se acerca si hace falta (nunca se aleja) */
  const verTrozo = (ini: number, fin: number) => {
    const el = carriles.current;
    if (!el || base <= 0) return;
    const falta = Math.min(maxEscala, 32, (ancho * 0.6) / Math.max(0.05, (fin - ini) * base));
    if (falta <= ahora * 1.05) el.scrollLeft = Math.max(0, ini * pxs - el.clientWidth * 0.1);
    else {
      irA.current = ini;
      setEscala(falta);
    }
  };

  // Las ondas de las tomas: se leen una vez cada una
  const [ondas, setOndas] = useState<Record<string, Ondas>>({});
  const pedidas = useRef(new Set<string>());
  // (las que no estaban en el aparato se vuelven a pedir cuando llega algún sonido)
  const fallidas = useRef(new Set<string>());
  const audiosVistos = useRef(audiosNuevos);
  useEffect(() => {
    if (audiosVistos.current !== audiosNuevos) {
      audiosVistos.current = audiosNuevos;
      for (const k of fallidas.current) pedidas.current.delete(k);
      fallidas.current.clear();
    }
    for (const t of tomas) {
      const clave = claveOnda(t);
      if (pedidas.current.has(clave)) continue;
      pedidas.current.add(clave);
      void ondaToma(t).then((o) => {
        if (o) setOndas((ya) => ({ ...ya, [clave]: o }));
        else fallidas.current.add(clave);
      });
    }
  }, [tomas, ondaToma, audiosNuevos]);

  // Las tomas por carpetas (las de una misma parte), por dónde empiezan; dentro, por orden de grabación
  const grupos: TomaCancion[][] = [];
  {
    const porGrupo = new Map<string, TomaCancion[]>();
    for (const t of tomas) {
      const ya = porGrupo.get(grupoDeToma(t));
      if (ya) ya.push(t);
      else {
        const nuevo = [t];
        porGrupo.set(grupoDeToma(t), nuevo);
        grupos.push(nuevo);
      }
    }
    for (const g of grupos) g.sort((a, b) => a.creada - b.creada);
    // (por voces: primero las de la Voz 1; en cada voz, por dónde empiezan)
    grupos.sort((a, b) => vozDe(a[0]) - vozDe(b[0]) || Math.min(...a.map((t) => t.desde)) - Math.min(...b.map((t) => t.desde)));
  }
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set());
  const abrirCarpeta = (g: string, abrir?: boolean) =>
    setAbiertos((ya) => {
      const otro = new Set(ya);
      if (abrir ?? !otro.has(g)) otro.add(g);
      else otro.delete(g);
      return otro;
    });

  /** La toma de la que se ven los mandos abajo; `carpeta`: si se eligió la carpeta entera */
  const [elegida, setElegida] = useState<{ id: string; carpeta: string | null } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [movida, setMovida] = useState<{ ids: string[]; dx: number; minimo: number } | null>(null);
  /** El trozo que vas eligiendo con el dedo (fotogramas de la canción) */
  const [barrido, setBarrido] = useState<{ toma: string; de: number; a: number } | null>(null);
  const [componiendo, setComponiendo] = useState(false);
  /** El trozo elegido de una toma (entre sus cortes) y el recorte que vas haciendo con un asa */
  const [pieza, setPieza] = useState<{ id: string; ini: number; fin: number } | null>(null);
  /** El borde que vas sacando o metiendo con un asa (fotogramas; de una toma o de un clip de pista) */
  const [recorte, setRecorte] = useState<{ id: string; lado: "izq" | "der"; d: number } | null>(null);
  /** Mientras se arrastra el bucle o el estirado de algo: lo que duraría */
  const [alargue, setAlargue] = useState<{ clave: string; tipo: "bucle" | "estirar"; largo: number } | null>(null);
  /** Mientras se estira de verdad (puede tardar): por dónde va */
  const [estirando, setEstirando] = useState<{ clave: string; hecho: number } | null>(null);
  const [editando, setEditando] = useState(false);
  /** La toma de piano a la que se le está cambiando el piano (components/PianoDeToma) */
  const [pianoDe, setPianoDe] = useState<{ id: string; nombre: string } | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  /** Lo elegido con el Puntero (clips de pistas, tomas sueltas, carpetas): se mueve, se copia y se borra junto */
  const [sel, setSel] = useState<string[]>([]);
  /** Lo que se está arrastrando en grupo (también en una ref: el rAF que desplaza la vista la lee) */
  const [grupo, setGrupo] = useState<Grupo | null>(null);
  const grupoAhora = useRef<Grupo | null>(null);
  /** Tras arrastrar o tras el rectángulo, el clic que llega después no mueve la línea */
  const sinClic = useRef(false);
  /** El rectángulo para elegir varias cosas (con el ratón, desde un sitio vacío), en la pantalla */
  const [rect, setRect] = useState<{ x0: number; y0: number; x1: number; y1: number; sumar: boolean } | null>(null);
  /** El rango marcado (herramienta Rango, o Ctrl + arrastrar): un trozo de tiempo en unas filas */
  const [rango, setRango] = useState<Rango | null>(null);
  /** Moviendo el rango: cuánto (fotogramas) y si sale una copia */
  const [rangoVista, setRangoVista] = useState<{ d: number; copia: boolean } | null>(null);
  /** Marcando, moviendo o cambiando el rango (para desplazar la vista sola cerca de los bordes) */
  const [marcando, setMarcando] = useState(false);
  const gestoRango = useRef<{
    tipo: "nuevo" | "mover" | "izq" | "der";
    x0: number;
    y0: number;
    scroll0: number;
    t0: number;
    fila0: string;
    antes: Rango | null;
    copia: boolean;
    movido: boolean;
  } | null>(null);
  /** Lo copiado (Ctrl + C): clips y tomas, con su sitio relativo al principio de lo copiado */
  const portapapeles = useRef<{ clips: ClipPista[]; tomas: TomaCancion[]; filaRef: number; vozRef: number } | null>(null);
  const [hayCopiado, setHayCopiado] = useState(false);
  /** La última fila tocada: ahí se pega lo copiado */
  const filaActiva = useRef<string | null>(null);
  /** Al quitar un rango y cerrar el hueco: solo en sus filas, o en todas */
  const [ambito, setAmbito] = useState<"filas" | "todo">("filas");
  /** La línea de la tijera bajo el puntero (se mueve sin repintar la vista) */
  const guiaCorte = useRef<HTMLDivElement>(null);
  /** Alt pulsada: los bloques enseñan que se copian */
  const [conAlt, setConAlt] = useState(false);
  /** Dónde está el puntero mientras arrastras (para desplazar la vista sola cerca de los bordes) */
  const puntero = useRef<{ x: number; y: number; libre: boolean } | null>(null);
  // Con dos dedos, con Ctrl (o ⌘) + rueda y con el pellizco del trackpad: fuera de React (el navegador
  // no debe acercar la página entera)
  const vivo = useRef({ pxs, escala: ahora, maxEscala });
  useEffect(() => {
    vivo.current = { pxs, escala: ahora, maxEscala };
  }, [pxs, ahora, maxEscala]);
  useEffect(() => {
    const el = carriles.current;
    if (!el) return;
    const borde = () => el.getBoundingClientRect().left;
    /** A la escala `nueva`, con el segundo `s` (si no, el que haya ahí) a `x` píxeles del borde */
    const zoom = (nueva: number, x: number, s?: number) => {
      const v = vivo.current;
      if (v.pxs <= 0) return;
      const e = Math.max(1, Math.min(v.maxEscala, nueva));
      const segundo = s ?? ancla.current?.s ?? (el.scrollLeft + x) / v.pxs;
      if (Math.abs(e - v.escala) < 1e-4) {
        // (sin acercar: con dos dedos, se desplaza)
        if (s !== undefined) el.scrollLeft = Math.max(0, s * v.pxs - x);
        return;
      }
      ancla.current = { s: segundo, x };
      vivo.current = { ...v, escala: e, pxs: (v.pxs / v.escala) * e };
      setEscala(e);
    };
    const rueda = (e: WheelEvent) => {
      // (Ctrl o Alt + rueda, o el pellizco del trackpad, que llega con Ctrl: acerca o aleja donde está el ratón)
      if (!e.ctrlKey && !e.metaKey && !e.altKey) return;
      e.preventDefault();
      const d = Math.max(-60, Math.min(60, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
      zoom(vivo.current.escala * Math.exp(-d * 0.01), e.clientX - borde());
    };
    let pinza: { d0: number; e0: number; s: number } | null = null;
    const distancia = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const medio = (t: TouchList) => (t[0].clientX + t[1].clientX) / 2 - borde();
    const empieza = (e: TouchEvent) => {
      const v = vivo.current;
      if (e.touches.length !== 2 || v.pxs <= 0) return;
      // (lo que se estuviera arrastrando con el primer dedo se suelta sin hacer nada)
      arrastre.current = null;
      setMovida(null);
      setBarrido(null);
      setRecorte(null);
      pinza = { d0: Math.max(10, distancia(e.touches)), e0: v.escala, s: (el.scrollLeft + medio(e.touches)) / v.pxs };
    };
    const mueve = (e: TouchEvent) => {
      if (!pinza || e.touches.length !== 2) return;
      e.preventDefault();
      zoom((pinza.e0 * distancia(e.touches)) / pinza.d0, medio(e.touches), pinza.s);
    };
    const acaba = (e: TouchEvent) => {
      if (e.touches.length < 2) pinza = null;
    };
    // (Safari: el pellizco del trackpad llega como «gesture»; en el iPhone manda el de los dedos)
    let gesto: { e0: number; s: number; x: number } | null = null;
    const gestoEmpieza = (e: Event) => {
      e.preventDefault();
      const v = vivo.current;
      if (pinza || v.pxs <= 0) return;
      const x = (e as unknown as { clientX: number }).clientX - borde();
      gesto = { e0: v.escala, s: (el.scrollLeft + x) / v.pxs, x };
    };
    const gestoCambia = (e: Event) => {
      e.preventDefault();
      if (pinza || !gesto) return;
      zoom(gesto.e0 * (e as unknown as { scale: number }).scale, gesto.x, gesto.s);
    };
    const gestoAcaba = (e: Event) => {
      e.preventDefault();
      gesto = null;
    };
    el.addEventListener("wheel", rueda, { passive: false });
    el.addEventListener("touchstart", empieza, { passive: true });
    el.addEventListener("touchmove", mueve, { passive: false });
    el.addEventListener("touchend", acaba);
    el.addEventListener("touchcancel", acaba);
    el.addEventListener("gesturestart", gestoEmpieza, { passive: false });
    el.addEventListener("gesturechange", gestoCambia, { passive: false });
    el.addEventListener("gestureend", gestoAcaba, { passive: false });
    return () => {
      el.removeEventListener("wheel", rueda);
      el.removeEventListener("touchstart", empieza);
      el.removeEventListener("touchmove", mueve);
      el.removeEventListener("touchend", acaba);
      el.removeEventListener("touchcancel", acaba);
      el.removeEventListener("gesturestart", gestoEmpieza);
      el.removeEventListener("gesturechange", gestoCambia);
      el.removeEventListener("gestureend", gestoAcaba);
    };
  }, []);
  // La voz de la que se ven los mandos abajo (mientras no se elija una toma: `con` es la elegida de entonces)
  const [vozElegida, setVozElegida] = useState<{ v: number; con: typeof elegida } | null>(null);
  const vozSel = vozElegida && vozElegida.con === elegida && vozElegida.v < voces.length ? vozElegida.v : null;
  const elegirVoz = (v: number) => {
    setElegida(null);
    setAviso(null);
    setNota(null);
    setConfirmar(null);
    if (tactil) setSel([]);
    setPistaElegida(null);
    setVozElegida({ v, con: null });
  };
  // La pista de la canción de la que se ven los mandos abajo (al tocar su nombre; igual que la voz)
  const [pistaElegida, setPistaElegida] = useState<{ id: string; con: typeof elegida } | null>(null);
  const pistaSel = pistaElegida && pistaElegida.con === elegida ? (pistas.find((p) => p.id === pistaElegida.id) ?? null) : null;
  const elegirPista = (id: string) => {
    setElegida(null);
    setAviso(null);
    setNota(null);
    setConfirmar(null);
    if (tactil) setSel([]);
    setVozElegida(null);
    setPistaElegida({ id, con: null });
  };
  // ---- Importar audio: tus archivos (WAV, MP3…) como tomas ----
  const entradaAudio = useRef<HTMLInputElement>(null);
  const [importando, setImportando] = useState(false);
  /** Hay archivos arrastrándose encima de las pistas (se ilumina dónde soltarlos) */
  const [soltando, setSoltando] = useState(false);
  /** Tus archivos de audio a la canción: desde la línea, o donde los sueltas (en esa voz, si es una) */
  const importar = async (archivos: File[], donde: { voz?: number; desde: number }) => {
    if (!onImportar || !archivos.length || importando) return;
    setElegida(null);
    setVozElegida(null);
    setPistaElegida(null);
    setConfirmar(null);
    setAviso(null);
    setNota(archivos.length === 1 ? `Leyendo «${archivos[0].name}»…` : `Leyendo ${archivos.length} archivos…`);
    setImportando(true);
    const motivo = await onImportar(archivos, donde);
    setImportando(false);
    if (motivo) {
      setNota(null);
      setAviso(motivo);
    } else setNota(archivos.length === 1 ? `«${nombreDeArchivo(archivos[0].name)}» ya está en la canción. Ctrl + Z lo deshace.` : "Ya están en la canción, cada uno en su voz. Ctrl + Z lo deshace.");
  };
  // Un archivo que se suelta fuera de las pistas no debe abrirse en lugar de Galileo
  useEffect(() => {
    if (!onImportar) return;
    const quieto = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    window.addEventListener("dragover", quieto);
    window.addEventListener("drop", quieto);
    return () => {
      window.removeEventListener("dragover", quieto);
      window.removeEventListener("drop", quieto);
    };
  }, [onImportar]);
  /** La fila que pide «¿Seguro?» antes de borrarse ("p:<id>" o "v:<n>") */
  const [confirmar, setConfirmar] = useState<string | null>(null);
  /** Borrar una fila entera (una pista de la canción o una voz con sus tomas): un paso que ↶ deshace */
  const borrarFila = async (clave: string) => {
    const voz = clave.startsWith("v:") ? Number(clave.slice(2)) : -1;
    const nombre = voz >= 0 ? nombreVoz(voz) : (pistas.find((p) => `p:${p.id}` === clave)?.nombre ?? "");
    const sola = voz >= 0 && voces.length === 1;
    setAviso(null);
    setNota(null);
    setEditando(true);
    const motivo = voz >= 0 ? await onBorrarVoz(voz) : await onBorrarPista(clave.slice(2));
    setEditando(false);
    setConfirmar(null);
    if (motivo) return setAviso(motivo);
    setVozElegida(null);
    setPistaElegida(null);
    setSel([]);
    setNota(
      sola
        ? `«${nombre}» borrada. Si grabas en la Mesa o usas «＋ Instrumento», vuelve a salir; la flecha ↶ de arriba la recupera.`
        : `«${nombre}» borrada. Si te has equivocado, la flecha ↶ de arriba la recupera.`,
    );
  };
  const recuperarFila = async (id: string, nombre: string) => {
    setAviso(null);
    setNota(null);
    setEditando(true);
    const motivo = await onRecuperarPista(id);
    setEditando(false);
    if (motivo) return setAviso(motivo);
    setNota(`«${nombre}» vuelve a estar, entera, en su fila.`);
  };
  /** «¿Seguro?» antes de borrar una fila: qué se va y cómo recuperarlo */
  const preguntaBorrar = (clave: string) => {
    const voz = clave.startsWith("v:") ? Number(clave.slice(2)) : -1;
    const n = voz >= 0 ? tomas.filter((t) => vozDe(t) === voz && !t.trozos).length : 0;
    const nombre = voz >= 0 ? nombreVoz(voz) : (pistas.find((p) => `p:${p.id}` === clave)?.nombre ?? "");
    const candado = conCandado(voz >= 0 ? clave : `p:${PISTAS.findIndex((p) => `p:${p.id}` === clave)}`);
    return (
      <div className="vp-confirmar" role="alertdialog" aria-label={`Borrar ${nombre}`}>
        <p>
          {candado
            ? `«${nombre}» tiene el candado puesto: quítalo en su fila para poder borrarla.`
            : voz >= 0
              ? voces.length === 1
                ? `¿Borrar «${nombre}»${n ? ` y ${n === 1 ? "su toma" : `sus ${n} tomas`}` : ""}? Desaparece de la lista; si grabas en la Mesa o usas «＋ Instrumento», vuelve a salir.`
                : `¿Borrar «${nombre}»${n ? ` y ${n === 1 ? "su toma" : `sus ${n} tomas`}` : ""}? Las voces de debajo suben un puesto.`
              : `¿Borrar «${nombre}»? Deja de sonar y desaparece de la vista; su sonido sigue guardado para recuperarla.`}{" "}
          {candado ? "" : "La flecha ↶ lo deshace."}
        </p>
        <div className="vp-pie-botones">
          {!candado && (
            <button type="button" className="boton-principal vp-borrar-si" disabled={editando} onClick={() => void borrarFila(clave)}>
              {editando ? "Borrando…" : "Sí, borrar"}
            </button>
          )}
          <button type="button" className="boton-texto" disabled={editando} onClick={() => setConfirmar(null)}>
            Cancelar
          </button>
        </div>
      </div>
    );
  };
  const tomasDeVoz = (v: number) => tomas.filter((t) => vozDe(t) === v && !t.trozos).length;
  const nombreVoz = (v: number) => voces[v]?.nombre.trim() || `Voz ${v + 1}`;
  const tomaSel = elegida ? (tomas.find((t) => t.id === elegida.id) ?? null) : null;

  // ——— El inspector: la tira de canal de la pista elegida (al tocar su nombre) y la Salida ———
  const [inspector, setInspector] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1000px)").matches);
  const [selCanal, setSelCanal] = useState<SelCanal | null>(null);
  const [canales, setCanales] = useState<AjustesCanal[]>(() => leerAjustesPistas(PISTAS.length));
  const [general, setGeneral] = useState(() => leerAjustesMesa().general);
  // (los cambia también la Mesa, o alguien de la sesión del proyecto: se vuelven a leer)
  useEffect(() => {
    const f = () => {
      setCanales(leerAjustesPistas(PISTAS.length));
      setGeneral(leerAjustesMesa().general);
    };
    window.addEventListener(EVENTO_AJUSTES, f);
    return () => window.removeEventListener(EVENTO_AJUSTES, f);
  }, []);
  const selInsp: SelCanal | null =
    selCanal && (selCanal.k === "pista" ? pistas.some((p) => p.id === selCanal.id) : selCanal.v < voces.length)
      ? selCanal
      : tomaSel
        ? { k: "voz", v: vozDe(tomaSel) }
        : pistas[0]
          ? { k: "pista", id: pistas[0].id }
          : voces.length
            ? { k: "voz", v: 0 }
            : null;
  const esSel = (x: SelCanal) => !!selInsp && selInsp.k === x.k && (x.k === "pista" ? selInsp.k === "pista" && selInsp.id === x.id : selInsp.k === "voz" && selInsp.v === x.v);
  let canalInsp: CanalInspector | null = null;
  if (selInsp) {
    const ci = selInsp.k === "pista" ? PISTAS.findIndex((p) => p.id === selInsp.id) : (canalesVoces[selInsp.v] ?? -1);
    const v = selInsp.k === "voz" ? selInsp.v : -1;
    /** La pista de un músico de un equipo: su canal es suyo (no el de una pista libre de la canción) */
    const mu = v >= 0 ? mezcla.deMusico(v) : null;
    /** Una voz tuya: sus efectos son suyos, vaya por el canal de una pista libre o por uno propio */
    const vz = v >= 0 && !mu ? mezcla.deVoz(v) : null;
    /** El canal de la canción por el que va (sus mandos son los de la Mesa) */
    const cp = ci >= 0 && ci < PISTAS.length ? ci : -1;
    const nombreCanal = selInsp.k === "pista" ? (pistas.find((p) => p.id === selInsp.id)?.nombre ?? "") : nombreVoz(v);
    canalInsp = {
      nombre: nombreCanal,
      color: selInsp.k === "pista" ? COLOR_TIPO[tipoDePista(selInsp.id, nombreCanal)] : colorVoz(v),
      ajustes: mu ? mu.ajustes : (vz?.efectos ?? canales[cp] ?? null),
      onAjustes: (f) => {
        if (mu) return mu.onAjustes(f);
        if (vz) return vz.onEfectos(f);
        if (ci < 0 || !canales[ci]) return;
        const a = f(canales[ci]);
        setCanales((cs) => cs.map((x, j) => (j === ci ? a : x)));
        mezcla.onAjustes(ci, a);
      },
      volumen: mu ? mu.ajustes.volumen : cp >= 0 ? (mezcla.volumen[cp] ?? 1) ** 2 : (voces[v]?.volumen ?? 1),
      onVolumen: (x) => (mu ? mu.onAjustes((a) => ({ ...a, volumen: x })) : cp >= 0 ? mezcla.onVolumen(cp, Math.sqrt(x)) : onVoz(v, { volumen: Math.min(1.5, x) })),
      silencio: mu ? mu.silencio : cp >= 0 ? !!mezcla.silencio[cp] : !!voces[v]?.silencio,
      onSilencio: () => (mu ? mu.onSilencio() : cp >= 0 ? mezcla.onSilencio(cp) : onVoz(v, { silencio: !voces[v]?.silencio })),
      solo: mu ? mu.solo : vz ? vz.solo : cp >= 0 ? !!mezcla.solo[cp] : false,
      onSolo: () => {
        if (mu) mu.onSolo();
        else if (vz) vz.onSolo();
        else if (cp >= 0) mezcla.onSolo(cp);
        else setNota("Esta voz no tiene canal propio: su solo no se puede poner aquí.");
      },
      nivel: () => (ci >= 0 ? (mezcla.niveles()?.pistas[ci] ?? 0) : 0),
      reduccion: () => (ci >= 0 ? (mezcla.reducciones()[ci] ?? 0) : 0),
      espectro: () => (ci >= 0 ? mezcla.espectro(ci) : null),
      sinCanal: ci < 0 ? "Esta voz va junto con las demás tomas (en la Mesa no le queda un canal libre): aquí tiene su volumen, pero no sus efectos." : undefined,
    };
  }
  const elegirCanal = (x: SelCanal) => setSelCanal(x);
  // ——— Los efectos fáciles de la pista elegida (EfectosFaciles), en el pie ———
  const [verFx, setVerFx] = useState(false);
  /** Los ajustes del canal de una pista o de una voz (null: no tiene canal propio) */
  const ajustesDe = (x: SelCanal): AjustesCanal | null =>
    x.k === "pista" ? (canales[PISTAS.findIndex((p) => p.id === x.id)] ?? null) : (mezcla.deMusico(x.v)?.ajustes ?? mezcla.deVoz(x.v)?.efectos ?? canales[canalesVoces[x.v] ?? -1] ?? null);
  const abrirFx = (x: SelCanal) => {
    if (verFx && !abajo && esSel(x)) return setVerFx(false);
    if (x.k === "pista") elegirPista(x.id);
    else elegirVoz(x.v);
    elegirCanal(x);
    setAbajo(null);
    setVerFx(true);
  };
  const cerrarFx = useCallback(() => setVerFx(false), []);
  /** Qué clase de pista es, para sus sonidos ya hechos */
  const familiaFx: Familia = (() => {
    if (!selInsp) return "resto";
    const t = selInsp.k === "pista" ? tipoDePista(selInsp.id, canalInsp?.nombre ?? "") : iconoDeVoz(voces[selInsp.v], tomas.some((x) => vozDe(x) === selInsp.v && !!ondas[claveOnda(x)]?.notas));
    return t === "cinta" ? "resto" : t;
  })();
  /** El botón «Efectos» de cada fila: encendido si la pista lleva alguno */
  const botonFx = (x: SelCanal, nombre: string) => {
    const lleva = llevaEfectos(ajustesDe(x));
    return (
      <button
        type="button"
        className={`vp-ms fx${lleva ? " lleva" : ""}`}
        aria-expanded={verFx && !abajo && esSel(x)}
        onClick={() => abrirFx(x)}
        aria-label={`Efectos de ${nombre}${lleva ? " (lleva puestos)" : ""}`}
        title="Efectos: sonidos ya hechos, reverb, eco…"
      >
        <Dibujo d="efectos" />
        <span>Efectos</span>
      </button>
    );
  };
  const piezaSel = pieza && tomaSel && !elegida?.carpeta && pieza.id === tomaSel.id && piezasDe(tomaSel).some((x) => x.ini === pieza.ini && x.fin === pieza.fin) ? pieza : null;
  /** La elegida se puede editar (no una carpeta entera ni «Lo mejor», que se hace con trozos de las demás) */
  const editable = !!tomaSel && !elegida?.carpeta && !tomaSel.trozos;
  const carpetaSel = elegida?.carpeta ? tomas.filter((t) => grupoDeToma(t) === elegida.carpeta) : [];
  // ---- Afinar la voz de la toma elegida: la tonalidad (la que se oye, o la que elijas) y la fuerza ----
  const [notacion] = useState(() => leerPreferencias().notacion);
  /** El panel abierto: `sola`, la tonalidad que se oye (null mientras se escucha); `elegida`: «sola», «cromatica» o «tónica:modo» */
  const [afinar, setAfinar] = useState<{ id: string; sola: Tonalidad | null; elegida: string; fuerza: number } | null>(null);
  /** Afinando: lo que va (de 0 a 1) */
  const [afinando, setAfinando] = useState<number | null>(null);
  // El editor de abajo (doble toque o doble clic en una toma o un trozo de pista), con dos pestañas:
  // «Afinar» (las notas de una toma; en una de piano, «Notas»: corregir lo tocado) y «Cortar» (su fila en grande,
  // con su propio zoom). `piano`: la toma que se sabe de piano (mientras se rehace, su onda nueva aún no ha llegado)
  const [abajo, setAbajo] = useState<{ fila: string; clave: string | null; pestana: "afinar" | "cortar" | "partitura"; piano?: string } | null>(null);
  const tomaAbajo = abajo?.clave?.startsWith("t:") ? (tomas.find((x) => `t:${x.id}` === abajo.clave) ?? null) : null;
  /** Tocada en el piano de Galileo: tiene sus notas (no se afina, y su partitura es exacta) */
  const tocada = (t: TomaCancion) => !!ondas[claveOnda(t)]?.notas;
  /** La toma de abajo, si se puede afinar («Lo mejor» no: se hace con trozos de las demás; un piano, tampoco) */
  const tomaAfinable = tomaAbajo && !tomaAbajo.trozos && !tocada(tomaAbajo) && abajo?.piano !== tomaAbajo.id ? tomaAbajo : null;
  const tomaNotas = abajo?.pestana === "afinar" ? tomaAfinable : null;
  /** La toma de abajo, si es de piano (sus notas se corrigen; «Lo mejor», en las tomas de las que sale) */
  const tomaTocada = tomaAbajo && !tomaAbajo.trozos && (tocada(tomaAbajo) || abajo?.piano === tomaAbajo.id) ? tomaAbajo : null;
  const tomaTeclas = abajo?.pestana === "afinar" ? tomaTocada : null;
  /** De qué sale la partitura de abajo: la toma tocada o, en una fila de pista, su sonido */
  const fuenteAbajo = ((): { fuente: FuentePartitura; clave: string; nombre: string; instrumento: InstrumentoPartitura | null } | null => {
    if (!abajo) return null;
    if (tomaAbajo) {
      const m = tomaAbajo.musico;
      // (fuera de un equipo, el instrumento con que se creó su pista: una «Batería» se lee como batería)
      const deVoz = voces[tomaAbajo.voz ?? 0]?.instrumento;
      return { fuente: { toma: tomaAbajo.id }, clave: `t:${tomaAbajo.id}`, nombre: tomaAbajo.nombre, instrumento: tocada(tomaAbajo) ? "piano" : m ? instrumentoDe(m.instrumento) : deVoz ? instrumentoDe(deVoz) : "voz" };
    }
    const clip = abajo.clave?.startsWith("p:") ? clips.find((x) => `p:${x.id}` === abajo.clave) : undefined;
    const f = clip ? clip.fuente : abajo.fila[0] === "p" ? Number(abajo.fila.slice(2)) : -1;
    if (f < 0 || f >= PISTAS.length) return null;
    const nombre = pistas.find((x) => x.id === PISTAS[f]?.id)?.nombre ?? PISTAS[f]?.nombre ?? "Pista";
    return { fuente: { pista: f }, clave: `p:${f}`, nombre, instrumento: instrumentoDe(`${PISTAS[f].id} ${nombre}`) };
  })();
  /** Abajo está «Partitura» */
  const verPartitura = abajo?.pestana === "partitura" && !!fuenteAbajo;
  /** Abajo está «Cortar» */
  const verCorte = !!abajo && !tomaNotas && !tomaTeclas && !verPartitura;
  const abrirNotas = (t: TomaCancion) => {
    setAviso(null);
    setNota(null);
    setAfinar(null);
    setAbajo({ fila: `v:${vozDe(t)}`, clave: `t:${t.id}`, pestana: "afinar", ...(tocada(t) ? { piano: t.id } : {}) });
  };
  const abrirCorte = (fila: string, clave: string | null) => {
    setAviso(null);
    setNota(null);
    setAfinar(null);
    setAbajo({ fila, clave, pestana: "cortar" });
  };
  /** Tu voz tal como la grabaste, sin afinar */
  const comoGrabada = (t: TomaCancion) =>
    void onAfinarNotas(t.id, `como:${horaDeAhora()}`, null).then((m) => {
      if (m) setAviso(m);
      else setNota(`«${t.nombre}» suena como la grabaste.`);
    });
  const abrirAfinar = (t: TomaCancion) => {
    setAviso(null);
    setNota(null);
    setAfinar({ id: t.id, sola: null, elegida: "sola", fuerza: 0.5 });
    void onTonalidad(t.id).then((ton) => {
      if (ton) setTono(ton);
      setAfinar((a) => (a && a.id === t.id ? { ...a, sola: ton ?? { tonica: 0, modo: "cromatica" } } : a));
    });
  };
  // ⏪ ⏩: un compás (con el pulso) o cinco segundos
  const saltar = (lado: number) => {
    const s0 = posicion.leer();
    let a = s0 + lado * 5;
    if (pulso && pulso.golpes.length > 1) {
      const g = pulso.golpes;
      const n = Math.max(1, pulso.compas);
      // los unos de compás, y el más cercano en ese sentido (con un margen, para no quedarse en el mismo)
      const unos: number[] = [];
      for (let k = ((pulso.uno % n) + n) % n; k < g.length; k += n) unos.push(g[k]);
      const sig = lado > 0 ? unos.find((u) => u > s0 + 0.05) : [...unos].reverse().find((u) => u < s0 - 0.25);
      a = sig ?? (lado > 0 ? s0 + n * (60 / pulso.bpm) : 0);
    }
    onIr(Math.max(0, Math.min(duracion, a)));
  };
  // El tono de la pantalla: se lee de tu voz (la toma que suena de la voz elegida, o de la primera) al tocarlo
  const [tono, setTono] = useState<Tonalidad | null>(null);
  const [leyendoTono, setLeyendoTono] = useState(false);
  const leerTono = () => {
    const v = vozSel ?? 0;
    const t = tomas.find((x) => vozDe(x) === v && !x.aparte && !x.trozos && !x.silencio) ?? tomas.find((x) => !x.aparte && !x.trozos);
    setAviso(null);
    if (!t) {
      setNota("El tono se lee de tu voz: graba una toma y vuelve a tocarlo.");
      return;
    }
    setLeyendoTono(true);
    void onTonalidad(t.id).then((ton) => {
      setLeyendoTono(false);
      if (ton) {
        setTono(ton);
        setNota(`Tu voz en «${t.nombre}» va en ${nombreTonalidad(ton, notacion)}.`);
      } else setNota(`No se distingue el tono en «${t.nombre}»: prueba con una toma más larga o más clara.`);
    });
  };
  const tonalidadElegida = (a: NonNullable<typeof afinar>): Tonalidad | null => {
    if (a.elegida === "sola") return a.sola;
    if (a.elegida === "cromatica") return { tonica: 0, modo: "cromatica" };
    const [t, m] = a.elegida.split(":");
    return { tonica: Number(t), modo: m as ModoEscala };
  };
  const hacerAfinar = async () => {
    const a = afinar;
    const ton = a ? tonalidadElegida(a) : null;
    const t = a ? tomas.find((x) => x.id === a.id) : undefined;
    if (!a || !ton || !t) return;
    setAviso(null);
    setNota(null);
    setAfinando(0);
    const motivo = await onAfinar(a.id, a.elegida, ton, a.fuerza, (p) => setAfinando(p));
    setAfinando(null);
    if (motivo) return setAviso(motivo);
    setAfinar(null);
    setNota(`«${t.nombre}» suena ahora afinada (${nombreTonalidad(ton, notacion)}, ${textoFuerza(a.fuerza)}). «Como estaba» la deja como la grabaste.`);
  };

  // ---- La herramienta de arriba: ✋ mover, ✂ cortar o ★ elegir lo mejor de cada toma ----
  const [herramienta, setHerramienta] = useState<Herramienta>("mover");
  // ---- La cuadrícula con imán: el trozo que arrastras se pega a sus líneas (negras, corcheas…) ----
  const [pref, setPrefEstado] = useState<PrefEditor>(leerPrefEditor);
  const ponerPref = (c: Partial<PrefEditor>) => setPrefEstado((p) => guardarPrefEditor({ ...p, ...c }));
  /** La división de la cuadrícula del imán (0: sin cuadrícula) */
  const iman: 0 | Rejilla = pref.imanActivo && pref.rejilla ? pref.division : 0;
  const rejilla = pulso && iman ? puntosRejilla(pulso.golpes, iman) : [];
  /** Sin pulso, la cuadrícula es de tiempo: cada 1 s, ½ s, ¼ s o 0,1 s (fotogramas) */
  const pasoTiempo = !pulso && iman ? Math.round(FRECUENCIA * PASOS_TIEMPO[iman]) : 0;
  const hayRejilla = rejilla.length > 0 || pasoTiempo > 0;
  /** El punto de la cuadrícula más cercano a ese fotograma de la canción (sin cuadrícula, él mismo) */
  const alaRejilla = (f: number, puntos: number[] = rejilla) => {
    if (!puntos.length) return pasoTiempo && puntos === rejilla ? Math.round(f / pasoTiempo) * pasoTiempo : Math.round(f);
    const s = f / FRECUENCIA;
    let lo = 0;
    let hi = puntos.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (puntos[m] <= s) lo = m;
      else hi = m;
    }
    return Math.round((Math.abs(puntos[lo] - s) <= Math.abs(puntos[hi] - s) ? puntos[lo] : puntos[hi]) * FRECUENCIA);
  };
  /** La guía del imán: la línea a la que se ha pegado lo que arrastras (fotograma de la canción) */
  const [guia, setGuia] = useState<number | null>(null);

  // ---- Automatización de volumen (A): una línea por fila con puntos; no se mueve con los trozos ----
  const [verAuto, setVerAuto] = useState(false);
  /** Lo que se ve mientras arrastras un punto o una curva (aún sin guardar) */
  const [autoVivo, setAutoVivo] = useState<{ fila: string; ps: PuntoAuto[]; i: number | null } | null>(null);
  /** El punto elegido (Supr lo quita) */
  const [puntoAuto, setPuntoAuto] = useState<{ fila: string; t: number } | null>(null);
  const gestoAuto = useRef<{
    fila: string;
    id: number;
    modo: "punto" | "curva";
    /** Los puntos al empezar (con el nuevo, si se acaba de poner) */
    base: PuntoAuto[];
    ps: PuntoAuto[];
    i: number;
    x0: number;
    y0: number;
    /** Dónde se agarró el punto (para que no salte) */
    dx: number;
    dy: number;
    c0: number;
    izq: number;
    arriba: number;
    alto: number;
    movido: boolean;
    creado: boolean;
  } | null>(null);
  /** El último toque en un punto (dos seguidos en el mismo, rápido: fuera) */
  const toqueAuto = useRef<{ fila: string; t: number; cuando: number } | null>(null);
  const puntosDe = (fila: string) => (autoVivo?.fila === fila ? autoVivo.ps : (auto[fila] ?? []));
  /** Guarda la línea de una fila (un paso que se puede deshacer) */
  const guardarAuto = (fila: string, ps: PuntoAuto[], nota: string) => {
    const limpios = limpiarPuntos(ps);
    const nueva: Automatizacion = { ...auto };
    if (limpios.length) nueva[fila] = limpios;
    else delete nueva[fila];
    return onCambiar({ auto: nueva }).then((m) => {
      setAutoVivo(null);
      if (m) setAviso(m);
      else setNota(`${nota} Ctrl + Z lo deshace.`);
      return m;
    });
  };
  const borrarPuntoAuto = (fila: string, t: number) => {
    setPuntoAuto(null);
    if (bloqueadas.includes(fila)) return setAviso(avisoCandado(fila));
    void guardarAuto(
      fila,
      (auto[fila] ?? []).filter((p) => p.t !== t),
      "Punto quitado.",
    );
  };
  const alternarAuto = () => {
    cancelarAuto();
    setPuntoAuto(null);
    setVerAuto((v) => !v);
    setNota(
      verAuto
        ? "Automatización escondida: los trozos se vuelven a mover."
        : "Automatización (A): toca una fila para poner un punto y arrástralo arriba o abajo. Doble clic o Alt + clic lo quita; Alt + arrastrar entre dos puntos curva el tramo. Mientras la ves, los trozos no se mueven.",
    );
  };
  const cancelarAuto = () => {
    if (!gestoAuto.current) return false;
    gestoAuto.current = null;
    setAutoVivo(null);
    setGuia(null);
    return true;
  };
  const empezarAuto = (e: EventoPuntero<HTMLDivElement>, fila: string) => {
    if (e.button !== 0 || gestoAuto.current) return;
    e.stopPropagation();
    sinClic.current = true;
    setAviso(null);
    if (bloqueadas.includes(fila)) return setAviso(avisoCandado(fila));
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    // (la línea va de 6 px arriba a 6 px abajo, para que los puntos de los extremos se puedan coger)
    const arriba = r.top + 6;
    const alto = r.height - 12;
    if (pxs <= 0 || alto <= 0) return;
    const ps = auto[fila] ?? [];
    const tDe = (cx: number) => Math.max(0, Math.min(duracion * FRECUENCIA, ((cx - r.left) / pxs) * FRECUENCIA));
    const objetivo = (e.target as HTMLElement).closest<HTMLElement>("[data-punto]");
    let i = objetivo ? Number(objetivo.dataset.punto) : -1;
    if (i >= 0 && !ps[i]) i = -1;
    // Alt + clic en un punto: fuera
    if (i >= 0 && e.altKey) {
      e.preventDefault();
      return borrarPuntoAuto(fila, ps[i].t);
    }
    const comun = { fila, id: e.pointerId, x0: e.clientX, y0: e.clientY, izq: r.left, arriba, alto, movido: false };
    if (i < 0 && e.altKey) {
      // Alt + arrastrar entre dos puntos: curva el tramo
      e.preventDefault();
      const t = tDe(e.clientX);
      let k = -1;
      for (let j = 0; j + 1 < ps.length; j++) if (ps[j].t <= t && t < ps[j + 1].t) k = j;
      if (k < 0) return setNota("Alt + arrastrar entre dos puntos curva ese tramo: pon antes dos puntos.");
      gestoAuto.current = { ...comun, modo: "curva", base: ps, ps, i: k, dx: 0, dy: 0, c0: ps[k].c ?? 0, creado: false };
    } else if (i < 0) {
      // Un toque en la fila: un punto nuevo donde tocas (con el imán, a la cuadrícula)
      const t0 = tDe(e.clientX);
      const im = imantar([t0], e.shiftKey, new Set());
      const t = Math.round(Math.max(0, t0 + im.d));
      const v = deAltura(1 - (e.clientY - arriba) / alto);
      const nuevos = limpiarPuntos([...ps.filter((p) => p.t !== t), { t, v }]);
      i = nuevos.findIndex((p) => p.t === t);
      gestoAuto.current = { ...comun, modo: "punto", base: nuevos, ps: nuevos, i, dx: 0, dy: 0, c0: 0, creado: true };
      setAutoVivo({ fila, ps: nuevos, i });
      setGuia(im.guia);
    } else {
      // Un punto: se arrastra (en su sitio entre el de antes y el de después); dos toques seguidos, fuera
      const p = ps[i];
      const u = toqueAuto.current;
      if (u && u.fila === fila && u.t === p.t && e.timeStamp - u.cuando < 450) {
        e.preventDefault();
        toqueAuto.current = null;
        return borrarPuntoAuto(fila, p.t);
      }
      const px = r.left + (p.t / FRECUENCIA) * pxs;
      const py = arriba + (1 - alturaDe(p.v)) * alto;
      gestoAuto.current = { ...comun, modo: "punto", base: ps, ps, i, dx: e.clientX - px, dy: e.clientY - py, c0: 0, creado: false };
    }
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // (ya no hay dedo)
    }
  };
  const moverAuto = (e: EventoPuntero<HTMLDivElement>) => {
    const g = gestoAuto.current;
    if (!g || e.pointerId !== g.id) return;
    if (!g.movido && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 3) return;
    g.movido = true;
    if (g.modo === "curva") {
      const a = g.base[g.i];
      const b = g.base[g.i + 1];
      const arriba = g.y0 - e.clientY;
      const c = Math.max(-1, Math.min(1, g.c0 + (arriba / 60) * (b.v >= a.v ? -1 : 1)));
      const ps = g.base.map((p, j) => (j === g.i ? { ...p, c } : p));
      g.ps = ps;
      setAutoVivo({ fila: g.fila, ps, i: null });
      return;
    }
    const antes = g.base[g.i - 1];
    const despues = g.base[g.i + 1];
    const t0 = ((e.clientX - g.dx - g.izq) / pxs) * FRECUENCIA;
    const im = imantar([t0], e.shiftKey, new Set());
    setGuia(im.guia);
    const t = Math.round(Math.max(antes ? antes.t + 1 : 0, Math.min(despues ? despues.t - 1 : duracion * FRECUENCIA, t0 + im.d)));
    const v = deAltura(1 - (e.clientY - g.dy - g.arriba) / g.alto);
    const ps = g.base.map((p, j) => (j === g.i ? { ...p, t, v } : p));
    g.ps = ps;
    setAutoVivo({ fila: g.fila, ps, i: g.i });
  };
  const soltarAuto = (e: EventoPuntero<HTMLDivElement>) => {
    const g = gestoAuto.current;
    if (!g || e.pointerId !== g.id) return;
    gestoAuto.current = null;
    setGuia(null);
    const p = g.ps[g.i];
    if (!g.movido && !g.creado) {
      // (un toque en un punto: se elige)
      toqueAuto.current = { fila: g.fila, t: p.t, cuando: e.timeStamp };
      setAutoVivo(null);
      setPuntoAuto({ fila: g.fila, t: p.t });
      setNota(`Punto en ${textoDb(p.v)} a los ${tiempoMs(p.t / FRECUENCIA)}. Arrástralo, o Supr (o doble clic) para quitarlo.`);
      return;
    }
    if (g.modo === "punto") setPuntoAuto({ fila: g.fila, t: p.t });
    void guardarAuto(g.fila, g.ps, g.modo === "curva" ? "Curva del tramo cambiada." : `${g.creado && !g.movido ? "Punto puesto" : "Punto"} en ${textoDb(p.v)} a los ${tiempoMs(p.t / FRECUENCIA)}.`);
  };
  /** El pie mientras se ve la automatización: el punto elegido (su volumen) y quitar la línea */
  const pieAuto = () => {
    const p = puntoAuto ? (auto[puntoAuto.fila] ?? []).find((x) => x.t === puntoAuto.t) : undefined;
    const fila = puntoAuto?.fila ?? null;
    const db0 = p ? Math.round(aDb(p.v) * 10) / 10 : 0;
    const maxDb = Math.round(aDb(AUTO_MAX) * 10) / 10;
    return (
      <div className="vp-auto-pie">
        <p>
          <b>Volumen</b> · toca una fila para poner un punto y arrástralo; doble clic, Alt + clic o Supr lo quitan; Alt + arrastrar entre dos puntos curva el tramo. La línea es de la fila: no se mueve
          con los trozos (con «Cerrar hueco», sí se corre con ellos).
        </p>
        {p && fila && (
          <div className="vp-pie-botones compacto">
            <label className="vp-fundido-campo">
              <span>{nombreFila(fila)}</span>
              <input
                key={`a-${fila}-${p.t}-${p.v}`}
                type="number"
                inputMode="decimal"
                min={-60}
                max={maxDb}
                step={0.5}
                defaultValue={Number.isFinite(db0) ? db0 : -60}
                aria-label="Volumen del punto, en dB"
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                onBlur={(e) => {
                  const db = Number(e.currentTarget.value.replace(",", "."));
                  if (!Number.isFinite(db)) return;
                  const v = db <= -60 ? 0 : Math.min(AUTO_MAX, deDb(Math.min(maxDb, db)));
                  if (Math.abs(v - p.v) < 0.0005) return;
                  void guardarAuto(
                    fila,
                    (auto[fila] ?? []).map((x) => (x.t === p.t ? { ...x, v } : x)),
                    `Punto en ${textoDb(v)}.`,
                  );
                }}
              />
              <span>dB a los {tiempoMs(p.t / FRECUENCIA)}</span>
            </label>
            <button type="button" className="boton-secundario" onClick={() => borrarPuntoAuto(fila, p.t)} disabled={editando}>
              Quitar el punto<span className="vp-atajo"> (Supr)</span>
            </button>
            <button
              type="button"
              className="boton-secundario"
              onClick={() => {
                setPuntoAuto(null);
                if (bloqueadas.includes(fila)) return setAviso(avisoCandado(fila));
                void guardarAuto(fila, [], `Línea de volumen de «${nombreFila(fila)}» quitada.`);
              }}
              disabled={editando}
            >
              Quitar toda la línea de «{nombreFila(fila)}»
            </button>
          </div>
        )}
      </div>
    );
  };
  /** La línea de volumen de una fila, con sus puntos (solo se ve con «Automatización») */
  const capaAuto = (fila: string) => {
    const ps = puntosDe(fila);
    const x = (t: number) => (t / FRECUENCIA) * pxs;
    const y = (v: number) => (1 - alturaDe(v)) * 100;
    // (solo lo que se ve, y un poco a cada lado)
    const a = Math.max(0, verIni * pxs);
    const b = Math.max(a + 1, Math.min(duracion, verFin) * pxs);
    let d: string;
    if (!ps.length) d = `M${a} ${y(1)}L${b} ${y(1)}`;
    else {
      d = `M${a} ${y(ps[0].v)}L${x(ps[0].t)} ${y(ps[0].v)}`;
      for (let j = 0; j + 1 < ps.length; j++) {
        const p = ps[j];
        const q = ps[j + 1];
        const ancho = x(q.t) - x(p.t);
        if (p.c && ancho > 3) {
          const n = Math.min(64, Math.max(4, Math.round(ancho / 5)));
          for (let k = 1; k <= n; k++) {
            const f = k / n;
            d += `L${x(p.t + (q.t - p.t) * f).toFixed(1)} ${y(p.v + (q.v - p.v) * forma(f, p.c)).toFixed(2)}`;
          }
        } else d += `L${x(q.t).toFixed(1)} ${y(q.v).toFixed(2)}`;
      }
      d += `L${b} ${y(ps[ps.length - 1].v)}`;
    }
    const vivo = autoVivo?.fila === fila ? autoVivo.i : null;
    const elegido = puntoAuto?.fila === fila ? puntoAuto.t : null;
    return (
      <div
        className={`vp-auto${ps.length ? "" : " vacia"}${bloqueadas.includes(fila) ? " con-candado" : ""}`}
        onPointerDown={(e) => empezarAuto(e, fila)}
        onPointerMove={moverAuto}
        onPointerUp={soltarAuto}
        onPointerCancel={() => cancelarAuto()}
        onLostPointerCapture={() => cancelarAuto()}
        aria-label={`Automatización de volumen de ${nombreFila(fila)}`}
      >
        <div className="vp-auto-zona">
          <svg className="vp-auto-linea" style={{ left: a, width: b - a }} viewBox={`${a} 0 ${b - a} 100`} preserveAspectRatio="none" aria-hidden="true">
            <path d={d} vectorEffect="non-scaling-stroke" />
          </svg>
          {ps.map((p, j) =>
            p.t / FRECUENCIA < verIni - 1 || p.t / FRECUENCIA > verFin + 1 ? null : (
              <div
                key={`${j}-${p.t}`}
                data-punto={j}
                className={`vp-auto-punto${vivo === j || elegido === p.t ? " elegido" : ""}`}
                style={{ left: x(p.t), top: `${y(p.v)}%` }}
                title={`${textoDb(p.v)} · ${tiempoMs(p.t / FRECUENCIA)}`}
              >
                {(vivo === j || elegido === p.t) && <span className="vp-auto-valor">{textoDb(p.v)}</span>}
              </div>
            ),
          )}
        </div>
      </div>
    );
  };
  /** Lo que atrae al imán aparte de la cuadrícula: la línea, las marcas y los bordes de lo que no se mueve (`fuera`) */
  const objetosIman = (fuera: Set<string>): number[] => {
    const r: number[] = [];
    if (pref.cabezal) r.push(Math.round(posicion.leer() * FRECUENCIA));
    if (pref.marcas) {
      for (const m of partes) r.push(Math.round(m.segundo * FRECUENCIA));
      if (inicio !== null) r.push(Math.round(inicio * FRECUENCIA));
    }
    if (pref.bordes) {
      for (const c of clips) if (!fuera.has(`p:${c.id}`)) r.push(c.inicio, c.inicio + c.largo);
      for (const t of tomas) if (!t.aparte && !fuera.has(`t:${t.id}`) && !fuera.has(`c:${grupoDeToma(t)}`)) r.push(t.desde, t.desde + t.frames);
    }
    return r;
  };
  /**
   * El imán, el mismo para mover, recortar, cortar, el rango y el ciclo: `anclas`, los fotogramas que se
   * pegan (todos, a lo que haya cerca; el primero, a la cuadrícula). Devuelve cuánto hay que correrlos y la
   * guía. `libre` (Mayús): sin imán. `desfase`: con el imán relativo, lo que estaba fuera de la cuadrícula.
   */
  const imantar = (anclas: number[], libre: boolean, fuera: Set<string> = new Set(), desfase = 0): { d: number; guia: number | null } => {
    if (libre || !pref.imanActivo || !anclas.length) return { d: 0, guia: null };
    // 1. A lo que haya cerca (a unos píxeles)
    const tol = pxs > 0 ? (TOLERANCIA_IMAN / pxs) * FRECUENCIA : 0;
    let mejor: { d: number; o: number } | null = null;
    if (tol > 0)
      for (const o of objetosIman(fuera))
        for (const a of anclas) {
          const d = o - a;
          if (Math.abs(d) <= tol && (!mejor || Math.abs(d) < Math.abs(mejor.d))) mejor = { d, o };
        }
    if (mejor) return { d: Math.round(mejor.d), guia: mejor.o };
    // 2. A la cuadrícula (siempre): a la línea más cercana, o conservando lo que estaba fuera de ella
    if (!hayRejilla) return { d: 0, guia: null };
    const a = anclas[0];
    const destino = pref.relativo ? alaRejilla(a - desfase) + desfase : alaRejilla(a);
    return { d: Math.round(destino - a), guia: Math.round(destino) };
  };
  /** Lo que estaba fuera de la cuadrícula ese fotograma (para el imán relativo) */
  const desfaseDe = (f: number) => (pref.relativo && hayRejilla ? f - alaRejilla(f) : 0);

  /** Al soltar encima de otro trozo, según el modo: «Sin solapar» recorta o parte lo de debajo; «Fundido cruzado» los cruza (los demás, nada) */
  const conModo = (cambio: { tomas?: TomaCancion[]; clips?: ClipPista[] }, movidos: Set<string>) => {
    if (pref.modo !== "sin" && pref.modo !== "cruzado") return cambio;
    const r = resolverSolapes(cambio.clips ?? clips, cambio.tomas ?? tomas, movidos, pref.modo, idClip);
    return r.cambiados ? { clips: r.clips, tomas: r.tomas } : cambio;
  };
  /** Las filas de unas claves de clips y tomas (o todas, si el ámbito es «todas las filas») */
  const ambitoDe = (cs: ClipPista[], ts: TomaCancion[]): Ambito =>
    ambito === "todo" ? { pistas: null, voces: null } : { pistas: new Set(cs.map((c) => c.pista)), voces: new Set(ts.map((t) => vozDe(t))) };

  // ---- El ciclo (lo que se repite): en la franja de arriba de la regla, y la tecla C ----
  const gestoCiclo = useRef<{ x0: number; f0: number; movido: boolean } | null>(null);
  const [cicloVivo, setCicloVivo] = useState<{ a: number; b: number } | null>(null);
  const [verAjustes, setVerAjustes] = useState(false);
  const hayCiclo = ciclo.desde !== null && ciclo.hasta !== null && ciclo.hasta - ciclo.desde >= 1;
  const cicloVista = cicloVivo ?? (hayCiclo ? { a: (ciclo.desde ?? 0) * FRECUENCIA, b: (ciclo.hasta ?? 0) * FRECUENCIA } : null);
  /** C: enciende o apaga el ciclo (si no hay, lo pone en el rango marcado) */
  const alternarCiclo = () => {
    setAviso(null);
    if (hayCiclo && ciclo.desde !== null && ciclo.hasta !== null) {
      onCiclo(ciclo.desde, ciclo.activo ? null : ciclo.hasta);
      setNota(ciclo.activo ? "Ciclo apagado (C)." : `Ciclo encendido (C): se repite de ${tiempoMs(ciclo.desde)} a ${tiempoMs(ciclo.hasta)}.`);
    } else if (rango && rango.fin - rango.ini >= FRECUENCIA) {
      onCiclo(rango.ini / FRECUENCIA, rango.fin / FRECUENCIA);
      setNota("Ciclo encendido en el rango marcado. C lo apaga.");
    } else setAviso("Para el ciclo, arrastra en la franja de arriba de la regla (al menos 1 segundo), o marca un rango y pulsa C.");
  };
  const empezarCiclo = (e: EventoPuntero<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    gestoCiclo.current = { x0: e.clientX, f0: fotogramaBajo(e.clientX, e.shiftKey), movido: false };
  };
  const moverCiclo = (e: EventoPuntero<HTMLDivElement>) => {
    const g = gestoCiclo.current;
    if (!g || (!g.movido && Math.abs(e.clientX - g.x0) < UMBRAL)) return;
    g.movido = true;
    const f = fotogramaBajo(e.clientX, e.shiftKey, true);
    setCicloVivo({ a: Math.min(g.f0, f), b: Math.max(g.f0, f) });
  };
  const soltarCiclo = (e: EventoPuntero<HTMLDivElement>) => {
    const g = gestoCiclo.current;
    gestoCiclo.current = null;
    setGuia(null);
    setCicloVivo(null);
    if (!g) return;
    // (un toque: lo enciende o lo apaga)
    if (!g.movido) return alternarCiclo();
    const f = fotogramaBajo(e.clientX, e.shiftKey);
    const a = Math.min(g.f0, f);
    const b = Math.max(g.f0, f);
    if (b - a < FRECUENCIA) return setAviso("El ciclo tiene que durar al menos 1 segundo: arrastra un poco más.");
    setAviso(null);
    onCiclo(a / FRECUENCIA, b / FRECUENCIA);
    setNota(`Ciclo de ${tiempoMs(a / FRECUENCIA)} a ${tiempoMs(b / FRECUENCIA)}: se repite al tocar. C lo apaga.`);
  };

  // ---- Fundidos (como en un estudio): asas en las esquinas de arriba, la herramienta Fundido y el cruzado ----
  /** El fundido que arrastras, como se ve mientras (fotogramas): de entrada, de salida o cruzado con `otra` */
  const [fundidoVivo, setFundidoVivo] = useState<{ clave: string; fe?: number; fs?: number; cruce?: number; otra?: string } | null>(null);
  /** Lo que admite fundidos (un clip de pista o una toma suelta); lo demás, null */
  const fundible = (clave: string): Fundible | null => {
    if (clave.startsWith("p:")) {
      const c = clips.find((x) => `p:${x.id}` === clave);
      return c ? { clave, fila: `p:${c.pista}`, inicio: c.inicio, largo: c.largo, f: c, clip: c, toma: null } : null;
    }
    if (!clave.startsWith("t:")) return null;
    const t = tomas.find((x) => `t:${x.id}` === clave);
    if (!t || t.trozos || t.aparte || tomas.some((o) => o.id !== t.id && grupoDeToma(o) === grupoDeToma(t))) return null;
    return { clave, fila: `v:${vozDe(t)}`, inicio: t.desde, largo: t.frames, f: t, clip: null, toma: t };
  };
  /** Los que admiten fundidos en una fila ("p:3", "v:1") */
  const fundiblesEnFila = (fila: string): Fundible[] => {
    const n = Number(fila.slice(2));
    const claves = fila[0] === "p" ? clips.filter((c) => c.pista === n).map((c) => `p:${c.id}`) : tomas.filter((t) => vozDe(t) === n).map((t) => `t:${t.id}`);
    return claves.map(fundible).filter((x): x is Fundible => !!x);
  };
  /** Las listas con esos fundidos puestos (sin dejar ceros ni la curva lineal, que es la de siempre) */
  const conFundidos = (clave: string, f: Fundidos, cs: ClipPista[] = clips, ts: TomaCancion[] = tomas): { clips?: ClipPista[]; tomas?: TomaCancion[] } => {
    const poner = <T extends Fundidos>(x: T): T => {
      const r: T = { ...x, ...f };
      if (!r.fe) {
        delete r.fe;
        delete r.ce;
      }
      if (!r.fs) {
        delete r.fs;
        delete r.cs;
      }
      if (r.ce === "lineal") delete r.ce;
      if (r.cs === "lineal") delete r.cs;
      return r;
    };
    return clave.startsWith("p:") ? { clips: cs.map((c) => (`p:${c.id}` === clave ? poner(c) : c)) } : { tomas: ts.map((t) => (`t:${t.id}` === clave ? poner(t) : t)) };
  };
  const ponerFundido = (clave: string, f: Fundidos, texto: string) => {
    setAviso(null);
    void onCambiar(conFundidos(clave, f)).then((m) => (m ? setAviso(m) : setNota(texto)));
  };
  /** Quita el fundido de entrada o de salida (y, si era un fundido cruzado, también el del otro) */
  const quitarFundido = (p: Fundible, lado: "fe" | "fs") => {
    if (!(lado === "fe" ? p.f.fe : p.f.fs)) return setAviso(lado === "fe" ? "Ese principio no tiene fundido." : "Ese final no tiene fundido.");
    const vecinos = fundiblesEnFila(p.fila).filter((x) => x.clave !== p.clave);
    const fin = p.inicio + p.largo;
    const otro = lado === "fe" ? vecinos.find((x) => x.inicio < p.inicio && x.inicio + x.largo > p.inicio && x.f.fs) : vecinos.find((x) => x.inicio > p.inicio && x.inicio < fin && x.f.fe);
    let r = conFundidos(p.clave, lado === "fe" ? { fe: undefined } : { fs: undefined });
    if (otro) r = { ...r, ...conFundidos(otro.clave, lado === "fe" ? { fs: undefined } : { fe: undefined }, r.clips ?? clips, r.tomas ?? tomas) };
    setAviso(null);
    void onCambiar(r).then((m) => (m ? setAviso(m) : setNota(otro ? "Fundido cruzado quitado. Ctrl + Z lo devuelve." : "Fundido quitado. Ctrl + Z lo devuelve.")));
  };
  /** Cruza dos trozos seguidos de una fila con un fundido de igual potencia (cada uno entra en el otro con lo que tenía escondido) */
  const cruzarAqui = (k1: string, k2: string, largo: number) => {
    const x1 = fundible(k1);
    const x2 = fundible(k2);
    if (!x1 || !x2) return;
    const [a, b] = x1.inicio <= x2.inicio ? [x1, x2] : [x2, x1];
    const pieza = (x: Fundible) =>
      x.clip
        ? { inicio: x.inicio, largo: x.largo, lectura: x.clip.lectura, semilla: x.clip.semilla, desfase: x.clip.desfase, total: totalDe(x.clip.fuente), ...x.f }
        : { inicio: x.inicio, largo: x.largo, lectura: lecturaDeToma(x.toma!), total: totalDeToma(x.toma!), ...x.f };
    const r = cruzar(pieza(a), pieza(b), largo);
    if (typeof r === "string") return setAviso(r);
    const [na, nb] = r;
    // (a se alarga por su final y b por su principio: con lo que ya había en sus archivos)
    const ea = na.inicio + na.largo - (a.inicio + a.largo);
    const eb = b.inicio - nb.inicio;
    const fa: Fundidos = { fs: na.fs, cs: na.cs };
    const fb: Fundidos = { fe: nb.fe, ce: nb.ce };
    let cambio: { clips?: ClipPista[]; tomas?: TomaCancion[] };
    if (a.clip && b.clip) {
      const ca = clipRecortado(a.clip, "der", ea, totalDe(a.clip.fuente));
      const cb = clipRecortado(b.clip, "izq", -eb, totalDe(b.clip.fuente));
      const cs = clips.map((c) => (c.id === ca.id ? ca : c.id === cb.id ? cb : c));
      cambio = conFundidos(a.clave, fa, cs);
      cambio = conFundidos(b.clave, fb, cambio.clips ?? cs);
    } else if (a.toma && b.toma) {
      const ta = tomaRecortada(a.toma, "der", ea);
      const tb = tomaRecortada(b.toma, "izq", -eb);
      const ts = tomas.map((t) => (t.id === ta.id ? ta : t.id === tb.id ? tb : t));
      cambio = conFundidos(a.clave, fa, clips, ts);
      cambio = conFundidos(b.clave, fb, clips, cambio.tomas ?? ts);
    } else return;
    setAviso(null);
    void onCambiar(cambio).then((m) => (m ? setAviso(m) : setNota(`Fundido cruzado de ${tiempoMs((nb.fe ?? 0) / FRECUENCIA)}, de igual potencia. Ctrl + Z lo quita.`)));
  };
  /** Queda elegido (y, si es una toma, también abajo, para ver sus fundidos con números) */
  const elegirParaFundido = (clave: string) => {
    setSel([clave]);
    if (clave.startsWith("t:")) setElegida({ id: clave.slice(2), carpeta: null });
  };
  /** Mientras arrastras un fundido: cómo queda con el puntero en `x` */
  const fundidoEn = (a: Arrastre, x: number) => {
    const fd = a.fundido;
    const p = fd ? fundible(fd.clave) : null;
    if (!fd || !p) return null;
    const f = fotogramaEn(a, x);
    if (fd.lado === "cruce") return { clave: fd.clave, otra: fd.otra, cruce: Math.max(CRUZADO_CORTO, Math.round(2 * Math.abs(f - (fd.junta ?? p.inicio)))) };
    const otro = fd.lado === "fe" ? (p.f.fs ?? 0) : (p.f.fe ?? 0);
    const v = Math.max(0, Math.min(p.largo - otro, Math.round(fd.lado === "fe" ? f - p.inicio : p.inicio + p.largo - f)));
    return fd.lado === "fe" ? { clave: fd.clave, fe: v } : { clave: fd.clave, fs: v };
  };
  /**
   * La herramienta Fundido en un trozo: junto al borde con el de al lado (o donde se pisan), un fundido
   * cruzado; si no, el de entrada (mitad izquierda) o el de salida (mitad derecha). Con Alt, lo quita.
   */
  const empezarFundido = (e: EventoPuntero<HTMLDivElement>, clave: string, base: Omit<Arrastre, "x0" | "y0" | "movido" | "lienzoX" | "scroll0" | "modo">) => {
    if (e.button !== 0) return;
    const p = fundible(clave);
    if (!p) return setAviso("Los fundidos van en un trozo de pista o en una toma suelta (no en una carpeta ni en «Lo mejor»).");
    elegirParaFundido(clave);
    const en = pxs > 0 ? ((e.clientX - e.currentTarget.getBoundingClientRect().left) / pxs) * FRECUENCIA : 0;
    const tol = pxs > 0 ? (TOLERANCIA_IMAN / pxs) * FRECUENCIA : 0;
    const junto = Math.round(FRECUENCIA * 0.05);
    const fin = p.inicio + p.largo;
    const vecinos = fundiblesEnFila(p.fila).filter((x) => x.clave !== clave);
    const previo = vecinos.filter((x) => x.inicio < p.inicio && x.inicio + x.largo >= p.inicio - junto && x.inicio + x.largo < fin).sort((x, y) => y.inicio + y.largo - (x.inicio + x.largo))[0];
    const siguiente = vecinos.filter((x) => x.inicio > p.inicio && x.inicio <= fin + junto && x.inicio + x.largo > fin).sort((x, y) => x.inicio - y.inicio)[0];
    if (e.altKey) {
      e.preventDefault();
      sinClic.current = true;
      return quitarFundido(p, en < p.largo / 2 ? "fe" : "fs");
    }
    if (previo && en <= Math.max(tol, previo.inicio + previo.largo - p.inicio))
      return empezar(e, { ...base, modo: "fundido", fundido: { lado: "cruce", clave, otra: previo.clave, junta: Math.round((p.inicio + previo.inicio + previo.largo) / 2) } });
    if (siguiente && en >= p.largo - Math.max(tol, fin - siguiente.inicio))
      return empezar(e, { ...base, modo: "fundido", fundido: { lado: "cruce", clave: siguiente.clave, otra: clave, junta: Math.round((siguiente.inicio + fin) / 2) } });
    empezar(e, { ...base, modo: "fundido", fundido: { lado: en < p.largo / 2 ? "fe" : "fs", clave } });
  };
  /** Los fundidos de un trozo dibujados (lo que tapa y su curva) y, con la mano, sus asas en las esquinas de arriba */
  const capaFundidos = (clave: string, largo: number, f0: Fundidos) => {
    const vivo = fundidoVivo?.clave === clave ? fundidoVivo : null;
    const fe = Math.max(0, Math.min(vivo?.fe ?? f0.fe ?? 0, largo));
    const fs = Math.max(0, Math.min(vivo?.fs ?? f0.fs ?? 0, largo - fe));
    const ancho = (n: number) => (n / FRECUENCIA) * pxs;
    const asas = herramienta === "mover" && pref.zonaFundido && !!fundible(clave);
    const dibujo = (c: Curva | undefined, entrada: boolean) => {
      const k = caminoFundido(c, entrada);
      return (
        <>
          <path className="tapa" d={k.tapa} />
          <path className="linea" d={k.linea} />
        </>
      );
    };
    return (
      <>
        {fe > 0 && (
          <svg className="vp-fundido izq" style={{ width: ancho(fe) }} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {dibujo(f0.ce, true)}
          </svg>
        )}
        {fs > 0 && (
          <svg className="vp-fundido der" style={{ width: ancho(fs) }} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {dibujo(f0.cs, false)}
          </svg>
        )}
        {vivo && vivo.cruce === undefined && <span className="vp-desplazado">{vivo.fe !== undefined ? `Entrada ${tiempoMs(fe / FRECUENCIA)}` : `Salida ${tiempoMs(fs / FRECUENCIA)}`}</span>}
        {vivo?.cruce !== undefined && <span className="vp-desplazado">Fundido cruzado {tiempoMs(vivo.cruce / FRECUENCIA)}</span>}
        {asas && (
          <>
            <span className="vp-asa-fundido izq" data-fundido="fe" style={{ left: `max(0px, ${ancho(fe)}px - var(--asa-f) / 2)` }} title="Arrastra para el fundido de entrada" aria-hidden="true" />
            <span className="vp-asa-fundido der" data-fundido="fs" style={{ right: `max(0px, ${ancho(fs)}px - var(--asa-f) / 2)` }} title="Arrastra para el fundido de salida" aria-hidden="true" />
          </>
        )}
      </>
    );
  };
  /** Los fundidos de lo elegido, con números y su curva (como en el inspector de un estudio) */
  /** Cuántas vueltas da un clip con bucle y lo que dura cada una */
  const textoVueltas = (c: ClipPista) => {
    const S = c.semilla ?? c.largo;
    return `${(c.largo / S).toFixed(1).replace(".", ",")} vueltas de ${tiempoMs(S / FRECUENCIA)}`;
  };
  /** Lo que se puede hacer con el bucle o el estirado de un clip elegido */
  const inspectorBucle = (c: ClipPista) => {
    const S = c.semilla;
    const e = c.estiro;
    if (!S && !e) return null;
    const clave = `p:${c.id}`;
    const separar = () => {
      const nuevos = vueltasSueltas(c, idClip);
      void onCambiar({ clips: clips.flatMap((x) => (x.id === c.id ? nuevos : [x])) }).then((m) => {
        if (m) return setAviso(m);
        setSel(nuevos.map((x) => `p:${x.id}`));
        setNota(`Cada vuelta es ya un trozo suelto (${nuevos.length}). Ctrl + Z lo deshace.`);
      });
    };
    const sinBucle = () =>
      void onCambiar({ clips: clips.map((x) => (x.id === c.id ? clipConBucle(x, (S ?? x.largo) - (x.desfase ?? 0)) : x)) }).then((m) =>
        m ? setAviso(m) : setNota("Ya no se repite: queda la primera vuelta. Ctrl + Z lo deshace."),
      );
    const sinEstirar = () => {
      if (!e || estirando) return;
      setEstirando({ clave, hecho: 0 });
      void onEstirar(clave, Math.round(c.largo / e.factor), e.tono, () => undefined).then((m) => {
        setEstirando(null);
        if (m) return setAviso(m);
        setNota("Como estaba antes de estirarlo. Ctrl + Z lo deshace.");
      });
    };
    return (
      <div className="vp-bucle-info">
        {S && (
          <p>
            <span aria-hidden="true">↻ </span>Se repite: {textoVueltas(c)}.
          </p>
        )}
        {e && (
          <p>
            <span aria-hidden="true">⇔ </span>Estirado ×{e.factor.toFixed(2).replace(".", ",")} de lo que duraba ({e.tono ? "conserva el tono" : "como una cinta"}).
          </p>
        )}
        <div className="vp-pie-botones compacto">
          {S && (
            <>
              <button type="button" className="boton-secundario" onClick={separar} disabled={editando}>
                Separar las vueltas
              </button>
              <button type="button" className="boton-secundario" onClick={sinBucle} disabled={editando}>
                Quitar el bucle
              </button>
            </>
          )}
          {e && (
            <button type="button" className="boton-secundario" onClick={sinEstirar} disabled={editando || !!estirando}>
              Quitar el estirado
            </button>
          )}
        </div>
      </div>
    );
  };
  /** La ganancia y el silencio de lo elegido: de los trozos de pista (en dB) o de una toma suelta (su volumen) */
  const inspectorGanancia = () => {
    if (!elegidas.length) return null;
    if (elegidas.some((u) => conCandado(filaDeClave(u.clave)))) return null;
    const cs = elegidas.flatMap((u) => (u.clip ? [u.clip] : []));
    if (cs.length === elegidas.length) {
      const g0 = cs[0].ganancia ?? 0;
      const iguales = cs.every((c) => (c.ganancia ?? 0) === g0);
      const callados = cs.every((c) => c.callado);
      const ids = new Set(cs.map((c) => c.id));
      const poner = (f: (c: ClipPista) => ClipPista, nota: string) =>
        void onCambiar({ clips: clips.map((c) => (ids.has(c.id) ? f(c) : c)) }).then((m) => (m ? setAviso(m) : setNota(`${nota} Ctrl + Z lo deshace.`)));
      const ponerGanancia = (db: number) => {
        const v = Math.round(Math.max(GANANCIA_MIN, Math.min(GANANCIA_MAX, db)) * 10) / 10;
        if (iguales && v === g0) return;
        poner(
          (c) => {
            const { ganancia: _g, ...resto } = c;
            void _g;
            return v ? { ...resto, ganancia: v } : resto;
          },
          `Ganancia ${textoDb(gananciaDeClip({ ganancia: v }))}${cs.length > 1 ? ` en los ${cs.length} trozos` : ""}.`,
        );
      };
      return (
        <div className="vp-pie-botones vp-ganancia">
          {tactil ? (
            <BarraAncha nombre="Volumen" valor={iguales ? g0 : 0} min={-30} max={GANANCIA_MAX} paso={0.5} ver={enDb} onListo={ponerGanancia} />
          ) : (
            <label className="vp-fundido-campo">
              <span>Ganancia</span>
              <input
                key={`g-${[...ids].join()}-${g0}-${iguales}`}
                type="number"
                inputMode="decimal"
                min={GANANCIA_MIN}
                max={GANANCIA_MAX}
                step={0.5}
                defaultValue={iguales ? g0 : ""}
                placeholder="varias"
                aria-label="Ganancia del trozo, en dB"
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                onBlur={(e) => {
                  if (e.currentTarget.value === "") return;
                  const db = Number(e.currentTarget.value.replace(",", "."));
                  if (Number.isFinite(db)) ponerGanancia(db);
                }}
              />
              <span>dB</span>
            </label>
          )}
          <button
            type="button"
            className="boton-secundario"
            aria-pressed={callados}
            onClick={() =>
              poner(
                (c) => {
                  const { callado: _c, ...resto } = c;
                  void _c;
                  return callados ? resto : { ...resto, callado: true };
                },
                callados ? "Vuelve a sonar." : "Callado: no suena ni tapa lo de debajo.",
              )
            }
          >
            {callados ? "Que suene" : cs.length > 1 ? "Callar los trozos" : "Callar el trozo"}
          </button>
        </div>
      );
    }
    if (elegidas.length !== 1 || !elegidas[0].clave.startsWith("t:")) return null;
    const t = tomas.find((x) => x.id === elegidas[0].clave.slice(2));
    return t ? volumenToma(t) : null;
  };
  /** Una toma suelta: su volumen (el mismo de «Tus tomas»), hasta +3,5 dB, y callarla */
  const volumenToma = (t: TomaCancion) => {
    if (conCandado(`v:${vozDe(t)}`)) return null;
    const maxDb = Math.round(aDb(1.5) * 10) / 10;
    const db0 = Math.round(aDb(t.volumen) * 10) / 10;
    const ponerT = (f: (x: TomaCancion) => TomaCancion, nota: string) =>
      void onCambiar({ tomas: tomas.map((x) => (x.id === t.id ? f(x) : x)), volumenes: true }).then((m) => (m ? setAviso(m) : setNota(`${nota} Ctrl + Z lo deshace.`)));
    const ponerDb = (db: number) => {
      const v = Math.max(0, Math.min(1.5, deDb(Math.max(-60, Math.min(maxDb, db)))));
      if (Math.abs(v - t.volumen) >= 0.0005) ponerT((x) => ({ ...x, volumen: v }), `Volumen de «${t.nombre}»: ${textoDb(v)}.`);
    };
    return (
      <div className="vp-pie-botones vp-ganancia">
        {tactil ? (
          <BarraAncha nombre="Volumen" valor={Number.isFinite(db0) ? db0 : -40} min={-40} max={maxDb} paso={0.5} ver={enDb} onListo={ponerDb} />
        ) : (
          <label className="vp-fundido-campo">
            <span>Volumen</span>
            <input
              key={`v-${t.id}-${t.volumen}`}
              type="number"
              inputMode="decimal"
              min={-60}
              max={maxDb}
              step={0.5}
              defaultValue={Number.isFinite(db0) ? db0 : -60}
              aria-label="Volumen de la toma, en dB"
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              onBlur={(e) => {
                const db = Number(e.currentTarget.value.replace(",", "."));
                if (Number.isFinite(db)) ponerDb(db);
              }}
            />
            <span>dB</span>
          </label>
        )}
        <button type="button" className="boton-secundario" aria-pressed={t.silencio} onClick={() => ponerT((x) => ({ ...x, silencio: !x.silencio }), t.silencio ? "Vuelve a sonar." : "Toma callada.")}>
          {t.silencio ? "Que suene" : "Callar la toma"}
        </button>
      </div>
    );
  };
  const inspectorFundidos = (clave: string) => {
    const p = fundible(clave);
    if (!p) return null;
    const campo = (l: "fe" | "fs") => {
      const v = (l === "fe" ? p.f.fe : p.f.fs) ?? 0;
      const c = l === "fe" ? p.f.ce : p.f.cs;
      const otro = (l === "fe" ? p.f.fs : p.f.fe) ?? 0;
      const nombre = l === "fe" ? "Fundido de entrada" : "Fundido de salida";
      const ponerSegundos = (s: number) => {
        const n = Math.max(0, Math.min(p.largo - otro, Math.round(s * FRECUENCIA)));
        if (n !== v) ponerFundido(clave, l === "fe" ? { fe: n } : { fs: n }, `${nombre}: ${tiempoMs(n / FRECUENCIA)}. Ctrl + Z lo deshace.`);
      };
      return (
        <div key={l} className="vp-fundido-campo">
          {tactil ? (
            <BarraAncha
              nombre={l === "fe" ? "Entrada" : "Salida"}
              valor={Math.round((v / FRECUENCIA) * 100) / 100}
              min={0}
              max={Math.max(0.05, Math.floor((Math.min(p.largo - otro, 8 * FRECUENCIA) / FRECUENCIA) * 20) / 20)}
              paso={0.05}
              ver={(s) => `${s.toFixed(2).replace(".", ",")} s`}
              onListo={(s) => ponerSegundos(s)}
            />
          ) : (
            <>
              <span>{l === "fe" ? "Entrada" : "Salida"}</span>
              <input
                key={`${clave}-${l}-${v}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={Math.round(((p.largo - otro) / FRECUENCIA) * 1000)}
                step={10}
                defaultValue={Math.round((v / FRECUENCIA) * 1000)}
                aria-label={`${nombre}, en milisegundos`}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                onBlur={(e) => {
                  const ms = Number(e.currentTarget.value);
                  if (Number.isFinite(ms)) ponerSegundos(ms / 1000);
                }}
              />
              <span>ms</span>
            </>
          )}
          <select
            value={c ?? "lineal"}
            disabled={!v}
            aria-label={`Curva del ${nombre.toLowerCase()}`}
            onChange={(e) => {
              const k = e.target.value as Curva;
              ponerFundido(clave, l === "fe" ? { ce: k } : { cs: k }, `Curva ${k === "potencia" ? "de igual potencia" : "lineal"}. Ctrl + Z lo deshace.`);
            }}
          >
            <option value="lineal">Lineal</option>
            <option value="potencia">Igual potencia</option>
          </select>
        </div>
      );
    };
    return (
      <div className="vp-pie-botones vp-fundidos">
        {campo("fe")}
        {campo("fs")}
      </div>
    );
  };
  /** El trozo que arrastras y cuánto lo llevas (fotogramas; ya pegado a la cuadrícula) */
  const [arrastreTrozo, setArrastreTrozo] = useState<{ id: string; ini: number; fin: number; d: number } | null>(null);
  /** Cuánto se mueve el trozo arrastrado con el dedo en `x`: su principio, a la línea más cercana (nunca antes de la canción) */
  const pasoTrozo = (a: Arrastre, x: number) => {
    const t = tomas.find((y) => y.id === a.id);
    if (!t || !a.trozo || pxs <= 0) return 0;
    const ini = t.desde + a.trozo.ini;
    const crudo = ini + ((x - a.x0) / pxs) * FRECUENCIA;
    const im = imantar([crudo], puntero.current?.libre ?? false, new Set([`t:${t.id}`]), a.desfase ?? 0);
    setGuia(im.guia);
    return Math.max(-ini, Math.round(crudo + im.d - ini));
  };
  // Quitar «Al ritmo» de toda la canción (vuelven las originales)
  const copiasRitmo = tomas.filter((t) => esCopiaAlRitmo(t.nombre)).length;
  const [quitandoRitmo, setQuitandoRitmo] = useState(false);
  const quitarRitmo = async () => {
    setAviso(null);
    setNota(null);
    setQuitandoRitmo(true);
    const motivo = await onQuitarAlRitmo();
    setQuitandoRitmo(false);
    if (motivo) setAviso(motivo);
    else setNota("Listo: vuelven a sonar tus tomas originales, sin «Al ritmo».");
  };
  // Las líneas del pulso que se ven: el 1 de cada compás más marcado y, más finas, las de la cuadrícula
  const lineasPulso: { k: string; s: number; como: "uno" | "golpe" | "sub" }[] = [];
  if (pulso && pulso.golpes.length > 1) {
    const g = pulso.golpes;
    const medio = (g[g.length - 1] - g[0]) / (g.length - 1);
    const sub = iman || 1;
    const verGolpes = medio * pxs >= 7;
    const verSub = sub > 1 && (medio * pxs) / sub >= 7;
    if (verGolpes || medio * pulso.compas * pxs >= 7)
      for (let i = 0; i < g.length && g[i] <= verFin; i++) {
        if (g[i] + medio < verIni) continue;
        const uno = (((i - pulso.uno) % pulso.compas) + pulso.compas) % pulso.compas === 0;
        if (uno || verGolpes) lineasPulso.push({ k: `g${i}`, s: g[i], como: uno ? "uno" : "golpe" });
        if (verSub && i + 1 < g.length) for (let k = 1; k < sub; k++) lineasPulso.push({ k: `g${i}-${k}`, s: g[i] + ((g[i + 1] - g[i]) * k) / sub, como: "sub" });
      }
  }

  /** Lo que se mueve con ◀ ▶ al elegir una toma: su carpeta entera (para no descolocar «Lo mejor») o ella sola */
  const unidadSel = tomaSel ? tomas.filter((t) => grupoDeToma(t) === grupoDeToma(tomaSel)) : [];

  // ---- Empujar tomas poco a poco (para que caigan a tiempo): de 10 en 10 ms; muy de cerca, de 1 en 1 ----
  const pasoMs = pxs >= 400 ? 1 : 10;
  const moverMs = (ts: TomaCancion[], ms: number) => {
    if (!ts.length) return;
    // (todas lo mismo; ninguna antes del principio de la canción)
    const d = Math.max(-Math.min(...ts.map((t) => t.desde)), Math.round((ms / 1000) * FRECUENCIA));
    if (d) onSitio(ts.map((t) => ({ id: t.id, desde: t.desde + d })));
    else setAviso("Ya está al principio de la canción: no puede entrar antes.");
  };
  const empujar = (ts: TomaCancion[], que: string) => (
    <div className="vp-pie-botones vp-empujar">
      <span>{que}</span>
      <button type="button" className="boton-secundario" onClick={() => moverMs(ts, -pasoMs)} aria-label={`${que}: ${pasoMs} ms antes`}>
        ◀ {pasoMs} ms
      </button>
      <button type="button" className="boton-secundario" onClick={() => moverMs(ts, pasoMs)} aria-label={`${que}: ${pasoMs} ms después`}>
        {pasoMs} ms ▶
      </button>
    </div>
  );

  // ---- Arrastrar: a la izquierda entra antes; a la derecha, después. Sin mover el dedo, es tocar ----
  const empezar = (e: EventoPuntero<HTMLDivElement>, a: Omit<Arrastre, "x0" | "y0" | "movido" | "lienzoX" | "scroll0">) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const lienzoX = (e.currentTarget.closest(".vp-carril") as HTMLElement | null)?.getBoundingClientRect().left ?? 0;
    arrastre.current = { ...a, x0: e.clientX, y0: e.clientY, lienzoX, scroll0: carriles.current?.scrollLeft ?? 0, movido: false };
    puntero.current = { x: e.clientX, y: e.clientY, libre: e.shiftKey };
  };
  /** Lo que se ha movido el puntero desde que empezó (contando lo que se ha desplazado la vista sola) */
  const dxDe = (a: Arrastre, x: number) => x - a.x0 + ((carriles.current?.scrollLeft ?? 0) - a.scroll0);
  /** Las filas de pistas que se ven (su número en PISTAS), de arriba abajo */
  const filasPistas = pistas.map((p) => PISTAS.findIndex((x) => x.id === p.id));
  /** La fila bajo el puntero: data-fila "p:3" (la pista 3) o "v:1" (la Voz 2) */
  const filaBajo = (x: number, y: number) => {
    for (const el of document.elementsFromPoint(x, y)) if (el instanceof HTMLElement && el.dataset.fila) return el;
    return null;
  };
  /** Empieza a mover (o, con Alt, a copiar) lo elegido; si lo que agarras no estaba elegido, solo eso */
  const empezarGrupo = (e: EventoPuntero<HTMLDivElement>, clave: string, base: { id: string; carpeta: string | null; toque: Toque; grupo: string }) => {
    if (e.button !== 0) return;
    const u = unidades.get(clave);
    if (!u) return;
    const claves = sel.includes(clave) ? sel : [clave];
    if (!sel.includes(clave)) setSel([clave]);
    setRango(null);
    const us = claves.map((k) => unidades.get(k)).filter((x): x is Unidad => !!x);
    const minimo = Math.min(...us.map((x) => Math.min(x.clip ? x.clip.inicio : Infinity, ...x.ts.map((t) => t.desde))));
    e.currentTarget.setPointerCapture(e.pointerId);
    const lienzoX = (e.currentTarget.closest(".vp-carril") as HTMLElement | null)?.getBoundingClientRect().left ?? 0;
    arrastre.current = {
      ...base,
      ids: [],
      desde0: [],
      modo: "grupo",
      x0: e.clientX,
      y0: e.clientY,
      lienzoX,
      scroll0: carriles.current?.scrollLeft ?? 0,
      movido: false,
      clave,
      claves,
      copia: e.altKey,
      filaEl: e.currentTarget.closest<HTMLElement>("[data-fila]"),
      ancla: u.ini,
      anclaFin: u.fin,
      desfase: desfaseDe(u.ini),
      minimo: Number.isFinite(minimo) ? minimo : 0,
    };
    puntero.current = { x: e.clientX, y: e.clientY, libre: e.shiftKey };
  };
  /** A dónde va lo arrastrado con el puntero en (x, y): en el tiempo (con el imán; `libre`, sin él) y de fila */
  const grupoEn = (a: Arrastre, x: number, y: number, libre: boolean): Grupo => {
    let d = pxs > 0 ? (dxDe(a, x) / pxs) * FRECUENCIA : 0;
    // (el imán: el principio de lo que agarras, a la línea más cercana; lo demás va igual de lejos)
    if (a.ancla !== undefined) {
      const im = imantar([a.ancla + d, ...(a.anclaFin !== undefined ? [a.anclaFin + d] : [])], libre, new Set(a.claves ?? []), a.desfase ?? 0);
      d += im.d;
      setGuia(im.guia);
    }
    d = Math.max(-(a.minimo ?? 0), Math.round(d));
    const us = (a.claves ?? []).map((k) => unidades.get(k)).filter((u): u is Unidad => !!u);
    const conClips = us.some((u) => u.clip);
    const conTomas = us.some((u) => !u.clip);
    let filas = 0;
    let dy = 0;
    let prohibido: string | null = null;
    const destino = filaBajo(x, y);
    const origen = a.filaEl;
    const fd = destino?.dataset.fila ?? "";
    const fo = origen?.dataset.fila ?? "";
    if (destino && origen && fd && fo && fd !== fo && !(conClips && conTomas)) {
      const nd = Number(fd.slice(2));
      const no = Number(fo.slice(2));
      if (fd[0] !== fo[0]) prohibido = conClips ? "Una pista no puede ir a una fila de voces." : "Una toma va en una voz, no en una fila de pistas.";
      else if (fd[0] === "p") {
        filas = filasPistas.indexOf(nd) - filasPistas.indexOf(no);
        if (us.some((u) => !u.clip || filasPistas.indexOf(u.clip.pista) + filas < 0 || filasPistas.indexOf(u.clip.pista) + filas >= filasPistas.length))
          prohibido = "Ahí no cabe: no hay tantas filas de pistas.";
      } else {
        filas = nd - no;
        if (us.some((u) => u.ts.some((t) => vozDe(t) + filas < 0 || vozDe(t) + filas >= voces.length))) prohibido = "Ahí no cabe: no hay tantas voces.";
      }
      if (filas && !prohibido) dy = destino.getBoundingClientRect().top - origen.getBoundingClientRect().top;
    }
    // (a una fila con candado no va nada)
    if (!prohibido && filas) {
      const a = [
        ...us.flatMap((u) => (u.clip ? [`p:${filasPistas[filasPistas.indexOf(u.clip.pista) + filas] ?? u.clip.pista}`] : [])),
        ...us.flatMap((u) => u.ts.map((t) => `v:${vozDe(t) + filas}`)),
      ].find((k) => bloqueadas.includes(k));
      if (a) prohibido = `«${nombreFila(a)}» tiene el candado puesto.`;
    }
    return { clave: a.clave ?? "", claves: a.claves ?? [], d, filas, dy, copia: !!a.copia, prohibido };
  };
  /** Suelta lo arrastrado: se mueve (o se copia) de una vez, en un solo paso que se puede deshacer */
  const soltarGrupo = (g: Grupo) => {
    sinClic.current = true;
    if (g.prohibido) return setAviso(`${g.prohibido} No se ha movido nada.`);
    if (!g.d && !g.filas && !g.copia) return;
    const us = g.claves.map((k) => unidades.get(k)).filter((u): u is Unidad => !!u);
    const vozNueva = (t: TomaCancion) => Math.max(0, Math.min(voces.length - 1, vozDe(t) + g.filas));
    const filaNueva = (c: ClipPista) => filasPistas[filasPistas.indexOf(c.pista) + g.filas] ?? c.pista;
    const conTomas = us.filter((u) => !u.clip);
    const conClips = us.flatMap((u) => (u.clip ? [u.clip] : []));
    const cambio: Cambio = {};
    const nuevas: string[] = [];
    let au = auto;
    // «Cerrar hueco»: lo de detrás de donde estaba entra para tapar su hueco y, donde se suelta, lo que hay
    // detrás se corre para hacerle sitio (en sus filas, o en todas). Las flechas lo dejan tal cual.
    let baseT = tomas;
    let baseC = clips;
    let d = g.d;
    const hueco = pref.modo === "hueco" && !g.empuje;
    if (hueco) {
      const a0 = Math.min(...us.map((u) => u.ini));
      const a1 = Math.max(...us.map((u) => u.fin));
      const largo = a1 - a0;
      const movIds = new Set(g.copia ? [] : [...conTomas.flatMap((u) => u.ts.map((t) => t.id)), ...conClips.map((c) => c.id)]);
      const todo = ambito === "todo";
      const origen: Ambito = todo ? { pistas: null, voces: null } : { pistas: new Set(conClips.map((c) => c.pista)), voces: new Set(conTomas.flatMap((u) => u.ts.map((t) => vozDe(t)))) };
      const destino: Ambito = todo ? { pistas: null, voces: null } : { pistas: new Set(conClips.map(filaNueva)), voces: new Set(conTomas.flatMap((u) => u.ts.map(vozNueva))) };
      let P = a0 + g.d;
      if (!g.copia) {
        ({ clips: baseC, tomas: baseT } = correrDesde(baseC, baseT, a1, -largo, origen, movIds));
        au = correrAutomatizacion(au, a1, -largo, origen);
        if (todo || !g.filas) P = P >= a1 ? P - largo : P > a0 ? a0 : P;
      }
      // (si cae dentro de algo, entra antes o después de ello: por la mitad que tenga más cerca)
      const ocupado = [
        ...baseC.filter((c) => !movIds.has(c.id) && (!destino.pistas || destino.pistas.has(c.pista))).map((c) => [c.inicio, c.inicio + c.largo]),
        ...baseT.filter((t) => !movIds.has(t.id) && !t.aparte && (!destino.voces || destino.voces.has(vozDe(t)))).map((t) => [t.desde, t.desde + t.frames]),
      ];
      for (const [ini, fin] of ocupado) if (P > ini && P < fin) P = P - ini < fin - P ? ini : fin;
      P = Math.max(0, Math.round(P));
      ({ clips: baseC, tomas: baseT } = correrDesde(baseC, baseT, P, largo, destino, movIds));
      au = correrAutomatizacion(au, P, largo, destino);
      d = P - a0;
    }
    if (conTomas.length) {
      if (g.copia) {
        const ahora = horaDeAhora();
        const copias = conTomas.flatMap((u, k) => {
          const t = u.copia;
          if (!t) return [];
          // (una toma suelta, de su mismo archivo: sin carpeta, sin «Lo mejor» y sin compartir)
          const { proyecto: _p, trozos: _z, grupo: _g, igualado: _i, movida: _m, aparte: _a, ...resto } = t;
          void [_p, _z, _g, _i, _m, _a];
          const copia: TomaCancion = {
            ...resto,
            id: idNuevo(),
            nombre: `${t.nombre} copia`.slice(0, 40),
            fuente: fuenteDeToma(t),
            lectura: lecturaDeToma(t),
            total: totalDeToma(t),
            desde: Math.max(0, t.desde + d),
            voz: vozNueva(t),
            creada: ahora + k,
          };
          nuevas.push(`t:${copia.id}`);
          return [copia];
        });
        cambio.tomas = [...baseT, ...copias];
      } else {
        const mueven = new Set(conTomas.flatMap((u) => u.ts.map((t) => t.id)));
        cambio.tomas = baseT.map((t) =>
          mueven.has(t.id)
            ? {
                ...t,
                desde: Math.max(0, t.desde + d),
                movida: Math.round((t.movida ?? 0) + (d / FRECUENCIA) * 1000) || undefined,
                voz: vozNueva(t),
                ...(t.trozos ? { trozos: t.trozos.map((z) => ({ ...z, desde: z.desde + d, hasta: z.hasta + d })) } : {}),
              }
            : t,
        );
      }
    }
    if (conClips.length) {
      if (g.copia) {
        const copias = conClips.map((c) => ({ ...c, id: idClip(), inicio: Math.max(0, c.inicio + d), pista: filaNueva(c) }));
        nuevas.push(...copias.map((c) => `p:${c.id}`));
        cambio.clips = [...baseC, ...copias];
      } else {
        const ids = new Set(conClips.map((c) => c.id));
        cambio.clips = baseC.map((c) => (ids.has(c.id) ? { ...c, inicio: Math.max(0, c.inicio + d), pista: filaNueva(c) } : c));
      }
    }
    if (hueco) {
      cambio.tomas ??= baseT;
      cambio.clips ??= baseC;
      if (au !== auto) cambio.auto = au;
    }
    const final = hueco ? cambio : conModo(cambio, new Set(g.copia ? nuevas.map((k) => k.slice(2)) : [...conTomas.flatMap((u) => u.ts.map((t) => t.id)), ...conClips.map((c) => c.id)]));
    void onCambiar(final).then((motivo) => {
      if (motivo) return setAviso(motivo);
      if (hueco && !g.copia) setNota("Movido: lo de detrás de donde estaba ha entrado para no dejar hueco, y donde lo has soltado se ha hecho sitio. Ctrl + Z lo deshace.");
      if (g.copia) {
        setSel(nuevas);
        setElegida(null);
        setNota(nuevas.length > 1 ? `${nuevas.length} copias hechas. Ctrl + Z las quita.` : "Copia hecha (suena con lo demás). Ctrl + Z la quita.");
      }
    });
  };
  /** Cuánto se mueve el borde de un asa con el puntero en `x` (con el imán; `libre`, sin él), sin pasarse */
  const bordeEn = (a: Arrastre, x: number, libre: boolean) => {
    const t = a.clip ? null : tomas.find((y) => y.id === a.id);
    const v = a.clip
      ? { inicio: a.clip.inicio, lectura: a.clip.lectura, largo: a.clip.largo, total: totalDe(a.clip.fuente), semilla: a.clip.semilla }
      : t
        ? { inicio: t.desde, lectura: lecturaDeToma(t), largo: t.frames, total: totalDeToma(t) }
        : null;
    if (!v || pxs <= 0 || !a.lado) return 0;
    let d = (dxDe(a, x) / pxs) * FRECUENCIA;
    const borde = a.lado === "izq" ? v.inicio : v.inicio + v.largo;
    const im = imantar([borde + d], libre, new Set([a.clip ? `p:${a.clip.id}` : `t:${a.id}`]));
    d += im.d;
    setGuia(im.guia);
    return limitarBorde(a.lado, d, v);
  };
  /** El fotograma de la canción bajo el dedo */
  /** Lo que dura el sonido de una fuente de clips (las pistas, o un sonido unido) */
  const totalDe = (f: number) => (f < PISTAS.length ? framesPistas : (framesUnidas[f - PISTAS.length] ?? 0));
  const fotogramaEn = (a: Arrastre, x: number) => (pxs > 0 ? Math.max(0, ((x - a.lienzoX) / pxs) * FRECUENCIA) : 0);
  /** El fotograma de la canción bajo el puntero, con el imán (`libre`: sin él, como con Mayús) */
  const fotogramaBajo = (x: number, libre: boolean, conGuia = false) => {
    const izq = carriles.current?.querySelector(".vp-lienzo")?.getBoundingClientRect().left ?? 0;
    const f = pxs > 0 ? Math.max(0, ((x - izq) / pxs) * FRECUENCIA) : 0;
    const im = imantar([f], libre);
    if (conGuia) setGuia(im.guia);
    return Math.max(0, Math.round(f + im.d));
  };
  /** Cuánto se ha estirado ya un clip (1: nada); las tomas, siempre 1 */
  const factorDe = (clave: string) => (clave.startsWith("p:") ? (clips.find((c) => `p:${c.id}` === clave)?.estiro?.factor ?? 1) : 1);
  /** Empieza a arrastrar el final de algo para que se repita (bucle) o para estirarlo */
  const empezarAlargar = (e: EventoPuntero<HTMLDivElement>, modo: "bucle" | "estirar", clave: string, base: { id: string; carpeta: string | null; toque: Toque; grupo: string }) => {
    const c = clave.startsWith("p:") ? clips.find((x) => `p:${x.id}` === clave) : null;
    const t = c ? null : tomas.find((x) => `t:${x.id}` === clave);
    if (modo === "bucle" && !c) {
      setAviso("El bucle va en los trozos de las pistas (las filas de arriba). Una toma se repite copiándola: Alt + arrastrar o D.");
      sinClic.current = true;
      return;
    }
    if (!c && !t) {
      setAviso("Solo se estiran tomas sueltas: las de una carpeta, no.");
      sinClic.current = true;
      return;
    }
    if (t && (t.trozos || tomas.some((o) => o.id !== t.id && grupoDeToma(o) === grupoDeToma(t)))) {
      setAviso("Solo se estiran tomas sueltas: las de una carpeta, no.");
      sinClic.current = true;
      return;
    }
    if (estirando) return setAviso("Espera a que acabe de estirar lo de antes.");
    setSel([clave]);
    empezar(e, { ...base, modo, ids: [], desde0: [], alargar: { clave, inicio: c ? c.inicio : t!.desde, largo: c ? c.largo : t!.frames } });
  };
  /** Bucle o estirar: lo que duraría con el puntero en `x` (su final se pega a lo que haya cerca; con Mayús, libre), dentro de sus topes */
  const largoEn = (a: Arrastre, x: number, libre: boolean) => {
    const g = a.alargar;
    if (!g || pxs <= 0) return g?.largo ?? 0;
    let fin = g.inicio + g.largo + (dxDe(a, x) / pxs) * FRECUENCIA;
    const im = imantar([fin], libre, new Set([g.clave]));
    fin += im.d;
    setGuia(im.guia);
    const largo = Math.round(fin - g.inicio);
    if (a.modo === "estirar") {
      // (hasta la mitad o el doble de lo que duraba antes de estirarlo nunca)
      const f0 = factorDe(g.clave);
      return Math.max(Math.ceil((g.largo * ESTIRAR_MIN) / f0), Math.min(Math.floor((g.largo * ESTIRAR_MAX) / f0), largo));
    }
    return Math.max(MINIMO_CLIP, Math.min(MAX_BUCLE, largo));
  };
  /** Suelta un bucle (el clip se repite hasta ahí) o un estirado (se estira de verdad: puede tardar un poco) */
  const soltarAlargue = (a: Arrastre, largo: number) => {
    const g = a.alargar;
    if (!g || largo === g.largo) return;
    if (a.modo === "bucle") {
      const c = clips.find((x) => `p:${x.id}` === g.clave);
      if (!c) return;
      const nuevo = clipConBucle(c, largo);
      void onCambiar(conModo({ clips: clips.map((x) => (x.id === c.id ? nuevo : x)) }, new Set([c.id]))).then((m) => {
        if (m) return setAviso(m);
        setNota(nuevo.semilla ? `Se repite: ${textoVueltas(nuevo)}. Ctrl + Z lo deshace.` : "Ya no se repite. Ctrl + Z lo deshace.");
      });
      return;
    }
    const tono = pref.tono;
    const f = (largo / g.largo) * factorDe(g.clave);
    setEstirando({ clave: g.clave, hecho: 0 });
    setNota(null);
    void onEstirar(g.clave, largo, tono, (hecho) => setEstirando({ clave: g.clave, hecho })).then((m) => {
      setEstirando(null);
      if (m) return setAviso(m);
      setNota(
        Math.abs(f - 1) < 0.002
          ? "Como estaba: sin estirar. Ctrl + Z lo deshace."
          : `Estirado a ×${f.toFixed(2).replace(".", ",")} de lo que duraba (${tono ? "conserva el tono" : "cambia la velocidad y el tono"}). Ctrl + Z lo deshace.`,
      );
    });
  };
  const mover = (e: EventoPuntero<HTMLDivElement>) => {
    const a = arrastre.current;
    if (!a) return;
    const dx = e.clientX - a.x0;
    puntero.current = { x: e.clientX, y: e.clientY, libre: e.shiftKey };
    if (a.modo === "fijo" || a.modo === "cortar" || (!a.movido && Math.hypot(dx, e.clientY - a.y0) < UMBRAL)) return;
    if (!a.movido) {
      a.movido = true;
      setAviso(null);
      setNota(null);
      if (a.modo === "mover") setElegida({ id: a.id, carpeta: a.carpeta });
    }
    if (a.modo === "grupo") {
      const g = grupoEn(a, e.clientX, e.clientY, e.shiftKey);
      grupoAhora.current = g;
      setGrupo(g);
    } else if (a.modo === "barrer") setBarrido({ toma: a.id, de: fotogramaEn(a, a.x0), a: fotogramaEn(a, e.clientX) });
    else if (a.modo === "asa" && a.lado) setRecorte({ id: a.clip?.id ?? a.id, lado: a.lado, d: bordeEn(a, e.clientX, e.shiftKey) });
    else if ((a.modo === "bucle" || a.modo === "estirar") && a.alargar) setAlargue({ clave: a.alargar.clave, tipo: a.modo, largo: largoEn(a, e.clientX, e.shiftKey) });
    else if (a.modo === "trozo" && a.trozo) setArrastreTrozo({ id: a.id, ...a.trozo, d: pasoTrozo(a, e.clientX) });
    else if (a.modo === "fundido") setFundidoVivo(fundidoEn(a, e.clientX));
    else setMovida({ ids: a.ids, dx, minimo: Math.min(...a.desde0) });
  };
  const soltar = (e: EventoPuntero<HTMLDivElement>) => {
    soltarAhora(e);
    setGuia(null);
    setFundidoVivo(null);
  };
  const soltarAhora = (e: EventoPuntero<HTMLDivElement>) => {
    const a = arrastre.current;
    const g = grupoAhora.current;
    arrastre.current = null;
    grupoAhora.current = null;
    puntero.current = null;
    setGrupo(null);
    setMovida(null);
    setBarrido(null);
    setRecorte(null);
    setAlargue(null);
    setArrastreTrozo(null);
    if (!a) return;
    if (a.modo === "bucle" || a.modo === "estirar") {
      sinClic.current = true;
      if (a.movido) soltarAlargue(a, largoEn(a, e.clientX, e.shiftKey));
      return;
    }
    if (a.modo === "grupo" && a.movido) {
      if (g) soltarGrupo(g);
      return;
    }
    // (un clic sin arrastrar: queda elegido solo eso)
    if (a.modo === "grupo" && a.clave) setSel([a.clave]);
    // Un fundido: el de entrada o el de salida, como quedó; el cruzado, con lo arrastrado (un toque: 40 ms)
    if (a.modo === "fundido" && a.fundido) {
      sinClic.current = true;
      const fd = a.fundido;
      const v = a.movido ? fundidoEn(a, e.clientX) : null;
      if (fd.lado === "cruce") {
        if (fd.otra) cruzarAqui(fd.otra, fd.clave, v?.cruce ?? CRUZADO_CORTO * 2);
        return;
      }
      if (!v) return;
      elegirParaFundido(fd.clave);
      const n = fd.lado === "fe" ? (v.fe ?? 0) : (v.fs ?? 0);
      ponerFundido(
        fd.clave,
        fd.lado === "fe" ? { fe: n } : { fs: n },
        n ? `Fundido de ${fd.lado === "fe" ? "entrada" : "salida"}: ${tiempoMs(n / FRECUENCIA)}. Ctrl + Z lo deshace.` : "Fundido quitado. Ctrl + Z lo devuelve.",
      );
      return;
    }
    if (a.modo === "trozo" && a.movido) {
      const t = tomas.find((x) => x.id === a.id);
      const d = pasoTrozo(a, e.clientX);
      setElegida({ id: a.id, carpeta: null });
      if (t && a.trozo && d) moverPieza(t, a.trozo, d);
      else if (t && a.trozo) setPieza({ id: t.id, ...a.trozo });
      return;
    }
    // La tijera en un clip de pista: queda partido en dos justo ahí (el de la derecha sigue leyendo donde tocaba)
    // (si el clip está entre lo elegido, se cortan todos los elegidos que cruzan ese instante; con Alt al
    // empezar, en trozos iguales: el primero hasta donde tocas, y los demás igual de largos)
    if (a.modo === "cortar" && a.clip) {
      const c = a.clip;
      const en = fotogramaBajo(e.clientX, e.shiftKey);
      onIr(en / FRECUENCIA);
      sinClic.current = true;
      const clave = `p:${c.id}`;
      const objetivos = new Set(sel.includes(clave) ? clips.filter((x) => sel.includes(`p:${x.id}`)).map((x) => x.id) : [c.id]);
      if (!sel.includes(clave)) setSel([clave]);
      let lista: ClipPista[];
      if (a.copia) {
        const L = en - c.inicio;
        lista = clips.flatMap((x) => (objetivos.has(x.id) ? partesIguales(x, L, idClip) : [x]));
      } else lista = partirClipsEn(clips, en, (x) => objetivos.has(x.id), idClip).clips;
      const partidos = lista.length - clips.length;
      if (!partidos) return setAviso("Ahí no hay nada que cortar: justo en un borde no se corta.");
      void onCambiar({ clips: lista }).then((m) => (m ? setAviso(m) : setNota(`${a.copia ? "Partido en trozos iguales" : "Cortado"}: ${partidos + objetivos.size} trozos. Ctrl + Z lo deshace.`)));
      return;
    }
    // La tijera: corta la toma justo donde tocas (y la línea va ahí)
    if (a.modo === "cortar") {
      const t = tomas.find((x) => x.id === a.id);
      if (!t) return;
      if (a.carpeta) {
        tocar("carpeta", a.id, a.carpeta);
        return setNota("Corta dentro de la carpeta, en la toma que quieras.");
      }
      if (t.trozos) return setAviso("«Lo mejor» no se corta: corta las tomas de su carpeta.");
      const en = fotogramaBajo(e.clientX, e.shiftKey);
      onIr(en / FRECUENCIA);
      setElegida({ id: t.id, carpeta: null });
      if (a.copia) {
        // (Alt: cortes iguales, el primero donde tocas)
        let n: TomaCancion = t;
        for (const k of cortesIguales(t.frames, en - t.desde)) n = conCorte(n, k) ?? n;
        if (n === t) return setAviso("Ahí no se puede cortar en trozos iguales: muy cerca del borde.");
        void onCambiar({ tomas: tomas.map((x) => (x.id === t.id ? n : x)) }).then((m) => (m ? setAviso(m) : setNota(`Cortada en ${(n.cortes?.length ?? 0) + 1} trozos iguales.`)));
        return;
      }
      void editar(t.id, { tipo: "cortar", en: Math.round(en - t.desde) });
      return;
    }
    if (a.modo === "asa") {
      if (!a.movido || !a.lado) return;
      sinClic.current = true;
      const d = bordeEn(a, e.clientX, e.shiftKey);
      if (!d) return;
      const lado = a.lado;
      // (como un clip: el sonido no se toca; sacando el borde otra vez, vuelve lo que había)
      if (a.clip) {
        const c = a.clip;
        void onCambiar(conModo({ clips: clips.map((x) => (x.id === c.id ? clipRecortado(x, lado, d, totalDe(x.fuente)) : x)) }, new Set([c.id]))).then((m) => m && setAviso(m));
        return;
      }
      const t = tomas.find((x) => x.id === a.id);
      if (t) void editar(t.id, lado === "izq" ? { tipo: "recortar", ini: d, fin: t.frames } : { tipo: "recortar", ini: 0, fin: t.frames + d });
      return;
    }
    // Tocar dentro de la toma elegida: la línea va ahí y, si está cortada, se elige ese trozo
    const ya = !a.movido && !a.carpeta && elegida?.id === a.id && !elegida.carpeta ? tomas.find((t) => t.id === a.id && !t.trozos) : undefined;
    if (ya) {
      const en = fotogramaEn(a, e.clientX);
      onIr(en / FRECUENCIA);
      const trozos = piezasDe(ya);
      const p = trozos.find((x) => en - ya.desde >= x.ini && en - ya.desde < x.fin);
      setPieza(p && trozos.length > 1 ? { id: ya.id, ...p } : null);
      return;
    }
    // Tocar un trozo iluminado (lo que ha subido a «Lo mejor»): se quita de ahí
    if (!a.movido && a.toque === "dentro") {
      const en = fotogramaEn(a, e.clientX);
      const z = tomas.find((t) => t.trozos && grupoDeToma(t) === a.grupo)?.trozos?.find((x) => x.toma === a.id && en >= x.desde && en < x.hasta);
      if (z) {
        setElegida(null);
        setAviso(null);
        setComponiendo(true);
        void onQuitarTrozo(a.grupo, z).then((motivo) => {
          setComponiendo(false);
          if (motivo) setAviso(motivo);
          else setNota("Quitado de «Lo mejor»: ahí ya no suena ese trozo.");
        });
        return;
      }
    }
    if (!a.movido) return tocar(a.toque, a.id, a.carpeta);
    if (a.modo === "barrer") {
      const de = fotogramaEn(a, a.x0);
      const hasta = fotogramaEn(a, e.clientX);
      setElegida(null);
      setComponiendo(true);
      void onTrozo(a.grupo, { toma: a.id, desde: Math.min(de, hasta), hasta: Math.max(de, hasta) }).then((motivo) => {
        setComponiendo(false);
        if (motivo) setAviso(motivo);
        else setNota("Ha subido a «Lo mejor»: suena solo lo iluminado. Pasa el dedo por más trozos, de esta toma o de otra, para sumarlos; toca uno iluminado para quitarlo.");
      });
      return;
    }
    // (todas lo mismo; ninguna antes del principio de la canción)
    const paso = pxs > 0 ? Math.max(-Math.min(...a.desde0), Math.round(((e.clientX - a.x0) / pxs) * FRECUENCIA)) : 0;
    if (paso) onSitio(a.ids.map((id, k) => ({ id, desde: a.desde0[k] + paso })));
    setElegida({ id: a.id, carpeta: a.carpeta });
  };
  const cancelar = () => {
    arrastre.current = null;
    setGuia(null);
    setFundidoVivo(null);
    grupoAhora.current = null;
    puntero.current = null;
    setGrupo(null);
    setArrastreTrozo(null);
    setMovida(null);
    setBarrido(null);
    setRecorte(null);
    setAlargue(null);
    setRect(null);
    const g = gestoRango.current;
    gestoRango.current = null;
    if (g) setRango(g.antes);
    setRangoVista(null);
    setMarcando(false);
  };
  /** Un cambio en una toma (recortar, cortar, borrar un trozo) o deshacer el último */
  /** `luego`: el trozo que queda elegido si sale bien (al mover uno, sigue elegido en su sitio nuevo) */
  const editar = async (id: string | null, e: Edicion | null, luego?: { ini: number; fin: number }) => {
    setAviso(null);
    setNota(null);
    setEditando(true);
    const motivo = id && e ? await onEditar(id, e) : await onDeshacer();
    setEditando(false);
    setPieza(id && luego && !motivo ? { id, ...luego } : null);
    if (motivo) setAviso(motivo);
  };
  /** Mover el trozo elegido `d` fotogramas, entero (sin estirarlo); sigue elegido en su sitio nuevo */
  const moverPieza = (t: TomaCancion, p: { ini: number; fin: number }, d: number) => {
    const paso = Math.max(-(t.desde + p.ini), Math.round(d));
    if (!paso) return setAviso("Ya está al principio de la canción: no puede entrar antes.");
    const total = Math.max(t.frames, p.ini + paso + (p.fin - p.ini)) - Math.min(0, p.ini + paso);
    void editar(t.id, { tipo: "mover", ini: p.ini, fin: p.fin, d: paso }, trozoMovido(p.ini, p.fin, paso, total));
  };
  /** El principio del trozo, a la línea más cercana de la cuadrícula (sin imán, al golpe más cercano) */
  const alGolpe = (t: TomaCancion, p: { ini: number; fin: number }) => {
    const puntos = rejilla.length ? rejilla : pulso ? puntosRejilla(pulso.golpes, 1) : [];
    if (!puntos.length) return setAviso("Aún no sé el ritmo de la base: espera a que lo encuentre.");
    const ini = t.desde + p.ini;
    const d = alaRejilla(ini, puntos) - ini;
    if (!d) return setNota("Ya está en su golpe.");
    moverPieza(t, p, d);
  };
  /** Borrar la toma elegida entera: se va de la vista y la flecha ↶ la recupera */
  const borrarToma = async (t: TomaCancion) => {
    setAviso(null);
    setNota(null);
    setEditando(true);
    const motivo = await onBorrar(t.id);
    setEditando(false);
    setPieza(null);
    if (motivo) return setAviso(motivo);
    setElegida(null);
    setNota(`«${t.nombre}» borrada. Si te has equivocado, la flecha ↶ de arriba la recupera.`);
  };
  /** Dónde empieza una toma ahora (mientras se arrastra, donde va el dedo) */
  const desdeDe = (t: TomaCancion) => (movida?.ids.includes(t.id) && pxs > 0 ? t.desde + Math.max(-movida.minimo, (movida.dx / pxs) * FRECUENCIA) : t.desde);

  // Tocar la regla o una pista (no una toma): la canción va ahí
  const irAlToque = (e: EventoRaton<HTMLDivElement>) => {
    if (sinClic.current) {
      sinClic.current = false;
      return;
    }
    if ((e.target as HTMLElement).closest(".vp-bloque") || pxs <= 0) return;
    // (un clic en un sitio vacío deja de elegir lo elegido)
    if (!(e.target as HTMLElement).closest(".vp-clip, .vp-regla")) {
      setSel([]);
      setRango(null);
    }
    const caja = e.currentTarget.getBoundingClientRect();
    onIr(Math.max(0, Math.min(duracion, (e.clientX - caja.left) / pxs)));
  };

  /** Tocar una toma de una carpeta abierta: pasa a ser la que suena (si ya suena, se ven sus mandos) */
  const elegirToma = async (t: TomaCancion) => {
    setAviso(null);
    setNota(null);
    if (t.aparte) {
      const motivo = await onElegir(t.id);
      if (motivo) return setAviso(motivo);
    }
    setElegida({ id: t.id, carpeta: null });
  };

  /** Tocar (sin arrastrar) una carpeta, una toma de una carpeta abierta o una toma suelta */
  const tocar = (toque: Toque, id: string, carpeta: string | null) => {
    setAviso(null);
    setNota(null);
    if (toque === "carpeta" && carpeta) {
      const g = tomas.filter((t) => grupoDeToma(t) === carpeta);
      if (!abiertos.has(carpeta) && g.length) verTrozo(Math.min(...g.map((t) => t.desde)) / FRECUENCIA, Math.max(...g.map((t) => t.desde + t.frames)) / FRECUENCIA);
      abrirCarpeta(carpeta);
      setElegida({ id, carpeta });
    } else if (toque === "dentro") {
      const t = tomas.find((x) => x.id === id);
      if (t) void elegirToma(t);
    } else if (toque === "clip") setElegida(null);
    else setElegida({ id, carpeta: null });
  };

  // La regla: solo las marcas de lo que se ve (de cerca, en toda la canción serían miles)
  const paso = pxs > 0 ? pasoDeRegla(pxs) : 0;
  const marcas: number[] = [];
  if (paso) for (let k = Math.max(0, Math.floor(verIni / paso)); k * paso <= Math.min(duracion, verFin); k++) marcas.push(k);
  // Con el pulso, la regla va en compases (como en los estudios): el número de cada compás (uno de cada
  // 2, 4… si van muy juntos) y, de cerca, una rayita en cada tiempo (con su número si cabe)
  const compases: { n: number; s: number }[] = [];
  const tiempos: { s: number; texto: string | null }[] = [];
  if (pulso && pulso.golpes.length > 1) {
    const g = pulso.golpes;
    const nC = Math.max(1, pulso.compas);
    const medio = (g[g.length - 1] - g[0]) / (g.length - 1);
    let cada = 1;
    while (cada * medio * nC * pxs < 34 && cada < 1024) cada *= 2;
    const conNumero = medio * pxs >= 44;
    for (let k = ((pulso.uno % nC) + nC) % nC; k < g.length && g[k] <= verFin; k += nC) {
      if (g[k] + medio * nC < verIni) continue;
      const n = Math.floor((k - pulso.uno) / nC) + 1;
      if ((((n - 1) % cada) + cada) % cada === 0) compases.push({ n, s: g[k] });
    }
    if (medio * pxs >= 10)
      for (let k = 0; k < g.length && g[k] <= verFin; k++) {
        const t = (((k - pulso.uno) % nC) + nC) % nC;
        if (g[k] < verIni || t === 0) continue;
        tiempos.push({ s: g[k], texto: conNumero ? `${Math.floor((k - pulso.uno) / nC) + 1}.${t + 1}` : null });
      }
  }

  /** Lo que se elige con el Puntero al tocar un bloque: la carpeta cerrada entera, o esa toma */
  const claveDe = (t: TomaCancion, o: Pick<ComoBloque, "carpeta">) => (o.carpeta ? `c:${o.carpeta}` : `t:${t.id}`);
  /** El desplazamiento de lo arrastrado, para enseñarlo encima («+0,250 s», «−12 ms») */
  const textoDesplazado = (g: Grupo) => {
    const ms = Math.round((g.d / FRECUENCIA) * 1000);
    const t = Math.abs(ms) < 1000 ? `${Math.abs(ms)} ms` : `${(Math.abs(ms) / 1000).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 3 })} s`;
    return `${g.copia ? "Copia " : ""}${ms < 0 ? "−" : "+"}${t}${g.filas ? ` · ${g.filas > 0 ? "↓" : "↑"} ${Math.abs(g.filas)}` : ""}`;
  };
  /** Cómo se ve algo que se arrastra: movido (o su copia) y, si no puede ir ahí, en rojo */
  const estiloArrastre = (clave: string): CSSProperties | undefined =>
    grupo?.claves.includes(clave) && pxs > 0 ? { transform: `translate(${(grupo.d / FRECUENCIA) * pxs}px, ${grupo.dy}px)` } : undefined;
  const claseArrastre = (clave: string) =>
    `${sel.includes(clave) ? " sel" : ""}${grupo?.claves.includes(clave) ? ` arrastrado${grupo.prohibido ? " prohibido" : ""}${grupo.copia ? " copiando" : ""}` : ""}`;

  /** Un bloque en su sitio: `ts`, lo que se mueve con él (la carpeta entera o él solo) */
  // ---- Doble toque (o doble clic) en una toma o un trozo de pista: abre abajo su editor en grande ----
  // (con el dedo, el iPad no avisa del doble clic: se cuentan los toques a mano, también con el ratón)
  const toqueAhora = useRef<{ x: number; y: number; t: number } | null>(null);
  const toqueAntes = useRef<{ clave: string; x: number; y: number; t: number } | null>(null);
  const bajaToque = (e: EventoPuntero<HTMLElement>) => {
    toqueAhora.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
  };
  /** Si con este toque ya van dos seguidos en lo mismo (sin arrastrar) */
  const subeToque = (e: EventoPuntero<HTMLElement>, clave: string) => {
    const i = toqueAhora.current;
    toqueAhora.current = null;
    if (!i || Math.hypot(e.clientX - i.x, e.clientY - i.y) > (e.pointerType === "mouse" ? 5 : 14) || e.timeStamp - i.t > 500) {
      toqueAntes.current = null;
      return false;
    }
    const a = toqueAntes.current;
    if (a && a.clave === clave && e.timeStamp - a.t < 550 && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 40) {
      toqueAntes.current = null;
      return true;
    }
    toqueAntes.current = { clave, x: e.clientX, y: e.clientY, t: e.timeStamp };
    return false;
  };
  /** Dos toques en una toma: una de voz se abre en «Afinar»; una de piano, en «Notas»; «Lo mejor», en «Cortar» */
  const dobleEnToma = (t: TomaCancion) => (t.trozos ? abrirCorte(`v:${vozDe(t)}`, `t:${t.id}`) : abrirNotas(t));

  const bloque = (t0: TomaCancion, o: ComoBloque) => {
    // (mientras sacas o metes un borde, se ve ya como quedará: con lo que vuelve de su archivo)
    const t = recorte?.id === t0.id && !o.carpeta ? tomaRecortada(t0, recorte.lado, recorte.d) : t0;
    const clave = claveDe(t0, o);
    const izq = (desdeDe(t) / FRECUENCIA) * pxs;
    const copiando = grupo?.copia && grupo.claves.includes(clave);
    // (estirándola: lo que duraría y, mientras se estira de verdad, por dónde va)
    const al = alargue?.clave === clave && alargue.tipo === "estirar" ? alargue : null;
    const est = estirando?.clave === clave ? estirando : null;
    return (
      <Fragment key={t0.id}>
        {copiando && <div className="vp-sombra" style={{ left: izq, width: Math.max(4, (t.frames / FRECUENCIA) * pxs) }} aria-hidden="true" />}
        <div
          className={`vp-bloque${o.clase ?? ""}${tocada(t) ? " de-piano" : ""}${t.aparte ? " aparte" : ""}${t.silencio ? " callada" : ""}${elegida?.id === t.id && elegida.carpeta === o.carpeta ? " elegida" : ""}${movida?.ids.includes(t.id) ? " moviendo" : ""}${claseArrastre(clave)}`}
          style={{ left: izq, width: Math.max(4, ((al ? al.largo : t.frames) / FRECUENCIA) * pxs), "--izq": `${izq}px`, ...estiloArrastre(clave) } as CSSProperties}
          data-unidad={clave}
          onPointerDown={(e) => {
            // En un asa (o una esquina de abajo), se recorta ese borde. Con la tijera, se corta donde tocas.
            // Con el Puntero: Mayús + clic elige o deja de elegir; en una toma cortada, se mueve el trozo que
            // agarras; si no, se mueve lo elegido (con Alt al empezar, se copia). Con ★, se elige lo mejor
            // (el botón derecho abre el menú: ver onContextMenu de los carriles)
            bajaToque(e);
            if (e.button === 2 || herramienta === "rango" || (e.ctrlKey && e.pointerType === "mouse")) return;
            // (con candado: se elige, pero no se mueve ni se edita)
            if (pararPorCandado(e, clave)) return;
            const lado = (e.target as HTMLElement).dataset.lado;
            const en = pxs > 0 ? ((e.clientX - e.currentTarget.getBoundingClientRect().left) / pxs) * FRECUENCIA : -1;
            const piezas = !o.carpeta && !t.trozos ? piezasDe(t) : [];
            const agarrada = herramienta === "mover" && piezas.length > 1 ? piezas.find((x) => en >= x.ini && en < x.fin) : undefined;
            const trozo = agarrada ?? (!o.carpeta && piezaSel?.id === t.id && en >= piezaSel.ini && en < piezaSel.fin ? { ini: piezaSel.ini, fin: piezaSel.fin } : undefined);
            const base = { id: t.id, grupo: grupoDeToma(t), toque: o.toque };
            const fdo = (e.target as HTMLElement).dataset.fundido;
            // (Bucle y Estirar: la herramienta, o Alt en la esquina de abajo a la derecha para estirar)
            if (herramienta === "bucle" || herramienta === "estirar") return empezarAlargar(e, herramienta, o.carpeta ? `c:${o.carpeta}` : clave, { ...base, carpeta: null });
            if (lado === "der" && e.altKey && !o.carpeta) return empezarAlargar(e, "estirar", clave, { ...base, carpeta: null });
            if ((fdo === "fe" || fdo === "fs") && !o.carpeta) return empezar(e, { ...base, carpeta: null, modo: "fundido", ids: [t.id], desde0: [t.desde], fundido: { lado: fdo, clave } });
            if (herramienta === "fundido") return empezarFundido(e, o.carpeta ? `c:${o.carpeta}` : clave, { ...base, carpeta: null, ids: [t.id], desde0: [t.desde] });
            // (con la mano y la zona de rango puesta: en la mitad de abajo, lejos de las esquinas, se marca un rango)
            if (herramienta === "mover" && pref.zonaRango && !lado && !e.shiftKey && e.clientY - e.currentTarget.getBoundingClientRect().top > e.currentTarget.getBoundingClientRect().height / 2)
              return empezarRango(e, "nuevo");
            const enCarpeta = herramienta === "mover" && o.toque === "dentro" && !t.trozos;
            const conPuntero = lado !== "izq" && lado !== "der" && herramienta === "mover" && e.button === 0 && (o.modo === "mover" || enCarpeta);
            // (Mayús al empezar: elige o deja de elegir, también en una toma cortada)
            if (conPuntero && e.shiftKey) {
              setSel((ya) => (ya.includes(clave) ? ya.filter((k) => k !== clave) : [...ya, clave]));
              return;
            }
            if (conPuntero && !trozo) return empezarGrupo(e, clave, { ...base, carpeta: o.carpeta });
            empezar(
              e,
              lado === "izq" || lado === "der"
                ? { ...base, carpeta: null, modo: "asa", lado, frames: t.frames, ids: [t.id], desde0: [t.desde] }
                : herramienta === "cortar"
                  ? { ...base, carpeta: o.carpeta, modo: "cortar", ids: [t.id], desde0: [t.desde], copia: e.altKey }
                  : trozo
                    ? { ...base, carpeta: null, modo: "trozo", trozo, ids: [t.id], desde0: [t.desde] }
                    : { ...base, carpeta: o.carpeta, modo: o.modo, ids: o.ts.map((x) => x.id), desde0: o.ts.map((x) => x.desde) },
            );
          }}
          onPointerMove={mover}
          onPointerUp={(e) => {
            soltar(e);
            if (herramienta === "mover" && subeToque(e, `t:${t0.id}`)) dobleEnToma(t0);
          }}
          onPointerCancel={cancelar}
          onLostPointerCapture={() => arrastre.current && cancelar()}
          role="button"
          tabIndex={0}
          aria-label={o.etiqueta}
          aria-expanded={o.abierta}
          aria-pressed={sel.includes(clave)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setSel([clave]);
              tocar(o.toque, t.id, o.carpeta);
            }
          }}
        >
          {ondas[claveOnda(t)] && (
            <Onda
              ondas={ondas[claveOnda(t)]}
              pxs={pxs}
              desde={desdeDe(t) / FRECUENCIA}
              lectura={lecturaDeToma(t) / FRECUENCIA}
              largo={t.frames / FRECUENCIA}
              ini={verIni}
              fin={verFin}
              k={altoOnda * (t.silencio ? 1 : t.volumen)}
            />
          )}
          {ondas[claveOnda(t)]?.notas && (
            <Notas
              notas={ondas[claveOnda(t)].notas!}
              pxs={pxs}
              desde={desdeDe(t) / FRECUENCIA}
              lectura={lecturaDeToma(t) / FRECUENCIA}
              largo={t.frames / FRECUENCIA}
              ini={verIni}
              fin={verFin}
            />
          )}
          <span className="vp-bloque-nombre">
            {t.musico && <Iniciales nombre={t.musico.nombre} uid={t.musico.uid} />}
            {o.rotulo}
          </span>
          {o.cuenta && <span className="vp-cuenta">{o.cuenta}</span>}
          {grupo?.clave === clave && <span className="vp-desplazado">{textoDesplazado(grupo)}</span>}
          {al && (
            <>
              <span className="vp-estirado-vivo" aria-hidden="true" />
              <span className="vp-desplazado">
                ×{(al.largo / t0.frames).toFixed(2).replace(".", ",")} · dura {tiempoMs(al.largo / FRECUENCIA)}
              </span>
            </>
          )}
          {est && <span className="vp-desplazado">Estirando… {Math.round(est.hecho * 100)} %</span>}
          {!o.carpeta && !t.trozos && (
            <>
              {(t.cortes ?? []).map((c) => (
                <span key={c} className="vp-corte" style={{ left: (c / FRECUENCIA) * pxs }} aria-hidden="true" />
              ))}
              {piezaSel?.id === t.id && (
                <span
                  className={`vp-pieza${arrastreTrozo?.id === t.id ? " dejada" : ""}`}
                  style={{ left: (piezaSel.ini / FRECUENCIA) * pxs, width: ((piezaSel.fin - piezaSel.ini) / FRECUENCIA) * pxs }}
                  aria-hidden="true"
                />
              )}
              {arrastreTrozo?.id === t.id && (
                <span
                  className="vp-pieza vp-fantasma"
                  style={{ left: ((arrastreTrozo.ini + arrastreTrozo.d) / FRECUENCIA) * pxs, width: ((arrastreTrozo.fin - arrastreTrozo.ini) / FRECUENCIA) * pxs }}
                  aria-hidden="true"
                >
                  <span>
                    {arrastreTrozo.d > 0 ? "+" : ""}
                    {Math.round((arrastreTrozo.d / FRECUENCIA) * 1000)} ms
                  </span>
                </span>
              )}
              {recorte?.id === t.id && <span className="vp-desplazado">Dura {tiempoMs(t.frames / FRECUENCIA)}</span>}
              {capaFundidos(clave, t.frames, t)}
              {elegida?.id === t.id && !elegida.carpeta ? (
                <>
                  <span className="vp-asa izq" data-lado="izq" aria-hidden="true" />
                  <span className="vp-asa der" data-lado="der" aria-hidden="true" />
                </>
              ) : (
                <>
                  <span className="vp-esquina izq" data-lado="izq" title="Arrastra para recortar o recuperar el principio" aria-hidden="true" />
                  <span className="vp-esquina der" data-lado="der" title="Arrastra para recortar o recuperar el final" aria-hidden="true" />
                </>
              )}
            </>
          )}
        </div>
      </Fragment>
    );
  };

  /** El nombre de una pista (de la que sale el sonido de un clip) */
  const nombreFuente = (f: number) => (f >= PISTAS.length ? "Unido" : (pistas.find((p) => p.id === PISTAS[f]?.id)?.nombre ?? PISTAS[f]?.nombre ?? "Pista"));
  /** Un clip de una pista en su fila: se elige, se mueve (con Alt, se copia), se recorta por sus esquinas y se corta con la tijera */
  /** El candado de la cabecera de una fila */
  const botonCandado = (fila: string) => {
    const si = bloqueadas.includes(fila);
    return (
      <button
        type="button"
        className="vp-ms candado"
        aria-pressed={si}
        disabled={terminado}
        onClick={() => {
          onBloquear(fila, !si);
          setAviso(null);
          setNota(
            si ? `«${nombreFila(fila)}» ya no tiene candado: se puede cambiar.` : `Candado puesto en «${nombreFila(fila)}»: sus trozos, sus tomas y su automatización no se mueven ni se cambian.`,
          );
        }}
        aria-label={si ? `Quitar el candado de ${nombreFila(fila)}` : `Poner el candado a ${nombreFila(fila)}`}
        title={si ? "Quitar el candado" : "Candado: que no se cambie nada de esta fila"}
      >
        <IconoCandado cerrado={si} />
      </button>
    );
  };
  /** Un toque en algo de una fila con candado: solo se elige (con Mayús, se añade o se quita) y sale el aviso */
  const pararPorCandado = (e: EventoPuntero<HTMLDivElement>, clave: string) => {
    const f = filaDeClave(clave);
    if (!conCandado(f)) return false;
    e.stopPropagation();
    sinClic.current = true;
    setSel((ya) => (e.shiftKey ? (ya.includes(clave) ? ya.filter((k) => k !== clave) : [...ya, clave]) : [clave]));
    setAviso(avisoCandado(f!));
    return true;
  };
  const clipVista = (c0: ClipPista) => {
    const clave = `p:${c0.id}`;
    // (mientras se arrastra: recortado, con su bucle hasta donde va, o lo que duraría estirado)
    const al = alargue?.clave === clave ? alargue : null;
    const c = recorte?.id === c0.id ? clipRecortado(c0, recorte.lado, recorte.d, totalDe(c0.fuente)) : al?.tipo === "bucle" ? clipConBucle(c0, al.largo) : c0;
    const izq = (c.inicio / FRECUENCIA) * pxs;
    const ancho = Math.max(3, ((al?.tipo === "estirar" ? al.largo : c.largo) / FRECUENCIA) * pxs);
    const o = ondasFuentes[c.fuente];
    const nombreC = c.nombre ?? nombreFuente(c.estiro ? c.estiro.fuente : c.fuente);
    const est = estirando?.clave === clave ? estirando : null;
    // Con bucle: cada vuelta con su onda (las que se ven) y una raya donde empieza cada una
    // (la onda, como suena: con su ganancia; y tan alta como se haya pedido)
    const kOnda = altoOnda * (c.callado ? 1 : gananciaDeClip(c));
    const vueltas = c.semilla ? vueltasDe(c).filter((v) => (v.inicio + v.largo) / FRECUENCIA >= verIni && v.inicio / FRECUENCIA <= verFin) : null;
    return (
      <Fragment key={c0.id}>
        {grupo?.copia && grupo.claves.includes(clave) && <div className="vp-sombra" style={{ left: izq, width: ancho }} aria-hidden="true" />}
        <div
          className={`vp-region vp-clip${c0.callado ? " callada" : ""}${conCandado(`p:${c0.pista}`) ? " con-candado" : ""}${claseArrastre(clave)}`}
          style={{ left: izq, width: ancho, "--izq": `${izq}px`, ...estiloArrastre(clave) } as CSSProperties}
          data-unidad={clave}
          role="button"
          aria-label={`${nombreC}, de ${tiempoFino(c.inicio / FRECUENCIA)} a ${tiempoFino((c.inicio + c.largo) / FRECUENCIA)} s: arrástralo para moverlo; con Alt, para copiarlo`}
          aria-pressed={sel.includes(clave)}
          onPointerDown={(e) => {
            // (el botón derecho abre el menú: ver onContextMenu de los carriles)
            bajaToque(e);
            if (e.button === 2 || herramienta === "rango" || (e.ctrlKey && e.pointerType === "mouse")) return;
            // (con candado: se elige, pero no se mueve ni se edita)
            if (pararPorCandado(e, clave)) return;
            const dato = (e.target as HTMLElement).dataset;
            const lado = dato.lado;
            const base = { id: c0.id, carpeta: null, toque: "clip" as const, grupo: "" };
            const fdo = dato.fundido;
            // (primero la herramienta que tengas; con la mano, las asas: Alt + la de salida, bucle; Alt + la esquina de abajo a la derecha, estirar)
            if (herramienta === "bucle" || herramienta === "estirar") return empezarAlargar(e, herramienta, clave, base);
            if (herramienta === "fundido") return empezarFundido(e, clave, { ...base, ids: [], desde0: [] });
            if (dato.bucle !== undefined || (fdo === "fs" && e.altKey)) return empezarAlargar(e, "bucle", clave, base);
            if (lado === "der" && e.altKey) return empezarAlargar(e, "estirar", clave, base);
            if (fdo === "fe" || fdo === "fs") return empezar(e, { ...base, modo: "fundido", ids: [], desde0: [], fundido: { lado: fdo, clave } });
            if (lado === "izq" || lado === "der") return empezar(e, { ...base, modo: "asa", lado, ids: [], desde0: [], clip: c0 });
            if (herramienta === "mover" && pref.zonaRango && !e.shiftKey && e.clientY - e.currentTarget.getBoundingClientRect().top > e.currentTarget.getBoundingClientRect().height / 2)
              return empezarRango(e, "nuevo");
            if (herramienta === "cortar") return empezar(e, { ...base, modo: "cortar", ids: [], desde0: [], clip: c0, copia: e.altKey });
            if (e.shiftKey) {
              setSel((ya) => (ya.includes(clave) ? ya.filter((k) => k !== clave) : [...ya, clave]));
              sinClic.current = true;
              return;
            }
            empezarGrupo(e, clave, base);
          }}
          onPointerMove={mover}
          onPointerUp={(e) => {
            soltar(e);
            // (dos toques: su fila en grande, en «Cortar»)
            if (herramienta === "mover" && subeToque(e, clave)) abrirCorte(`p:${c0.pista}`, clave);
          }}
          onPointerCancel={cancelar}
          onLostPointerCapture={() => arrastre.current && cancelar()}
        >
          <span className="vp-region-nombre">
            {c.semilla && <span aria-hidden="true">↻ </span>}
            {nombreC}
            {c.estiro && <span className="vp-region-marca"> ×{c.estiro.factor.toFixed(2).replace(".", ",")}</span>}
            {!!c.ganancia && <span className="vp-region-marca"> {textoDb(gananciaDeClip({ ganancia: c.ganancia }))}</span>}
            {c.callado && <span className="vp-region-marca"> · callado</span>}
          </span>
          {o &&
            (vueltas ? (
              vueltas.map((v, i) => (
                <div
                  key={v.inicio}
                  className={`vp-vuelta${v.inicio > c.inicio ? " sigue" : ""}`}
                  style={{ left: ((v.inicio - c.inicio) / FRECUENCIA) * pxs, width: (v.largo / FRECUENCIA) * pxs }}
                  aria-hidden="true"
                >
                  {i < 64 && <Onda ondas={o} pxs={pxs} desde={v.inicio / FRECUENCIA} lectura={v.lectura / FRECUENCIA} largo={v.largo / FRECUENCIA} ini={verIni} fin={verFin} k={kOnda} />}
                </div>
              ))
            ) : (
              <Onda ondas={o} pxs={pxs} desde={c.inicio / FRECUENCIA} lectura={c.lectura / FRECUENCIA} largo={c.largo / FRECUENCIA} ini={verIni} fin={verFin} k={kOnda} />
            ))}
          {grupo?.clave === clave && <span className="vp-desplazado">{textoDesplazado(grupo)}</span>}
          {recorte?.id === c0.id && <span className="vp-desplazado">Dura {tiempoMs(c.largo / FRECUENCIA)}</span>}
          {al?.tipo === "bucle" && <span className="vp-desplazado">{c.semilla ? textoVueltas(c) : `Sin repetir · ${tiempoMs(c.largo / FRECUENCIA)}`}</span>}
          {al?.tipo === "estirar" && (
            <>
              <span className="vp-estirado-vivo" aria-hidden="true" />
              <span className="vp-desplazado">
                ×{((al.largo / c0.largo) * (c0.estiro?.factor ?? 1)).toFixed(2).replace(".", ",")} · dura {tiempoMs(al.largo / FRECUENCIA)}
              </span>
            </>
          )}
          {est && <span className="vp-desplazado">Estirando… {Math.round(est.hecho * 100)} %</span>}
          {capaFundidos(clave, c.largo, c)}
          {herramienta === "mover" && !pref.zonaFundido && <span className="vp-asa-bucle" data-bucle="" title="Arrastra para que se repita (bucle)" aria-hidden="true" />}
          <span className="vp-esquina izq" data-lado="izq" title="Arrastra para recortar o recuperar el principio" aria-hidden="true" />
          <span className="vp-esquina der" data-lado="der" title="Arrastra para recortar o recuperar el final" aria-hidden="true" />
        </div>
      </Fragment>
    );
  };

  // Las filas de tomas: cada carpeta (cerrada, la que suena; abierta, además cada toma en su fila) y
  // las tomas sueltas
  const filasTomas: FilaTomas[] = [];
  for (const g of grupos) {
    const clave = grupoDeToma(g[0]);
    const buena = g.find((t) => !t.aparte) ?? g[g.length - 1];
    if (g.length === 1) {
      const elegir = () => {
        setAviso(null);
        setElegida({ id: buena.id, carpeta: null });
      };
      filasTomas.push({
        clave: `t:${buena.id}`,
        nombre: (
          <button type="button" className={`vp-nombre${buena.silencio ? " apagada" : ""}`} onClick={elegir}>
            <span>{buena.nombre}</span>
          </button>
        ),
        toma: buena,
        como: {
          ts: [buena],
          carpeta: null,
          toque: "suelta",
          modo: "mover",
          rotulo: buena.nombre,
          etiqueta: `${buena.nombre}, desde ${formatoTiempo(buena.desde / FRECUENCIA)}: arrástrala para moverla`,
        },
      });
      continue;
    }
    const abierta = abiertos.has(clave);
    const ini = Math.min(...g.map((t) => t.desde)) / FRECUENCIA;
    const parte = partes.filter((m) => m.segundo <= ini + 1).pop();
    const titulo = parte?.nombre ?? `Desde ${formatoTiempo(ini)}`;
    const tocarCarpeta = () => tocar("carpeta", buena.id, clave);
    filasTomas.push({
      clave: `c:${clave}`,
      nombre: (
        <button type="button" className="vp-nombre vp-carpeta" aria-expanded={abierta} onClick={tocarCarpeta}>
          <span>{titulo}</span>
          <small>
            {abierta ? "▾" : "▸"} {g.length} tomas
          </small>
        </button>
      ),
      toma: buena,
      como: {
        ts: g,
        carpeta: clave,
        toque: "carpeta",
        modo: "mover",
        clase: " carpeta",
        rotulo: buena.aparte ? buena.nombre : `★ ${buena.nombre}`,
        cuenta: g.length,
        etiqueta: `Carpeta de ${g.length} tomas, suena ${buena.nombre}: tócala para ${abierta ? "cerrarla" : "ver sus tomas"}; arrástrala para moverla entera`,
        abierta,
      },
    });
    if (abierta) {
      // Dentro: «Lo mejor» (si lo hay) y cada toma, con lo que se ha cogido de ella iluminado
      const loMejor = g.find((t) => t.trozos);
      for (const t of loMejor ? [loMejor, ...g.filter((x) => x !== loMejor)] : g) {
        const suena = !t.aparte;
        const cogido = loMejor && t !== loMejor ? (loMejor.trozos ?? []).filter((z) => z.toma === t.id) : undefined;
        const estado = suena ? "suena" : cogido?.length ? "en lo mejor" : "elegir";
        filasTomas.push({
          clave: `t:${t.id}`,
          dentro: true,
          aparte: t.aparte,
          cogido,
          nombre: (
            <button type="button" className={`vp-nombre vp-dentro${suena ? " suena" : ""}${t.trozos ? " lo-mejor" : ""}`} onClick={() => void elegirToma(t)} aria-pressed={suena}>
              <span>
                {suena ? "★ " : ""}
                {t.nombre}
              </span>
              <small>{estado}</small>
            </button>
          ),
          toma: t,
          como: {
            ts: [t],
            carpeta: null,
            toque: "dentro",
            modo: t.trozos ? "fijo" : "barrer",
            clase: t.trozos ? " lo-mejor" : loMejor ? " fuente" : "",
            rotulo: t.nombre,
            etiqueta: t.trozos
              ? `${t.nombre}, hecha con trozos de las demás tomas${suena ? ", la que suena" : ": tócala para que suene"}`
              : `${t.nombre}: tócala para que suene entera; pasa el dedo por un trozo para quedarte con ese trozo`,
          },
        });
      }
    }
  }

  // Lo que se elige y se mueve de una vez (ver Unidad): cada clip de pista, cada toma suelta, cada carpeta
  // cerrada y cada toma de una carpeta abierta (que, al moverla, lleva su carpeta entera)
  const unidades = new Map<string, Unidad>();
  {
    const extremos = (ts: TomaCancion[]) => ({ ini: Math.min(...ts.map((t) => t.desde)), fin: Math.max(...ts.map((t) => t.desde + t.frames)) });
    for (const f of filasTomas) {
      const clave = claveDe(f.toma, f.como);
      const ts = f.como.carpeta ? f.como.ts : f.dentro ? tomas.filter((x) => grupoDeToma(x) === grupoDeToma(f.toma)) : [f.toma];
      unidades.set(clave, { clave, ts, quita: f.como.carpeta ? f.como.ts : [f.toma], copia: f.toma, clip: null, nombre: f.toma.nombre, ...extremos(f.dentro ? [f.toma] : ts) });
    }
    for (const c of clips)
      unidades.set(`p:${c.id}`, { clave: `p:${c.id}`, ts: [], quita: [], copia: null, clip: c, nombre: c.nombre ?? nombreFuente(c.fuente), ini: c.inicio, fin: c.inicio + c.largo });
  }
  const elegidas = sel.map((k) => unidades.get(k)).filter((u): u is Unidad => !!u);
  /** De dónde a dónde va lo elegido con el Puntero */
  const selIni = elegidas.length ? Math.min(...elegidas.map((u) => u.ini)) : 0;
  const selFin = elegidas.length ? Math.max(...elegidas.map((u) => u.fin)) : 0;
  /** Borra lo elegido de una vez (deja su hueco); Ctrl + Z lo devuelve */
  const borrarElegido = () => {
    if (!elegidas.length) return;
    const quitarT = new Set(elegidas.flatMap((u) => u.quita.map((t) => t.id)));
    const quitarC = new Set(elegidas.flatMap((u) => (u.clip ? [u.clip.id] : [])));
    let cambio: Cambio = {};
    if (quitarT.size) cambio.tomas = tomas.filter((t) => !quitarT.has(t.id));
    if (quitarC.size) cambio.clips = clips.filter((c) => !quitarC.has(c.id));
    const cerrando = pref.modo === "hueco";
    if (cerrando) {
      const fueraC = clips.filter((c) => quitarC.has(c.id));
      const fueraT = tomas.filter((t) => quitarT.has(t.id));
      const amb = ambitoDe(fueraC, fueraT);
      cambio = borrarCerrando(clips, tomas, new Set([...quitarT, ...quitarC]), amb);
      // (la automatización de esas filas se cierra igual que el sonido)
      const tramos = juntarTramos([...fueraC.map((c): [number, number] => [c.inicio, c.inicio + c.largo]), ...fueraT.map((t): [number, number] => [t.desde, t.desde + t.frames])]);
      let au = auto;
      for (const [a, b] of [...tramos].reverse()) au = correrAutomatizacion(au, b, a - b, amb);
      if (au !== auto) cambio.auto = au;
    }
    setSel([]);
    setElegida(null);
    setPieza(null);
    void onCambiar(cambio).then((motivo) => {
      if (motivo) setAviso(motivo);
      else
        setNota(
          `${elegidas.length > 1 ? `${elegidas.length} cosas borradas` : `«${elegidas[0].nombre}» borrado`}: ${cerrando ? "lo de detrás ha entrado para cerrar el hueco" : "queda su hueco"}. Ctrl + Z lo devuelve.`,
        );
    });
  };
  /** Mueve lo elegido unos milisegundos (flechas del teclado) */
  const empujarElegido = (ms: number) => {
    if (!elegidas.length) return;
    const minimo = Math.min(...elegidas.map((u) => (u.clip ? u.clip.inicio : Math.min(...u.ts.map((t) => t.desde)))));
    const d = Math.max(-minimo, Math.round((ms / 1000) * FRECUENCIA));
    if (!d) return setAviso("Ya está al principio de la canción: no puede entrar antes.");
    soltarGrupo({ clave: elegidas[0].clave, claves: elegidas.map((u) => u.clave), d, filas: 0, dy: 0, copia: false, prohibido: null, empuje: true });
  };

  // ---- Tijeras en la línea, rango, copiar y pegar, duplicar y unir (como en un estudio) ----
  /** El fotograma de la canción en que está la línea */
  const lineaAhora = () => Math.round(posicion.leer() * FRECUENCIA);
  /** Las filas como se ven, de arriba abajo ("p:3": la pista 3; "v:1": la Voz 2) */
  const ordenFilas = (): string[] => {
    const claves: string[] = [];
    carriles.current?.querySelectorAll<HTMLElement>(".vp-lienzo [data-fila]").forEach((x) => {
      const k = x.dataset.fila;
      if (k && !claves.includes(k)) claves.push(k);
    });
    return claves;
  };
  /** El rango de la fila `a` a la `b` (y todas las de en medio), de `t0` a `t1` */
  const rangoEntre = (a: string, b: string, t0: number, t1: number): Rango => {
    const orden = ordenFilas();
    let i0 = orden.indexOf(a);
    let i1 = orden.indexOf(b);
    if (i0 < 0) i0 = i1;
    if (i1 < 0) i1 = i0;
    const claves = i0 >= 0 ? orden.slice(Math.min(i0, i1), Math.max(i0, i1) + 1) : [];
    return {
      ini: Math.min(t0, t1),
      fin: Math.max(t0, t1),
      pistas: claves.filter((k) => k[0] === "p").map((k) => Number(k.slice(2))),
      voces: claves.filter((k) => k[0] === "v").map((k) => Number(k.slice(2))),
    };
  };
  const enRango = (fila: string) => !!rango && (fila[0] === "p" ? rango.pistas.includes(Number(fila.slice(2))) : rango.voces.includes(Number(fila.slice(2))));
  /** Empieza a marcar un rango, a moverlo (su franja de arriba) o a cambiar uno de sus bordes */
  const empezarRango = (e: EventoPuntero<HTMLElement>, tipo: "nuevo" | "mover" | "izq" | "der") => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    window.getSelection()?.removeAllRanges();
    e.currentTarget.setPointerCapture(e.pointerId);
    gestoRango.current = {
      tipo,
      x0: e.clientX,
      y0: e.clientY,
      scroll0: carriles.current?.scrollLeft ?? 0,
      t0: fotogramaBajo(e.clientX, e.shiftKey),
      fila0: filaBajo(e.clientX, e.clientY)?.dataset.fila ?? "",
      antes: rango,
      copia: e.altKey,
      movido: false,
    };
    puntero.current = { x: e.clientX, y: e.clientY, libre: e.shiftKey };
    setAviso(null);
  };
  const moverRangoGesto = (x: number, y: number, libre: boolean) => {
    const g = gestoRango.current;
    if (!g || (!g.movido && Math.hypot(x - g.x0, y - g.y0) < UMBRAL)) return;
    if (!g.movido) {
      g.movido = true;
      setMarcando(true);
      setNota(null);
    }
    if (g.tipo === "nuevo") {
      setRango(rangoEntre(g.fila0, filaBajo(x, y)?.dataset.fila ?? g.fila0, g.t0, fotogramaBajo(x, libre, true)));
      setSel([]);
      setElegida(null);
    } else if (g.tipo === "mover" && g.antes) {
      let d = pxs > 0 ? ((x - g.x0 + ((carriles.current?.scrollLeft ?? 0) - g.scroll0)) / pxs) * FRECUENCIA : 0;
      const im = imantar([g.antes.ini + d, g.antes.fin + d], libre);
      d += im.d;
      setGuia(im.guia);
      setRangoVista({ d: Math.max(-g.antes.ini, Math.round(d)), copia: g.copia });
    } else if (g.antes) {
      const t = fotogramaBajo(x, libre, true);
      setRango(g.tipo === "izq" ? { ...g.antes, ini: Math.min(t, g.antes.fin - MIN_TROZO) } : { ...g.antes, fin: Math.max(t, g.antes.ini + MIN_TROZO) });
    }
  };
  /** Lo que cambia en la canción con un resultado de rango (solo lo de las filas que toca) */
  const cambioDe = (r: Rango, res: { clips: ClipPista[]; tomas: TomaCancion[] }) => ({ ...(r.pistas.length ? { clips: res.clips } : {}), ...(r.voces.length ? { tomas: res.tomas } : {}) });
  const soltarRango = () => {
    setGuia(null);
    const g = gestoRango.current;
    const v = rangoVista;
    gestoRango.current = null;
    puntero.current = null;
    setRangoVista(null);
    setMarcando(false);
    if (!g) return;
    if (!g.movido) {
      // (un toque sin arrastrar, con la herramienta Rango: quita el rango; el clic lleva la línea ahí)
      if (g.tipo === "nuevo") setRango(null);
      return;
    }
    sinClic.current = true;
    if (g.tipo === "nuevo") {
      setRango((r) => (r && r.fin - r.ini >= MIN_TROZO * 4 && (r.pistas.length || r.voces.length) ? r : null));
      return;
    }
    if (g.tipo === "mover" && g.antes && v && (v.d || v.copia)) {
      const r = g.antes;
      const res = moverRango(clips, tomas, r, v.d, v.copia, idClip, horaDeAhora());
      if (typeof res === "string") return setAviso(res);
      void onCambiar(cambioDe(r, res)).then((m) => {
        if (m) return setAviso(m);
        setRango({ ...r, ini: r.ini + v.d, fin: r.fin + v.d });
        setNota(v.copia ? "Copiado lo que había en el rango. Ctrl + Z lo quita." : "Movido lo que había en el rango. Ctrl + Z lo devuelve.");
      });
    }
  };
  /** Borra lo que hay en el rango (queda el hueco) o, con `cerrar`, lo quita y corre lo de después */
  const borrarRango = (cerrar: boolean) => {
    if (!rango) return;
    setAviso(null);
    const r = cerrar && ambito === "todo" ? { ...rango, pistas: filasPistas, voces: voces.map((_, i) => i) } : rango;
    const res = quitarRango(clips, tomas, r, cerrar, idClip);
    if (typeof res === "string") return setAviso(res);
    if (!res.quitados && !cerrar) return setNota("En ese rango no hay nada que borrar.");
    const cambio: Cambio = cambioDe(r, res);
    if (cerrar) {
      const au = correrAutomatizacion(auto, r.fin, r.ini - r.fin, { pistas: new Set(r.pistas), voces: new Set(r.voces) });
      if (au !== auto) cambio.auto = au;
    }
    void onCambiar(cambio).then((m) => {
      if (m) return setAviso(m);
      if (cerrar) setRango(null);
      setNota(
        cerrar
          ? `Quitado y hueco cerrado: lo de después entra ${tiempoMs((r.fin - r.ini) / FRECUENCIA)} antes${ambito === "todo" ? " en todas las filas" : ""}. Ctrl + Z lo devuelve.`
          : "Borrado lo del rango: queda el hueco. Ctrl + Z lo devuelve.",
      );
    });
  };
  /** Copia lo del rango o lo elegido; devuelve cuántas cosas */
  const copiar = (): number => {
    let cs: ClipPista[] = [];
    let ts: TomaCancion[] = [];
    let base = 0;
    if (rango) {
      base = rango.ini;
      const a = aislarClips(clips, rango, idClip);
      cs = a.clips.filter((c) => a.dentro.has(c.id));
      const b = aislarTomas(tomas, rango, idClip);
      if (b.motivo) {
        setAviso(b.motivo);
        return 0;
      }
      ts = b.tomas.filter((t) => b.dentro.has(t.id) && !t.aparte);
    } else if (elegidas.length) {
      base = selIni;
      cs = elegidas.flatMap((u) => (u.clip ? [u.clip] : []));
      ts = elegidas.flatMap((u) => (!u.clip && u.copia ? [u.copia] : []));
    }
    if (!cs.length && !ts.length) return 0;
    portapapeles.current = {
      clips: cs.map((c) => ({ ...c, inicio: c.inicio - base })),
      tomas: ts.map((t) => ({ ...t, desde: t.desde - base })),
      filaRef: Math.min(...cs.map((c) => filasPistas.indexOf(c.pista)).filter((i) => i >= 0)),
      vozRef: Math.min(...ts.map((t) => vozDe(t))),
    };
    setHayCopiado(true);
    return cs.length + ts.length;
  };
  /** Pega lo copiado en la línea: en la fila que tocaste por última vez (si cabe), o en las suyas */
  const pegar = () => {
    setAviso(null);
    const pp = portapapeles.current;
    if (!pp) return setAviso("No hay nada copiado: elige algo o marca un rango y pulsa Ctrl + C.");
    const p = lineaAhora();
    const fa = filaActiva.current ?? "";
    let off = 0;
    let offV = 0;
    if (fa[0] === "p" && pp.clips.length && Number.isFinite(pp.filaRef)) {
      const o = filasPistas.indexOf(Number(fa.slice(2))) - pp.filaRef;
      if (pp.clips.every((c) => filasPistas.indexOf(c.pista) + o >= 0 && filasPistas.indexOf(c.pista) + o < filasPistas.length)) off = o;
    }
    if (fa[0] === "v" && pp.tomas.length && Number.isFinite(pp.vozRef)) {
      const o = Number(fa.slice(2)) - pp.vozRef;
      if (pp.tomas.every((t) => vozDe(t) + o >= 0 && vozDe(t) + o < voces.length)) offV = o;
    }
    const ahora = horaDeAhora();
    let nc = pp.clips.map((c) => ({ ...c, id: idClip(), inicio: Math.max(0, c.inicio + p), pista: filasPistas[filasPistas.indexOf(c.pista) + off] ?? c.pista }));
    let nt = pp.tomas.map((t, k) => copiaDeToma(t, p, idNuevo(), ahora + k, vozDe(t) + offV));
    let baseC = clips;
    let baseT = tomas;
    let au = auto;
    const cerrando = pref.modo === "hueco";
    if (cerrando && (nc.length || nt.length)) {
      // (se hace sitio: lo que empieza donde se pega, o después, se corre lo que dura lo pegado)
      const ini = Math.min(...nc.map((c) => c.inicio), ...nt.map((t) => t.desde));
      const fin = Math.max(...nc.map((c) => c.inicio + c.largo), ...nt.map((t) => t.desde + t.frames));
      let P = ini;
      const amb = ambitoDe(nc, nt);
      for (const c of clips) if ((!amb.pistas || amb.pistas.has(c.pista)) && P > c.inicio && P < c.inicio + c.largo) P = P - c.inicio < c.inicio + c.largo - P ? c.inicio : c.inicio + c.largo;
      for (const t of tomas) if (!t.aparte && (!amb.voces || amb.voces.has(vozDe(t))) && P > t.desde && P < t.desde + t.frames) P = P - t.desde < t.desde + t.frames - P ? t.desde : t.desde + t.frames;
      const dP = P - ini;
      if (dP) {
        nc = nc.map((c) => ({ ...c, inicio: c.inicio + dP }));
        nt = nt.map((t) => ({ ...t, desde: t.desde + dP }));
      }
      ({ clips: baseC, tomas: baseT } = correrDesde(clips, tomas, P, fin - ini, amb, new Set()));
      au = correrAutomatizacion(auto, P, fin - ini, amb);
    }
    const pegado: Cambio = cerrando
      ? { clips: [...baseC, ...nc], tomas: [...baseT, ...nt], ...(au !== auto ? { auto: au } : {}) }
      : conModo({ ...(nc.length ? { clips: [...clips, ...nc] } : {}), ...(nt.length ? { tomas: [...tomas, ...nt] } : {}) }, new Set([...nc.map((c) => c.id), ...nt.map((t) => t.id)]));
    void onCambiar(pegado).then((m) => {
      if (m) return setAviso(m);
      setRango(null);
      setElegida(null);
      setSel([...nc.map((c) => `p:${c.id}`), ...nt.map((t) => `t:${t.id}`)]);
      setNota(`Pegado en la línea (${tiempoMs(p / FRECUENCIA)}). Ctrl + Z lo quita.`);
    });
  };
  /** Duplica lo del rango (o lo elegido) justo detrás, con sus huecos */
  const duplicar = () => {
    setAviso(null);
    if (rango) {
      const r = rango;
      const largo = r.fin - r.ini;
      const res = moverRango(clips, tomas, r, largo, true, idClip, horaDeAhora());
      if (typeof res === "string") return setAviso(res);
      void onCambiar(cambioDe(r, res)).then((m) => {
        if (m) return setAviso(m);
        setRango({ ...r, ini: r.fin, fin: r.fin + largo });
        setNota("Duplicado justo detrás. Ctrl + Z lo quita.");
      });
      return;
    }
    if (!elegidas.length) return setAviso("Elige algo (o marca un rango) para duplicarlo.");
    soltarGrupo({ clave: elegidas[0].clave, claves: elegidas.map((u) => u.clave), d: selFin - selIni, filas: 0, dy: 0, copia: true, prohibido: null });
  };
  /** Parte lo elegido justo en la línea (S) */
  const partirEnLinea = () => {
    setAviso(null);
    const p = lineaAhora();
    const ids = new Set(elegidas.flatMap((u) => (u.clip ? [u.clip.id] : [])));
    const ts = new Set(elegidas.flatMap((u) => (!u.clip && u.clave.startsWith("t:") ? u.quita.map((t) => t.id) : [])));
    if (!ids.size && !ts.size) return setAviso("Elige lo que quieres partir (clic; con Mayús, varios) y pon la línea donde cortarlo.");
    const r = partirClipsEn(clips, p, (c) => ids.has(c.id), idClip);
    let cortadas = 0;
    const nt = tomas.map((t) => {
      if (!ts.has(t.id) || t.trozos) return t;
      const n = conCorte(t, p - t.desde);
      if (n) cortadas++;
      return n ?? t;
    });
    if (!r.partidos && !cortadas) return setAviso("La línea no cruza nada de lo elegido (o cae justo en un borde).");
    void onCambiar({ ...(r.partidos ? { clips: r.clips } : {}), ...(cortadas ? { tomas: nt } : {}) }).then((m) =>
      m ? setAviso(m) : setNota(`Cortado en la línea: ${r.partidos + cortadas} ${r.partidos + cortadas === 1 ? "corte" : "cortes"}. Ctrl + Z lo deshace.`),
    );
  };
  /** Parte en los dos bordes del rango lo que los cruza (Mayús + S) */
  const partirEnRango = () => {
    setAviso(null);
    if (!rango) return setAviso("Marca un rango primero (herramienta Rango, o Ctrl + arrastrar).");
    const a = aislarClips(clips, rango, idClip);
    const partidos = a.clips.length - clips.length;
    const vs = new Set(rango.voces);
    let cortadas = 0;
    const nt = tomas.map((t) => {
      if (!vs.has(vozDe(t)) || t.trozos || t.aparte) return t;
      let n = t;
      for (const b of [rango.ini, rango.fin]) {
        const x = conCorte(n, b - n.desde);
        if (x) {
          n = x;
          cortadas++;
        }
      }
      return n;
    });
    if (!partidos && !cortadas) return setNota("Nada cruza los bordes del rango: no hay que cortar.");
    void onCambiar({ ...(partidos ? { clips: a.clips } : {}), ...(cortadas ? { tomas: nt } : {}) }).then((m) =>
      m ? setAviso(m) : setNota(`Cortado en los bordes del rango (${partidos + cortadas} ${partidos + cortadas === 1 ? "corte" : "cortes"}). Ctrl + Z lo deshace.`),
    );
  };
  /** Une lo elegido (J): trozos seguidos de un mismo sonido, sin tocarlo; si no, en un sonido nuevo */
  const unir = () => {
    setAviso(null);
    if (elegidas.length < 2) return setAviso("Elige dos o más trozos (Mayús + clic) para unirlos.");
    const cs = elegidas.flatMap((u) => (u.clip ? [u.clip] : []));
    if (cs.length && cs.length !== elegidas.length) return setAviso("Para unir, elige solo trozos de pistas o solo tomas.");
    const acabar = (m: string | null, texto: string) => {
      setEditando(false);
      if (m) return setAviso(m);
      setSel([]);
      setNota(texto);
    };
    if (cs.length) {
      if (new Set(cs.map((c) => c.pista)).size > 1) return setAviso("Para unir, los trozos tienen que estar en la misma fila.");
      const junto = juntarClips(cs);
      if (junto) {
        const ids = new Set(cs.map((c) => c.id));
        void onCambiar({ clips: [...clips.filter((c) => !ids.has(c.id)), junto] }).then((m) => acabar(m, "Unidos en un solo trozo: el sonido no se ha tocado. Ctrl + Z lo deshace."));
        return;
      }
      setEditando(true);
      setNota("Uniendo en un sonido nuevo…");
      void onUnir({ clips: cs.map((c) => c.id) }).then((m) => acabar(m, "Unidos en un sonido nuevo, con sus huecos y sus fundidos. Ctrl + Z lo deshace."));
      return;
    }
    if (elegidas.some((u) => u.clave.startsWith("c:"))) return setAviso("Una carpeta de tomas no se une: elige tomas sueltas.");
    setEditando(true);
    setNota("Uniendo tus tomas en una…");
    void onUnir({ tomas: elegidas.flatMap((u) => u.quita.map((t) => t.id)) }).then((m) => acabar(m, "Tus tomas están unidas en una sola. Ctrl + Z lo deshace."));
  };
  /** La franja del rango en una fila (con su asa para moverlo y sus bordes) */
  const primeraDelRango = rango ? (rango.pistas.length ? `p:${filasPistas.find((i) => rango.pistas.includes(i))}` : `v:${Math.min(...rango.voces)}`) : "";
  const bandaDe = (fila: string, conTexto: boolean) => {
    if (!rango || !enRango(fila) || pxs <= 0) return null;
    const d = rangoVista?.d ?? 0;
    const ancho = Math.max(2, ((rango.fin - rango.ini) / FRECUENCIA) * pxs);
    return (
      <div className={`vp-rango${rangoVista ? " moviendo" : ""}${rangoVista?.copia ? " copiando" : ""}`} style={{ left: ((rango.ini + d) / FRECUENCIA) * pxs, width: ancho }}>
        <span className="vp-rango-asa" onPointerDown={(e) => empezarRango(e, "mover")} title="Arrastra para mover lo que hay en el rango (con Alt al empezar, una copia)" />
        <span className="vp-rango-borde izq" onPointerDown={(e) => empezarRango(e, "izq")} title="Arrastra para cambiar dónde empieza el rango" />
        <span className="vp-rango-borde der" onPointerDown={(e) => empezarRango(e, "der")} title="Arrastra para cambiar dónde acaba el rango" />
        {conTexto && fila === primeraDelRango && (
          <span className="vp-rango-texto">
            {rangoVista ? `${rangoVista.copia ? "Copia " : ""}${rangoVista.d < 0 ? "−" : "+"}${tiempoMs(Math.abs(rangoVista.d) / FRECUENCIA)}` : tiempoMs((rango.fin - rango.ini) / FRECUENCIA)}
          </span>
        )}
      </div>
    );
  };

  // Cada voz con su cabecera (aunque no tenga tomas: para grabar en ella) y, debajo, sus carpetas
  const filas: (FilaTomas | { clave: string; voz: number })[] = [];
  for (let v = 0; v < voces.length; v++) {
    if (voces[v].oculta && !tomas.some((t) => vozDe(t) === v)) continue;
    filas.push({ clave: `voz:${v}`, voz: v });
    for (const f of filasTomas) if (vozDe(f.toma) === v) filas.push(f);
  }

  // Lo que dice el pie de la elegida (o de la carpeta entera)
  const lasDelPie = carpetaSel.length ? carpetaSel : tomaSel ? [tomaSel] : [];
  const movidas = lasDelPie.filter((t) => t.movida);
  const desdeSel = tomaSel ? desdeDe(tomaSel) : 0;
  const carpetaAbierta = !!elegida?.carpeta && abiertos.has(elegida.carpeta);
  // «Lo mejor» a la vista (el elegido o el de una carpeta abierta, sin nada elegido): su interruptor de igualar
  const compVisto = tomaSel ? (tomaSel.trozos ? tomaSel : undefined) : tomas.find((t) => t.trozos && abiertos.has(grupoDeToma(t)));
  const igualarCon = (comp: TomaCancion) => {
    const si = comp.igualado !== true;
    setElegida(null);
    setAviso(null);
    setComponiendo(true);
    void onIgualar(grupoDeToma(comp), si).then((motivo) => {
      setComponiendo(false);
      if (motivo) setAviso(motivo);
      else setNota(si ? "Volumen igualado: cada trozo de «Lo mejor» suena al nivel de los demás." : "Sin igualar: cada trozo suena como se grabó.");
    });
  };

  /** Rehacer lo último deshecho */
  const rehacerAhora = async () => {
    setAviso(null);
    setNota(null);
    setEditando(true);
    const motivo = await onRehacer();
    setEditando(false);
    setPieza(null);
    if (motivo) setAviso(motivo);
  };
  /** Elige lo que toca el rectángulo (con Mayús, además de lo que ya estaba elegido) */
  const elegirEnRect = (r: NonNullable<typeof rect>) => {
    const caja = { l: Math.min(r.x0, r.x1), r: Math.max(r.x0, r.x1), t: Math.min(r.y0, r.y1), b: Math.max(r.y0, r.y1) };
    const claves = new Set(r.sumar ? sel : []);
    carriles.current?.querySelectorAll<HTMLElement>("[data-unidad]").forEach((el) => {
      const b = el.getBoundingClientRect();
      if (b.right > caja.l && b.left < caja.r && b.bottom > caja.t && b.top < caja.b && el.dataset.unidad) claves.add(el.dataset.unidad);
    });
    setSel([...claves]);
    setElegida(null);
    setPieza(null);
  };

  // ---- Las órdenes: una sola lista (lib/pistas/atajos) para el teclado, el botón derecho, el menú T y la ayuda ----
  const [atajos, setAtajos] = useState<MapaAtajos>(leerAtajos);
  const ponerAtajos = (m: MapaAtajos) => {
    setAtajos(m);
    guardarAtajos(m);
  };
  /** El menú de herramientas (T): la tecla siguiente elige una */
  const [menuT, setMenuT] = useState(false);
  /** El menú del botón derecho: dónde, y si es sobre algo (un trozo, una toma) o sobre el vacío */
  const [menuCtx, setMenuCtx] = useState<{ x: number; y: number; sobre: "algo" | "vacio"; pegable: boolean } | null>(null);
  /** La lista de «＋ Instrumento» abierta, junto a su botón */
  // (`arriba`/`abajo`: dónde empieza; en la mitad de abajo de la pantalla, sube desde el botón)
  const [menuInst, setMenuInst] = useState<{ x: number; arriba?: number; abajo?: number; alto: number } | null>(null);
  // ---- El menú de la cabecera de una fila (su nombre, su dibujo, M, S, candado): botón derecho o mantener el dedo ----
  const [menuCab, setMenuCab] = useState<{ fila: string; x: number; arriba?: number; abajo?: number } | null>(null);
  const abrirMenuCab = (fila: string, x: number, y: number, porDedo = false) => {
    if (porDedo) {
      menuPorDedo.current = true;
      const fin = () => setTimeout(() => (menuPorDedo.current = false), 400);
      window.addEventListener("pointerup", fin, { once: true, capture: true });
      window.addEventListener("pointercancel", fin, { once: true, capture: true });
    }
    setMenuCtx(null);
    setMenuInst(null);
    setMenuCab(y > window.innerHeight / 2 ? { fila, x, abajo: window.innerHeight - y + 2 } : { fila, x, arriba: y + 2 });
  };
  const pulsadoCab = useRef<{ id: number; x: number; y: number; t: ReturnType<typeof setTimeout> } | null>(null);
  const soltarPulsadoCab = () => {
    if (pulsadoCab.current) clearTimeout(pulsadoCab.current.t);
    pulsadoCab.current = null;
  };
  useEffect(() => soltarPulsadoCab, []);
  /** Lo que lleva cada cabecera para su menú: el botón derecho y, con el dedo, mantenerlo encima medio segundo */
  const gestosCab = (fila: string) => ({
    onContextMenu: (e: EventoRaton<HTMLDivElement>) => {
      e.preventDefault();
      soltarPulsadoCab();
      abrirMenuCab(fila, e.clientX, e.clientY);
    },
    onPointerDown: (e: EventoPuntero<HTMLDivElement>) => {
      soltarPulsadoCab();
      const t = e.target as HTMLElement;
      // (con el dedo; no en la barra del volumen ni en M, S o el candado, que se tocan como siempre)
      if (e.pointerType !== "touch" || !e.isPrimary || t.closest("input") || (t.closest("button") && !t.closest(".vp-cab-nombre"))) return;
      const { pointerId: id, clientX: x, clientY: y } = e;
      pulsadoCab.current = { id, x, y, t: setTimeout(() => ((pulsadoCab.current = null), abrirMenuCab(fila, x, y, true)), MS_PULSADO) };
    },
    onPointerMove: (e: EventoPuntero<HTMLDivElement>) => {
      const p = pulsadoCab.current;
      if (p && e.pointerId === p.id && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) soltarPulsadoCab();
    },
    onPointerUp: soltarPulsadoCab,
    onPointerCancel: soltarPulsadoCab,
  });
  const alternarCandado = (fila: string) => {
    const si = bloqueadas.includes(fila);
    onBloquear(fila, !si);
    setAviso(null);
    setNota(si ? `«${nombreFila(fila)}» ya no tiene candado: se puede cambiar.` : `Candado puesto en «${nombreFila(fila)}»: sus trozos, sus tomas y su automatización no se mueven ni se cambian.`);
  };
  /** Las opciones del menú de la cabecera, según sea una pista de la canción o una voz de grabar */
  const opcionesCab = (fila: string): { id: string; texto: string; hacer: () => void; peligro?: boolean }[] => {
    const n = Number(fila.slice(2));
    const candado = bloqueadas.includes(fila);
    const opcionCandado = { id: "candado", texto: candado ? "Quitar el candado" : "Poner el candado", hacer: () => alternarCandado(fila) };
    if (fila[0] === "p") {
      const id = PISTAS[n]?.id;
      const p = pistas.find((x) => x.id === id);
      if (!id || !p) return [];
      return [
        { id: "m", texto: p.silencio ? "Volver a oírla" : "Callarla", hacer: p.onSilencio },
        { id: "s", texto: p.solo ? "Quitar el solo" : "Solo (callar las demás)", hacer: p.onSolo },
        { id: "fx", texto: "Efectos…", hacer: () => abrirFx({ k: "pista", id }) },
        opcionCandado,
        {
          id: "borrar",
          texto: "Borrar pista",
          peligro: true,
          hacer: () => {
            setSel([]);
            elegirPista(id);
            setConfirmar(`p:${id}`);
          },
        },
      ];
    }
    const mia = !vozMia || vozMia(n);
    return [
      ...(mia && vozRec !== n ? [{ id: "rec", texto: "● Grabar aquí", hacer: () => onVozRec(n) }] : []),
      { id: "m", texto: voces[n]?.silencio ? "Volver a oírla" : "Callarla", hacer: () => onVoz(n, { silencio: !voces[n]?.silencio }) },
      { id: "fx", texto: "Efectos…", hacer: () => abrirFx({ k: "voz", v: n }) },
      opcionCandado,
      ...(mia
        ? [
            {
              id: "nombre",
              texto: "Cambiar el nombre",
              hacer: () => {
                setSel([]);
                elegirVoz(n);
                setTimeout(() => document.querySelector<HTMLInputElement>(".vp-pie input.vp-voz-texto")?.select(), 80);
              },
            },
          ]
        : []),
      {
        id: "borrar",
        texto: "Borrar pista",
        peligro: true,
        hacer: () => {
          setSel([]);
          elegirVoz(n);
          setConfirmar(`v:${n}`);
        },
      },
    ];
  };
  const nuevaPista = (i: InstrumentoPista) => {
    setMenuInst(null);
    const v = onNuevaPista(i);
    if (v === null) return setAviso("Ya no caben más pistas en esta canción.");
    setElegida(null);
    setVozElegida({ v, con: null });
    setNota(`Lista para grabar en «${nombreNuevaPista(i)}»: pulsa ● Grabar arriba y lo que toques entra aquí.${i === "piano" ? " Con el piano USB enchufado o con el de la pantalla." : ""}`);
  };
  /** El menú de lo que hay en ese punto (si no estaba elegido, se elige): el botón derecho o mantener pulsado */
  // (al levantar el dedo que lo abrió, ese toque cae encima del menú: no cuenta como elegir una opción)
  const menuPorDedo = useRef(false);
  const abrirMenuEn = (x: number, y: number, objetivo: HTMLElement, porDedo = false) => {
    if (porDedo) {
      menuPorDedo.current = true;
      const fin = () => setTimeout(() => (menuPorDedo.current = false), 400);
      window.addEventListener("pointerup", fin, { once: true, capture: true });
      window.addEventListener("pointercancel", fin, { once: true, capture: true });
    }
    const u = objetivo.closest<HTMLElement>("[data-unidad]")?.dataset.unidad;
    if (u && !sel.includes(u)) {
      setSel([u]);
      if (u.startsWith("t:")) setElegida({ id: u.slice(2), carpeta: null });
      else if (u.startsWith("p:")) setElegida(null);
    }
    setMenuT(false);
    setMenuCtx({ x, y, sobre: u || (rango && sel.length === 0) ? "algo" : "vacio", pegable: !!portapapeles.current });
  };
  // Mantener pulsado con el dedo: el mismo menú que el botón derecho (en el iPad no hay botón derecho y
  // Safari no avisa al mantener pulsado). Si el dedo se mueve antes, es el arrastre de siempre (22-dic-2026).
  const pulsado = useRef<{ id: number; x: number; y: number; t: ReturnType<typeof setTimeout> } | null>(null);
  const soltarPulsado = () => {
    if (pulsado.current) clearTimeout(pulsado.current.t);
    pulsado.current = null;
  };
  useEffect(() => soltarPulsado, []);
  const empezarPulsado = (e: EventoPuntero<HTMLDivElement>) => {
    soltarPulsado();
    const objetivo = e.target as HTMLElement;
    // (solo con un dedo, con la mano ✋ y fuera de la regla)
    if (e.pointerType !== "touch" || !e.isPrimary || herramienta !== "mover" || objetivo.closest(".vp-regla")) return;
    const { pointerId: id, clientX: x, clientY: y } = e;
    pulsado.current = {
      id,
      x,
      y,
      t: setTimeout(() => {
        pulsado.current = null;
        if (gestoRango.current || gestoAuto.current || arrastre.current?.movido) return;
        // (lo que hubiera empezado ese dedo se deja; su toque ya no cuenta como un toque)
        cancelar();
        sinClic.current = true;
        abrirMenuEn(x, y, objetivo, true);
      }, MS_PULSADO),
    };
  };
  const [verAyuda, setVerAyuda] = useState(false);
  /** En la ayuda: la orden a la que se le está poniendo tecla (la siguiente que pulses) */
  const [capturando, setCapturando] = useState<IdOrden | null>(null);
  const [avisoAtajo, setAvisoAtajo] = useState<string | null>(null);
  /** Cambiando el nombre de un trozo o de una toma (F2) */
  const [renombrando, setRenombrando] = useState<{ clave: string; valor: string } | null>(null);
  // Exportar (Mayús + E): qué trozo, en qué formato y cómo va
  const [verExportar, setVerExportar] = useState(false);
  const [expQue, setExpQue] = useState<"todo" | "rango" | "ciclo" | "elegido">("todo");
  const [expFormato, setExpFormato] = useState<Formato>("mp3");
  /** El volumen final (lib/pistas/volumenFinal): el de este aparato, y lo que elijas aquí se recuerda */
  const expVolumen = useVolumenFinal();
  const [expEstado, setExpEstado] = useState<{ tipo: "haciendo"; pct: number } | { tipo: "listo"; blob: Blob; nombre: string; aviso?: string } | { tipo: "hecho" | "error"; texto: string } | null>(
    null,
  );
  /** Antes de encuadrar (Z): la escala y el segundo del borde izquierdo, para volver con otra Z */
  const encuadreAntes = useRef<{ escala: number; s: number } | null>(null);
  // ---- Comentarios (en una canción de equipo): dejar uno donde está la línea, y ver, responder o resolver uno ----
  const [comentando, setComentando] = useState<{ segundo: number; texto: string; guardando: boolean; error: string | null } | null>(null);
  const [viendoComentario, setViendoComentario] = useState<{ id: string; respuesta: string; guardando: boolean; error: string | null } | null>(null);
  const comentarioVisto = viendoComentario ? (comentarios?.lista.find((c) => c.id === viendoComentario.id) ?? null) : null;
  const guardarComentario = async () => {
    if (!comentando || !comentarios) return;
    const t = comentando.texto.trim();
    if (!t) return;
    setComentando({ ...comentando, guardando: true, error: null });
    try {
      await comentarios.onComentar(comentando.segundo, t);
      setComentando(null);
      setNota(`Comentario en el ${formatoTiempo(comentando.segundo)}: lo ven todos los del equipo.`);
    } catch (e) {
      setComentando({ ...comentando, texto: t, guardando: false, error: (e as Error).message || "No se ha podido guardar. Comprueba la conexión." });
    }
  };
  const responderVisto = async () => {
    if (!viendoComentario || !comentarioVisto || !comentarios) return;
    const t = viendoComentario.respuesta.trim();
    if (!t) return;
    setViendoComentario({ ...viendoComentario, guardando: true, error: null });
    try {
      await comentarios.onResponder(comentarioVisto, t);
      setViendoComentario({ id: comentarioVisto.id, respuesta: "", guardando: false, error: null });
    } catch (e) {
      setViendoComentario({ ...viendoComentario, guardando: false, error: (e as Error).message || "No se ha podido guardar. Comprueba la conexión." });
    }
  };

  const hayHoja = verAyuda || verExportar || !!renombrando || !!comentando || !!viendoComentario;
  // (lo que hace otro del equipo se ve también aquí, que tapa la pantalla de la canción)
  const avisoVisto = useRef<{ texto: string; n: number } | null>(null);
  useEffect(() => {
    if (!avisoEquipo || avisoEquipo === avisoVisto.current) return;
    avisoVisto.current = avisoEquipo;
    setNota(avisoEquipo.texto);
  }, [avisoEquipo]);

  const elegirHerramienta = (h: Herramienta) => {
    setHerramienta(h);
    setAviso(null);
    setNota(notaHerramienta(h, pref.tono));
  };
  const HERR_DE: Partial<Record<IdOrden, Herramienta>> = { herrMover: "mover", herrCortar: "cortar", herrRango: "rango", herrFundido: "fundido", herrBucle: "bucle", herrEstirar: "estirar" };

  /** Esc: cancela lo que arrastras, deja el punto de volumen, quita el rango o deja de elegir (por ese orden) */
  const cancelarAlgo = (): boolean => {
    if (cancelarAuto()) {
      setNota("Cancelado: la línea sigue como estaba.");
      return true;
    }
    if (puntoAuto) {
      setPuntoAuto(null);
      return true;
    }
    if (arrastre.current || rect || gestoRango.current) {
      // (al soltar el botón llega un clic: no mueve la línea)
      sinClic.current = true;
      cancelar();
      setNota("Cancelado: todo sigue como estaba.");
      return true;
    }
    if (rango) {
      setRango(null);
      return true;
    }
    if (sel.length) {
      setSel([]);
      return true;
    }
    return false;
  };

  /** Encuadrar (Z): lo elegido (o el rango) llena la vista; otra Z, como estaba. Sin nada elegido, toda la canción */
  const encuadrar = () => {
    const el = carriles.current;
    if (!el || base <= 0 || pxs <= 0) return;
    const antes = encuadreAntes.current;
    const ir = (e: number, s: number) => {
      if (Math.abs(e - ahora) < 1e-4) el.scrollLeft = Math.max(0, s * pxs);
      else {
        ancla.current = { s: Math.max(0, s), x: 0 };
        setEscala(e);
      }
    };
    if (antes) {
      encuadreAntes.current = null;
      ir(antes.escala, antes.s);
      setNota("Como estaba antes de encuadrar.");
      return;
    }
    const [ini, fin] = rango ? [rango.ini, rango.fin] : elegidas.length ? [selIni, selFin] : [0, duracion * FRECUENCIA];
    encuadreAntes.current = { escala: ahora, s: el.scrollLeft / pxs };
    const s0 = ini / FRECUENCIA;
    const e = Math.max(1, Math.min(maxEscala, (el.clientWidth * 0.8) / Math.max(0.001, ((fin - ini) / FRECUENCIA) * base)));
    ir(e, s0 - (el.clientWidth * 0.1) / (base * e));
    setNota(`${rango ? "El rango" : elegidas.length ? "Lo elegido" : "Toda la canción"} llena la vista. Pulsa ${textoTeclas(atajos, "encuadrar") || "Encuadrar"} otra vez para volver a como estaba.`);
  };

  /** F2: cambiar el nombre de lo elegido (un trozo de pista o una toma) */
  const empezarRenombrar = () => {
    if (elegidas.length !== 1) return setAviso("Elige un trozo o una toma (uno solo) para cambiarle el nombre.");
    const u = elegidas[0];
    if (u.clip) return setRenombrando({ clave: u.clave, valor: u.clip.nombre ?? nombreFuente(u.clip.fuente) });
    const t = u.clave.startsWith("t:") ? tomas.find((x) => x.id === u.clave.slice(2)) : tomaSel;
    if (t && !u.clave.startsWith("c:")) return setRenombrando({ clave: `t:${t.id}`, valor: t.nombre });
    setAviso("Una carpeta se llama como su voz: ábrela y elige una toma para cambiarle el nombre.");
  };
  const guardarNombre = () => {
    const r = renombrando;
    if (!r) return;
    setRenombrando(null);
    const limpio = r.valor.trim().slice(0, 40);
    const id = r.clave.slice(2);
    if (r.clave.startsWith("p:")) {
      const c = clips.find((x) => x.id === id);
      if (!c) return;
      const nuevo: ClipPista = { ...c };
      delete nuevo.nombre;
      // (vacío, o el de su pista: vuelve a llamarse como su pista)
      if (limpio && limpio !== nombreFuente(c.fuente)) nuevo.nombre = limpio;
      if ((nuevo.nombre ?? "") === (c.nombre ?? "")) return;
      void onCambiar({ clips: clips.map((x) => (x.id === id ? nuevo : x)) }).then((m) =>
        m ? setAviso(m) : setNota(nuevo.nombre ? `Ahora se llama «${nuevo.nombre}». Ctrl + Z lo deshace.` : "Vuelve a llamarse como su pista."),
      );
      return;
    }
    const t = tomas.find((x) => x.id === id);
    if (!t || !limpio || limpio === t.nombre) return;
    const candado = bloqueo(filaDeToma(id));
    if (candado) return setAviso(candado);
    onNombreToma(id, limpio);
    setNota(`Ahora se llama «${limpio}».`);
  };

  /** De dónde a dónde (segundos) va lo que se exporta, o null si es la canción entera */
  const tramoExportar = (que: typeof expQue): { desde: number; hasta: number } | null =>
    que === "rango" && rango
      ? { desde: rango.ini / FRECUENCIA, hasta: rango.fin / FRECUENCIA }
      : que === "ciclo" && ciclo.desde !== null && ciclo.hasta !== null
        ? { desde: ciclo.desde, hasta: ciclo.hasta }
        : que === "elegido" && elegidas.length
          ? { desde: selIni / FRECUENCIA, hasta: selFin / FRECUENCIA }
          : null;
  const abrirExportar = () => {
    setExpQue(rango ? "rango" : elegidas.length ? "elegido" : "todo");
    setExpFormato(leerFormato());
    setExpEstado(null);
    setVerExportar(true);
  };
  const exportarAhora = async () => {
    if (expEstado?.tipo === "haciendo") return;
    const tramo = expQue === "todo" ? null : tramoExportar(expQue);
    if (expQue !== "todo" && (!tramo || tramo.hasta - tramo.desde < 0.05)) return setExpEstado({ tipo: "error", texto: "Ese trozo no dura nada: marca otro." });
    setExpEstado({ tipo: "haciendo", pct: 0 });
    try {
      const a = await onExportar(tramo, expFormato, (h) => setExpEstado({ tipo: "haciendo", pct: Math.round(h * 100) }), expVolumen);
      // (en el móvil, el menú de compartir necesita un toque nuevo)
      if (esMovil()) return setExpEstado({ tipo: "listo", blob: a.blob, nombre: a.nombre, aviso: a.aviso });
      const r = await guardarArchivo(a.blob, a.nombre);
      setExpEstado({ tipo: "hecho", texto: r === "cancelado" ? "No se ha guardado." : `${r === "descargado" ? "Descargado" : "Guardado"}: ${a.nombre}${a.aviso ? ` · ${a.aviso}` : ""}` });
    } catch (e) {
      setExpEstado({ tipo: "error", texto: (e as Error).message || "No se ha podido hacer la mezcla." });
    }
  };
  const entregarExportado = async () => {
    if (expEstado?.tipo !== "listo") return;
    const { blob, nombre: n, aviso: av } = expEstado;
    const r = await guardarArchivo(blob, n);
    if (r !== "cancelado") setExpEstado({ tipo: "hecho", texto: `${r === "descargado" ? "Descargado" : "Guardado"}: ${n}${av ? ` · ${av}` : ""}` });
  };

  /** ¿Se puede hacer ahora? (para el menú del botón derecho: lo que no, sale apagado) */
  const puede = (id: IdOrden): boolean => {
    switch (id) {
      case "partir":
        return elegidas.length > 0;
      case "partirRango":
      case "quitarCerrando":
        return !!rango;
      case "duplicar":
      case "copiar":
      case "cortarCopia":
      case "borrar":
        return elegidas.length > 0 || !!rango;
      case "unir":
        return elegidas.length > 1;
      case "pegar":
        return !!menuCtx?.pegable;
      case "renombrar":
        return elegidas.length === 1 && !elegidas[0].clave.startsWith("c:");
      case "editorNotas":
        return !!tomaSel;
      case "deshacer":
        return deshacer > 0;
      case "rehacer":
        return rehacer > 0;
      case "empujarIzq":
      case "empujarDer":
      case "finoIzq":
      case "finoDer":
        return sel.length > 0;
      default:
        return true;
    }
  };

  /**
   * Hace la orden `id` (llegue del teclado, del botón derecho o de la ayuda). Devuelve si ha hecho algo con
   * ella (entonces la tecla no hace nada más: ni baja la página ni pulsa el botón que tenga el foco).
   */
  const ejecutar = (id: IdOrden): boolean => {
    // (arrastrando algo, solo Esc y tocar/parar)
    if ((arrastre.current || gestoRango.current || gestoAuto.current || rect) && id !== "cancelar" && id !== "tocar") return true;
    const h = HERR_DE[id];
    if (h) {
      elegirHerramienta(h);
      return true;
    }
    switch (id) {
      case "cancelar":
        return cancelarAlgo();
      case "herrMenu":
        setMenuT(true);
        return true;
      case "tocar":
        onAlternar();
        return true;
      case "principio":
        onIr(0);
        return true;
      case "tocarMarcado":
        // (solo lo marcado: el rango, o de principio a fin de lo elegido, y para al final)
        if (rango) onTocarTramo(rango.ini / FRECUENCIA, rango.fin / FRECUENCIA);
        else if (elegidas.length) onTocarTramo(selIni / FRECUENCIA, selFin / FRECUENCIA);
        else setAviso(`${textoTeclas(atajos, "tocarMarcado") || "Tocar lo marcado"} toca solo lo marcado: marca un rango o elige algo antes.`);
        return true;
      case "ciclo":
        alternarCiclo();
        return true;
      case "partir":
        if (!editando) partirEnLinea();
        return true;
      case "partirRango":
        if (!editando) partirEnRango();
        return true;
      case "duplicar":
        if (!editando) duplicar();
        return true;
      case "unir":
        if (!editando) unir();
        return true;
      case "borrar":
        if (verAuto && puntoAuto) borrarPuntoAuto(puntoAuto.fila, puntoAuto.t);
        else if (rango) borrarRango(false);
        else if (sel.length) borrarElegido();
        else return false;
        return true;
      case "quitarCerrando":
        if (rango) borrarRango(true);
        else setAviso("Para quitar y cerrar el hueco, marca antes un rango (herramienta Rango, o Ctrl + arrastrar).");
        return true;
      case "copiar":
      case "cortarCopia": {
        if (editando) return true;
        const n = copiar();
        if (!n) {
          setAviso(rango ? "En ese rango no hay nada que copiar." : "Elige algo (o marca un rango) para copiarlo.");
          return true;
        }
        if (id === "cortarCopia") {
          if (rango) borrarRango(false);
          else borrarElegido();
        }
        // (con el dedo no hay teclas: el botón de abajo)
        const pegarCon = tactil ? "«Pegar en la línea», abajo" : textoTeclas(atajos, "pegar") || "«Pegar» (botón derecho)";
        setNota(id === "cortarCopia" ? `Cortado (${n}). Pon la línea donde quieras y pulsa ${pegarCon} para pegarlo.` : `Copiado (${n}). Pon la línea donde quieras y pulsa ${pegarCon}.`);
        return true;
      }
      case "pegar":
        if (!editando) pegar();
        return true;
      case "elegirTodo":
        setSel([...clips.map((c) => `p:${c.id}`), ...filasTomas.filter((f) => !f.dentro).map((f) => claveDe(f.toma, f.como))]);
        setElegida(null);
        return true;
      case "deshacer":
        if (!editando && deshacer > 0) void editar(null, null);
        return true;
      case "rehacer":
        if (!editando && rehacer > 0) void rehacerAhora();
        return true;
      case "renombrar":
        empezarRenombrar();
        return true;
      case "empujarIzq":
      case "empujarDer":
      case "finoIzq":
      case "finoDer":
        if (!sel.length) return false;
        empujarElegido((id === "empujarIzq" || id === "finoIzq" ? -1 : 1) * (id === "finoIzq" || id === "finoDer" ? 1 : 10));
        return true;
      case "guardar":
        setNota("No hace falta guardar: cada cambio se guarda solo, al momento, en este aparato.");
        return true;
      case "iman":
        ponerPref({ imanActivo: !pref.imanActivo });
        setNota(pref.imanActivo ? "Imán quitado: lo que arrastras va libre." : "Imán puesto: se pega a la cuadrícula, a la línea, a las marcas y a los bordes. Con Mayús, libre.");
        return true;
      case "encuadrar":
        encuadrar();
        return true;
      case "automatizacion":
        alternarAuto();
        return true;
      case "editorNotas":
        if (tomaSel) abrirNotas(tomaSel);
        else setAviso("Elige una toma para abrir el editor de notas (o haz doble clic en ella).");
        return true;
      case "exportar":
        abrirExportar();
        return true;
      case "ayuda":
        setAvisoAtajo(null);
        setVerAyuda(true);
        return true;
    }
    return false;
  };

  // Las teclas (como en un estudio), según la lista de órdenes; cada uno puede cambiarlas en la ayuda. En un
  // campo de texto, escribiendo con acentos (composición) o con AltGr, nada: se escribe como siempre.
  const teclas = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    teclas.current = (e: KeyboardEvent) => {
      if (e.key === "Alt") setConAlt(e.type === "keydown");
      if (e.type !== "keydown" || e.isComposing || e.keyCode === 229) return;
      // (poniendo una tecla a una orden, en la ayuda: la que pulses es para eso)
      if (capturando) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") return setCapturando(null);
        const t = teclasDe(e);
        // (Ctrl, Alt o Mayús solos: espera a la tecla de verdad)
        if (!t) return;
        if (RESERVADAS.has(t)) return setAvisoAtajo(`«${t}» la usa el navegador o Windows: elige otra.`);
        ponerAtajos({ ...atajos, [capturando]: [t] });
        const otra = ORDENES.find((o) => o.id !== capturando && atajos[o.id].includes(t));
        setAvisoAtajo(otra ? `«${t}» también la tenía «${otra.nombre}»: ahora la tienen las dos y solo hace la primera de la lista. Quítasela a una.` : null);
        setCapturando(null);
        return;
      }
      const objetivo = e.target;
      if (objetivo instanceof HTMLElement && (objetivo.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(objetivo.tagName))) return;
      if (tomaNotas || pianoDe) return;
      // (con las notas de un piano abajo, la vista solo toca y para: lo demás es para ellas)
      if (tomaTeclas) {
        const t = teclasDe(e);
        if (!t || ordenDe(atajos, t) !== "tocar") return;
      }
      // (con «Partitura» abajo: ↶ ↷, las flechas, las figuras y Supr son para ella)
      if (verPartitura && esTeclaDePartitura(e)) return;
      // (con «Cortar» abajo, Supr, Retroceso y S son para él: lo elegido allí)
      if (verCorte && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "Delete" || e.key === "Backspace" || (e.key.toLowerCase() === "s" && !e.shiftKey))) return;
      // (con un menú o una ventana abierta, Esc la cierra; lo demás es para ella)
      if (menuCtx || menuInst || menuCab || hayHoja) {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        setMenuCtx(null);
        setMenuInst(null);
        setMenuCab(null);
        setVerAyuda(false);
        setVerExportar(false);
        setRenombrando(null);
        return;
      }
      // (después de T: esta tecla elige la herramienta)
      if (menuT) {
        e.preventDefault();
        e.stopPropagation();
        setMenuT(false);
        const m = e.ctrlKey || e.altKey || e.metaKey ? undefined : MENU_HERRAMIENTAS.find((x) => x.letra === e.key.toUpperCase());
        if (m) elegirHerramienta(m.id === "herrMejor" ? "mejor" : (HERR_DE[m.id] ?? "mover"));
        return;
      }
      const t = teclasDe(e);
      if (!t) return;
      const id = t === "Esc" ? "cancelar" : ordenDe(atajos, t);
      if (!id) return;
      // (Intro o Espacio en un botón con el foco lo pulsan, como siempre; Espacio, si es tocar/parar, toca)
      if (t === "Intro" && objetivo instanceof HTMLElement && objetivo.closest("button, a, summary, [role=button], [role=menuitem], [role=switch], [role=tab]")) return;
      if (ejecutar(id)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => teclas.current(e);
    window.addEventListener("keydown", h, true);
    window.addEventListener("keyup", h, true);
    const fuera = () => setConAlt(false);
    window.addEventListener("blur", fuera);
    return () => {
      window.removeEventListener("keydown", h, true);
      window.removeEventListener("keyup", h, true);
      window.removeEventListener("blur", fuera);
    };
  }, []);

  // Arrastrando cerca de un borde de la vista, la vista se desplaza sola (y lo arrastrado sigue al puntero)
  const arrastrando = !!grupo || !!recorte || !!alargue || marcando;
  const alDesplazar = useRef<() => void>(() => undefined);
  useEffect(() => {
    alDesplazar.current = () => {
      const p = puntero.current;
      if (p && gestoRango.current) return moverRangoGesto(p.x, p.y, p.libre);
      const a = arrastre.current;
      if (!p || !a) return;
      if (a.modo === "grupo") {
        const g = grupoEn(a, p.x, p.y, p.libre);
        grupoAhora.current = g;
        setGrupo(g);
      } else if (a.modo === "asa" && a.lado) setRecorte({ id: a.clip?.id ?? a.id, lado: a.lado, d: bordeEn(a, p.x, p.libre) });
      else if ((a.modo === "bucle" || a.modo === "estirar") && a.alargar) setAlargue({ clave: a.alargar.clave, tipo: a.modo, largo: largoEn(a, p.x, p.libre) });
    };
  });
  useEffect(() => {
    if (!arrastrando) return;
    let id = 0;
    const paso = () => {
      const el = carriles.current;
      const p = puntero.current;
      if (el && p) {
        const r = el.getBoundingClientRect();
        const v = p.x < r.left + 36 ? -1 : p.x > r.right - 36 ? 1 : 0;
        const antes = el.scrollLeft;
        if (v) el.scrollLeft = Math.max(0, antes + v * 14);
        if (el.scrollLeft !== antes) alDesplazar.current();
      }
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [arrastrando]);

  // El menú del botón derecho: lo que sale (según lo que haya debajo) y dónde cabe
  const listaMenu = !menuCtx
    ? []
    : (menuCtx.sobre === "algo"
        ? (["partir", "partirRango", "duplicar", "unir", "-", "cortarCopia", "copiar", "pegar", "borrar", "quitarCerrando", "-", "renombrar", "editorNotas", "encuadrar", "-", "exportar"] as const)
        : (["pegar", "elegirTodo", "-", "tocar", "principio", "ciclo", "-", "deshacer", "rehacer", "-", "encuadrar", "exportar", "ayuda"] as const)
      )
        .filter((id) => (id !== "partirRango" && id !== "quitarCerrando") || !!rango)
        .filter((id) => id !== "editorNotas" || !!tomaSel);
  const altoMenu = listaMenu.reduce((n, id) => n + (id === "-" ? 9 : tactil ? 44 : 34), 12);
  const izqMenu = Math.max(6, Math.min(menuCtx?.x ?? 0, window.innerWidth - 270));
  const arribaMenu = Math.max(6, Math.min(menuCtx?.y ?? 0, window.innerHeight - altoMenu - 6));
  const verSeleccion = elegidas.length > 1 || (elegidas.length === 1 && !!elegidas[0].clip);

  /** El ritmo de la base y mover el trozo elegido de la toma: en el pie, debajo de sus botones */
  const panelTrozo = () =>
    tomaSel && piezaSel ? (
      <div className="vp-afinar vp-trozo">
        <div className="vp-ritmo-base">
          {pulso ? (
            <>
              <span>
                Ritmo de la base: <b>{Math.round(pulso.bpm)} por minuto</b>
              </span>
              <button type="button" className="boton-texto" disabled={!onMitad || editando} onClick={onMitad} title="Si lo ha cogido al doble de rápido">
                ÷2
              </button>
              <button type="button" className="boton-texto" disabled={!onDoble || editando} onClick={onDoble} title="Si lo ha cogido a la mitad de rápido">
                ×2
              </button>
            </>
          ) : buscandoPulso === "sin" ? (
            <>
              <span>No encuentro el ritmo de la base.</span>
              <button type="button" className="boton-texto" onClick={onBuscarPulso}>
                Buscar otra vez
              </button>
            </>
          ) : (
            <span>Buscando el ritmo de la base…</span>
          )}
        </div>
        <div className="vp-pie-botones vp-empujar">
          <span>Mover el trozo</span>
          <button
            type="button"
            className="boton-secundario"
            disabled={editando}
            onClick={() => moverPieza(tomaSel, piezaSel, (-pasoMs * FRECUENCIA) / 1000)}
            aria-label={`Mover el trozo ${pasoMs} ms antes`}
          >
            ◀ {pasoMs} ms
          </button>
          <button
            type="button"
            className="boton-secundario"
            disabled={editando}
            onClick={() => moverPieza(tomaSel, piezaSel, (pasoMs * FRECUENCIA) / 1000)}
            aria-label={`Mover el trozo ${pasoMs} ms después`}
          >
            {pasoMs} ms ▶
          </button>
        </div>
        <div className="vp-pie-botones">
          <button type="button" className="boton-principal" disabled={editando || (!pulso && !rejilla.length)} onClick={() => alGolpe(tomaSel, piezaSel)}>
            {iman
              ? `A la ${REJILLAS.find((r) => r.div === iman)
                  ?.nombre.toLowerCase()
                  .replace(/s$/, "")} más cercana`
              : "Al golpe más cercano"}
          </button>
        </div>
      </div>
    ) : null;
  /** Afinar la voz sola: la tonalidad y la fuerza */
  const panelAfinar = () =>
    afinar ? (
      <div className="vp-afinar">
        <label className="vp-voz-mando">
          <span>Tonalidad</span>
          <select className="vp-voz-texto" value={afinar.elegida} disabled={afinando !== null} onChange={(e) => setAfinar({ ...afinar, elegida: e.target.value })}>
            <option value="sola">{afinar.sola ? `La que se oye: ${nombreTonalidad(afinar.sola, notacion)}` : "Escuchando tu voz…"}</option>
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
        <label className="vp-voz-mando">
          <span>Fuerza</span>
          <input
            type="range"
            className="metro-barra"
            min={0}
            max={1}
            step={0.05}
            value={afinar.fuerza}
            disabled={afinando !== null}
            onChange={(e) => setAfinar({ ...afinar, fuerza: Number(e.target.value) })}
            aria-valuetext={textoFuerza(afinar.fuerza)}
          />
          <output>{textoFuerza(afinar.fuerza)}</output>
        </label>
        <div className="vp-pie-botones">
          <button type="button" className="boton-principal" disabled={afinando !== null || !tonalidadElegida(afinar)} onClick={() => void hacerAfinar()}>
            {afinando !== null ? `Afinando… ${Math.round(afinando * 100)} %` : "Afinar"}
          </button>
          <button type="button" className="boton-texto" disabled={afinando !== null} onClick={() => setAfinar(null)}>
            Cancelar
          </button>
        </div>
        <p className="vp-ayuda">Natural corrige despacio y deja tu vibrato; Robot salta de nota al instante. Se afina la misma toma; «Como estaba» la deja como la grabaste.</p>
      </div>
    ) : null;

  // ---- Con el dedo: lo que se puede hacer con lo elegido, en botones grandes (BarraDedo) ----
  // `lodelDedo`, qué botones hay; `hacerDedo`, lo que hace cada uno; `panelDelDedo`, el ajuste que abren algunos.
  /** Lo que se ve abajo: el rango, lo elegido, una toma, una voz o una pista */
  const dedoEn = !tactil ? null : rango && !marcando ? "rango" : verSeleccion ? "sel" : tomaSel ? "toma" : vozSel !== null ? "voz" : pistaSel ? "pista" : null;
  const clipSel = verSeleccion && elegidas.length === 1 ? elegidas[0].clip : null;
  /** La fila de la voz o de la pista elegida ("v:1", "p:3") */
  const filaDedo = vozSel !== null ? `v:${vozSel}` : pistaSel ? `p:${PISTAS.findIndex((x) => x.id === pistaSel.id)}` : null;
  /** El trozo de la pista elegida, para su partitura */
  const clipDePista = pistaSel ? clips.find((x) => `p:${x.pista}` === filaDedo && x.fuente < PISTAS.length) : undefined;
  const boton = (id: string, dibujo: DibujoDedo, nombreBoton: string, mas: Partial<AccionDedo> = {}): AccionDedo => ({ id, dibujo, nombre: nombreBoton, ...mas });
  interface LoDelDedo {
    /** Qué es (para recordar el ajuste abierto mientras siga elegido) */
    con: string;
    titulo: string;
    detalle: string;
    acciones: AccionDedo[];
    /** El ajuste que sale abierto */
    deSerie?: string;
  }
  const deLoElegido = (): LoDelDedo | null => {
    const abre = { abre: true };
    const quieto = { apagada: editando };
    const quita = { apagada: editando, peligro: true };
    const escuchar = tocando ? boton("escuchar", "parar", "Parar") : boton("escuchar", "escuchar", "Escuchar");
    const cortar = boton("cortar", "cortar", herramienta === "cortar" ? "Listo" : "Cortar", { puesta: herramienta === "cortar", apagada: editando });
    const duplica = boton("duplicar", "duplicar", "Duplicar", quieto);
    const copia = boton("copiar", "copiar", "Copiar");
    const pega = hayCopiado ? [boton("pegar", "pegar", "Pegar", quieto)] : [];
    const partitura = boton("partitura", "partitura", "Partitura");
    const conCandadoFila = conCandado(filaDedo);
    const candado = boton("candado", "candado", conCandadoFila ? "Con candado" : "Candado", { puesta: conCandadoFila, apagada: terminado });
    if (dedoEn === "rango" && rango)
      return {
        con: "rango",
        titulo: "Rango",
        detalle: `${[...rango.pistas.map((i) => nombreFuente(i)), ...rango.voces.map((v) => nombreVoz(v))].join(", ")} · dura ${tiempoMs((rango.fin - rango.ini) / FRECUENCIA)}`,
        acciones: [
          escuchar,
          boton("bordes", "cortar", "Cortar", quieto),
          duplica,
          copia,
          ...pega,
          boton("filas", "tomas", "Pistas", abre),
          boton("quitar", "quitar", "Quitar rango"),
          boton("hueco", "hueco", "Cerrar hueco", quita),
          boton("borrar", "borrar", "Borrar", quita),
        ],
      };
    if (dedoEn === "sel")
      return {
        con: elegidas.map((u) => u.clave).join(),
        titulo: elegidas.length > 1 ? `${elegidas.length} elegidos` : elegidas[0].nombre,
        detalle: `desde ${tiempoFino(selIni / FRECUENCIA)} · dura ${tiempoFino((selFin - selIni) / FRECUENCIA)}`,
        acciones: [
          escuchar,
          cortar,
          ...(inspectorGanancia() ? [boton("volumen", "volumen", "Volumen", abre)] : []),
          ...(clipSel ? [boton("fundidos", "fundidos", "Fundidos", abre)] : []),
          ...(clipSel && (clipSel.semilla || clipSel.estiro) ? [boton("bucle", "bucle", clipSel.semilla ? "Bucle" : "Estirado", abre)] : []),
          ...(clipSel && clipSel.fuente < PISTAS.length ? [partitura] : []),
          ...(elegidas.length > 1 ? [boton("unir", "unir", "Unir", quieto)] : []),
          duplica,
          copia,
          ...pega,
          clipSel ? boton("mas", "mas", "Más", abre) : boton("soltar", "quitar", "Soltar"),
          boton("borrar", "borrar", "Borrar", quita),
        ],
      };
    if (dedoEn === "toma" && tomaSel) {
      const piano = tocada(tomaSel);
      return {
        con: `t:${tomaSel.id}`,
        titulo: tomaSel.nombre,
        detalle: `${carpetaSel.length > 1 ? `suena, de ${carpetaSel.length} tomas · ` : ""}desde ${tiempoFino(desdeSel / FRECUENCIA)}${tomaSel.movida ? ` · movida ${textoMovida(tomaSel.movida)}` : ""}${tomaSel.aparte ? " · aparte, no suena" : ""}`,
        acciones: [
          tomaSel.aparte ? boton("suena", "suena", "Que suene") : escuchar,
          ...(elegida?.carpeta ? [boton("tomas", "tomas", carpetaAbierta ? "Cerrar" : `${carpetaSel.length} tomas`)] : []),
          ...(editable ? [cortar] : []),
          ...(piezaSel ? [boton("ritmo", "ritmo", "Al ritmo", abre)] : []),
          ...(editable ? [boton("volumen", "volumen", "Volumen", abre), boton("fundidos", "fundidos", "Fundidos", abre)] : []),
          ...(piano ? [boton("notas", "afinar", "Notas", quieto), boton("piano", "piano", "Piano", quieto)] : [boton("afinar", "afinar", "Afinar", abre)]),
          boton("efectos", "efectos", "Efectos"),
          partitura,
          duplica,
          ...pega,
          boton("mas", "mas", "Más", abre),
          boton("borrar", "borrar", piezaSel ? "Borrar trozo" : "Borrar", quita),
        ],
      };
    }
    if (dedoEn === "voz" && vozSel !== null) {
      const voz = voces[vozSel];
      const n = tomasDeVoz(vozSel);
      return {
        con: `v:${vozSel}`,
        titulo: nombreVoz(vozSel),
        detalle: `${n === 1 ? "1 toma" : `${n} tomas`}${vozRec === vozSel ? " · al grabar, entra aquí" : ""}`,
        deSerie: "volumen",
        acciones: [
          ...(!vozMia || vozMia(vozSel) ? [boton("grabar", "grabar", vozRec === vozSel ? "Graba aquí" : "Grabar aquí", { puesta: vozRec === vozSel })] : []),
          boton("callar", "callar", voz.silencio ? "Callada" : "Callar", { puesta: voz.silencio }),
          boton("efectos", "efectos", "Efectos"),
          boton("volumen", "volumen", "Volumen", abre),
          boton("lado", "lado", "Lado", abre),
          boton("nombre", "nombre", "Nombre", abre),
          ...(tomas.some((t) => vozDe(t) === vozSel) ? [boton("mover", "ritmo", "Mover", abre)] : []),
          candado,
          boton("borrarFila", "borrar", "Borrar pista", quita),
        ],
      };
    }
    if (dedoEn === "pista" && pistaSel)
      return {
        con: `pista:${pistaSel.id}`,
        titulo: pistaSel.nombre,
        detalle: "pista de la canción",
        deSerie: "volumen",
        acciones: [
          boton("callar", "callar", pistaSel.silencio ? "Callada" : "Callar", { puesta: pistaSel.silencio }),
          boton("solo", "solo", "Solo", { puesta: pistaSel.solo }),
          boton("efectos", "efectos", "Efectos"),
          boton("volumen", "volumen", "Volumen", abre),
          ...(clipDePista ? [partitura] : []),
          candado,
          boton("borrarFila", "borrar", "Borrar pista", quita),
        ],
      };
    return null;
  };
  const lodelDedo = deLoElegido();
  /** Lo que hace cada botón de la barra del dedo (los que abren un ajuste, aparte) */
  const hacerDedo = (id: string) => {
    const abrirPartitura = (fila: string, clave: string) => {
      setAviso(null);
      setNota(null);
      setAfinar(null);
      setAbajo({ fila, clave, pestana: "partitura" });
    };
    if (id === "escuchar") {
      if (tocando) return onAlternar();
      if (dedoEn === "rango" && rango) return onTocarTramo(rango.ini / FRECUENCIA, rango.fin / FRECUENCIA);
      if (dedoEn === "sel") return onTocarTramo(selIni / FRECUENCIA, selFin / FRECUENCIA);
      if (tomaSel) onIr(Math.max(0, tomaSel.desde / FRECUENCIA - 1));
      return onAlternar();
    }
    // En la línea si pasa por lo elegido; si no, con la tijera, donde se toque
    if (id === "cortar") {
      if (herramienta === "cortar") return elegirHerramienta("mover");
      const p = lineaAhora();
      const toma = dedoEn === "toma" ? tomaSel : null;
      const [ini, fin] = toma ? [toma.desde, toma.desde + toma.frames] : [selIni, selFin];
      if (p > ini && p < fin) return toma ? void editar(toma.id, { tipo: "cortar", en: p - toma.desde }) : partirEnLinea();
      elegirHerramienta("cortar");
      setNota("Toca justo donde quieras cortar. Al acabar, pulsa «Listo».");
      return;
    }
    // (los de su pista: una toma suena con los de su voz)
    if (id === "efectos") {
      if (dedoEn === "toma" && tomaSel) return abrirFx({ k: "voz", v: vozDe(tomaSel) });
      if (vozSel !== null) return abrirFx({ k: "voz", v: vozSel });
      return pistaSel ? abrirFx({ k: "pista", id: pistaSel.id }) : undefined;
    }
    if (id === "bordes") return partirEnRango();
    if (id === "duplicar") return duplicar();
    if (id === "pegar") return pegar();
    if (id === "unir") return unir();
    if (id === "copiar") {
      if (copiar()) setNota("Copiado. Pon la línea donde quieras y pulsa «Pegar».");
      return;
    }
    if (id === "quitar") return setRango(null);
    if (id === "hueco") return borrarRango(true);
    if (id === "soltar") return setSel([]);
    if (id === "suena") return tomaSel ? void elegirToma(tomaSel) : undefined;
    if (id === "tomas") return elegida?.carpeta ? abrirCarpeta(elegida.carpeta) : undefined;
    if (id === "notas") return tomaSel ? abrirNotas(tomaSel) : undefined;
    if (id === "piano") {
      if (!tomaSel) return;
      setAviso(null);
      setNota(null);
      if (tocando) onAlternar();
      return setPianoDe({ id: tomaSel.id, nombre: tomaSel.nombre });
    }
    if (id === "partitura") {
      if (dedoEn === "toma" && tomaSel) return abrirPartitura(`v:${vozDe(tomaSel)}`, `t:${tomaSel.id}`);
      const c = clipSel ?? clipDePista;
      return c ? abrirPartitura(`p:${c.pista}`, `p:${c.id}`) : undefined;
    }
    if (id === "grabar") return vozSel !== null ? onVozRec(vozSel) : undefined;
    if (id === "callar") return vozSel !== null ? onVoz(vozSel, { silencio: !voces[vozSel].silencio }) : pistaSel?.onSilencio();
    if (id === "solo") return pistaSel?.onSolo();
    if (id === "candado") {
      if (!filaDedo) return;
      const si = conCandado(filaDedo);
      onBloquear(filaDedo, !si);
      setAviso(null);
      return setNota(si ? "Sin candado: se puede cambiar." : "Con candado: nada de esta pista se mueve ni se cambia.");
    }
    if (id === "borrarFila") {
      setAviso(null);
      setNota(null);
      return setConfirmar(vozSel !== null ? `v:${vozSel}` : pistaSel ? `p:${pistaSel.id}` : null);
    }
    if (id === "borrar") {
      if (dedoEn === "rango") return borrarRango(false);
      if (dedoEn === "sel") return borrarElegido();
      if (tomaSel) return void (piezaSel ? editar(tomaSel.id, { tipo: "borrar", ini: piezaSel.ini, fin: piezaSel.fin }) : borrarToma(tomaSel));
    }
  };
  /** Borrar la pista entera de lo elegido: abajo pasa a ella, con su pregunta */
  const borrarSuPista = () => {
    setSel([]);
    if (dedoEn === "toma" && tomaSel) {
      const v = vozDe(tomaSel);
      elegirVoz(v);
      return setConfirmar(`v:${v}`);
    }
    const pista = clipSel && PISTAS[clipSel.pista]?.id;
    if (!pista) return;
    elegirPista(pista);
    setConfirmar(`p:${pista}`);
  };
  /** El ajuste que abre un botón de la barra del dedo */
  const panelDelDedo = (id: string | null) => {
    if (id === "filas")
      return (
        <div className="vp-dedo-fila">
          <span>«Cerrar hueco», en</span>
          <button type="button" className="boton-secundario" aria-pressed={ambito === "filas"} onClick={() => setAmbito("filas")}>
            Estas pistas
          </button>
          <button type="button" className="boton-secundario" aria-pressed={ambito === "todo"} onClick={() => setAmbito("todo")}>
            Todas las pistas
          </button>
        </div>
      );
    if (dedoEn === "sel") {
      if (id === "volumen") return inspectorGanancia();
      if (id === "fundidos") return inspectorFundidos(elegidas[0].clave);
      if (id === "bucle") return clipSel && inspectorBucle(clipSel);
      if (id === "mas")
        return (
          <div className="vp-dedo-fila">
            <button type="button" className="boton-secundario" onClick={() => setSel([])}>
              Dejar de elegir
            </button>
            <button type="button" className="boton-secundario vp-borrar" disabled={editando} onClick={borrarSuPista}>
              Borrar la pista entera
            </button>
          </div>
        );
    }
    if (dedoEn === "toma" && tomaSel) {
      if (id === "ritmo") return panelTrozo();
      if (id === "volumen") return volumenToma(tomaSel);
      if (id === "fundidos") return inspectorFundidos(`t:${tomaSel.id}`);
      if (id === "afinar")
        return (
          <div className="vp-dedo-fila">
            <button type="button" className="boton-secundario" disabled={editando} onClick={() => abrirAfinar(tomaSel)}>
              Que se afine sola
            </button>
            <button type="button" className="boton-secundario" disabled={editando} onClick={() => abrirNotas(tomaSel)}>
              Nota a nota
            </button>
            {tomaSel.afinado && (
              <button type="button" className="boton-secundario" disabled={editando} onClick={() => comoGrabada(tomaSel)}>
                Como la grabaste
              </button>
            )}
          </div>
        );
      if (id === "mas")
        return (
          <>
            {empujar(unidadSel, unidadSel.length > 1 ? "Mover la carpeta" : "Mover un poco")}
            <div className="vp-dedo-fila">
              {movidas.length > 0 && (
                <button type="button" className="boton-secundario" onClick={() => onSitio(movidas.map((t) => ({ id: t.id, desde: origenDe(t) })))}>
                  A su sitio
                </button>
              )}
              <button type="button" className="boton-secundario" onClick={() => hacerDedo("copiar")}>
                Copiar
              </button>
              {(!vozMia || vozMia(vozDe(tomaSel))) && (
                <button type="button" className="boton-secundario vp-borrar" disabled={editando} onClick={borrarSuPista}>
                  Borrar la pista entera
                </button>
              )}
            </div>
          </>
        );
    }
    if (dedoEn === "voz" && vozSel !== null) {
      const voz = voces[vozSel];
      if (id === "volumen")
        return <BarraAncha nombre="Volumen" valor={voz.volumen} min={0} max={1.5} paso={0.01} ver={(x) => `${Math.round(x * 100)} %`} onCambio={(x) => onVoz(vozSel, { volumen: x })} />;
      if (id === "lado")
        return <BarraAncha nombre="Lado" valor={voz.pan} min={-1} max={1} paso={0.05} ver={ladoDe} onCambio={(x) => onVoz(vozSel, { pan: Math.abs(x) < 0.03 ? 0 : x })} />;
      if (id === "nombre")
        return (
          <label className="vp-dedo-fila">
            <span>Nombre</span>
            <input type="text" className="vp-voz-texto" value={voz.nombre} maxLength={20} placeholder={`Voz ${vozSel + 1}`} onChange={(e) => onVoz(vozSel, { nombre: e.target.value })} />
          </label>
        );
      if (id === "mover")
        return empujar(
          tomas.filter((t) => vozDe(t) === vozSel),
          "Todas sus tomas",
        );
    }
    if (dedoEn === "pista" && pistaSel && id === "volumen")
      return <BarraAncha nombre="Volumen" valor={Math.min(1, pistaSel.volumen)} min={0} max={1} paso={0.01} ver={(x) => `${Math.round(x * 100)} %`} onCambio={pistaSel.onVolumen} />;
    return null;
  };
  /** Lo que va encima de la barra: una pregunta o algo a medias, que mandan; si no, el ajuste abierto */
  const abiertaDedo = lodelDedo ? (panelDedo?.con === lodelDedo.con ? panelDedo.id : (lodelDedo.deSerie ?? null)) : null;
  const encimaDedo =
    dedoEn === "toma" && tomaSel && afinar?.id === tomaSel.id
      ? panelAfinar()
      : dedoEn === "voz" && confirmar === `v:${vozSel}`
        ? preguntaBorrar(confirmar)
        : dedoEn === "pista" && pistaSel && confirmar === `p:${pistaSel.id}`
          ? preguntaBorrar(confirmar)
          : null;

  // ---- El editor de abajo: sus pestañas y, en «Cortar», la fila de lo tocado en grande ----
  const pestanasAbajo = abajo ? (
    <span className="vp-abajo-pestanas" role="tablist" aria-label="Editor de abajo">
      <button
        type="button"
        role="tab"
        aria-selected={!!(tomaNotas || tomaTeclas)}
        className={tomaNotas || tomaTeclas ? "activa" : ""}
        disabled={!tomaAfinable && !tomaTocada}
        onClick={() => (tomaAfinable || tomaTocada) && setAbajo({ ...abajo, pestana: "afinar", ...(tomaTocada ? { piano: tomaTocada.id } : {}) })}
        title={
          tomaTocada
            ? `Las notas que tocaste en «${tomaTocada.nombre}»: borrar, mover, cambiar la fuerza y acercarlas al compás`
            : tomaAfinable
              ? `Las notas de «${tomaAfinable.nombre}»`
              : "Toca una de tus tomas para afinarla o corregir sus notas («Lo mejor» y las pistas de la canción no se afinan)"
        }
      >
        {tomaTocada ? "♪ Notas" : "♪ Afinar"}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={verCorte}
        className={verCorte ? "activa" : ""}
        onClick={() => setAbajo({ ...abajo, pestana: "cortar" })}
        title="Su fila en grande: cortar, recortar, fundidos, borrar y mover"
      >
        ✂ Cortar
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={verPartitura}
        className={verPartitura ? "activa" : ""}
        disabled={!fuenteAbajo}
        onClick={() => fuenteAbajo && setAbajo({ ...abajo, pestana: "partitura" })}
        title={fuenteAbajo ? `Las notas de «${fuenteAbajo.nombre}», en sus compases` : "Toca una toma o un trozo de pista para ver su partitura"}
      >
        𝄞 Partitura
      </button>
    </span>
  ) : null;
  const filaCorte = (() => {
    const f = abajo?.fila ?? "v:0";
    const n = Number(f.slice(2));
    if (f[0] === "v") return { nombre: nombreVoz(n), color: colorVoz(n) };
    const pi = pistas.find((x) => x.id === PISTAS[n]?.id);
    return { nombre: nombreFuente(n), color: COLOR_TIPO[pi ? tipoDePista(pi.id, pi.nombre) : "cinta"] };
  })();
  const piezasCorte: PiezaCorte[] = (() => {
    if (!verCorte || !abajo) return [];
    const n = Number(abajo.fila.slice(2));
    const candado = bloqueadas.includes(abajo.fila) ? "Esta fila tiene candado: quítaselo (arriba, junto a su nombre) para editarla." : null;
    if (abajo.fila[0] === "p")
      return clips
        .filter((c) => c.pista === n)
        .map((c) => ({
          clave: `p:${c.id}`,
          nombre: c.nombre ?? nombreFuente(c.estiro ? c.estiro.fuente : c.fuente),
          inicio: c.inicio,
          largo: c.largo,
          lectura: c.lectura,
          total: totalDe(c.fuente),
          semilla: c.semilla,
          vueltas: vueltasDe(c),
          ondas: ondasFuentes[c.fuente],
          cortes: [],
          fe: c.fe ?? 0,
          fs: c.fs ?? 0,
          fundidos: true,
          k: altoOnda * (c.callado ? 1 : gananciaDeClip(c)),
          callado: !!c.callado,
          bloqueo: candado,
        }));
    return tomas
      .filter((t) => vozDe(t) === n && !t.aparte)
      .map((t) => ({
        clave: `t:${t.id}`,
        nombre: t.nombre,
        inicio: t.desde,
        largo: t.frames,
        lectura: lecturaDeToma(t),
        total: totalDeToma(t),
        vueltas: [{ inicio: t.desde, lectura: lecturaDeToma(t), largo: t.frames }],
        ondas: ondas[claveOnda(t)],
        cortes: t.trozos ? [] : (t.cortes ?? []),
        fe: t.fe ?? 0,
        fs: t.fs ?? 0,
        fundidos: !!fundible(`t:${t.id}`),
        k: altoOnda * (t.silencio ? 1 : t.volumen),
        callado: t.silencio,
        bloqueo: candado ?? (t.trozos ? "«Lo mejor» se hace con trozos de las tomas de su carpeta: corta y mueve esas (abre la carpeta arriba)." : null),
      }));
  })();
  // (la cuadrícula del imán de arriba: la del pulso o, sin pulso, la de tiempo)
  // (la cuadrícula del pulso va en segundos; los editores de abajo la quieren en fotogramas)
  const rejillaCorte = !verCorte
    ? []
    : rejilla.length
      ? rejilla.map((s) => Math.round(s * FRECUENCIA))
      : pasoTiempo
        ? Array.from({ length: Math.min(200000, Math.ceil(((duracion + 2) * FRECUENCIA) / pasoTiempo) + 1) }, (_, k) => k * pasoTiempo)
        : [];
  const nombreRejillaCorte = !iman ? null : pulso ? (REJILLAS.find((r) => r.div === iman)?.nombre ?? null) : `cada ${NOMBRES_TIEMPO[iman]}`;
  const tomaDeClave = (clave: string) => (clave.startsWith("t:") ? tomas.find((x) => `t:${x.id}` === clave) : undefined);
  const clipDeClave = (clave: string) => (clave.startsWith("p:") ? clips.find((x) => `p:${x.id}` === clave) : undefined);
  const yaNoEsta = "Eso ya no está (se ha cambiado arriba).";
  /** Corta en ese fotograma de la canción (un clip queda en dos; una toma, con un corte más) */
  const cortarAbajo = async (clave: string, en: number): Promise<string | null> => {
    const c = clipDeClave(clave);
    if (c) {
      const r = partirClipsEn(clips, en, (x) => x.id === c.id, idClip);
      return r.partidos ? onCambiar({ clips: r.clips }) : "Justo en un borde no se corta: corta un poco más dentro.";
    }
    const t = tomaDeClave(clave);
    if (!t) return yaNoEsta;
    if (t.trozos) return "«Lo mejor» no se corta: corta las tomas de su carpeta.";
    return onEditar(t.id, { tipo: "cortar", en: Math.round(en - t.desde) });
  };
  /** Mueve un borde `d` fotogramas (ya limitado): como arriba, el sonido no se toca y se puede volver a sacar */
  const recortarAbajo = async (clave: string, lado: "izq" | "der", d: number): Promise<string | null> => {
    const c = clipDeClave(clave);
    if (c) return onCambiar(conModo({ clips: clips.map((x) => (x.id === c.id ? clipRecortado(x, lado, d, totalDe(x.fuente)) : x)) }, new Set([c.id])));
    const t = tomaDeClave(clave);
    if (!t) return yaNoEsta;
    return onEditar(t.id, lado === "izq" ? { tipo: "recortar", ini: d, fin: t.frames } : { tipo: "recortar", ini: 0, fin: t.frames + d });
  };
  /** Borra el trozo: un clip entero, la toma entera (si no está cortada) o ese trozo de la toma (queda su hueco) */
  const borrarAbajo = async (clave: string, z: { ini: number; fin: number }): Promise<string | null> => {
    const c = clipDeClave(clave);
    if (c) return onCambiar({ clips: clips.filter((x) => x.id !== c.id) });
    const t = tomaDeClave(clave);
    if (!t) return yaNoEsta;
    if (z.ini <= 0 && z.fin >= t.frames) {
      const m = await onBorrar(t.id);
      if (!m) setAbajo((a) => (a && a.clave === clave ? { ...a, clave: null } : a));
      return m;
    }
    return onEditar(t.id, { tipo: "borrar", ini: z.ini, fin: z.fin });
  };
  /** Mueve el trozo `d` fotogramas: un trozo de una toma cortada, tal cual (lo de al lado se ajusta); entera, la
   * toma con su carpeta; o el clip (con el modo de arriba al soltar) */
  const moverAbajo = async (clave: string, z: { ini: number; fin: number }, d: number): Promise<string | null> => {
    const c = clipDeClave(clave);
    if (c) {
      const paso = Math.max(-c.inicio, Math.round(d));
      if (!paso) return "Ya está al principio de la canción: no puede entrar antes.";
      return onCambiar(conModo({ clips: clips.map((x) => (x.id === c.id ? { ...x, inicio: x.inicio + paso } : x)) }, new Set([c.id])));
    }
    const t = tomaDeClave(clave);
    if (!t) return yaNoEsta;
    if (z.ini > 0 || z.fin < t.frames) {
      const paso = Math.max(-(t.desde + z.ini), Math.round(d));
      if (!paso) return "Ya está al principio de la canción: no puede entrar antes.";
      return onEditar(t.id, { tipo: "mover", ini: z.ini, fin: z.fin, d: paso });
    }
    const juntas = tomas.filter((x) => grupoDeToma(x) === grupoDeToma(t));
    const paso = Math.max(-Math.min(...juntas.map((x) => x.desde)), Math.round(d));
    if (!paso) return "Ya está al principio de la canción: no puede entrar antes.";
    const m = juntas.map((x) => bloqueo(filaDeToma(x.id))).find((x) => !!x);
    if (m) return m;
    onSitioFuera(juntas.map((x) => ({ id: x.id, desde: x.desde + paso })));
    return null;
  };

  return (
    <div
      className={`vp${verAuto ? " ver-auto" : ""}${abajo ? " con-notas" : ""}${conAlt ? " con-alt" : ""}${grupo ? " arrastrando" : ""}${herramienta === "bucle" || herramienta === "estirar" ? ` herr-${herramienta}` : ""}`}
      style={filaAuto ? ({ "--vp-fila": `${filaAuto}px` } as CSSProperties) : undefined}
      role="dialog"
      aria-modal="true"
      aria-label={`Vista de pistas de ${nombre}`}
    >
      <header className="vp-cabecera vp-control">
        <button type="button" className="boton-texto vp-listo" onClick={onCerrar}>
          Listo
        </button>
        <h2>{nombre}</h2>
        <div className="vp-transporte" role="group" aria-label="Transporte">
          <button type="button" className="vp-tecla" onClick={() => onIr(0)} aria-label="Al principio" title="Al principio">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 5v14" />
              <path d="M18 5 8 12l10 7z" />
            </svg>
          </button>
          <button type="button" className="vp-tecla" onClick={() => saltar(-1)} aria-label={pulso ? "Un compás atrás" : "Atrás"} title={pulso ? "Un compás atrás" : "Cinco segundos atrás"}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 6 3 12l9 6zM21 6l-9 6 9 6z" />
            </svg>
          </button>
          <button type="button" className="vp-tecla" onClick={() => saltar(1)} aria-label={pulso ? "Un compás adelante" : "Adelante"} title={pulso ? "Un compás adelante" : "Cinco segundos adelante"}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m12 6 9 6-9 6zM3 6l9 6-9 6z" />
            </svg>
          </button>
          <button
            type="button"
            className="vp-tecla"
            onClick={() => (tocando ? onAlternar() : onIr(inicio ?? 0))}
            aria-label={tocando ? "Parar" : inicio !== null ? "A la marca" : "Al principio"}
            title={tocando ? "Parar" : inicio !== null ? "Parado: a la marca" : "Parado: al principio"}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="6" y="6" width="12" height="12" rx="1" />
            </svg>
          </button>
          <button type="button" className={`vp-tecla vp-tocar${tocando ? " on" : ""}`} onClick={onAlternar} aria-label={tocando ? "Pausa" : "Tocar"} aria-pressed={tocando}>
            {tocando ? (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 4.5v15L19.5 12z" />
              </svg>
            )}
          </button>
          {/* Se graba en la Mesa (allí están las entradas y REC): este botón lleva allí */}
          {onGrabar && !terminado && (
            <button type="button" className="vp-tecla vp-grabar" onClick={onGrabar} aria-label="Grabar: ir a la Mesa, a su REC" title="Grabar: te lleva a la Mesa, donde REC graba lo que tocas">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="6" />
              </svg>
              <span className="vp-grabar-texto">Grabar</span>
            </button>
          )}
        </div>
        <Pantalla posicion={posicion} duracion={duracion} pulso={pulso} buscandoPulso={buscandoPulso} onBuscarPulso={onBuscarPulso} tono={tono} leyendoTono={leyendoTono} onTono={leerTono} notacion={notacion} />
        <div className="vp-mandos">
          {deshacer > 0 && (
            <button
              type="button"
              className="boton-redondo vp-deshacer"
              onClick={() => void editar(null, null)}
              disabled={editando || !!tomaNotas || !!tomaTeclas}
              aria-label="Deshacer (Ctrl + Z)"
              title="Deshacer (Ctrl + Z)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 14 4 9l5-5" />
                <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
              </svg>
            </button>
          )}
          {rehacer > 0 && (
            <button
              type="button"
              className="boton-redondo vp-deshacer"
              onClick={() => void rehacerAhora()}
              disabled={editando || !!tomaNotas || !!tomaTeclas}
              aria-label="Rehacer (Ctrl + Y)"
              title="Rehacer (Ctrl + Y o Ctrl + Mayús + Z)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m15 14 5-5-5-5" />
                <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className={`boton-redondo vp-marca-boton${inicio !== null ? " on" : ""}`}
            onClick={() => {
              const m = onMarca();
              setAviso(null);
              setNota(
                m === null
                  ? "Marca quitada: el espacio toca desde donde esté la línea."
                  : `Marca en ${formatoTiempo(m)}: el espacio toca desde ella y, al parar, la línea vuelve a ella. Para moverla, lleva la línea a otro sitio y toca ⚑; con la línea en la marca, ⚑ la quita.${marcaVale || inicio === null ? "" : " Mientras repites un trozo, manda el trozo."}`,
              );
            }}
            aria-pressed={inicio !== null}
            aria-label={
              inicio !== null
                ? `Marca de inicio en ${formatoTiempo(inicio)}: toca para ponerla donde está la línea; si ya está ahí, se quita`
                : "Poner la marca de inicio donde está la línea: el espacio tocará desde ella"
            }
          >
            <IconoMarca />
          </button>
          {comentarios && !terminado && (
            <button
              type="button"
              className="boton-redondo vp-comentar-boton"
              onClick={() => setComentando({ segundo: Math.round(posicion.leer() * 10) / 10, texto: "", guardando: false, error: null })}
              aria-label="Dejar un comentario donde está la línea"
              title="Comentario: una nota en este punto de la canción, para todo el equipo"
            >
              <IconoComentario />
            </button>
          )}
          <button type="button" className="boton-redondo" onClick={() => zoomBoton(0.5)} disabled={ahora <= 1} aria-label="Alejar" title="Alejar (también con dos dedos o Ctrl + rueda)">
            −
          </button>
          <button type="button" className="boton-redondo" onClick={() => zoomBoton(2)} disabled={ahora >= maxEscala} aria-label="Acercar" title="Acercar (también con dos dedos o Ctrl + rueda)">
            +
          </button>
          <button
            type="button"
            className="boton-redondo vp-alto-onda"
            onClick={() => {
              const n = altoOnda >= 4 ? 1 : altoOnda * 2;
              setAltoOnda(n);
              setNota(`Onda ×${n}: solo se ve más ${n > 1 ? "alta" : "baja"}, lo que suena no cambia.`);
            }}
            aria-label={`Altura de la onda: ×${altoOnda}`}
            title="Ver la onda más alta (solo el dibujo: el volumen no cambia)"
          >
            ↕{altoOnda > 1 ? `×${altoOnda}` : ""}
          </button>
        </div>
      </header>

      <div className="vp-herramientas" role="toolbar" aria-label="Herramientas">
        <button
          type="button"
          className="vp-insp-boton"
          aria-pressed={inspector}
          onClick={() => setInspector((x) => !x)}
          title="Inspector: la tira de canal y los efectos de la pista elegida (toca el nombre de una pista)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v6M12 7.6v.2" />
          </svg>
          <span>Inspector</span>
        </button>
        <div className="vp-rejilla" role="group" aria-label="Herramienta">
          {HERRAMIENTAS.map((x) => (
            <button
              key={x.h}
              type="button"
              aria-pressed={herramienta === x.h}
              title={`${x.ayuda}${x.orden && textoTeclas(atajos, x.orden) ? `. Tecla ${textoTeclas(atajos, x.orden)}` : ""}`}
              onClick={() => elegirHerramienta(x.h)}
            >
              <span aria-hidden="true">{x.icono}</span> <span className="vp-herr-nombre">{x.nombre}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="vp-auto-boton"
          aria-pressed={verAuto}
          onClick={() => alternarAuto()}
          title="Automatización de volumen: una línea por fila con puntos que suben o bajan el volumen (A)"
        >
          <svg viewBox="0 0 24 16" width="20" height="14" aria-hidden="true">
            <path d="M1 12 L8 12 L14 4 L23 4" fill="none" stroke="currentColor" strokeWidth="2" />
            <circle cx="8" cy="12" r="2.4" fill="currentColor" />
            <circle cx="14" cy="4" r="2.4" fill="currentColor" />
          </svg>
          <span className="vp-herr-nombre">Volumen</span>
        </button>
        <div className="vp-iman" role="group" aria-label="Imán">
          <button
            type="button"
            className="vp-iman-boton"
            aria-pressed={pref.imanActivo}
            title="Imán (G): lo que arrastras se pega a la cuadrícula, a la línea, a las marcas y a los bordes. Con Mayús mientras arrastras, va libre"
            onClick={() => ponerPref({ imanActivo: !pref.imanActivo })}
          >
            Imán
          </button>
          <select
            value={pref.division}
            aria-label="Cuadrícula del imán"
            title={pulso ? "La cuadrícula, al ritmo de la canción" : "Sin ritmo sacado, la cuadrícula es de tiempo"}
            onChange={(e) => ponerPref({ division: Number(e.target.value) as Rejilla, imanActivo: true, rejilla: true })}
          >
            {REJILLAS.map((r) => (
              <option key={r.div} value={r.div}>
                {pulso ? r.nombre : NOMBRES_TIEMPO[r.div]}
              </option>
            ))}
          </select>
        </div>
        <label className="vp-iman vp-soltar" title={MODOS_ARRASTRE.find((m) => m.id === pref.modo)?.ayuda}>
          <span>Al soltar</span>
          <select
            value={pref.modo}
            onChange={(e) => {
              const m = e.target.value as ModoArrastre;
              ponerPref({ modo: m });
              setAviso(null);
              setNota(MODOS_ARRASTRE.find((x) => x.id === m)?.ayuda ?? null);
            }}
          >
            {MODOS_ARRASTRE.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nombre}
              </option>
            ))}
          </select>
        </label>
        {pref.modo === "hueco" && (
          <label className="vp-iman" title="Dónde se corre lo de detrás">
            <span>en</span>
            <select value={ambito} onChange={(e) => setAmbito(e.target.value as "filas" | "todo")}>
              <option value="filas">sus filas</option>
              <option value="todo">todas las filas</option>
            </select>
          </label>
        )}
        <div className="vp-ajustes-editor">
          <button
            type="button"
            className="vp-ajustes-boton"
            aria-expanded={verAjustes}
            aria-label="Ajustes del editor"
            title="Ajustes del editor: imán, trozos que se pisan y zonas de la mano"
            onClick={() => setVerAjustes((v) => !v)}
          >
            ⚙
          </button>
          {verAjustes && (
            <div className="vp-ajustes-caja" role="dialog" aria-label="Ajustes del editor">
              <fieldset>
                <legend>El imán se pega a</legend>
                {(
                  [
                    ["rejilla", "La cuadrícula"],
                    ["cabezal", "La línea de reproducción"],
                    ["marcas", "Las marcas"],
                    ["bordes", "Los bordes de los trozos"],
                  ] as const
                ).map(([k, t]) => (
                  <label key={k}>
                    <input type="checkbox" checked={pref[k]} onChange={(e) => ponerPref({ [k]: e.target.checked } as Partial<PrefEditor>)} /> {t}
                  </label>
                ))}
                <label>
                  <input type="checkbox" checked={pref.relativo} onChange={(e) => ponerPref({ relativo: e.target.checked })} /> Conservar lo que estaba fuera de la cuadrícula
                </label>
              </fieldset>
              <fieldset>
                <legend>Donde dos trozos de una fila se pisan</legend>
                <label>
                  <input type="radio" name="vp-juntos" checked={!juntos} onChange={() => onJuntos(false)} /> Suena el de encima (el que empieza después)
                </label>
                <label>
                  <input type="radio" name="vp-juntos" checked={juntos} onChange={() => onJuntos(true)} /> Suenan los dos a la vez
                </label>
              </fieldset>
              <fieldset>
                <legend>Con la mano (✋)</legend>
                <label>
                  <input type="checkbox" checked={pref.zonaFundido} onChange={(e) => ponerPref({ zonaFundido: e.target.checked })} /> Asas de fundido en las esquinas de arriba (sin ellas, la de arriba
                  a la derecha es la del bucle)
                </label>
                <label>
                  <input type="checkbox" checked={pref.zonaRango} onChange={(e) => ponerPref({ zonaRango: e.target.checked })} /> La mitad de abajo de un trozo marca un rango
                </label>
              </fieldset>
              <fieldset>
                <legend>Al estirar (⇔)</legend>
                <label>
                  <input type="radio" name="vp-tono" checked={pref.tono} onChange={() => ponerPref({ tono: true })} /> Conserva el tono: cambia lo que dura, la nota no
                </label>
                <label>
                  <input type="radio" name="vp-tono" checked={!pref.tono} onChange={() => ponerPref({ tono: false })} /> Cambia la velocidad y el tono, como una cinta
                </label>
              </fieldset>
              <button type="button" className="boton-secundario" onClick={() => setVerAjustes(false)}>
                Listo
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          className="vp-exp-boton"
          onClick={abrirExportar}
          title={`Exportar la mezcla, o solo el rango, el ciclo o lo elegido${textoTeclas(atajos, "exportar") ? ` (${textoTeclas(atajos, "exportar")})` : ""}`}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" />
          </svg>
          <span>Exportar</span>
        </button>
        <button
          type="button"
          className="vp-ayuda-boton"
          aria-label="Ratón y teclado"
          title={`Ratón y teclado: la ayuda, y cambiar las teclas${textoTeclas(atajos, "ayuda") ? ` (${textoTeclas(atajos, "ayuda")})` : ""}`}
          onClick={() => ejecutar("ayuda")}
        >
          ?
        </button>
      </div>

      <div className={`vp-medio${inspector ? " con-inspector" : ""}`}>
        {inspector && canalInsp && (
          <InspectorPistas
            canal={canalInsp}
            general={general}
            onGeneral={(v) => {
              setGeneral(v);
              mezcla.onGeneral(v);
            }}
            nivelSalida={() => {
              const n = mezcla.niveles();
              return { izq: n?.izq ?? 0, der: n?.der ?? 0 };
            }}
            tocando={tocando}
            onCerrar={() => setInspector(false)}
          />
        )}
        <div className={`vp-cuerpo con-${herramienta}`} ref={cuerpo}>
          <div className="vp-nombres">
            <div className="vp-regla-hueco">
              {pulso && (
                <span className="vp-tempo" title={`El ritmo de la base: ${Math.round(pulso.bpm)} golpes por minuto`}>
                  ♩ {Math.round(pulso.bpm)}
                </span>
              )}
            </div>
            {letra && conMomentos(letra) && (
              <div className="vp-cab vp-cab-letra">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 6h16M4 11h12M4 16h9" />
                </svg>
                Letra
              </div>
            )}
            {pistas.map((p, i) => {
              const tipo = tipoDePista(p.id, p.nombre);
              return (
                <div
                  key={p.id}
                  className={`vp-cab${p.apagada ? " apagada" : ""}${esSel({ k: "pista", id: p.id }) ? " sel" : ""}`}
                  style={{ "--color": COLOR_TIPO[tipo] } as CSSProperties}
                  {...gestosCab(`p:${PISTAS.findIndex((x) => x.id === p.id)}`)}
                  onClick={(e) => {
                    // (el número, el dibujo o el hueco: lo mismo que su nombre; sus botones van a lo suyo)
                    if ((e.target as HTMLElement).closest("button, input, a")) return;
                    elegirPista(p.id);
                    elegirCanal({ k: "pista", id: p.id });
                  }}
                >
                  <span className="vp-cab-num">{i + 1}</span>
                  <span className="vp-cab-icono">
                    <IconoPista tipo={tipo} />
                  </span>
                  <button
                    type="button"
                    className="vp-cab-nombre vp-cab-elige"
                    title={p.nombre}
                    onClick={() => {
                      elegirPista(p.id);
                      elegirCanal({ k: "pista", id: p.id });
                    }}
                    aria-label={`${p.nombre}: verla en el inspector y sus mandos abajo`}
                  >
                    {p.nombre}
                  </button>
                  <span className="vp-cab-botones">
                    <button
                      type="button"
                      className="vp-ms m"
                      aria-pressed={p.silencio}
                      onClick={p.onSilencio}
                      aria-label={p.silencio ? `Volver a oír ${p.nombre}` : `Callar ${p.nombre}`}
                      title="Callar (M)"
                    >
                      M
                    </button>
                    <button type="button" className="vp-ms s" aria-pressed={p.solo} onClick={p.onSolo} aria-label={p.solo ? `Quitar el solo de ${p.nombre}` : `Solo ${p.nombre}`} title="Solo (S)">
                      S
                    </button>
                    {botonCandado(`p:${PISTAS.findIndex((x) => x.id === p.id)}`)}
                    {botonFx({ k: "pista", id: p.id }, p.nombre)}
                    <input
                      type="range"
                      className="vp-cab-vol"
                      min={0}
                      max={1}
                      step={0.01}
                      value={Math.min(1, p.volumen)}
                      onChange={(e) => p.onVolumen(Number(e.target.value))}
                      aria-label={`Volumen de ${p.nombre}`}
                      style={{ "--hecho": `${Math.min(1, p.volumen) * 100}%` } as CSSProperties}
                    />
                  </span>
                </div>
              );
            })}
            {filas.map((f) =>
              "voz" in f ? (
                <div
                  key={f.clave}
                  className={`vp-voz-hueco vp-cab vp-cab-voz${vozSel === f.voz ? " elegida" : ""}${voces[f.voz].silencio ? " apagada" : ""}${vozRec === f.voz ? " rec" : ""}${esSel({ k: "voz", v: f.voz }) ? " sel" : ""}`}
                  style={{ "--color": colorVoz(f.voz) } as CSSProperties}
                  {...gestosCab(`v:${f.voz}`)}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("button, input, a")) return;
                    elegirVoz(f.voz);
                    elegirCanal({ k: "voz", v: f.voz });
                  }}
                >
                  <span className="vp-cab-num">
                    {voces[f.voz].musico ? <Iniciales nombre={voces[f.voz].musico!.nombre} uid={voces[f.voz].musico!.uid} /> : pistas.length + f.voz + 1}
                  </span>
                  <span className="vp-cab-icono">
                    <IconoPista tipo={iconoDeVoz(voces[f.voz], tomas.some((t) => vozDe(t) === f.voz && tocada(t)))} />
                  </span>
                  <button
                    type="button"
                    className="vp-cab-nombre vp-cab-boton"
                    title={nombreVoz(f.voz)}
                    onClick={() => {
                      elegirVoz(f.voz);
                      elegirCanal({ k: "voz", v: f.voz });
                    }}
                    aria-label={`${nombreVoz(f.voz)}${vozRec === f.voz ? ", REC graba aquí" : ""}: toca para su nombre, su volumen y su lado`}
                  >
                    {nombreVoz(f.voz)}
                    <small>{vozRec === f.voz ? "● REC" : tomasDeVoz(f.voz) === 1 ? "1 toma" : `${tomasDeVoz(f.voz)} tomas`}</small>
                  </button>
                  <span className="vp-cab-botones">
                    <button
                      type="button"
                      className="vp-ms m"
                      aria-pressed={voces[f.voz].silencio}
                      onClick={() => onVoz(f.voz, { silencio: !voces[f.voz].silencio })}
                      aria-label={voces[f.voz].silencio ? `Volver a oír ${nombreVoz(f.voz)}` : `Callar ${nombreVoz(f.voz)}`}
                      title="Callar (M)"
                    >
                      M
                    </button>
                    <button
                      type="button"
                      className="vp-ms r"
                      hidden={vozMia ? !vozMia(f.voz) : undefined}
                      aria-pressed={vozRec === f.voz}
                      onClick={() => {
                        onVozRec(f.voz);
                        setAviso(null);
                        setNota(`REC grabará en «${nombreVoz(f.voz)}».`);
                      }}
                      aria-label={vozRec === f.voz ? `REC graba en ${nombreVoz(f.voz)}` : `Grabar en ${nombreVoz(f.voz)}`}
                      title="Grabar aquí (R)"
                    >
                      R
                    </button>
                    {botonCandado(`v:${f.voz}`)}
                    {botonFx({ k: "voz", v: f.voz }, nombreVoz(f.voz))}
                    {tactil && (
                      <input
                        type="range"
                        className="vp-cab-vol"
                        min={0}
                        max={1.5}
                        step={0.01}
                        value={voces[f.voz].volumen}
                        onChange={(e) => onVoz(f.voz, { volumen: Number(e.target.value) })}
                        aria-label={`Volumen de ${nombreVoz(f.voz)}`}
                        aria-valuetext={`${Math.round(voces[f.voz].volumen * 100)} %`}
                        style={{ "--hecho": `${Math.min(100, (voces[f.voz].volumen / 1.5) * 100)}%` } as CSSProperties}
                      />
                    )}
                  </span>
                </div>
              ) : (
                <div key={f.clave} className={`vp-nombre-hueco${f.dentro ? " en-carpeta" : ""}`} style={{ "--color": colorVoz(vozDe(f.toma)) } as CSSProperties}>
                  {f.nombre}
                </div>
              ),
            )}
            {voces.length < MAX_VOCES && (
              <div className="vp-anadir-hueco">
                <button
                  type="button"
                  className="vp-nombre vp-anadir-voz vp-anadir-instrumento"
                  aria-haspopup="menu"
                  aria-expanded={!!menuInst}
                  title="Una pista nueva para grabar: voz, guitarra, bajo, piano o batería"
                  onClick={(e) => {
                    const b = e.currentTarget.getBoundingClientRect();
                    const sube = b.top > window.innerHeight / 2;
                    setMenuInst((ya) =>
                      ya ? null : sube ? { x: b.left, abajo: window.innerHeight - b.top + 4, alto: b.top - 10 } : { x: b.left, arriba: b.bottom + 4, alto: window.innerHeight - b.bottom - 10 },
                    );
                  }}
                >
                  <span>＋ Instrumento</span>
                </button>
              </div>
            )}
            {onImportar && (
              <div className="vp-anadir-hueco">
                <button
                  type="button"
                  className="vp-nombre vp-anadir-voz vp-anadir-audio"
                  disabled={importando}
                  onClick={() => entradaAudio.current?.click()}
                  title="Añadir archivos de audio (WAV, MP3…) desde la línea"
                >
                  <span>{importando ? "Leyendo…" : "＋ Audio"}</span>
                </button>
                <input
                  ref={entradaAudio}
                  type="file"
                  accept={ACEPTA_AUDIO}
                  multiple
                  hidden
                  onChange={(e) => {
                    const archivos = [...(e.target.files ?? [])];
                    e.target.value = "";
                    void importar(archivos, { desde: lineaAhora() });
                  }}
                />
              </div>
            )}
          </div>

          <div
            className={`vp-carriles${soltando ? " soltando" : ""}`}
            ref={carriles}
            onDragOver={(e) => {
              if (!onImportar || !e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              if (!soltando) setSoltando(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSoltando(false);
            }}
            onDrop={(e) => {
              if (!onImportar || !e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              setSoltando(false);
              const archivos = [...e.dataTransfer.files].filter(esArchivoAudio);
              if (!archivos.length) return setAviso("Eso no es un archivo de audio: suelta un WAV, un MP3, un M4A, un AIFF o un FLAC.");
              const fila = filaBajo(e.clientX, e.clientY)?.dataset.fila;
              void importar(archivos, { voz: fila?.startsWith("v:") ? Number(fila.slice(2)) : undefined, desde: fotogramaBajo(e.clientX, e.shiftKey) });
            }}
            onContextMenu={(e) => {
              // El botón derecho: un menú con lo que se puede hacer con lo que hay debajo (si no estaba elegido, se elige)
              if ((e.target as HTMLElement).closest(".vp-regla")) return;
              e.preventDefault();
              if (arrastre.current || gestoRango.current || gestoAuto.current) return;
              abrirMenuEn(e.clientX, e.clientY, e.target as HTMLElement);
            }}
            onPointerDownCapture={empezarPulsado}
            onPointerMoveCapture={(e) => {
              const p = pulsado.current;
              if (p && e.pointerId === p.id && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) soltarPulsado();
            }}
            onPointerUpCapture={soltarPulsado}
            onPointerCancelCapture={soltarPulsado}
            onScroll={(e) => {
              // (los nombres de las regiones siguen a la vista sin repintar nada: ver .vp-region-nombre)
              e.currentTarget.style.setProperty("--vp-scroll", `${e.currentTarget.scrollLeft}px`);
              const cuarto = Math.max(1, ancho / 4);
              setDesplazado(Math.floor(e.currentTarget.scrollLeft / cuarto) * cuarto);
            }}
          >
            <div
              className="vp-lienzo"
              style={{ width: lienzo }}
              // (para los ratones de los demás: dónde cae cada segundo; ver lib/proyectos/ratones)
              data-pxs={pxs}
              onClick={irAlToque}
              onPointerDownCapture={() => {
                // (cada gesto empieza de cero: si el anterior se canceló con Esc, su clic ya no cuenta)
                sinClic.current = false;
              }}
              onPointerDown={(e) => {
                const fila = filaBajo(e.clientX, e.clientY)?.dataset.fila;
                if (fila) filaActiva.current = fila;
                // Con la herramienta Rango (o Ctrl + arrastrar con el ratón): marcar un trozo de tiempo
                if (e.button === 0 && fila && !(e.target as HTMLElement).closest(".vp-regla") && (herramienta === "rango" || (e.ctrlKey && e.pointerType === "mouse"))) return empezarRango(e, "nuevo");
                // Con el ratón, desde un sitio vacío: un rectángulo para elegir varias cosas (con Mayús, además)
                if (e.pointerType !== "mouse" || e.button !== 0 || (e.target as HTMLElement).closest(".vp-bloque, .vp-clip, .vp-regla")) return;
                // (sin esto, el navegador puede ponerse a arrastrar texto elegido y cancelar el rectángulo)
                e.preventDefault();
                window.getSelection()?.removeAllRanges();
                e.currentTarget.setPointerCapture(e.pointerId);
                setRect({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, sumar: e.shiftKey });
              }}
              onPointerMove={(e) => {
                if (gestoRango.current) {
                  puntero.current = { x: e.clientX, y: e.clientY, libre: e.shiftKey };
                  moverRangoGesto(e.clientX, e.clientY, e.shiftKey);
                }
                if (rect) setRect({ ...rect, x1: e.clientX, y1: e.clientY });
                // La tijera enseña dónde cortaría (con el imán; con Mayús, sin él)
                const guia = guiaCorte.current;
                if (guia) {
                  const ver = herramienta === "cortar" && e.pointerType === "mouse" && !(e.target as HTMLElement).closest(".vp-regla") && pxs > 0;
                  guia.style.display = ver ? "" : "none";
                  if (ver) {
                    const f = fotogramaBajo(e.clientX, e.shiftKey);
                    guia.style.left = `${(f / FRECUENCIA) * pxs}px`;
                    guia.firstElementChild!.textContent = tiempoMs(f / FRECUENCIA);
                  }
                }
              }}
              onPointerLeave={() => {
                if (guiaCorte.current) guiaCorte.current.style.display = "none";
              }}
              onPointerCancel={() => {
                setRect(null);
                if (gestoRango.current) cancelar();
              }}
              onPointerUp={(e) => {
                if (gestoRango.current) return soltarRango();
                if (!rect) return;
                const r = { ...rect, x1: e.clientX, y1: e.clientY };
                setRect(null);
                if (Math.hypot(r.x1 - r.x0, r.y1 - r.y0) < UMBRAL) return;
                sinClic.current = true;
                elegirEnRect(r);
              }}
            >
              {guia !== null && pxs > 0 && <span className="vp-guia-iman" style={{ left: (guia / FRECUENCIA) * pxs }} aria-hidden="true" />}
              <div className={`vp-regla${compases.length ? " en-compases" : ""}`}>
                <div
                  className="vp-ciclo-franja"
                  title="Ciclo: arrastra aquí para marcar lo que se repite; un toque lo enciende o lo apaga (tecla C)"
                  onPointerDown={empezarCiclo}
                  onPointerMove={moverCiclo}
                  onPointerUp={soltarCiclo}
                  onPointerCancel={() => {
                    gestoCiclo.current = null;
                    setCicloVivo(null);
                    setGuia(null);
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {cicloVista && (
                    <span
                      className={`vp-ciclo${ciclo.activo || cicloVivo ? " activo" : ""}`}
                      style={{ left: (cicloVista.a / FRECUENCIA) * pxs, width: Math.max(2, ((cicloVista.b - cicloVista.a) / FRECUENCIA) * pxs) }}
                      aria-hidden="true"
                    />
                  )}
                </div>
                {compases.length
                  ? compases.map((c) => (
                      <span key={`c${c.n}`} className="vp-compas" style={{ left: c.s * pxs }}>
                        {c.n}
                      </span>
                    ))
                  : marcas.map((k) => (
                      <span key={k} style={{ left: k * paso * pxs }}>
                        {textoRegla(k * paso, paso)}
                      </span>
                    ))}
                {compases.length > 0 &&
                  tiempos.map((t) => (
                    <i key={`t${t.s}`} className="vp-tiempo" style={{ left: t.s * pxs }} aria-hidden="true">
                      {t.texto}
                    </i>
                  ))}
                {partes.map((m) => (
                  <span key={`p${m.segundo}`} className="vp-parte" style={{ left: m.segundo * pxs }}>
                    {m.nombre}
                  </span>
                ))}
                {comentarios?.lista.map((c) => (
                  <button
                    key={`k${c.id}`}
                    type="button"
                    className={`vp-comentario${c.resuelta ? " resuelto" : ""}`}
                    style={{ left: c.segundo * pxs }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onIr(c.segundo);
                      setViendoComentario({ id: c.id, respuesta: "", guardando: false, error: null });
                    }}
                    aria-label={`Comentario de ${c.autorNombre} en el ${formatoTiempo(c.segundo)}${c.resuelta ? " (resuelto)" : ""}: ${c.texto}`}
                    title={`${formatoTiempo(c.segundo)} · ${c.autorNombre}: ${c.texto}`}
                  >
                    <IconoComentario />
                    {(c.respuestas?.length ?? 0) > 0 && <span>{c.respuestas!.length}</span>}
                  </button>
                ))}
              </div>
              {letra && conMomentos(letra) && <CarrilLetra letra={letra} pxs={pxs} duracion={duracion} posicion={posicion} onIr={onIr} onLetra={onLetra} />}
              {pistas.map((p) => {
                const i = PISTAS.findIndex((x) => x.id === p.id);
                return (
                  <div
                    key={p.id}
                    className={`vp-carril${p.apagada ? " apagada" : ""}${bloqueadas.includes(`p:${i}`) ? " con-candado" : ""}`}
                    data-fila={`p:${i}`}
                    style={{ "--color": COLOR_TIPO[tipoDePista(p.id, p.nombre)] } as CSSProperties}
                  >
                    {clips.filter((c) => c.pista === i).map((c) => clipVista(c))}
                    {bandaDe(`p:${i}`, true)}
                    {verAuto && capaAuto(`p:${i}`)}
                  </div>
                );
              })}
              {filas.map((f) =>
                "voz" in f ? (
                  <div
                    key={f.clave}
                    className={`vp-carril-voz${vozRec === f.voz ? " rec" : ""}${bloqueadas.includes(`v:${f.voz}`) ? " con-candado" : ""}`}
                    data-fila={`v:${f.voz}`}
                    style={{ "--color": colorVoz(f.voz) } as CSSProperties}
                  >
                    {bandaDe(`v:${f.voz}`, true)}
                    {verAuto && capaAuto(`v:${f.voz}`)}
                  </div>
                ) : (
                  <div
                    key={f.clave}
                    className={`vp-carril vp-carril-tomas${f.dentro ? " en-carpeta" : ""}${f.aparte ? " aparte" : ""}${bloqueadas.includes(`v:${vozDe(f.toma)}`) ? " con-candado" : ""}`}
                    data-fila={`v:${vozDe(f.toma)}`}
                    style={{ "--color": colorVoz(vozDe(f.toma)) } as CSSProperties}
                  >
                    {bloque(f.toma, f.como)}
                    {bandaDe(`v:${vozDe(f.toma)}`, false)}
                    {f.cogido?.map((z) => (
                      <div key={z.desde} className="vp-cogido" style={{ left: (z.desde / FRECUENCIA) * pxs, width: Math.max(2, ((z.hasta - z.desde) / FRECUENCIA) * pxs) }} aria-hidden="true" />
                    ))}
                    {barrido?.toma === f.toma.id && f.dentro && (
                      <div
                        className="vp-barrido"
                        style={{ left: (Math.min(barrido.de, barrido.a) / FRECUENCIA) * pxs, width: Math.max(2, (Math.abs(barrido.a - barrido.de) / FRECUENCIA) * pxs) }}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                ),
              )}
              {voces.length < MAX_VOCES && <div className="vp-carril-anadir" aria-hidden="true" />}
              {onImportar && <div className="vp-carril-anadir" aria-hidden="true" />}
              {lineasPulso.map((l) => (
                <div key={l.k} className={`vp-pulso ${l.como}`} style={{ left: l.s * pxs }} aria-hidden="true" />
              ))}
              {inicio !== null && (
                <div className={`vp-marca${marcaVale ? "" : " apagada"}`} style={{ left: inicio * pxs }} aria-hidden="true">
                  <span>⚑ {formatoTiempo(inicio)}</span>
                </div>
              )}
              <div className="vp-guia-corte" ref={guiaCorte} style={{ display: "none" }} aria-hidden="true">
                <span />
              </div>
              <div className="vp-linea" ref={linea} aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>

      {tomaNotas && (
        <EditorNotas
          key={tomaNotas.id}
          pestanas={pestanasAbajo}
          nombre={tomaNotas.nombre}
          nombreVoz={nombreVoz(vozDe(tomaNotas))}
          color={colorVoz(vozDe(tomaNotas))}
          ondas={ondas[claveOnda(tomaNotas)]}
          empieza={tomaNotas.desde / FRECUENCIA}
          posicion={posicion}
          notacion={notacion}
          afinada={!!tomaNotas.afinado}
          cargar={(p) => onNotas(tomaNotas.id, p)}
          onAplicar={(sesion, receta, p) => onAfinarNotas(tomaNotas.id, sesion, receta, p)}
          onIr={onIr}
          onCerrar={() => setAbajo(null)}
        />
      )}
      {tomaTeclas && (
        <EditorTeclas
          key={tomaTeclas.id}
          pestanas={pestanasAbajo}
          nombre={tomaTeclas.nombre}
          nombreVoz={nombreVoz(vozDe(tomaTeclas))}
          color={colorVoz(vozDe(tomaTeclas))}
          desde={tomaTeclas.desde}
          posicion={posicion}
          notacion={notacion}
          rejilla={pulso ? puntosRejilla(pulso.golpes, pref.division).map((s) => Math.round(s * FRECUENCIA)) : []}
          division={pref.division}
          divisiones={REJILLAS}
          onDivision={(d) => ponerPref({ division: d as Rejilla })}
          cargar={() => onTeclas(tomaTeclas.id)}
          onAplicar={(sesion, notas, p) => onCorregirNotas(tomaTeclas.id, sesion, notas, p)}
          onIr={onIr}
          onCerrar={() => setAbajo(null)}
        />
      )}
      {pianoDe && (
        <PianoDeToma
          nombre={pianoDe.nombre}
          leer={() => onPiano(pianoDe.id)}
          onPoner={async (a, progreso) => {
            const motivo = await onCambiarPiano(pianoDe.id, a, progreso);
            if (!motivo) setNota(`«${pianoDe.nombre}» suena ahora con el piano «${PIANOS[a.piano].nombre}». ↶ lo deshace.`);
            return motivo;
          }}
          onCerrar={() => setPianoDe(null)}
        />
      )}
      {verPartitura && fuenteAbajo && (
        <EditorPartitura
          key={fuenteAbajo.clave}
          pestanas={pestanasAbajo}
          cancion={nombre}
          equipo={partituraAlEquipo}
          nombre={fuenteAbajo.nombre}
          color={abajo?.fila[0] === "v" ? colorVoz(Number(abajo.fila.slice(2))) : filaCorte.color}
          instrumento={fuenteAbajo.instrumento}
          tocada={!!tomaAbajo && tocada(tomaAbajo)}
          notacion={notacion}
          posicion={posicion}
          cargar={(instrumento, progreso, deNuevo, aire) => onPartitura(fuenteAbajo.fuente, instrumento, progreso, deNuevo, aire)}
          guardar={(p) => onGuardarPartitura(fuenteAbajo.fuente, p)}
          abrirSonido={() => onSonido(fuenteAbajo.fuente)}
          tocando={tocando}
          onAlternar={onAlternar}
          leerCuerdas={(i) => cuerdasPartitura.leer(fuenteAbajo.fuente, i)}
          guardarCuerdas={(i, c) => cuerdasPartitura.guardar(fuenteAbajo.fuente, i, c)}
          onIr={onIr}
          onCerrar={() => setAbajo(null)}
        />
      )}
      {verCorte && abajo && (
        <EditorCorte
          key={abajo.fila}
          pestanas={pestanasAbajo}
          titulo={filaCorte.nombre}
          color={filaCorte.color}
          piezas={piezasCorte}
          foco={abajo.clave}
          duracion={duracion}
          posicion={posicion}
          rejilla={rejillaCorte}
          nombreRejilla={nombreRejillaCorte}
          onIr={onIr}
          onElegir={(c) => c && setAbajo((a) => (a && a.clave !== c ? { ...a, clave: c } : a))}
          onCortar={cortarAbajo}
          onRecortar={recortarAbajo}
          onBorrar={borrarAbajo}
          onMover={moverAbajo}
          onFundido={(clave, f) => onCambiar(conFundidos(clave, f))}
          deshacer={deshacer}
          rehacer={rehacer}
          onDeshacer={onDeshacer}
          onRehacer={onRehacer}
          onCerrar={() => setAbajo(null)}
        />
      )}

      {rect && Math.hypot(rect.x1 - rect.x0, rect.y1 - rect.y0) >= UMBRAL && (
        <div
          className="vp-rect"
          style={{ left: Math.min(rect.x0, rect.x1), top: Math.min(rect.y0, rect.y1), width: Math.abs(rect.x1 - rect.x0), height: Math.abs(rect.y1 - rect.y0) }}
          aria-hidden="true"
        />
      )}

      <footer className="vp-pie" aria-live="polite">
        {verAuto && pieAuto()}
        {verFx && !abajo && selInsp && canalInsp ? (
          <EfectosFaciles
            key={selInsp.k === "pista" ? `p:${selInsp.id}` : `v:${selInsp.v}`}
            canal={canalInsp}
            familia={familiaFx}
            bpm={pulso?.bpm ?? null}
            tocando={tocando}
            onTocar={onAlternar}
            onCerrar={cerrarFx}
          />
        ) : lodelDedo ? (
          <BarraDedo
            titulo={lodelDedo.titulo}
            detalle={(aviso ?? nota) ? dedo(aviso ?? nota ?? "") : lodelDedo.detalle}
            esAviso={!!aviso}
            acciones={lodelDedo.acciones}
            abierta={encimaDedo ? null : abiertaDedo}
            panel={encimaDedo ?? panelDelDedo(abiertaDedo)}
            onAbrir={(id) => setPanelDedo({ con: lodelDedo.con, id })}
            onHacer={hacerDedo}
          />
        ) : rango && !marcando ? (
          <>
            <p>
              <b>Rango</b> · {[...rango.pistas.map((i) => nombreFuente(i)), ...rango.voces.map((v) => nombreVoz(v))].join(", ")} · de {tiempoMs(rango.ini / FRECUENCIA)} a{" "}
              {tiempoMs(rango.fin / FRECUENCIA)} · dura {tiempoMs((rango.fin - rango.ini) / FRECUENCIA)}
            </p>
            <div className="vp-pie-botones compacto">
              <button type="button" className="boton-secundario" onClick={() => borrarRango(false)} disabled={editando}>
                Borrar<span className="vp-atajo"> (Supr)</span>
              </button>
              <button type="button" className="boton-secundario" onClick={() => borrarRango(true)} disabled={editando}>
                Quitar y cerrar hueco<span className="vp-atajo"> (Mayús + Supr)</span>
              </button>
              <label className="vp-ambito">
                <span>en</span>
                <select value={ambito} onChange={(e) => setAmbito(e.target.value as "filas" | "todo")}>
                  <option value="filas">estas filas</option>
                  <option value="todo">todas las filas</option>
                </select>
              </label>
              <button type="button" className="boton-secundario" onClick={() => copiar() && setNota("Copiado. Pon la línea donde quieras y pulsa Ctrl + V (o «Pegar»).")}>
                Copiar<span className="vp-atajo"> (Ctrl + C)</span>
              </button>
              <button type="button" className="boton-secundario" onClick={duplicar} disabled={editando}>
                Duplicar detrás<span className="vp-atajo"> (D)</span>
              </button>
              <button type="button" className="boton-secundario" onClick={partirEnRango} disabled={editando}>
                Cortar en sus bordes<span className="vp-atajo"> (Mayús + S)</span>
              </button>
              {hayCopiado && (
                <button type="button" className="boton-secundario" onClick={pegar} disabled={editando}>
                  Pegar en la línea<span className="vp-atajo"> (Ctrl + V)</span>
                </button>
              )}
              <button type="button" className="boton-secundario" onClick={() => setRango(null)}>
                Quitar el rango<span className="vp-atajo"> (Esc)</span>
              </button>
            </div>
            <p className="vp-ayuda">{dedo(nota ?? "Arrastra su franja de arriba para moverlo (con Alt al empezar, una copia); sus bordes cambian dónde empieza y acaba. Con Mayús, sin imán.")}</p>
            {aviso && <p className="vp-aviso">{dedo(aviso)}</p>}
          </>
        ) : verSeleccion ? (
          <>
            <p>
              <b>{elegidas.length > 1 ? `${elegidas.length} elegidos` : elegidas[0].nombre}</b> · inicio {tiempoMs(selIni / FRECUENCIA)} · final {tiempoMs(selFin / FRECUENCIA)} · dura{" "}
              {tiempoMs((selFin - selIni) / FRECUENCIA)}
            </p>
            <div className="vp-pie-botones compacto">
              <button type="button" className="boton-secundario" onClick={borrarElegido}>
                Borrar<span className="vp-atajo"> (Supr)</span>
              </button>
              <button type="button" className="boton-secundario" onClick={partirEnLinea} disabled={editando}>
                Cortar en la línea<span className="vp-atajo"> (S)</span>
              </button>
              <button type="button" className="boton-secundario" onClick={duplicar} disabled={editando}>
                Duplicar detrás<span className="vp-atajo"> (D)</span>
              </button>
              {elegidas.length > 1 && (
                <button type="button" className="boton-secundario" onClick={unir} disabled={editando}>
                  Unir<span className="vp-atajo"> (J)</span>
                </button>
              )}
              <button type="button" className="boton-secundario" onClick={() => copiar() && setNota("Copiado. Pon la línea donde quieras y pulsa Ctrl + V (o «Pegar»).")}>
                Copiar<span className="vp-atajo"> (Ctrl + C)</span>
              </button>
              {hayCopiado && (
                <button type="button" className="boton-secundario" onClick={pegar} disabled={editando}>
                  Pegar en la línea<span className="vp-atajo"> (Ctrl + V)</span>
                </button>
              )}
              {elegidas.length === 1 && elegidas[0].clip && PISTAS[elegidas[0].clip.pista] && (
                <button
                  type="button"
                  className="boton-texto vp-borrar"
                  disabled={editando}
                  onClick={() => {
                    const id = elegidas[0].clip && PISTAS[elegidas[0].clip.pista]?.id;
                    if (!id) return;
                    // (deja de elegir el trozo: abajo pasa a la pista, con su pregunta)
                    setSel([]);
                    elegirPista(id);
                    setConfirmar(`p:${id}`);
                  }}
                >
                  Borrar la pista entera
                </button>
              )}
              {elegidas.length === 1 && elegidas[0].clip && elegidas[0].clip.fuente < PISTAS.length && (
                <button
                  type="button"
                  className="boton-secundario"
                  onClick={() => {
                    const c = elegidas[0].clip;
                    if (!c) return;
                    setAviso(null);
                    setNota(null);
                    setAbajo({ fila: `p:${c.pista}`, clave: `p:${c.id}`, pestana: "partitura" });
                  }}
                >
                  𝄞 Partitura
                </button>
              )}
              <button type="button" className="boton-secundario" onClick={() => setSel([])}>
                Dejar de elegir<span className="vp-atajo"> (Esc)</span>
              </button>
            </div>
            {inspectorGanancia()}
            {elegidas.length === 1 && inspectorFundidos(elegidas[0].clave)}
            {elegidas.length === 1 && elegidas[0].clip && inspectorBucle(elegidas[0].clip)}
            <p className="vp-ayuda">
              {dedo(
                nota ??
                  "Arrastra para moverlo, también a otra fila; con Alt, sale una copia. Las esquinas de abajo recortan o recuperan; las de arriba, fundidos. Mayús + clic elige más; las flechas lo empujan 10 ms; S corta en la línea, D duplica, J une; Ctrl + Z deshace.",
              )}
              {!nota && tactil && " Mantén el dedo encima para ver más: copiar, pegar, cambiar el nombre…"}
            </p>
            {aviso && <p className="vp-aviso">{dedo(aviso)}</p>}
          </>
        ) : tomaSel ? (
          <>
            <p>
              <b>{tomaSel.nombre}</b>
              {carpetaSel.length > 1 ? ` suena, de ${carpetaSel.length} tomas` : ""} · desde {tiempoFino(desdeSel / FRECUENCIA)}
              {movida?.ids.includes(tomaSel.id)
                ? ` (${textoMovida(Math.round(((desdeSel - origenDe(tomaSel)) / FRECUENCIA) * 1000))})`
                : tomaSel.movida
                  ? ` · movida ${textoMovida(tomaSel.movida)}`
                  : ""}
              {tomaSel.aparte ? " · aparte, no suena" : ""}
            </p>
            <div className="vp-pie-botones">
              {tomaSel.aparte ? (
                <button type="button" className="boton-principal" onClick={() => void elegirToma(tomaSel)}>
                  ★ Que suene esta
                </button>
              ) : (
                <>
                  <button type="button" className="boton-secundario" aria-pressed={tomaSel.silencio} onClick={() => onSilencioToma(tomaSel.id)}>
                    {tomaSel.silencio ? "Callada" : "Suena"}
                  </button>
                  <button
                    type="button"
                    className="boton-secundario"
                    onClick={() => {
                      onIr(Math.max(0, tomaSel.desde / FRECUENCIA - 1));
                      if (!tocando) onAlternar();
                    }}
                  >
                    Escuchar
                  </button>
                </>
              )}
              {elegida?.carpeta && (
                <button type="button" className="boton-secundario" onClick={() => elegida.carpeta && abrirCarpeta(elegida.carpeta)}>
                  {carpetaAbierta ? "Cerrar la carpeta" : `Ver sus ${carpetaSel.length} tomas`}
                </button>
              )}
              {movidas.length > 0 && (
                <button type="button" className="boton-texto" onClick={() => onSitio(movidas.map((t) => ({ id: t.id, desde: origenDe(t) })))}>
                  Como estaba
                </button>
              )}
              {(!vozMia || vozMia(vozDe(tomaSel))) && (
                <button
                  type="button"
                  className="boton-texto vp-borrar"
                  disabled={editando}
                  onClick={() => {
                    const v = vozDe(tomaSel);
                    setSel([]);
                    elegirVoz(v);
                    setConfirmar(`v:${v}`);
                  }}
                >
                  Borrar la pista entera
                </button>
              )}
            </div>
            {empujar(unidadSel, unidadSel.length > 1 ? "Mover la carpeta" : "Mover la toma")}
            {editable && volumenToma(tomaSel)}
            {editable && inspectorFundidos(`t:${tomaSel.id}`)}
            {editable && (
              <div className="vp-pie-botones vp-editar">
                <button
                  type="button"
                  className="boton-secundario"
                  disabled={editando}
                  onClick={() => {
                    const en = Math.round(posicion.leer() * FRECUENCIA) - tomaSel.desde;
                    if (en <= 0 || en >= tomaSel.frames) return setAviso("Pon la línea dentro de la toma: tócala justo donde quieras cortar.");
                    void editar(tomaSel.id, { tipo: "cortar", en });
                  }}
                >
                  ✂ Cortar aquí
                </button>
                {piezaSel && (
                  <button type="button" className="boton-secundario vp-borrar" disabled={editando} onClick={() => void editar(tomaSel.id, { tipo: "borrar", ini: piezaSel.ini, fin: piezaSel.fin })}>
                    Borrar este trozo
                  </button>
                )}
              </div>
            )}
            {piezaSel && (
              panelTrozo()
            )}
            {afinar?.id === tomaSel.id ? (
              panelAfinar()
            ) : (
              <div className="vp-pie-botones vp-editar">
                <button type="button" className="boton-secundario" disabled={editando} onClick={() => abrirNotas(tomaSel)}>
                  ♪ Editar notas
                </button>
                <button
                  type="button"
                  className="boton-secundario"
                  onClick={() => {
                    setAviso(null);
                    setNota(null);
                    setAfinar(null);
                    setAbajo({ fila: `v:${vozDe(tomaSel)}`, clave: `t:${tomaSel.id}`, pestana: "partitura" });
                  }}
                >
                  𝄞 Partitura
                </button>
                {tocada(tomaSel) ? (
                  <button
                    type="button"
                    className="boton-secundario"
                    disabled={editando}
                    onClick={() => {
                      setAviso(null);
                      setNota(null);
                      if (tocando) onAlternar();
                      setPianoDe({ id: tomaSel.id, nombre: tomaSel.nombre });
                    }}
                  >
                    Cambiar de piano
                  </button>
                ) : (
                  <button type="button" className="boton-secundario" disabled={editando} onClick={() => abrirAfinar(tomaSel)}>
                    Afinar la voz
                  </button>
                )}
                {tomaSel.afinado && (
                  <button
                    type="button"
                    className="boton-texto"
                    disabled={editando}
                    title="Tu voz tal como la grabaste (↶ lo deshace)"
                    onClick={() => comoGrabada(tomaSel)}
                  >
                    Como estaba
                  </button>
                )}
                <button type="button" className="boton-texto vp-borrar" disabled={editando} onClick={() => void borrarToma(tomaSel)}>
                  Borrar «{tomaSel.nombre}» entera
                </button>
              </div>
            )}
            {aviso ? (
              <p className="vp-aviso">{dedo(aviso)}</p>
            ) : editando ? (
              <p className="vp-ayuda">Guardando el cambio…</p>
            ) : nota && (piezaSel || tocada(tomaSel)) ? (
              <p className="vp-ayuda">{dedo(nota)}</p>
            ) : afinar?.id === tomaSel.id ? null : editable ? (
              <p className="vp-ayuda">
                {piezaSel
                  ? "Arrastra el trozo iluminado: su principio se pega a la línea más cercana de la cuadrícula (con «Imán: No», va libre). El trozo va tal cual y lo de al lado se ajusta solo, sin huecos. ↶ lo deshace; «Borrar este trozo» lo quita."
                  : (tomaSel.cortes?.length ?? 0) > 0
                    ? "Con ✋, arrastra un trozo: su principio se pega a la línea más cercana del imán. Tócalo para elegirlo y borrarlo. Arrastra los bordes de la toma para recortarla."
                    : "Para llevar una sílaba a su golpe: con ✂ arriba, toca donde empieza y donde acaba; luego, con ✋, arrastra ese trozo. Arrastra los bordes de la toma para recortarla."}
              </p>
            ) : tomaSel.trozos ? (
              <p className="vp-ayuda">Para cambiar «Lo mejor», pasa el dedo por las tomas de su carpeta; toca un trozo iluminado para quitarlo.</p>
            ) : null}
          </>
        ) : vozSel !== null ? (
          <>
            <p>
              <b>{nombreVoz(vozSel)}</b> · {tomasDeVoz(vozSel) === 1 ? "1 toma" : `${tomasDeVoz(vozSel)} tomas`}
              {vozRec === vozSel ? " · REC graba aquí" : ""}
            </p>
            <div className="vp-pie-botones">
              {vozRec !== vozSel && (!vozMia || vozMia(vozSel)) && (
                <button type="button" className="boton-principal" onClick={() => onVozRec(vozSel)}>
                  ● Grabar en esta voz
                </button>
              )}
              <button type="button" className="boton-secundario" aria-pressed={voces[vozSel].silencio} onClick={() => onVoz(vozSel, { silencio: !voces[vozSel].silencio })}>
                {voces[vozSel].silencio ? "Callada" : "Suena"}
              </button>
              {confirmar !== `v:${vozSel}` && (
                <button
                  type="button"
                  className="boton-texto vp-borrar"
                  disabled={editando}
                  onClick={() => {
                    setAviso(null);
                    setNota(null);
                    setConfirmar(`v:${vozSel}`);
                  }}
                >
                  Borrar pista
                </button>
              )}
            </div>
            {confirmar === `v:${vozSel}` && preguntaBorrar(`v:${vozSel}`)}
            {aviso && <p className="vp-aviso">{dedo(aviso)}</p>}
            {tomas.some((t) => vozDe(t) === vozSel) &&
              empujar(
                tomas.filter((t) => vozDe(t) === vozSel),
                `Todas las tomas de ${nombreVoz(vozSel)}`,
              )}
            <label className="vp-voz-mando">
              <span>Nombre</span>
              <input type="text" className="vp-voz-texto" value={voces[vozSel].nombre} maxLength={20} placeholder={`Voz ${vozSel + 1}`} onChange={(e) => onVoz(vozSel, { nombre: e.target.value })} />
            </label>
            <label className="vp-voz-mando">
              <span>Volumen</span>
              <input
                type="range"
                className="metro-barra"
                min={0}
                max={1.5}
                step={0.01}
                value={voces[vozSel].volumen}
                onChange={(e) => onVoz(vozSel, { volumen: Number(e.target.value) })}
                aria-valuetext={`${Math.round(voces[vozSel].volumen * 100)} %`}
              />
              <output>{Math.round(voces[vozSel].volumen * 100)} %</output>
            </label>
            <label className="vp-voz-mando">
              <span>Lado</span>
              <input
                type="range"
                className="metro-barra"
                min={-1}
                max={1}
                step={0.05}
                value={voces[vozSel].pan}
                onChange={(e) => {
                  const p = Number(e.target.value);
                  onVoz(vozSel, { pan: Math.abs(p) < 0.03 ? 0 : p });
                }}
                aria-valuetext={ladoDe(voces[vozSel].pan)}
              />
              <output>{ladoDe(voces[vozSel].pan)}</output>
            </label>
            <p className="vp-ayuda">
              {mezcla.deMusico(vozSel)
                ? "En la Mesa tiene su propio canal (tecla MÚSICOS): ahí están su fader, su PAN y sus efectos (COMP, REV, DELAY…). "
                : (canalesVoces[vozSel] ?? -1) >= PISTAS.length
                ? "Sus efectos se ponen aquí, con «Efectos», y son solo suyos. "
                : (canalesVoces[vozSel] ?? -1) >= 0
                ? `En la Mesa va por el canal ${canalDePista(canalesVoces[vozSel])}, con su nombre escrito encima: ahí tiene su fader, su PAN y sus efectos (COMP, REV, DELAY…). `
                : "En la Mesa va junto a las demás tomas (no quedan canales libres). "}
              Grabar en una voz no calla a las demás: suenan juntas, como un coro.
            </p>
          </>
        ) : pistaSel ? (
          <>
            <p>
              <b>{pistaSel.nombre}</b> · pista de la canción
            </p>
            {confirmar === `p:${pistaSel.id}` ? (
              preguntaBorrar(`p:${pistaSel.id}`)
            ) : (
              <div className="vp-pie-botones">
                <button
                  type="button"
                  className="boton-texto vp-borrar"
                  disabled={editando}
                  onClick={() => {
                    setAviso(null);
                    setNota(null);
                    setConfirmar(`p:${pistaSel.id}`);
                  }}
                >
                  Borrar pista
                </button>
              </div>
            )}
            {aviso ? <p className="vp-aviso">{dedo(aviso)}</p> : <p className="vp-ayuda">Su volumen, M y S están en su fila; sus efectos, en «Efectos».</p>}
          </>
        ) : (
          <>
            <p className="vp-ayuda">
              {dedo(
              componiendo
                ? "Componiendo «Lo mejor»…"
                : nota
                  ? nota
                  : // (la herramienta puesta se explica mientras dura, no solo al elegirla)
                    herramienta !== "mover" && !(herramienta === "mejor" && grupos.some((g) => g.length > 1 && abiertos.has(grupoDeToma(g[0]))))
                    ? notaHerramienta(herramienta, pref.tono)
                    : grupos.some((g) => g.length > 1 && abiertos.has(grupoDeToma(g[0])))
                    ? herramienta === "mejor"
                      ? "Pasa el dedo por los trozos buenos de cada toma: suben a «Lo mejor» y se juntan. Toca uno iluminado para quitarlo; toca una toma para que suene entera."
                      : "Para quedarte con lo mejor de cada toma, elige ★ Lo mejor arriba y pasa el dedo por los trozos buenos. Con ✋ arrastras la carpeta entera; con ✂ cortas donde toques."
                    : grupos.some((g) => g.length > 1)
                      ? "Toca una carpeta de tomas para abrirla y toca la toma que quieras que suene. Arrastra para que entre antes o después."
                      : tomas.length
                        ? `Arrastra una toma o un trozo de pista para que entre antes o después (con Alt, una copia); sus esquinas de abajo lo recortan. Con el ratón, arrastra desde un sitio vacío para elegir varios. Ctrl + Z deshace.${tactil ? " Mantén el dedo encima para ver más opciones." : ""}`
                        : `Para grabar, ● Grabar (arriba) te lleva a la Mesa: tus tomas salen aquí, cada una en su sitio. Para traer un archivo de audio (WAV, MP3…), ＋ Audio, debajo de las voces${tactil ? "" : " (o arrástralo aquí)"}. Las pistas también se mueven, se copian (Alt) y se recortan por sus esquinas; Ctrl + Z deshace.`)}
            </p>
            {copiasRitmo > 0 && !componiendo && (
              <div className="vp-pie-botones">
                <button type="button" className="boton-principal" disabled={quitandoRitmo} onClick={() => void quitarRitmo()}>
                  {quitandoRitmo ? "Volviendo a las originales…" : `Quitar «Al ritmo» y volver a las originales (${copiasRitmo})`}
                </button>
              </div>
            )}
            {hayCopiado && !componiendo && (
              <div className="vp-pie-botones">
                <button type="button" className="boton-secundario" onClick={pegar} disabled={editando}>
                  Pegar en la línea<span className="vp-atajo"> (Ctrl + V)</span>
                </button>
              </div>
            )}
            {tomas.length > 0 && !componiendo && empujar(tomas, "Todas tus tomas")}
            {quitadas.length > 0 && !componiendo && (
              <div className="vp-pie-botones vp-recuperar">
                <span>Pistas borradas:</span>
                {quitadas.map((q) => (
                  <button key={q.id} type="button" className="boton-texto" disabled={editando} onClick={() => void recuperarFila(q.id, q.nombre)}>
                    ↺ Recuperar «{q.nombre}»
                  </button>
                ))}
              </div>
            )}
            {aviso && <p className="vp-aviso">{dedo(aviso)}</p>}
          </>
        )}
        {compVisto && (
          <div className="vp-pie-botones vp-igualar">
            <button
              type="button"
              className={`interruptor-mini ${compVisto.igualado ? "on" : ""}`}
              role="switch"
              aria-checked={!!compVisto.igualado}
              disabled={componiendo}
              onClick={() => igualarCon(compVisto)}
            >
              <span className="interruptor-pista" aria-hidden="true">
                <span className="interruptor-bola" />
              </span>
              <span>Igualar el volumen de los trozos</span>
            </button>
          </div>
        )}
      </footer>

      {menuT && (
        <div className="vp-menu-fondo" onPointerDown={() => setMenuT(false)}>
          <div className="vp-menu vp-menu-t" role="menu" aria-label="Herramientas" onPointerDown={(e) => e.stopPropagation()}>
            <p className="vp-menu-titulo">Herramienta: pulsa su letra</p>
            {MENU_HERRAMIENTAS.map((m) => (
              <button
                key={m.letra}
                type="button"
                role="menuitemradio"
                aria-checked={herramienta === (m.id === "herrMejor" ? "mejor" : HERR_DE[m.id])}
                onClick={() => {
                  setMenuT(false);
                  elegirHerramienta(m.id === "herrMejor" ? "mejor" : (HERR_DE[m.id] ?? "mover"));
                }}
              >
                <kbd>{m.letra}</kbd>
                <span>{m.nombre}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {menuCab && (
        <div className="vp-menu-fondo" onPointerDown={() => setMenuCab(null)} onContextMenu={(e) => (e.preventDefault(), setMenuCab(null))}>
          <div
            className="vp-menu vp-menu-cab"
            role="menu"
            aria-label={nombreFila(menuCab.fila)}
            style={{ left: Math.max(6, Math.min(menuCab.x, window.innerWidth - 250)), top: menuCab.arriba, bottom: menuCab.abajo, maxHeight: "calc(100dvh - 12px)", overflowY: "auto" }}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              const bs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
              const i = bs.indexOf(document.activeElement as HTMLButtonElement);
              bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]?.focus();
            }}
          >
            <p className="vp-menu-titulo">{nombreFila(menuCab.fila)}</p>
            {opcionesCab(menuCab.fila).map((o) => (
              <button
                key={o.id}
                type="button"
                role="menuitem"
                className={o.peligro ? "vp-menu-peligro" : undefined}
                disabled={terminado && (o.id === "borrar" || o.id === "candado")}
                onClick={() => {
                  if (menuPorDedo.current) return;
                  setMenuCab(null);
                  o.hacer();
                }}
              >
                <span>{o.texto}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {menuInst && (
        <div className="vp-menu-fondo" onPointerDown={() => setMenuInst(null)} onContextMenu={(e) => (e.preventDefault(), setMenuInst(null))}>
          <div
            className="vp-menu vp-menu-instrumentos"
            role="menu"
            aria-label="Pista nueva para"
            style={{ left: Math.max(6, Math.min(menuInst.x, window.innerWidth - 250)), top: menuInst.arriba, bottom: menuInst.abajo, maxHeight: Math.max(160, menuInst.alto), overflowY: "auto" }}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") return setMenuInst(null);
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              const bs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
              const i = bs.indexOf(document.activeElement as HTMLButtonElement);
              bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]?.focus();
            }}
          >
            <p className="vp-menu-titulo">Pista nueva para…</p>
            {INSTRUMENTOS_PISTA.map((x) => (
              <button key={x.id} type="button" role="menuitem" onClick={() => nuevaPista(x.id)}>
                <span className="vp-menu-inst">
                  <span className="vp-cab-icono" style={{ "--color": COLOR_TIPO[ICONO_INSTRUMENTO[x.id] ?? "voz"] } as CSSProperties}>
                    <IconoPista tipo={ICONO_INSTRUMENTO[x.id] ?? "voz"} />
                  </span>
                  {x.nombre}
                </span>
                {nombreNuevaPista(x.id) !== x.nombre && <small className="vp-menu-nombre">{nombreNuevaPista(x.id)}</small>}
              </button>
            ))}
          </div>
        </div>
      )}

      {menuCtx && (
        <div
          className="vp-menu-fondo"
          onPointerDown={() => setMenuCtx(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenuCtx(null);
          }}
        >
          <div
            className="vp-menu"
            role="menu"
            aria-label="Qué hacer"
            style={{ left: izqMenu, top: arribaMenu }}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              // (con las flechas, de una a otra)
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              e.preventDefault();
              const bs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
              const i = bs.indexOf(document.activeElement as HTMLButtonElement);
              bs[(i + (e.key === "ArrowDown" ? 1 : bs.length - 1)) % bs.length]?.focus();
            }}
          >
            {listaMenu.map((id, i) =>
              id === "-" ? (
                <hr key={`raya${i}`} />
              ) : (
                <button
                  key={id}
                  type="button"
                  role="menuitem"
                  disabled={!puede(id)}
                  onClick={() => {
                    if (menuPorDedo.current) return;
                    setMenuCtx(null);
                    ejecutar(id);
                  }}
                >
                  <span>
                    {ORDENES.find((o) => o.id === id)?.nombre}
                    {id === "exportar" || id === "renombrar" || id === "ayuda" ? "…" : ""}
                  </span>
                  {textoTeclas(atajos, id) && <kbd>{textoTeclas(atajos, id)}</kbd>}
                </button>
              ),
            )}
          </div>
        </div>
      )}

      {comentando && (
        <div className="hoja-fondo" onClick={() => !comentando.guardando && setComentando(null)}>
          <form
            className="hoja vp-hoja-chica"
            role="dialog"
            aria-modal="true"
            aria-label="Dejar un comentario"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void guardarComentario();
            }}
          >
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>Comentario en el {formatoTiempo(comentando.segundo)}</h2>
            </header>
            <div className="hoja-cuerpo vp-renombrar">
              <label>
                <span>Lo verán todos los del equipo, en este punto de la canción</span>
                <textarea
                  autoFocus
                  rows={3}
                  value={comentando.texto}
                  maxLength={400}
                  placeholder="Por ejemplo: aquí la guitarra entra tarde"
                  onChange={(e) => setComentando({ ...comentando, texto: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && setComentando(null)}
                />
              </label>
              {comentando.error && <p className="vp-aviso">{comentando.error}</p>}
              <div className="vp-pie-botones">
                <button type="submit" className="boton-principal" disabled={comentando.guardando || !comentando.texto.trim()}>
                  {comentando.guardando ? "Guardando…" : "Guardar el comentario"}
                </button>
                <button type="button" className="boton-secundario" onClick={() => setComentando(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {viendoComentario && comentarioVisto && comentarios && (
        <div className="hoja-fondo" onClick={() => setViendoComentario(null)}>
          <div className="hoja vp-hoja-chica" role="dialog" aria-modal="true" aria-label={`Comentario del ${formatoTiempo(comentarioVisto.segundo)}`} onClick={(e) => e.stopPropagation()}>
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>
                {formatoTiempo(comentarioVisto.segundo)} · {comentarioVisto.autorNombre}
              </h2>
              <button type="button" className="boton-texto" onClick={() => setViendoComentario(null)}>
                Listo
              </button>
            </header>
            <div className="hoja-cuerpo vp-comentario-hoja">
              <p className={`vp-comentario-texto${comentarioVisto.resuelta ? " resuelto" : ""}`}>{comentarioVisto.texto}</p>
              {comentarioVisto.resuelta && <p className="vp-ayuda">Resuelto.</p>}
              {(comentarioVisto.respuestas?.length ?? 0) > 0 && (
                <ul className="vp-comentario-respuestas">
                  {comentarioVisto.respuestas!.map((r) => (
                    <li key={r.id}>
                      <strong>{r.autorNombre}:</strong> {r.texto}
                    </li>
                  ))}
                </ul>
              )}
              {!terminado && (
                <form
                  className="vp-renombrar"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void responderVisto();
                  }}
                >
                  <label>
                    <span>Tu respuesta</span>
                    <textarea
                      rows={2}
                      value={viendoComentario.respuesta}
                      maxLength={400}
                      onChange={(e) => setViendoComentario({ ...viendoComentario, respuesta: e.target.value })}
                      onKeyDown={(e) => e.key === "Escape" && setViendoComentario(null)}
                    />
                  </label>
                  {viendoComentario.error && <p className="vp-aviso">{viendoComentario.error}</p>}
                  <div className="vp-pie-botones">
                    <button type="submit" className="boton-principal" disabled={viendoComentario.guardando || !viendoComentario.respuesta.trim()}>
                      {viendoComentario.guardando ? "Guardando…" : "Responder"}
                    </button>
                    <button
                      type="button"
                      className="boton-secundario"
                      onClick={() =>
                        void comentarios.onResolver(comentarioVisto, !comentarioVisto.resuelta).catch((e: unknown) =>
                          setViendoComentario({ ...viendoComentario, error: (e as Error).message || "No se ha podido guardar." }),
                        )
                      }
                    >
                      {comentarioVisto.resuelta ? "Volver a abrir" : "✓ Resuelto"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {renombrando && (
        <div className="hoja-fondo" onClick={() => setRenombrando(null)}>
          <form
            className="hoja vp-hoja-chica"
            role="dialog"
            aria-modal="true"
            aria-label="Cambiar el nombre"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              guardarNombre();
            }}
          >
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>Cambiar el nombre</h2>
            </header>
            <div className="hoja-cuerpo vp-renombrar">
              <label>
                <span>{renombrando.clave.startsWith("p:") ? "Nombre del trozo (vacío: el de su pista)" : "Nombre de la toma"}</span>
                <input
                  autoFocus
                  value={renombrando.valor}
                  maxLength={40}
                  onChange={(e) => setRenombrando({ ...renombrando, valor: e.target.value })}
                  onKeyDown={(e) => e.key === "Escape" && setRenombrando(null)}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <div className="vp-pie-botones">
                <button type="submit" className="boton-principal">
                  Guardar
                </button>
                <button type="button" className="boton-secundario" onClick={() => setRenombrando(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {verExportar &&
        (() => {
          const haciendo = expEstado?.tipo === "haciendo";
          const de = (t: { desde: number; hasta: number } | null) => (t ? `de ${tiempoFino(t.desde)} a ${tiempoFino(t.hasta)}` : "");
          const opciones = [
            { que: "todo" as const, texto: `Toda la canción (${tiempoFino(duracion)})` },
            ...(rango ? [{ que: "rango" as const, texto: `El tiempo del rango, en todas las filas (${de(tramoExportar("rango"))})` }] : []),
            ...(ciclo.desde !== null && ciclo.hasta !== null ? [{ que: "ciclo" as const, texto: `El ciclo (${de(tramoExportar("ciclo"))})` }] : []),
            ...(elegidas.length ? [{ que: "elegido" as const, texto: `Lo elegido (${de(tramoExportar("elegido"))})` }] : []),
          ];
          return (
            <div className="hoja-fondo" onClick={() => !haciendo && setVerExportar(false)}>
              <div className="hoja vp-hoja-chica" role="dialog" aria-modal="true" aria-label="Exportar" onClick={(e) => e.stopPropagation()}>
                <div className="hoja-asa" aria-hidden="true" />
                <header className="hoja-cabecera">
                  <h2>Exportar</h2>
                  <button type="button" className="boton-texto" disabled={haciendo} onClick={() => setVerExportar(false)}>
                    Listo
                  </button>
                </header>
                <div className="hoja-cuerpo vp-exportar">
                  <fieldset disabled={haciendo}>
                    <legend>Qué</legend>
                    {opciones.map((o) => (
                      <label key={o.que}>
                        <input
                          type="radio"
                          name="vp-exp-que"
                          checked={expQue === o.que}
                          onChange={() => {
                            setExpQue(o.que);
                            setExpEstado(null);
                          }}
                        />{" "}
                        {o.texto}
                      </label>
                    ))}
                  </fieldset>
                  <fieldset disabled={haciendo}>
                    <legend>Formato</legend>
                    <label>
                      <input
                        type="radio"
                        name="vp-exp-formato"
                        checked={expFormato === "mp3"}
                        onChange={() => {
                          setExpFormato("mp3");
                          setExpEstado(null);
                        }}
                      />{" "}
                      MP3: pesa poco, para escucharlo o mandarlo
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="vp-exp-formato"
                        checked={expFormato === "wav"}
                        onChange={() => {
                          setExpFormato("wav");
                          setExpEstado(null);
                        }}
                      />{" "}
                      WAV: sin perder nada, para seguir trabajándolo
                    </label>
                  </fieldset>
                  <fieldset disabled={haciendo}>
                    <legend>Volumen final</legend>
                    {OPCIONES_VOLUMEN.map((o) => (
                      <label key={o.valor}>
                        <input
                          type="radio"
                          name="vp-exp-volumen"
                          checked={expVolumen === o.valor}
                          onChange={() => {
                            ponerVolumenFinal(o.valor);
                            setExpEstado(null);
                          }}
                        />{" "}
                        {o.nombre} ({o.detalle})
                      </label>
                    ))}
                  </fieldset>
                  <p className="vp-exportar-nota">
                    Sale como suena aquí (y con el volumen final elegido): el volumen, el silencio y el solo de cada fila, los recortes, los fundidos, la ganancia de cada trozo, la línea de volumen y los efectos de la Mesa, con lo
                    que siga sonando la reverb o el eco al final.
                  </p>
                  {haciendo && (
                    <div className="vp-exportar-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={expEstado.pct}>
                      <span style={{ width: `${expEstado.pct}%` }} />
                    </div>
                  )}
                  {(expEstado?.tipo === "hecho" || expEstado?.tipo === "error") && <p className={expEstado.tipo === "error" ? "vp-aviso" : "vp-exportar-hecho"}>{expEstado.texto}</p>}
                  <div className="vp-pie-botones">
                    {expEstado?.tipo === "listo" ? (
                      <button type="button" className="boton-principal" onClick={() => void entregarExportado()}>
                        Guardar «{expEstado.nombre}»
                      </button>
                    ) : (
                      <button type="button" className="boton-principal" disabled={haciendo} onClick={() => void exportarAhora()}>
                        {haciendo ? `Preparando… ${expEstado.pct} %` : "Exportar"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {verAyuda &&
        (() => {
          const chocan = choques(atajos);
          const cerrar = () => {
            setVerAyuda(false);
            setCapturando(null);
          };
          return (
            <div className="hoja-fondo" onClick={cerrar}>
              <div className="hoja vp-hoja-ayuda" role="dialog" aria-modal="true" aria-label="Ratón y teclado" onClick={(e) => e.stopPropagation()}>
                <div className="hoja-asa" aria-hidden="true" />
                <header className="hoja-cabecera">
                  <h2>Ratón y teclado</h2>
                  <button type="button" className="boton-texto" onClick={cerrar}>
                    Listo
                  </button>
                </header>
                <div className="hoja-cuerpo vp-guia">
                  <h3>Con el ratón (✋ Mover)</h3>
                  <dl className="vp-ayuda-raton">
                    {AYUDA_RATON.map(([gesto, hace]) => (
                      <Fragment key={gesto}>
                        <dt>{gesto}</dt>
                        <dd>{hace}</dd>
                      </Fragment>
                    ))}
                  </dl>
                  <h3>Con el teclado</h3>
                  <p className="vp-ayuda-nota">Toca «Cambiar» y pulsa la tecla nueva (Esc: la deja como estaba). Se guardan en este aparato. En un campo de texto, las teclas escriben.</p>
                  {avisoAtajo && <p className="vp-aviso">{avisoAtajo}</p>}
                  {(["Herramientas", "Tocar", "Editar", "Ver"] as const).map((g) => (
                    <section key={g} className="vp-atajos-grupo">
                      <h4>{g}</h4>
                      <ul className="vp-atajos">
                        {ORDENES.filter((o) => o.grupo === g).map((o) => {
                          const ts = atajos[o.id];
                          return (
                            <li key={o.id} className={ts.some((t) => chocan.has(t)) ? "choca" : undefined}>
                              <span className="vp-atajo-nombre">{o.nombre}</span>
                              <span className="vp-atajo-teclas">
                                {capturando === o.id ? (
                                  <em className="vp-atajo-esperando">Pulsa la tecla…</em>
                                ) : ts.length ? (
                                  ts.map((t) => (
                                    <kbd key={t} title={chocan.has(t) ? `También la tiene «${ORDENES.find((x) => x.id !== o.id && atajos[x.id].includes(t))?.nombre}»` : undefined}>
                                      {t}
                                    </kbd>
                                  ))
                                ) : (
                                  <em>sin tecla</em>
                                )}
                              </span>
                              {!o.fija && (
                                <span className="vp-atajo-botones">
                                  <button
                                    type="button"
                                    className="boton-texto"
                                    onClick={() => {
                                      setAvisoAtajo(null);
                                      setCapturando(capturando === o.id ? null : o.id);
                                    }}
                                  >
                                    {capturando === o.id ? "Cancelar" : "Cambiar"}
                                  </button>
                                  {ts.length > 0 && capturando !== o.id && (
                                    <button type="button" className="boton-texto" onClick={() => ponerAtajos({ ...atajos, [o.id]: [] })}>
                                      Quitar
                                    </button>
                                  )}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                  <p className="vp-ayuda-nota">
                    Después de {textoTeclas(atajos, "herrMenu") || "abrir el menú de herramientas"}: {MENU_HERRAMIENTAS.map((m) => `${m.letra} ${m.nombre}`).join(", ")}.
                  </p>
                  <div className="vp-pie-botones">
                    <button
                      type="button"
                      className="boton-secundario"
                      onClick={() => {
                        setCapturando(null);
                        ponerAtajos(atajosDeFabrica());
                        setAvisoAtajo("Vuelven las teclas de fábrica.");
                      }}
                    >
                      Volver a las teclas de fábrica
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}

/** Un bocadillo: los comentarios del equipo */
function IconoComentario() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" />
    </svg>
  );
}

/**
 * La fila «Letra»: cada línea marcada como un trozo desde su momento hasta la siguiente. Un toque va a
 * ella; arrastrarla cambia su momento. La que suena se ilumina (se repinta solo al cambiar de línea).
 */
function CarrilLetra({
  letra,
  pxs,
  duracion,
  posicion,
  onIr,
  onLetra,
}: {
  letra: LineaLetra[];
  pxs: number;
  duracion: number;
  posicion: Posicion;
  onIr: (s: number) => void;
  onLetra?: (l: LineaLetra[]) => void;
}) {
  const sonando = usePosicion(posicion, (s) => lineaEn(letra, s));
  const gesto = useRef<{ i: number; x0: number; s0: number; movido: boolean } | null>(null);
  const [vivo, setVivo] = useState<{ i: number; s: number } | null>(null);
  const momento = (i: number) => (vivo?.i === i ? vivo.s : letra[i].segundo);
  const vista = vivo ? letra.map((x, i) => (i === vivo.i ? { ...x, segundo: vivo.s } : x)) : letra;
  return (
    <div className="vp-carril vp-carril-letra" aria-label="Letra">
      {letra.map((x, i) => {
        const s = momento(i);
        if (s === null) return null;
        // (hasta la siguiente línea, sin pisarla: con poco zoom, las líneas seguidas quedan estrechas)
        const ancho = Math.max(4, (finDe(vista, i, duracion) - s) * pxs - 2);
        return (
          <button
            key={i}
            type="button"
            className={`vp-letra${i === sonando ? " sonando" : ""}${vivo?.i === i ? " moviendo" : ""}${ancho < 30 ? " estrecha" : ""}`}
            style={{ left: s * pxs, width: ancho }}
            title={`${formatoTiempo(s)} · ${x.texto}${onLetra ? " (arrástrala para cambiar su momento)" : ""}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.button !== 0) return;
              gesto.current = { i, x0: e.clientX, s0: s, movido: false };
              if (onLetra) e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const g = gesto.current;
              if (!g || !onLetra || pxs <= 0) return;
              const dx = e.clientX - g.x0;
              if (!g.movido && Math.abs(dx) < 4) return;
              g.movido = true;
              setVivo({ i: g.i, s: Math.max(0, Math.min(duracion, Math.round((g.s0 + dx / pxs) * 100) / 100)) });
            }}
            onPointerUp={() => {
              const g = gesto.current;
              gesto.current = null;
              if (!g) return;
              if (!g.movido) {
                onIr(g.s0);
                return;
              }
              const v = vivo;
              setVivo(null);
              if (v && onLetra) onLetra(letra.map((y, j) => (j === v.i ? { ...y, segundo: v.s } : y)));
            }}
            onPointerCancel={() => {
              gesto.current = null;
              setVivo(null);
            }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Enter") onIr(s);
            }}
          >
            {x.texto}
          </button>
        );
      })}
    </div>
  );
}
