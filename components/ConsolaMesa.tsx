"use client";

// La consola de la Mesa: arriba, fija, la grabadora de bobinas (GrabadoraMesa: teclas, contador,
// los VU de cada canal, la onda de la canción para elegir un trozo, los avisos y REC, que enciende
// las entradas); abajo, la mesa de mezclas de la foto (MesaFoto), que se desliza con el dedo si no
// cabe. SELECT abre los efectos del canal en una hoja.
// Canales 1 y 2: las entradas de la interfaz (lib/mesa/mesa, sigue sonando con la consola
// cerrada). Desde Pistas, además, las 6 pistas de la canción (canales 3 a 8): su volumen y su
// silencio son los del reproductor; sus efectos, los de su canal en lib/pistas/reproductor.
// En el móvil de pie pide girarlo: la mesa necesita la pantalla tumbada.

import { esEspacioParaTocar } from "@/lib/espacio";
import type { VistaSala } from "./SalaProyecto";
import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
import EfectosMesa, { efectosActivos } from "./EfectosMesa";
import MesaFoto, { ANCHO_MESA, BISEL_MESA, TeclasBanco, ZONA_MESA, type CanalFoto } from "./MesaFoto";
import CanalGrande from "./CanalGrande";
import AyudaMesa from "./AyudaMesa";
import GrabadoraMesa, { ALTO_CINTA, anguloVu, VU_REPOSO, VUS, ZONA_CINTA, ZONA_SELECTOR } from "./GrabadoraMesa";
import type { CancionesPlaca } from "./PlacaCanciones";
import VersionesMezcla, { type MezclasMesa, type ParAB } from "./VersionesMezcla";
import type { Cancion, InstrumentoPista, TomaCancion } from "@/lib/pistas/tipos";
import { INSTRUMENTOS_PISTA } from "@/lib/pistas/musicos";
import { type Transporte } from "./TransporteMesa";
import {
  AJUSTES_INICIALES,
  AJUSTES_PISTA,
  conMaestros,
  EVENTO_AJUSTES,
  generalCancion,
  guardarAjustesMesa,
  guardarAjustesPistas,
  leerAjustesMesa,
  leerAjustesPistas,
  type AjustesCanal,
  type AjustesMesa,
  type InstrumentoEntrada,
} from "@/lib/mesa/ajustes";
import { mesa, type GrabadoPiano } from "@/lib/mesa/mesa";
import { duracionToma, nivelarToma, notasDeToma, picoDeMuestras, type Toma } from "@/lib/mesa/toma";
import { archivoDeToma, guardarArchivo } from "@/lib/pistas/exportar";
import { leerFormato, type Formato } from "@/lib/pistas/formato";
import SelectorFormato from "./SelectorFormato";
import { esMovil } from "@/lib/pistas/aparato";
import { canalDePista, formatoTiempo, FRECUENCIA, grupoDeToma, MAX_TOMAS_GUARDADAS, MAX_VOCES, PISTA_DE_CANAL, PISTAS, vozDe } from "@/lib/pistas/tipos";
import { guardarGrabarEncima, leerGrabarEncima, pisan, vueltasDeToma, type GrabarEncima } from "@/lib/pistas/tomas";
import type { Marca, VozCancion } from "@/lib/pistas/ajustesCancion";
import { guardarAjustesMetronomo, leerAjustesMetronomo, Metronomo, type AjustesMetronomo } from "@/lib/metronomo";
import { sonarAunqueEnSilencio } from "@/lib/sesionAudio";
import { usePasoAtras } from "@/lib/atras";
import MetronomoMesa, { type MetronomoCancion } from "./MetronomoMesa";
import CarpetasMesa from "./CarpetasMesa";
import DiscoGalileo, { EstucheMesa, type Caja } from "./DiscoGalileo";
import { DISCO } from "@/lib/pistas/discoGalileo";
import Equipo from "./Equipo";
import PianoMesa from "./PianoMesa";
import { EVENTO_AJENO, type Ajeno } from "@/lib/mesa/compartida";
import BucleMesa from "./BucleMesa";
import { guardarCuentaMesa, leerCuentaMesa, SEGUNDOS_CUENTA } from "@/lib/mesa/cuenta";
import { conUnaEntrada, guardarEscucha, guardarModoGrabar, leerEscucha, leerModoGrabar, RETRASO_BLUETOOTH, RETRASO_QUE_SE_NOTA, type ModoGrabar } from "@/lib/mesa/escucha";
import { useEntradasMesa, useEstadoMesa } from "@/lib/mesa/usarMesa";
import { puedeTumbarse } from "@/lib/mesa/tumbada";
import { AJUSTE_MAXIMO, ajusteRetraso, calibrar, guardarCalibracion, leerCalibracion, type Calibracion } from "@/lib/mesa/calibrar";
import { Posicion } from "@/lib/pistas/posicion";
import { useHidratado } from "@/lib/hidratado";
import { seguirAltavoz } from "@/lib/salidaAudio";

/** Con el piano enchufado, lo que tiene que sonar por la otra entrada (pico, −40 dB) para que sea una toma y no ruido */
const PICO_DE_ALGUIEN = 0.01;

/** Tus tomas guardadas con la canción: suenan con ella, como una pista más (lib/pistas/tomas) */
export interface TomasDeCancion {
  /** Todas: las que suenan y las apartadas en su grupo (`aparte`) */
  lista: TomaCancion[];
  /** Cuántas pueden sonar a la vez */
  tope: number;
  /** Las voces de la canción (Voz 1 a 4): cada una con sus tomas; REC graba en `vozRec` */
  voces: VozCancion[];
  vozRec: number;
  /** El canal de la Mesa (pista libre: 0 a 5) por el que va cada voz; −1: con las demás tomas */
  canales: number[];
  /** Grabar en esa voz (si es la siguiente a la última, se añade) */
  onVozRec: (i: number) => void;
  /**
   * En una canción de equipo: cada músico graba en SU pista («Marta · Bajo», lib/pistas/musicos), que
   * sale sola la primera vez que graba con ese instrumento. Aquí se elige con qué grabas.
   */
  musico?: {
    /** El instrumento de donde graba REC, corto («BAJO»), y el nombre de esa pista */
    corto: string;
    nombre: string;
    /** Aún no existe: sale al grabar */
    nueva: boolean;
    /** Tus pistas en esta canción */
    mias: { voz: number; nombre: string; tomas: number; rec: boolean; onElegir: () => void }[];
    /** El nombre de tu siguiente pista con ese instrumento, y elegirla (sale al grabar) */
    otra: (i: InstrumentoPista) => string;
    onOtra: (i: InstrumentoPista) => void;
    /** No caben más pistas en la canción */
    llena: boolean;
  };
  /** Las partes marcadas de la canción (para nombrar los grupos de tomas) */
  partes: Marca[];
  /** Dónde cae lo que tocas en el piano (la pista elegida si está vacía o ya es de piano; si no, la suya) */
  pistaPiano: () => { voz: number; nombre: string };
  /**
   * Guarda con la canción una toma grabada con ella (`capa`: suena con las demás aunque sea de la misma parte;
   * `grupo`: a ese, sin mirar; `conPiano`: lo de la otra entrada, con el piano enchufado). Una con notas va a
   * la pista del piano. `pista`: el nombre de donde ha caído.
   */
  grabar: (
    t: Toma,
    capa: boolean,
    grupo?: string,
    conPiano?: boolean,
  ) => Promise<{ error: string } | { enGrupo: boolean; grupo: string; enTrozo: boolean; aviso: string | null; pista: string }>;
  /** Una apartada pasa a ser «la buena» de su grupo; devuelve el motivo si no se puede */
  elegir: (id: string) => Promise<string | null>;
  /** Una apartada suena también (sale de su grupo, como otra capa) */
  tambien: (id: string) => Promise<string | null>;
  /** La canción desde un poco antes de donde empieza esa toma */
  escuchar: (id: string) => Promise<void>;
  /** Calla esas mientras grabas otra toma de su parte (`null`: vuelven a sonar) */
  callar: (ids: string[] | null) => void;
  /** Su sonido, para exportarla sola */
  leer: (id: string) => Promise<Toma>;
  /** Abre la vista de pistas (tus tomas en carpetas, como en un estudio) encima de la Mesa */
  filas?: () => void;
  /** Si no se puede grabar (equipo terminado): por qué. REC lo dice y no graba */
  sinGrabar?: string;
  onVolumen: (id: string, v: number) => void;
  onSilencio: (id: string) => void;
  /** Moverla `ms` milisegundos (positivo: suena después; 0: a donde se grabó) */
  onMover: (id: string, ms: number) => void;
  onNombre: (id: string, nombre: string) => void;
  /** Si está en el proyecto, se quita también de él. Devuelve el motivo si no se puede. */
  borrar: (id: string) => Promise<string | null>;
  /** La canción es de un proyecto: las tuyas se pueden compartir y las de los demás llegan solas */
  proyecto?: {
    yo: string;
    dueno: string;
    compartir: (id: string) => Promise<string | null>;
    /** Tomas del proyecto que no caben (la canción ya tiene `tope`) */
    sinSitio: number;
    /** Las tomas de la canción se comparten solas con el proyecto (lib/proyectos/useEdicion): sin «Compartir» a mano */
    alDia?: boolean;
  };
}

/** Las pistas de la canción que suena en Pistas, para tenerlas como canales 3 a 8. */
export interface PistasMesa {
  /** La canción (al cambiarla, la Mesa no se desmonta: ver «Otra canción» más abajo) */
  id: string;
  /** Cuándo se pulsó «● Grabar» en la vista de pistas: la tecla REC se ilumina un rato y la pantalla lo dice */
  llamarRec?: number;
  nombres: string[];
  /** Son tus pistas (sin separar): sus nombres van escritos en una cinta sobre el rótulo de cada canal */
  propias?: boolean;
  /** «la voz», «el bajo»… (para el título de sus efectos) */
  conArticulo: string[];
  volumen: number[];
  silencio: boolean[];
  solo: boolean[];
  onVolumen: (i: number, v: number) => void;
  onSilencio: (i: number) => void;
  onSolo: (i: number) => void;
  /** Hay un «Solo» en alguna entrada: las pistas sin «Solo» se callan */
  onSoloFuera: (activo: boolean) => void;
  /** El reproductor de la canción, para tocar, moverse y repetir un trozo desde la Mesa */
  transporte: Transporte;
  /** Lo que tarda la canción en salir por los cascos (segundos), para poner la toma a tiempo */
  retrasoSalida: () => number;
  /** Cuántos segundos después de `inicio` (reloj del sonido de la Mesa) se oyó ese segundo de la canción (null: no se sabe) */
  oidaEnMesa: (segundo: number, inicio: number) => Promise<number | null>;
  /** Escuchar la toma de REC con la canción, desde donde empezó */
  escucharToma: (t: Toma) => void;
  pararToma: () => void;
  /** La sesión en directo, si la canción es de un proyecto: quién está y lo último que ha hecho otro */
  sala?: VistaSala;
  /** Empiezas o dejas de grabar con REC (para que lo vean los de la sesión). Siempre la misma función. */
  alGrabar?: (si: boolean) => void;
  /** Tus tomas añadidas a la canción */
  tomas: TomasDeCancion;
  /** La canción entera (como suena ahora) con la toma encima, en el formato pedido (`aviso`: si el MP3 no se ha podido hacer y va en WAV) */
  mezclaConToma: (t: Toma, formato: Formato, alProgreso?: (hecho: number) => void) => Promise<{ blob: Blob; nombre: string; aviso?: string }>;
  /** Ecualizador, efectos y panorama de una pista */
  aplicar: (i: number, a: AjustesCanal) => void;
  volumenGeneral: (v: number) => void;
  /** En una canción de equipo: la pista de cada músico, con su propio canal (la Mesa las enseña con la tecla MÚSICOS) */
  musicos?: CanalDeMusico[];
  /** Los canales por los que va una voz tuya con sus propios efectos (son de la canción, no del canal); null: los del canal */
  deVoces?: ({ ajustes: AjustesCanal; onAjustes: (f: (c: AjustesCanal) => AjustesCanal) => void } | null)[];
  /** Se han movido REV o DELAY MASTER (ya guardados): también tocan los canales de los músicos */
  alMoverMaestros?: () => void;
  /**
   * Has movido los efectos de un canal de la canción (`i`, en el orden de PISTAS) o la sección general:
   * en un proyecto, sale para los demás y se guarda en él (lib/mesa/compartida)
   */
  alCambiarMesa?: (que: number | "general") => void;
  /** Las versiones guardadas de la mezcla (guardar, poner y comparar A/B: components/VersionesMezcla) */
  mezclas?: MezclasMesa;
  /** Picos (0–1) de cada pista y de la salida (también por lado: izq y der) */
  niveles: () => { pistas: number[]; general: number; izq?: number; der?: number };
  /** Lo que baja ahora el compresor de cada pista (dB, 0 o negativo) */
  reducciones?: () => number[];
  /** Espectro de cada pista tras su fader (dB por banda; hz = lo que mide cada banda) */
  espectros: () => { datos: Float32Array<ArrayBuffer>[]; hz: number } | null;
  /** El metrónomo con el ritmo de la canción (y la cuenta antes de grabar en ese ritmo) */
  metronomo: MetronomoCancion;
  /** La letra con el momento de cada línea: avanza con la canción en el estudio (components/LetraKaraoke) */
  letra?: import("@/lib/pistas/letra").LineaLetra[];
}

/** El canal de la pista de un músico de un equipo (lib/pistas/musicos) */
export interface CanalDeMusico {
  /** claveMusico: de quién es y con qué instrumento */
  clave: string;
  /** «Marta · Bajo» */
  nombre: string;
  quien: { iniciales: string; color: string };
  /** Su salida en el reproductor (para su luz, su aguja y su compresor) */
  salida: number;
  /** Sus efectos, con su volumen (multiplicador) y su silencio */
  c: AjustesCanal;
  solo: boolean;
  onCanal: (f: (c: AjustesCanal) => AjustesCanal) => void;
  onSilencio: () => void;
  onSolo: () => void;
}

type Abierta = { tipo: "entrada" | "pista"; i: number } | { tipo: "musico"; clave: string };

/**
 * La grabadora sobre la mesa como una sola pieza, en píxeles de la foto de la mesa: la madera de
 * la grabadora (1993 px de ancho, de x = 3 a 1996) mide lo mismo que la de arriba de la mesa
 * (1641 px, de x = 56 a 1697), su borde izquierdo encima del de la mesa, y la mesa monta un poco
 * sobre ella (tapa sus esquinas redondeadas de abajo): sin hueco.
 */
const K_CINTA = 1641 / 1993;
/** Los canales de la mesa que enseñan la canción o, en un equipo, a sus músicos (VOCALS a OTHER) */
const CANALES_BANCO = 6;
const PIEZA = (() => {
  const altoCinta = ALTO_CINTA * K_CINTA;
  const yMesa = altoCinta - 9;
  return { xCinta: 56 - 3 * K_CINTA, yMesa, alto: yMesa + 838 };
})();

/** Lo que mide la consola: su zona útil (w × h) y, alrededor, la pantalla entera con sus márgenes */
interface Tam {
  w: number;
  h: number;
  tactil: boolean;
  /** Dónde empieza la zona útil dentro de la pantalla */
  x0: number;
  y0: number;
  /** La pantalla entera */
  ancho: number;
  alto: number;
}

/** «placa»: dentro de la grabadora, el selector de canciones de cerca (con las teclas) */
type Parte = "las-dos" | "cinta" | "mesa" | "placa";
interface Encuadre {
  z: number;
  x: number;
  y: number;
}

/** Cómo se le dice a la capa un encuadre */
const transformDe = (e: Encuadre) => `translate(${e.x}px, ${e.y}px) scale(${e.z})`;

/** La foto del escritorio (public/mesa/escritorio2.webp) */
const ESCRITORIO = { w: 1671, h: 941 };
/** El estuche del disco de Galileo en esa foto (abajo a la derecha): se toca y se abre (DiscoGalileo) */
const ESTUCHE: Caja = { x: 1390, y: 649, w: 264, h: 234 };
/** Lo mínimo del estuche que tiene que verse (px de pantalla) para poder tocarlo en la foto: con el dedo y con el ratón */
const ESTUCHE_MINIMO = { dedo: 40, raton: 22 };
/**
 * El estuche con la grabadora y la mesa juntas (ordenador, tableta), en píxeles de la consola. La
 * foto del escritorio es el fondo de la pantalla (.estudio-consola: centrada y cubriéndola entera).
 * Lo que la pieza no tape y quepa en la pantalla es lo que se toca. Si no se ve (la tableta de pie:
 * la foto queda recortada por los lados), va suelto en la madera de debajo de la mesa, si hay sitio.
 */
function estucheJuntas(t: Tam, anchoPieza: number, altoPieza: number): { sitio: Caja; entero: Caja; suelto: boolean } | null {
  const k = Math.max(t.ancho / ESCRITORIO.w, t.alto / ESCRITORIO.h);
  const entero: Caja = {
    x: (t.ancho - ESCRITORIO.w * k) / 2 + ESTUCHE.x * k - t.x0,
    y: (t.alto - ESCRITORIO.h * k) / 2 + ESTUCHE.y * k - t.y0,
    w: ESTUCHE.w * k,
    h: ESTUCHE.h * k,
  };
  const derPieza = Math.min(t.w, (t.w + anchoPieza) / 2);
  const x1 = Math.max(entero.x, derPieza + 4);
  const x2 = Math.min(entero.x + entero.w, t.ancho - t.x0);
  const y1 = Math.max(entero.y, -t.y0);
  const y2 = Math.min(entero.y + entero.h, t.alto - t.y0);
  const minimo = t.tactil ? ESTUCHE_MINIMO.dedo : ESTUCHE_MINIMO.raton;
  if (x2 - x1 >= minimo && y2 - y1 >= minimo) return { sitio: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, entero, suelto: false };
  const debajo = t.alto - t.y0 - (t.h + altoPieza) / 2;
  if (debajo < 96) return null;
  const alto = Math.min(150, debajo - 26);
  const suelto: Caja = { x: t.ancho - t.x0 - (alto * ESTUCHE.w) / ESTUCHE.h - 18, y: t.alto - t.y0 - alto - 12, w: (alto * ESTUCHE.w) / ESTUCHE.h, h: alto };
  return { sitio: suelto, entero: suelto, suelto: true };
}
/** Debajo de la grabadora y la mesa vistas de lejos: el letrero «Toca la grabadora o la mesa…» (pisa solo la madera de abajo de la mesa) */
const HUECO_LETRERO = 14;
/** El margen de la consola (mesa.css): si mide más, es que ahí el aparato tapa algo (la cámara, la barra) */
const MARGEN_CONSOLA = 10;
/** Con la vista en una parte, lo que asoma de la otra (px de pantalla): por esa franja se pasa a ella */
const ASOMA_MESA = 30;
const ASOMA_CINTA = 16;
/** Lo que mide la franja de paso (en píxeles de la mesa): de sobra para todo lo que asome */
const LARGO_PASO = 420;
/** Lo que tarda la vista en llegar y quedarse quieta tras tocar (algo más que su transición, en mesa.css) */
const ASENTAR_MS = 650;
/** Lo que deja de moverse por no estar a la vista (ver «dormida») */
type Fuera = "cinta" | "mesa" | "mesa-y-vu" | null;

/**
 * Pantalla bajita (el móvil tumbado): el escritorio, la grabadora y la mesa van en UNA capa, y lo
 * que cambia al tocar una parte es desde dónde se mira (la cámara): la capa entera se acerca a ella,
 * con el fondo, y todo guarda sus proporciones. Antes la parte tocada se pintaba sola y más grande
 * sobre el mismo fondo: parecía que venía hacia ti en vez de acercarte tú.
 * La capa se pinta al tamaño más grande al que se va a ver la grabadora o la mesa, así acercarse a
 * ellas nunca la amplía (nítida). El selector de canciones sí se amplía: es lo único.
 * De cerca, cada una se ajusta a la pantalla por lo útil (ZONA_CINTA, ZONA_MESA): su marco de madera
 * puede quedar fuera. Y siempre asoma un poco de la otra por un borde: por ahí se pasa a ella.
 * Medidas de la capa en sus propios píxeles; cada encuadre, dónde cae en la pantalla y a qué escala.
 */
function camaraDe({ w, h, x0, y0, ancho, alto }: Tam) {
  // La pantalla entera: el margen de la consola es para el ordenador. Solo se deja libre lo que
  // tape de verdad el aparato.
  const tapado = (v: number) => (v > MARGEN_CONSOLA ? v : 0);
  const u = { x: tapado(x0), y: tapado(y0), w: ancho - tapado(x0) - tapado(ancho - x0 - w), h: alto - tapado(y0) - tapado(alto - y0 - h) };
  const AIRE = 2;
  const lejos = Math.min((u.w * 0.92) / ANCHO_MESA, (u.h - AIRE - HUECO_LETRERO) / PIEZA.alto);
  // (escalas en píxeles de pantalla por píxel de la mesa; la grabadora va a K_CINTA de eso)
  const cintaCerca = Math.min((u.w - 2 * AIRE) / (ZONA_CINTA.w * K_CINTA), (u.h - AIRE - ASOMA_MESA) / PIEZA.yMesa);
  const mesaCerca = Math.min((u.w - 2 * AIRE) / ZONA_MESA.w, (u.h - AIRE - ASOMA_CINTA) / ZONA_MESA.h);
  const placaCerca = Math.min((u.w - 36) / ZONA_SELECTOR.w, (u.h - 28) / ZONA_SELECTOR.h);
  const escala = Math.max(mesaCerca, cintaCerca);
  // Sin sitio (la consola aún sin tamaño, o escondida): no hay nada que encuadrar
  if (!(lejos > 0 && mesaCerca > 0 && cintaCerca > 0)) return null;
  const z0 = lejos / escala;
  // De lejos, la capa ocupa la pantalla justa
  const escena = { w: ancho / z0, h: alto / z0 };
  const pieza = { x: (u.x + (u.w - ANCHO_MESA * lejos) / 2) / z0, y: (u.y + (u.h - HUECO_LETRERO - PIEZA.alto * lejos) / 2) / z0 };
  // El escritorio: su foto entera, llenando la pantalla de lejos (lo que sobra asoma al acercarse)
  const k = Math.max(escena.w / ESCRITORIO.w, escena.h / ESCRITORIO.h);
  const fondo = { x: (escena.w - ESCRITORIO.w * k) / 2, y: (escena.h - ESCRITORIO.h * k) / 2, w: ESCRITORIO.w * k, h: ESCRITORIO.h * k };
  // Una parte (en píxeles de la capa) centrada en la zona útil, sin que asome el borde del escritorio
  const dentro = (v: number, z: number, desde: number, largo: number, pantalla: number) => Math.min(-z * desde, Math.max(pantalla - z * (desde + largo), v));
  const cerca = (z: number, x: number, y: number, ancha: number, alta: number): Encuadre => ({
    z,
    x: dentro(u.x + (u.w - ancha * z) / 2 - x * z, z, fondo.x, fondo.w, ancho),
    y: dentro(u.y + (u.h - alta * z) / 2 - y * z, z, fondo.y, fondo.h, alto),
  });
  // Píxeles de la capa por cada píxel de la foto de la grabadora
  const kc = K_CINTA * escala;
  const xCinta = pieza.x + PIEZA.xCinta * escala;
  const yMesa = pieza.y + PIEZA.yMesa * escala;
  const zCinta = cintaCerca / escala;
  const zMesa = mesaCerca / escala;
  const encuadres: Record<Parte, Encuadre> = {
    "las-dos": { z: z0, x: 0, y: 0 },
    placa: cerca(placaCerca / kc, xCinta + ZONA_SELECTOR.x * kc, pieza.y + ZONA_SELECTOR.y * kc, ZONA_SELECTOR.w * kc, ZONA_SELECTOR.h * kc),
    // La grabadora de arriba abajo y, debajo, lo que asoma de la mesa
    cinta: cerca(zCinta, xCinta + ZONA_CINTA.x * kc, pieza.y, ZONA_CINTA.w * kc, PIEZA.yMesa * escala + ASOMA_MESA / zCinta),
    // La mesa hasta el borde de abajo de su panel y, encima, lo que asoma de la grabadora
    mesa: cerca(zMesa, pieza.x + ZONA_MESA.x * escala, yMesa - ASOMA_CINTA / zMesa, ZONA_MESA.w * escala, ZONA_MESA.h * escala + ASOMA_CINTA / zMesa),
  };
  return { escala, escena, pieza, fondo, encuadres, marco: { left: -x0, top: -y0, width: ancho, height: alto } };
}

/** El estuche en la capa del móvil: donde lo pinta la foto del escritorio (se ve entero o casi) */
function estucheEnCapa(fondo: { x: number; y: number; w: number }): { sitio: Caja; entero: Caja; suelto: boolean } {
  const k = fondo.w / ESCRITORIO.w;
  const entero: Caja = { x: fondo.x + ESTUCHE.x * k, y: fondo.y + ESTUCHE.y * k, w: ESTUCHE.w * k, h: ESTUCHE.h * k };
  return { sitio: entero, entero, suelto: false };
}

function Pieza({
  escala,
  cinta,
  abajo,
  propsCinta,
  propsMesa,
  tocar,
  activa,
  paso,
  cintaQuieta,
}: {
  escala: number;
  cinta: RefObject<HTMLDivElement | null>;
  abajo: RefObject<HTMLDivElement | null>;
  propsCinta: Omit<ComponentProps<typeof GrabadoraMesa>, "escala">;
  propsMesa: Omit<ComponentProps<typeof MesaFoto>, "escala">;
  /** Móvil, de lejos: cada parte entera es un botón (acercarse a ella) */
  tocar?: { cinta?: Record<string, unknown>; mesa?: Record<string, unknown> };
  /** Con la vista acercada a una parte (móvil): los mandos de la otra, que asoma, no se tocan */
  activa?: "cinta" | "mesa";
  /**
   * Móvil, con la grabadora o la mesa de cerca: la franja por la que asoma la otra (se toca, o se
   * desliza el dedo desde ella, y la vista pasa a la otra; el gesto lo recoge la capa entera)
   */
  paso?: Record<string, unknown>;
  /** La grabadora no está a la vista: no se mueve nada en ella */
  cintaQuieta?: boolean;
}) {
  return (
    <div className="cf-pieza" style={{ width: ANCHO_MESA * escala, height: PIEZA.alto * escala }}>
      <div className={`cf-pieza-cinta${tocar?.cinta ? " cf-parte" : ""}`} style={{ left: PIEZA.xCinta * escala, top: 0 }} {...tocar?.cinta}>
        <div ref={cinta} inert={!!tocar?.cinta || activa === "mesa"}>
          <GrabadoraMesa escala={escala * K_CINTA} {...propsCinta} quieta={cintaQuieta} />
        </div>
      </div>
      <div className={`cf-pieza-mesa${tocar?.mesa ? " cf-parte" : ""}`} style={{ left: 0, top: PIEZA.yMesa * escala }} {...tocar?.mesa}>
        <div ref={abajo} inert={!!tocar?.mesa || activa === "cinta"}>
          <MesaFoto escala={escala} {...propsMesa} />
        </div>
      </div>
      {paso && activa && (
        // Con la grabadora: desde su borde de abajo, la mesa que asoma. Con la mesa: la grabadora que
        // asoma por arriba y el bisel de la mesa (que no tiene mandos).
        <div
          className="cf-paso"
          style={{
            left: 0,
            width: ANCHO_MESA * escala,
            top: (activa === "cinta" ? PIEZA.yMesa - 8 : PIEZA.yMesa - LARGO_PASO) * escala,
            height: (activa === "cinta" ? LARGO_PASO : LARGO_PASO + BISEL_MESA) * escala,
          }}
          {...paso}
        />
      )}
    </div>
  );
}

/** Lo que responde al toque: tocarlo, o tocar pegado a ello, no es «tocar fuera» */
const TOCABLE = 'button, a, input, select, textarea, label, [role="button"], [role="slider"], [role="listbox"], .gm-placa, .gm-pantalla';
/**
 * Lo que se maneja arrastrando el dedo (faders, ruedas, la onda de la canción, el tambor de
 * canciones): deslizar el dedo sobre ello es moverlo, no pasar de la grabadora a la mesa. Sobre todo
 * lo demás (botones incluidos: cada canal de la mesa es uno) deslizar sí cambia de parte.
 */
const SE_ARRASTRA = '[role="slider"], [role="listbox"], input, select, textarea, .gm-placa, .gm-pantalla';
/** Lo que hay que apartarse de un mando (px de pantalla) para que el toque cuente como «fuera» */
const AIRE_PX = 14;
/** Lo que se puede mover el dedo (px de pantalla) y seguir siendo un toque */
const TOQUE_PX = 10;
/** Lo que hay que deslizar el dedo, hacia arriba o hacia abajo, para pasar de la grabadora a la mesa (o al revés) */
const DESLIZAR_PX = 32;
const ALREDEDOR = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.7, 0.7],
  [-0.7, 0.7],
  [0.7, -0.7],
  [-0.7, -0.7],
];
/** ¿Se ha tocado fuera de los mandos? (ni encima de uno ni pegado a él: fallar una tecla por poco no aleja la vista) */
const esFuera = (x: number, y: number) => ALREDEDOR.every(([dx, dy]) => !document.elementFromPoint(x + dx * AIRE_PX, y + dy * AIRE_PX)?.closest(TOCABLE));

/** Las primeras veces que te acercas se dice cómo se vuelve (no hay botón: se toca fuera de los mandos) */
const CLAVE_PISTA = "galileo:mesa:tocar-fuera";
const VECES_PISTA = 3;
const PISTA_MS = 3200;
function tocaDecirComoVolver(): boolean {
  try {
    const n = Number(localStorage.getItem(CLAVE_PISTA)) || 0;
    if (n >= VECES_PISTA) return false;
    localStorage.setItem(CLAVE_PISTA, String(n + 1));
    return true;
  } catch {
    return false;
  }
}

/** Se ha puesto otra canción desde la placa con la grabadora (o el selector) en grande: ahí se sigue (ver «parte») */
let seguirEn: Parte | null = null;
/** Al poner una canción del disco de Galileo: la vista sigue (o se va) a la grabadora */
function seguirLuegoEn(p: Parte) {
  seguirEn = p;
}

const LECTURA_MS = 1400;
/** Dónde queda el pico más fuerte de lo que tocas tras el ajuste automático del TRIM (dBFS) */
const PICO_OBJETIVO = -9;
/** Lo que puede subir el TRIM de una entrada (dB): un micro USB entra flojo */
const GANANCIA_MAX_ENTRADA = 40;
/** Las tomas que se guardan (en memoria: cada minuto en estéreo ocupa unos 20 MB) */
const MAX_TOMAS = 6;

interface TomaGuardada {
  id: number;
  nombre: string;
  toma: Toma;
}

/** Un golpe de la cuenta atrás de REC */
function clic(ctx: AudioContext, t: number, fuerte: boolean) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = fuerte ? 1760 : 1320;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + 0.09);
}
const sinHacer = () => undefined;

// El selector de pistas en el escritorio: su foto mide 277×145

export default function ConsolaMesa({
  alVerTumbada,
  pistas,
  canciones,
  tumbada,
}: {
  /** El giro de la pantalla en el móvil (lo pide el estudio al entrar): para el botón «Girar la pantalla» */
  tumbada?: { girar: () => Promise<void>; fallo: boolean };
  /** En el aviso «Gira el móvil»: abrir la Mesa tumbada a mano (el móvil que no gira la pantalla) */
  alVerTumbada?: () => void;
  pistas?: PistasMesa;
  /** Para el selector de la placa de la grabadora */
  canciones?: CancionesPlaca;
}) {
  const hidratado = useHidratado();
  const estado = useEstadoMesa();
  // (cambia sola si los dos lados del micro traen lo mismo: entonces INPUT 2 se tapa)
  const entradas = useEntradasMesa();
  const n = pistas?.nombres.length ?? 0;
  const [cambiados, setAjustes] = useState<AjustesMesa | null>(null);
  const [pistasCambiadas, setAjustesPistas] = useState<AjustesCanal[] | null>(null);
  const [retraso, setRetraso] = useState<number | null>(null);
  const [abierta, setAbierta] = useState<Abierta | null>(null);
  // «Solo» de las entradas (el de las pistas es el del reproductor). No se guarda: es para oír algo un momento.
  const [soloEntradas, setSoloEntradas] = useState<[boolean, boolean]>([false, false]);
  const soloEnEntradas = soloEntradas[0] || soloEntradas[1];
  const algunSolo = soloEnEntradas || (pistas?.solo.some(Boolean) ?? false) || (pistas?.musicos?.some((m) => m.solo) ?? false);
  const [lectura, setLectura] = useState<{
    donde: string;
    texto: string;
  } | null>(null);
  const tLectura = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abajo = useRef<HTMLDivElement>(null);
  const cinta = useRef<HTMLDivElement>(null);
  const ultimasPistas = useRef(pistas);
  const ajustes = cambiados ?? (hidratado ? leerAjustesMesa() : AJUSTES_INICIALES);
  const guardadosPistas = pistasCambiadas ?? (hidratado ? leerAjustesPistas(n) : Array.from({ length: n }, () => AJUSTES_PISTA));
  const ajustesPistas = guardadosPistas.map((c, i) => pistas?.deVoces?.[i]?.ajustes ?? c);
  const encendida = estado === "encendida";
  const conPistas = n > 0;
  // Los seis canales de la canción enseñan sus pistas (banco 0) o, en un equipo, las de sus músicos (de
  // seis en seis: bancos 1, 2…). Solo cambia lo que se ve: suena siempre todo
  const musicos = pistas?.musicos;
  const [bancoElegido, setBanco] = useState(0);
  const paginas = musicos ? Math.max(1, Math.ceil(musicos.length / CANALES_BANCO)) : 0;
  const banco = Math.min(bancoElegido, paginas);
  const enBanco = banco > 0 && musicos ? musicos.slice((banco - 1) * CANALES_BANCO, banco * CANALES_BANCO) : null;
  /** Las salidas del reproductor que se ven ahora, por orden de canal (para las agujas y las luces) */
  const salidasVistas = enBanco ? enBanco.map((m) => m.salida).join(",") : PISTA_DE_CANAL.join(",");
  // (los faders y las ruedas van solos a su sitio, como en una mesa motorizada)
  const [cambiandoBanco, setCambiandoBanco] = useState(false);
  useEffect(() => {
    if (!cambiandoBanco) return;
    const t = setTimeout(() => setCambiandoBanco(false), 360);
    return () => clearTimeout(t);
  }, [cambiandoBanco, banco]);
  const verBanco = (b: number) => {
    if (b === banco) return;
    setCambiandoBanco(true);
    setBanco(b);
  };

  useEffect(() => {
    ultimasPistas.current = pistas;
  });

  // A la Mesa le llega cada entrada callada si hay algún «Solo» y ella no lo tiene
  const conSolo = (a: AjustesMesa): AjustesMesa => ({
    ...a,
    canales: a.canales.map((c, i) => ({
      ...c,
      // (el «Solo» de una pista de la canción no te calla: sigues oyéndote y REC te graba)
      silencio: c.silencio || (soloEnEntradas && !soloEntradas[i]),
    })) as AjustesMesa["canales"],
  });
  const cambiar = (nuevo: AjustesMesa) => {
    setAjustes(nuevo);
    guardarAjustesMesa(nuevo);
    mesa.aplicar(conSolo(nuevo));
  };
  const cambiarEntrada = (i: number, f: (c: AjustesCanal) => AjustesCanal) => {
    const canales = [...ajustes.canales] as AjustesMesa["canales"];
    canales[i] = f(canales[i]);
    cambiar({ ...ajustes, canales });
  };
  // El ampli y la pedalera por los que pasa una entrada antes de su canal (lib/ampli), y su pantalla
  const compresorAntes = useRef<[boolean | null, boolean | null]>([null, null]);
  const ponerEquipo = (i: number, tipo: InstrumentoEntrada | null) => {
    const antes = ajustes.equipos[i];
    const equipos = [...ajustes.equipos] as AjustesMesa["equipos"];
    equipos[i] = tipo;
    const canales = [...ajustes.canales] as AjustesMesa["canales"];
    const ponerCompresor = (activo: boolean) => (canales[i] = { ...canales[i], compresor: { ...canales[i].compresor, activo } });
    // El compresor viene encendido para la voz, pero en un piano deja igual de fuerte lo que tocas flojo y lo
    // que tocas fuerte: al enchufarlo se apaga (se puede encender) y, al quitarlo, vuelve como estaba
    if (tipo === "piano" && antes !== "piano") {
      compresorAntes.current[i] = canales[i].compresor.activo;
      ponerCompresor(false);
    } else if (antes === "piano" && tipo !== "piano" && !canales[i].compresor.activo) ponerCompresor(compresorAntes.current[i] ?? AJUSTES_INICIALES.canales[i].compresor.activo);
    cambiar({ ...ajustes, equipos, canales });
  };
  const [verEquipo, setVerEquipo] = useState<0 | 1 | null>(null);
  const cerrarEquipo = useCallback(() => setVerEquipo(null), []);
  // La pantalla del piano de cola de una entrada (components/PianoMesa)
  const [verPiano, setVerPiano] = useState<0 | 1 | null>(null);
  const cerrarPiano = useCallback(() => setVerPiano(null), []);
  const cambiarPista = (i: number, f: (c: AjustesCanal) => AjustesCanal) => {
    const suya = pistas?.deVoces?.[i];
    if (suya) return suya.onAjustes(f);
    const lista = [...guardadosPistas];
    lista[i] = f(lista[i]);
    setAjustesPistas(lista);
    guardarAjustesPistas(lista);
    pistas?.aplicar(i, conMaestros(lista[i], ajustes.maestros));
    pistas?.alCambiarMesa?.(i);
  };
  // La sección general: el volumen y las ruedas mandan en las entradas (Mesa) y en la canción
  const cambiarGeneral = (nuevo: AjustesMesa) => {
    const reverbODelay = nuevo.maestros.reverb !== ajustes.maestros.reverb || nuevo.maestros.delay !== ajustes.maestros.delay;
    // (MONITOR es lo que oye cada uno de lo que toca: no se comparte)
    const deTodos = reverbODelay || nuevo.general !== ajustes.general || nuevo.maestros.cancion !== ajustes.maestros.cancion;
    cambiar(nuevo);
    if (deTodos) pistas?.alCambiarMesa?.("general");
    if (!pistas) return;
    pistas.volumenGeneral(generalCancion(nuevo));
    if (reverbODelay) {
      ajustesPistas.forEach((c, i) => pistas.aplicar(i, conMaestros(c, nuevo.maestros)));
      pistas.alMoverMaestros?.();
    }
  };
  // La vista de pistas también cambia los efectos de las pistas y el volumen general (con la Mesa
  // debajo): al avisar, se vuelven a leer de lo guardado y las entradas se ponen al día
  const alCambiarFuera = useRef<() => void>(() => undefined);
  useEffect(() => {
    alCambiarFuera.current = () => {
      setAjustes(null);
      setAjustesPistas(null);
      mesa.aplicar(conSolo(leerAjustesMesa()));
    };
  });
  useEffect(() => {
    const f = () => alCambiarFuera.current();
    window.addEventListener(EVENTO_AJUSTES, f);
    return () => window.removeEventListener(EVENTO_AJUSTES, f);
  }, []);
  // En un proyecto: la inicial de quien mueve algo de la Mesa, encima de ese canal, mientras lo mueve y
  // un poco más (lib/mesa/compartida)
  const [ajenos, setAjenos] = useState<(Ajeno & { sale: boolean })[]>([]);
  useEffect(() => {
    const tiempos = new Map<string, ReturnType<typeof setTimeout>[]>();
    const f = (e: Event) => {
      const a = (e as CustomEvent<Ajeno>).detail;
      if (!a) return;
      const k = String(a.donde);
      setAjenos((l) => [...l.filter((x) => String(x.donde) !== k), { ...a, sale: false }]);
      tiempos.get(k)?.forEach(clearTimeout);
      tiempos.set(k, [
        setTimeout(() => setAjenos((l) => l.map((x) => (String(x.donde) === k ? { ...x, sale: true } : x))), 1900),
        setTimeout(() => setAjenos((l) => l.filter((x) => String(x.donde) !== k)), 2300),
      ]);
    };
    window.addEventListener(EVENTO_AJENO, f);
    return () => {
      window.removeEventListener(EVENTO_AJENO, f);
      tiempos.forEach((t) => t.forEach(clearTimeout));
    };
  }, []);
  // La pantalla enseña el mando que se mueve y, al rato, vuelve a lo suyo
  const leer = (donde: string, texto: string) => {
    setLectura({ donde, texto });
    if (tLectura.current) clearTimeout(tLectura.current);
    tLectura.current = setTimeout(() => setLectura(null), LECTURA_MS);
  };
  useEffect(() => () => void (tLectura.current && clearTimeout(tLectura.current)), []);

  // Al cambiar un «Solo»: las entradas y las pistas, a la vez
  useEffect(() => {
    mesa.aplicar(conSolo(ajustes));
    ultimasPistas.current?.onSoloFuera(soloEnEntradas);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [algunSolo, soloEntradas]);
  // Al salir de la consola se quitan los «Solo» de las entradas (la Mesa sigue sonando)
  useEffect(
    () => () => {
      mesa.aplicar(leerAjustesMesa());
      ultimasPistas.current?.onSoloFuera(false);
    },
    [],
  );

  // ---------- Dos maneras de grabar: con interfaz de audio o sin ella (lib/mesa/escucha) ----------
  // La primera vez que se van a encender las entradas (con INPUT, con REC o al ajustar la ganancia)
  // la Mesa pregunta cómo vas a grabar; lo que se iba a hacer se hace al elegir (en ese mismo toque:
  // el iPhone solo deja abrir el micro desde un toque).
  const [modoCambiado, setModoCambiado] = useState<ModoGrabar | null>(null);
  const modo: ModoGrabar | null = modoCambiado ?? (hidratado ? leerModoGrabar() : null);
  const [pideModo, setPideModo] = useState<{ que: "encender" } | { que: "rec" } | { que: "ganancia"; canal: 0 | 1 } | null>(null);
  const ponerModo = (m: ModoGrabar) => {
    setModoCambiado(m);
    guardarModoGrabar(m);
    cambiarEscucha(m !== "sin");
    if (mesa.estado === "encendida") mesa.unaEntrada(conUnaEntrada(m));
  };
  const elegirModo = (m: ModoGrabar) => {
    const pendiente = pideModo;
    ponerModo(m);
    setPideModo(null);
    // Con micro USB, al encender se ajusta su volumen (cantas fuerte 5 segundos): suele entrar flojo
    if (pendiente?.que === "encender" && m === "usb") void ajustarGanancia(0, true);
    else if (pendiente?.que === "encender") void encender(true);
    else if (pendiente?.que === "rec") void pulsarRec(true);
    else if (pendiente?.que === "ganancia") void ajustarGanancia(pendiente.canal, true);
  };

  /** `elegido`: el modo de grabar se acaba de elegir (no hay que preguntarlo) */
  const encender = async (elegido = false) => {
    if (mesa.grabando) await parar();
    if (encendida) return mesa.apagar();
    if (!elegido && !modo) return setPideModo({ que: "encender" });
    const r = await mesa.encender(conSolo(ajustes), { unaEntrada: conUnaEntrada(leerModoGrabar()) });
    if (r === "encendida") setRetraso(mesa.retrasoMs());
  };

  // ---------- El metrónomo de la Mesa ----------
  // Con canción va con su ritmo (el click del reproductor, sacado de la batería: ver MetronomoMesa);
  // sin canción, el tempo y el compás que pongas (los mismos que el metrónomo del afinador).
  const [verMetro, setVerMetro] = useState(false);
  // La hoja «Bucle» (repetir, compases y entrenador de velocidad)
  const [verBucle, setVerBucle] = useState(false);
  // Organizar las carpetas del selector (la lente de la rueda dentada de la placa)
  const [verCarpetas, setVerCarpetas] = useState(false);
  // El disco de Galileo abierto: dónde estaba el estuche en la pantalla al tocarlo (de ahí sale y ahí vuelve)
  const [disco, setDisco] = useState<Caja | null>(null);
  usePasoAtras(disco !== null, 5, () => setDisco(null));
  const [metroCambiado, setMetroCambiado] = useState<AjustesMetronomo | null>(null);
  const metroAj: AjustesMetronomo = metroCambiado ?? (hidratado ? leerAjustesMetronomo() : { bpm: 90, compas: 4 });
  const [cuentaCambiada, setCuentaCambiada] = useState<boolean | null>(null);
  const conCuenta = cuentaCambiada ?? (hidratado ? leerCuentaMesa() : true);
  // Oírte en los cascos (se puede apagar para cantar o tocar sin el retraso: REC graba igual)
  const [escuchaCambiada, setEscuchaCambiada] = useState<boolean | null>(null);
  const oirse = escuchaCambiada ?? (hidratado ? leerEscucha() : true);
  const cambiarEscucha = (si: boolean) => {
    setEscuchaCambiada(si);
    guardarEscucha(si);
    mesa.oirse(si);
  };
  const metroLibre = useRef<Metronomo | null>(null);
  const [sonandoLibre, setSonandoLibre] = useState(false);
  const metroCancion = pistas?.metronomo ?? null;
  const metroListo = () => {
    if (!metroLibre.current) metroLibre.current = new Metronomo();
    metroLibre.current.bpm = metroAj.bpm;
    metroLibre.current.compas = metroAj.compas;
    return metroLibre.current;
  };
  const alternarMetro = () => {
    const m = metroListo();
    if (m.sonando) m.parar();
    else m.empezar();
    setSonandoLibre(m.sonando);
  };
  const cambiarMetro = (cambio: Partial<AjustesMetronomo>) => {
    const nuevo = { ...metroAj, ...cambio };
    setMetroCambiado(nuevo);
    guardarAjustesMetronomo(nuevo);
    if (metroLibre.current) {
      metroLibre.current.bpm = nuevo.bpm;
      metroLibre.current.compas = nuevo.compas;
    }
  };
  const teclaMetro = {
    texto: metroCancion ? (metroCancion.pulso ? String(Math.round(metroCancion.pulso.bpm)) : metroCancion.buscando ? "…" : "–") : String(metroAj.bpm),
    on: metroCancion ? metroCancion.oir && !!metroCancion.pulso : sonandoLibre,
    onAbrir: () => setVerMetro(true),
  };

  // ---------- REC: grabar lo que tocas ----------
  /** Hay un piano de cola en alguna entrada: él se graba en su pista, con sus notas */
  const conPiano = ajustes.equipos.includes("piano");
  // REC: una cuenta de unos 3 s (se puede quitar en el metrónomo) y empieza a grabar donde esté la
  // canción (y la pone a sonar). Con el ritmo de la canción, la cuenta la da el reproductor en su
  // rejilla y la canción entra a tiempo; la toma empieza al pulsar y luego se le quita lo que dura la
  // cuenta. Se para con REC, con la pausa o cuando la canción acaba. Sin canción, graba hasta volver a
  // pulsar REC. Cada toma va a la lista (las últimas MAX_TOMAS) para elegir la mejor.
  /** Desde dónde de la canción, la cuenta que sobra al principio y, si se repetía un trozo, cuál (para partirla en vueltas) */
  const [grabando, setGrabando] = useState<{ desde: number | null; cuenta?: number; bucle?: { a: number; b: number; v: number } | null } | null>(null);
  const [cuenta, setCuenta] = useState<number | null>(null);
  // Lo que llevas grabado sin canción (para el contador): fuera de React, como la posición de la
  // canción, para no repintar la consola entera 10 veces por segundo (lib/pistas/posicion)
  const [transcurrido] = useState(() => new Posicion());
  const [tomas, setTomas] = useState<TomaGuardada[]>([]);
  const [verTomas, setVerTomas] = useState(false);
  const [verMezclas, setVerMezclas] = useState(false);
  /** Las dos versiones de la mezcla que se comparan (de esta canción) */
  const [parAB, setParAB] = useState<ParAB & { cancion: string | null }>({ cancion: null, a: null, b: null });
  // «¿En qué voz grabas?» (Voz 1 a 4)
  const [verVoces, setVerVoces] = useState(false);
  const [preparada, setPreparada] = useState<{ id: number | string; blob: Blob; nombre: string } | null>(null);
  // Al grabar otra vez sobre una toma tuya: otra toma de esa parte (calla la de antes) u otra capa (suenan las dos)
  const [encimaCambiado, setEncimaCambiado] = useState<GrabarEncima | null>(null);
  const encima: GrabarEncima = encimaCambiado ?? (hidratado ? leerGrabarEncima() : "toma");
  const cambiarEncima = (m: GrabarEncima) => {
    setEncimaCambiado(m);
    guardarGrabarEncima(m);
  };
  /** Las tomas calladas mientras grabas otra de su parte */
  const calladas = useRef<string[]>([]);
  const [estadoToma, setEstadoToma] = useState<string | null>(null);
  /** Lo que REC tiene que decirte (no ha entrado sonido, la entrada estaba callada…): en la pantalla un rato */
  const [avisoRec, setAvisoRec] = useState<string | null>(null);
  const tAvisoRec = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisarRec = (texto: string) => {
    setAvisoRec(texto);
    if (tAvisoRec.current) clearTimeout(tAvisoRec.current);
    tAvisoRec.current = setTimeout(() => setAvisoRec(null), 9000);
  };
  useEffect(() => () => void (tAvisoRec.current && clearTimeout(tAvisoRec.current)), []);
  /** Lo que se ha arreglado al grabar esta toma (para decirlo al guardarla) */
  const notasRec = useRef<string[]>([]);
  const sonoGrabando = useRef(false);
  const sonandoSola = useRef<AudioContext | null>(null);
  const relojCuenta = useRef<ReturnType<typeof setTimeout>[]>([]);
  const numeroToma = useRef(0);
  const tocandoCancion = pistas?.transporte.tocando ?? false;
  // Los de la sesión ven que grabas (también durante la cuenta de entrada)
  const grabandoAhora = !!grabando || cuenta !== null;
  const alGrabar = pistas?.alGrabar;
  useEffect(() => {
    if (!alGrabar) return;
    alGrabar(grabandoAhora);
    return () => alGrabar(false);
  }, [grabandoAhora, alGrabar]);
  // Otra canción (elegida en la placa): la consola sigue montada, pero lo grabado era sobre la otra:
  // se deja de grabar y la lista de tomas empieza de nuevo
  const idCancion = pistas?.id;
  const idVisto = useRef(idCancion);
  useEffect(() => {
    if (idVisto.current === idCancion) return;
    idVisto.current = idCancion;
    relojCuenta.current.forEach(clearTimeout);
    relojCuenta.current = [];
    setCuenta(null);
    setGrabando(null);
    sonoGrabando.current = false;
    if (mesa.grabando) void mesa.pararToma();
    seguirEn = null;
    setTomas([]);
    setVerTomas(false);
    setPreparada(null);
    setEstadoToma(null);
  }, [idCancion]);

  const parar = async () => {
    const g = grabando;
    relojCuenta.current.forEach(clearTimeout);
    relojCuenta.current = [];
    setCuenta(null);
    setGrabando(null);
    sonoGrabando.current = false;
    const datos = await mesa.pararToma();
    const dePiano = datos?.piano && g ? await tomaDePiano(datos.piano, g) : null;
    if (calladas.current.length) {
      calladas.current = [];
      ultimasPistas.current?.tomas.callar(null);
    }
    const t = ultimasPistas.current?.transporte;
    if (t?.tocando) t.onAlternar();
    if (!g) return;
    if (!datos) return avisarRec("No se ha grabado nada: vuelve a tocar REC");
    if (datos.muestras.length < datos.frecuencia * 2 * 0.3) return avisarRec("Muy corta: no se ha guardado");
    // Lo que tardó la canción en salir y lo que tardó tu sonido en volver: eso sobra al principio
    // y, con la cuenta del reproductor, lo que duró la cuenta (la canción entró al acabar)
    // (más el ajuste de la calibración, si este aparato dice de menos o de más: lib/mesa/calibrar)
    const retrasoTotal = g.desde === null ? 0 : Math.max(0, (ultimasPistas.current?.retrasoSalida() ?? 0) + mesa.retrasoEntrada() + ajusteRetraso());
    const recorte = Math.round((retrasoTotal + (g.cuenta ?? 0)) * datos.frecuencia);
    const entera = datos.muestras.length / 2 >= recorte + datos.frecuencia * 0.3;
    if (!entera && !dePiano) return avisarRec("Has parado antes de empezar: no se ha guardado nada");
    // Con el piano enchufado, por la otra entrada puede no tocar nadie: el ruido de fondo no es una toma
    const alguien = entera && (!datos.piano || picoDeMuestras(datos.muestras, recorte * 2) >= PICO_DE_ALGUIEN);
    // Sin sonido no se guarda; si ha entrado bajo, se sube solo
    const subida = alguien ? nivelarToma(datos.muestras, recorte * 2) : null;
    const pianoMudo = dePiano === "mudo";
    const tocada = dePiano && dePiano !== "mudo" ? dePiano : null;
    if (subida === null && !tocada) {
      setEstadoToma(null);
      return avisarRec(
        pianoMudo
          ? "El canal del piano estaba callado (el botón rojo o el fader abajo): no se ha guardado nada"
          : datos.piano
            ? "No ha entrado sonido: toca el piano (o canta cerca del micro) mientras REC está en rojo"
            : "No ha entrado sonido: canta cerca del micro y mira que se mueva la aguja del VU 1",
      );
    }
    const notas = [
      ...notasRec.current,
      ...(subida !== null && subida >= 1 ? [`Entraba baja: la he subido ${Math.round(subida)} dB para que se oiga con la canción.`] : []),
      ...(pianoMudo ? ["El canal del piano estaba callado: lo del piano no se ha guardado."] : []),
    ];
    notasRec.current = [];
    const conNotas = (texto: string | null) => [texto, ...notas].filter(Boolean).join(" ") || null;
    // La voz (o la guitarra) y el piano, cada uno a su pista: primero la voz, a la elegida
    const partes: Toma[] = [...(subida !== null ? [{ muestras: datos.muestras, frecuencia: datos.frecuencia, desde: g.desde, recorte }] : []), ...(tocada ? [tocada] : [])];
    const toma = partes[0];
    let aviso = tomas.length >= MAX_TOMAS ? `Se guardan las ${MAX_TOMAS} últimas: la más antigua se ha quitado.` : null;
    // Con la canción, se guarda con ella (en su grupo, si es otra toma de una parte tuya). Repitiendo
    // un trozo, una toma por vuelta, todas en el mismo grupo: suena la última («la buena»).
    const p = ultimasPistas.current;
    let sinGuardar = partes;
    if (p && g.desde !== null) {
      setPreparada(null);
      setVerTomas(true);
      const vueltas = g.bucle ? vueltasDeToma(toma, g.bucle) : [toma];
      sinGuardar = [];
      let enGrupo = false;
      let enTrozo = false;
      let avisoTrozo: string | null = null;
      const donde: string[] = [];
      for (const parte of partes) {
        const suyas = parte === toma ? vueltas : g.bucle ? vueltasDeToma(parte, g.bucle) : [parte];
        let grupo: string | undefined;
        for (const [i, v] of suyas.entries()) {
          setEstadoToma(suyas.length > 1 ? `Guardando la vuelta ${i + 1} de ${suyas.length}…` : "Guardando la toma con la canción…");
          const r = await p.tomas.grabar(v, encima === "capa", grupo, !!datos.piano);
          if ("error" in r) {
            aviso = r.error;
            sinGuardar.push(v);
            continue;
          }
          grupo = r.grupo;
          enGrupo ||= r.enGrupo;
          enTrozo ||= r.enTrozo;
          avisoTrozo = r.aviso ?? avisoTrozo;
          if (!donde.includes(r.pista)) donde.push(r.pista);
        }
      }
      // (dónde ha caído: con el piano no tiene por qué ser la pista elegida para REC)
      if (tocada && partes.length === 1 && donde[0]) notas.unshift(`Está en la pista «${donde[0]}», con las notas que has tocado.`);
      if (!sinGuardar.length) {
        setEstadoToma(
          conNotas(
            avisoTrozo ??
              (partes.length > 1
                ? `Guardado en dos pistas: lo del piano, en «${donde[1] ?? donde[0]}», con sus notas, y lo de la otra entrada, en «${donde[0]}».${vueltas.length > 1 ? ` ${vueltas.length} vueltas en cada una: suena la última (★).` : ""}`
                : vueltas.length > 1
                ? `${vueltas.length} vueltas, ${vueltas.length} tomas de esa parte: suena la última (★). Escucha las demás y elige la que más te guste.`
                : enTrozo
                  ? "Guardada en su carpeta: en lo que has grabado suena la nueva y, en lo demás, la de antes (★ «Lo mejor»). Las dos siguen enteras."
                  : enGrupo
                    ? "Guardada como la buena (★) de esa parte: la de antes queda aparte, sin borrarse."
                    : "Guardada con la canción: ya suena con ella."),
          ),
        );
        return;
      }
      // Las que no se han podido guardar se quedan aquí, para volver a probar o exportarlas
    }
    const nuevas: TomaGuardada[] = sinGuardar.map((v) => {
      numeroToma.current += 1;
      return { id: numeroToma.current, nombre: `Toma ${numeroToma.current}`, toma: v };
    });
    setEstadoToma(conNotas(aviso));
    setTomas((ts) => [...nuevas.reverse(), ...ts].slice(0, MAX_TOMAS));
    setPreparada(null);
    setVerTomas(true);
  };
  /**
   * Lo tocado en el piano, como una toma con sus notas (null: no has tocado nada; «mudo»: su canal estaba
   * callado). El piano lo hace la Mesa: no hay nada que volver por la interfaz. Se pone donde lo oíste al
   * tocarlo: en el punto de la canción que sonaba a la vez.
   */
  const tomaDePiano = async (x: GrabadoPiano, g: { desde: number | null; cuenta?: number; bucle?: { v: number } | null }): Promise<Toma | "mudo" | null> => {
    const p = ultimasPistas.current;
    let desde = g.desde;
    let sobra = g.cuenta ?? 0;
    if (p && desde !== null) {
      const oida = await p.oidaEnMesa(desde, x.inicio);
      const ctx = mesa.ctx as (AudioContext & { outputLatency?: number }) | null;
      // (sin saberlo, con los retrasos que dice el navegador)
      sobra = oida ?? sobra + Math.max(0, p.retrasoSalida() - (ctx ? ctx.baseLatency + (ctx.outputLatency ?? 0) : 0));
      // (ese punto sonó un pelo antes de ponerse a grabar: la toma empieza después)
      if (sobra < 0) {
        desde -= sobra * (g.bucle?.v ?? p.transporte.velocidad);
        sobra = 0;
      }
    }
    const toma: Toma = { muestras: x.muestras, frecuencia: x.frecuencia, desde, recorte: Math.round(sobra * x.frecuencia), notas: x.notas };
    if (duracionToma(toma) < 0.3 || !notasDeToma(toma)?.notas.length) return null;
    return picoDeMuestras(x.muestras, toma.recorte * 2) < 0.001 ? "mudo" : toma;
  };
  const cancelarCuenta = () => {
    relojCuenta.current.forEach(clearTimeout);
    relojCuenta.current = [];
    setCuenta(null);
  };
  const empezarGrabar = async () => {
    if (!(await mesa.empezarToma())) return avisarRec("No se ha podido empezar a grabar: vuelve a tocar REC");
    const t = ultimasPistas.current?.transporte;
    // (con marca de inicio, la toma empieza en ella)
    if (t && !t.tocando) t.alMarca?.();
    transcurrido.poner(0);
    setGrabando(alEmpezarAGrabar(t ? t.posicion.leer() : null));
    if (t && !t.tocando) t.onAlternar();
  };
  /**
   * Lo que se apunta al empezar a grabar en `desde` de la canción: si se repite un trozo (sin el
   * entrenador, que cambia la velocidad en cada vuelta), cuál, para partir la toma en vueltas. Y, salvo
   * «otra capa», lo tuyo de antes calla mientras grabas (como en un estudio): lo que se pisa con el trozo
   * que se repite o, sin él, todo lo que aún suena desde donde grabas.
   */
  const alEmpezarAGrabar = (desde: number | null) => {
    const p = ultimasPistas.current;
    const t = p?.transporte;
    const bucle = t && desde !== null && t.repetir && t.desde !== null && t.hasta !== null && !t.practica?.entrenar ? { a: t.desde, b: t.hasta, v: t.velocidad } : null;
    if (p && desde !== null && encima === "toma") {
      const yo = p.tomas.proyecto?.yo;
      const trozo = bucle ? { desde: bucle.a * FRECUENCIA, frames: (bucle.b - bucle.a) * FRECUENCIA } : null;
      // (con el piano enchufado, lo de la pista del piano: lo cantado sigue sonando para tocar encima)
      const enVoz = conPiano ? p.tomas.pistaPiano().voz : p.tomas.vozRec;
      const ids = p.tomas.lista
        // (solo las de la voz en que grabas: las otras voces siguen sonando, como un coro)
        .filter((x) => !x.aparte && !x.silencio && vozDe(x) === enVoz && (!x.proyecto || x.proyecto.autor === yo) && (trozo ? pisan(x, trozo) > 0 : x.desde + x.frames > desde * FRECUENCIA))
        .map((x) => x.id);
      if (ids.length) {
        calladas.current = ids;
        p.tomas.callar(ids);
      }
    }
    return { desde, bucle };
  };
  /** La cuenta atrás en la pantalla (3, 2, 1) y, al acabar, `alAcabar` */
  const verCuentaAtras = (segundos: number, alAcabar?: () => void) => {
    relojCuenta.current.forEach(clearTimeout);
    const fin = performance.now() + segundos * 1000;
    const paso = () => {
      const queda = (fin - performance.now()) / 1000;
      if (queda <= 0.03) {
        relojCuenta.current = [];
        setCuenta(null);
        alAcabar?.();
        return;
      }
      // 3, 2, 1 (aunque al ritmo de la canción dure un poco más o un poco menos de 3 s)
      setCuenta(Math.max(1, Math.min(SEGUNDOS_CUENTA, Math.ceil(queda - 0.2))));
      relojCuenta.current = [setTimeout(paso, Math.min(100, queda * 1000))];
    };
    paso();
  };
  /**
   * REC graba lo que entra por tus entradas tras su canal: si todas las que usas están calladas (el
   * botón rojo, el fader abajo o el «Solo» de la otra entrada), grabaría silencio. Se enciende la 1.
   */
  const asegurarEntradas = () => {
    // (el piano también es una entrada, aunque la interfaz no dé sonido por ella)
    const pianoEn = ajustes.equipos.indexOf("piano");
    const usadas = entradas >= 2 || pianoEn === 1 ? [0, 1] : [0];
    const callada = (i: number) => ajustes.canales[i].silencio || ajustes.canales[i].volumen < 0.05 || (soloEnEntradas && !soloEntradas[i]);
    notasRec.current = [];
    if (!usadas.every(callada)) return;
    const i = Math.max(0, pianoEn);
    const canales = [...ajustes.canales] as AjustesMesa["canales"];
    canales[i] = { ...canales[i], silencio: false, volumen: canales[i].volumen < 0.05 ? 1 : canales[i].volumen };
    if (soloEnEntradas) setSoloEntradas([false, false]);
    cambiar({ ...ajustes, canales });
    notasRec.current = [`La entrada ${i + 1} estaba callada (el botón rojo silencia): la he encendido para grabarte.`];
    avisarRec(`Entrada ${i + 1} encendida: estaba callada`);
  };
  const pulsarRec = async (elegido = false) => {
    if (grabando) return parar();
    if (cuenta !== null) return cancelarCuenta();
    if (ultimasPistas.current?.tomas?.sinGrabar) return avisarRec(ultimasPistas.current.tomas.sinGrabar);
    if (mesa.estado !== "encendida") {
      if (!elegido && !modo) return setPideModo({ que: "rec" });
      const r = await mesa.encender(conSolo(ajustes), { unaEntrada: conUnaEntrada(leerModoGrabar()) });
      if (r !== "encendida") return;
      setRetraso(mesa.retrasoMs());
    }
    asegurarEntradas();
    if (!conCuenta) return void empezarGrabar();
    const t = ultimasPistas.current?.transporte;
    const metro = ultimasPistas.current?.metronomo;
    // Con el ritmo de la canción: la cuenta, en su rejilla, la da el reproductor
    if (t && metro?.pulso) {
      if (!(await mesa.empezarToma())) return avisarRec("No se ha podido empezar a grabar: vuelve a tocar REC");
      if (!t.tocando) t.alMarca?.();
      transcurrido.poner(0);
      setGrabando({ ...alEmpezarAGrabar(t.posicion.leer()), cuenta: 0 });
      const segundos = await metro.tocarConCuenta(SEGUNDOS_CUENTA);
      setGrabando((g) => (g ? { ...g, cuenta: segundos } : g));
      if (segundos > 0) verCuentaAtras(segundos);
      return;
    }
    // Sin el ritmo de la canción: unos 3 s de golpes al tempo del metrónomo (acento en cada 1 del compás)
    const golpe = 60 / metroAj.bpm;
    const n = Math.max(2, Math.round(SEGUNDOS_CUENTA / golpe));
    let antes = 0.05;
    if (!t && sonandoLibre) {
      // El metrónomo ya suena: vuelve a empezar y la cuenta son sus primeros golpes (sigue al grabar)
      const m = metroListo();
      m.parar();
      m.empezar();
      antes = 0.08;
    } else {
      const ctx = mesa.ctx;
      if (ctx) for (let k = 0; k < n; k++) clic(ctx, ctx.currentTime + antes + k * golpe, k % metroAj.compas === 0);
    }
    verCuentaAtras(antes + n * golpe, () => void empezarGrabar());
  };
  // Con canción: al pararse la canción (pausa, parar o se acaba) se para la toma
  useEffect(() => {
    if (!grabando || !conPistas) return;
    if (tocandoCancion) sonoGrabando.current = true;
    else if (sonoGrabando.current) void parar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grabando, tocandoCancion]);
  // Sin canción, el contador cuenta lo que llevas grabado
  useEffect(() => {
    if (!grabando || conPistas) return;
    const id = setInterval(() => transcurrido.poner(Math.round((transcurrido.leer() + 0.1) * 10) / 10), 100);
    return () => clearInterval(id);
  }, [grabando, conPistas, transcurrido]);
  // Al salir de la consola: deja de grabar, de contar y de sonar
  useEffect(
    () => () => {
      relojCuenta.current.forEach(clearTimeout);
      metroLibre.current?.cerrar();
      if (mesa.grabando) void mesa.pararToma();
      void sonandoSola.current?.close().catch(() => undefined);
    },
    [],
  );

  /** Lo que aprieta ahora el compresor de una entrada o de una pista (para la barra «Aprieta») */
  const reduccionEntrada = (i: number) => () => (mesa.estado === "encendida" ? (mesa.reducciones()[i] ?? 0) : 0);
  const reduccionPista = (i: number) => () => pistas?.reducciones?.()[i] ?? 0;

  const pararEscucha = () => {
    ultimasPistas.current?.pararToma();
    void sonandoSola.current?.close().catch(() => undefined);
    sonandoSola.current = null;
  };
  const escucharToma = (toma: Toma) => {
    pararEscucha();
    setVerTomas(false);
    if (pistas && toma.desde !== null) return pistas.escucharToma(toma);
    // Sin canción: suena sola
    sonarAunqueEnSilencio();
    const ctx = seguirAltavoz(new AudioContext());
    const n = toma.muestras.length / 2 - toma.recorte;
    if (n <= 0) return;
    const b = ctx.createBuffer(2, n, toma.frecuencia);
    const l = b.getChannelData(0);
    const d = b.getChannelData(1);
    for (let i = 0; i < n; i++) {
      l[i] = toma.muestras[(toma.recorte + i) * 2];
      d[i] = toma.muestras[(toma.recorte + i) * 2 + 1];
    }
    const fuente = ctx.createBufferSource();
    fuente.buffer = b;
    fuente.connect(ctx.destination);
    fuente.onended = () => void ctx.close().catch(() => undefined);
    fuente.start();
    sonandoSola.current = ctx;
  };
  const guardarToma = async (g: { id: number | string; nombre: string; toma: Toma }, conCancion: boolean) => {
    setEstadoToma(conCancion ? `Preparando la canción con la ${g.nombre.toLowerCase()}…` : `Preparando la ${g.nombre.toLowerCase()}…`);
    try {
      const formato = leerFormato();
      const preparando = conCancion ? `Preparando la canción con la ${g.nombre.toLowerCase()}…` : `Preparando la ${g.nombre.toLowerCase()}…`;
      const avance = (hecho: number) => setEstadoToma(`${preparando} ${Math.round(hecho * 100)} %`);
      const archivo: { blob: Blob; nombre: string; aviso?: string } =
        conCancion && pistas
          ? await pistas.mezclaConToma(g.toma, formato, avance).then((a) => ({ ...a, nombre: a.nombre.replace(/ \+ mi toma(\.\w+)$/, ` + ${g.nombre.toLowerCase()}$1`) }))
          : await archivoDeToma(g.toma, formato, avance).then((a) => ({ blob: a.blob, nombre: `${g.nombre}.${a.formato}`, aviso: a.aviso }));
      if (esMovil()) {
        // En el móvil el menú de compartir necesita un toque nuevo
        setPreparada({ id: g.id, blob: archivo.blob, nombre: archivo.nombre });
        setEstadoToma(archivo.aviso ?? null);
      } else {
        const r = await guardarArchivo(archivo.blob, archivo.nombre);
        setEstadoToma(r === "cancelado" ? null : `Descargado: ${archivo.nombre}${archivo.aviso ? ` · ${archivo.aviso}` : ""}`);
      }
    } catch (e) {
      setEstadoToma((e as Error).message || "No se ha podido preparar el archivo.");
    }
  };
  const entregarToma = async () => {
    if (!preparada) return;
    const r = await guardarArchivo(preparada.blob, preparada.nombre);
    if (r !== "cancelado") {
      setPreparada(null);
      setEstadoToma(r === "compartido" ? "Guardado." : `Descargado: ${preparada.nombre}`);
    }
  };
  const anadidas = pistas?.tomas.lista ?? [];
  const borrarToma = (id: number) => {
    pararEscucha();
    if (preparada?.id === id) setPreparada(null);
    const quedan = tomas.filter((x) => x.id !== id);
    setTomas(quedan);
    if (quedan.length === 0 && anadidas.length === 0) setVerTomas(false);
  };
  // ---------- Calibrar el retraso de lo grabado (lib/mesa/calibrar) ----------
  // Una prueba de unos 10 s mide lo que tarda de verdad el aparato; la diferencia con lo que dice el
  // navegador se suma al cuadrar cada toma. También se puede retocar a mano.
  const [verCalibrar, setVerCalibrar] = useState(false);
  const [calCambiada, setCalCambiada] = useState<Calibracion | null | undefined>(undefined);
  const calibracion: Calibracion | null = calCambiada !== undefined ? calCambiada : hidratado ? leerCalibracion() : null;
  const [midiendo, setMidiendo] = useState(false);
  const [avisoCal, setAvisoCal] = useState<string | null>(null);
  const ponerCalibracion = (c: Calibracion | null) => {
    setCalCambiada(c);
    guardarCalibracion(c);
  };
  const abrirCalibrar = () => {
    setAbierta(null);
    setVerTomas(false);
    setAvisoCal(null);
    setVerCalibrar(true);
  };
  const empezarCalibrar = async () => {
    if (midiendo) return;
    if (grabando || cuenta !== null) return setAvisoCal("Para antes la grabación.");
    // Sin haber elegido cómo grabas, primero eso (enciende las entradas)
    if (mesa.estado !== "encendida" && !modo) {
      setVerCalibrar(false);
      return setPideModo({ que: "encender" });
    }
    const t = ultimasPistas.current?.transporte;
    if (t?.tocando) t.onAlternar();
    pararEscucha();
    setAvisoCal(null);
    setMidiendo(true);
    try {
      if (mesa.estado !== "encendida") {
        const r = await mesa.encender(conSolo(ajustes), { unaEntrada: conUnaEntrada(leerModoGrabar()) });
        if (r !== "encendida") throw new Error("No se ha podido abrir el micrófono: mira su permiso.");
        setRetraso(mesa.retrasoMs());
      }
      ponerCalibracion(await calibrar());
    } catch (e) {
      setAvisoCal((e as Error).message || "No se ha podido hacer la prueba.");
    } finally {
      // La prueba deja las entradas sin efectos: vuelven los tuyos
      if (mesa.estado === "encendida") mesa.aplicar(conSolo(ajustes));
      setMidiendo(false);
    }
  };
  const retocarCalibracion = (ms: number) => {
    const ajuste = Math.max(-AJUSTE_MAXIMO, Math.min(AJUSTE_MAXIMO, (Math.round((calibracion?.ajuste ?? 0) * 1000) + ms) / 1000));
    ponerCalibracion({ ajuste, medido: calibracion?.medido ?? null, dicho: calibracion?.dicho ?? null, cuando: calibracion?.cuando ?? Date.now() });
  };
  const ajusteMs = Math.round((calibracion?.ajuste ?? 0) * 1000);

  // Las tomas añadidas: cambiarles el nombre y borrarlas en dos toques (un toque suelto no borra)
  const [nombrando, setNombrando] = useState<{ id: string; texto: string } | null>(null);
  const guardarNombreToma = () => {
    if (nombrando && pistas) pistas.tomas.onNombre(nombrando.id, nombrando.texto);
    setNombrando(null);
  };
  const [borrarArmado, setBorrarArmado] = useState<string | null>(null);
  const relojBorrar = useRef<ReturnType<typeof setTimeout> | null>(null);
  const borrarAnadida = (id: string) => {
    if (relojBorrar.current) clearTimeout(relojBorrar.current);
    if (borrarArmado !== id) {
      setBorrarArmado(id);
      relojBorrar.current = setTimeout(() => setBorrarArmado(null), 4000);
      return;
    }
    setBorrarArmado(null);
    if (!pistas) return;
    void pistas.tomas.borrar(id).then((motivo) => {
      if (motivo) setEstadoToma(motivo);
    });
  };
  // Compartir una toma añadida con el proyecto (las de los demás llegan solas)
  const [compartiendo, setCompartiendo] = useState<string | null>(null);
  const compartirAnadida = async (id: string) => {
    const proyecto = pistas?.tomas.proyecto;
    if (!proyecto || compartiendo) return;
    setCompartiendo(id);
    setEstadoToma("Compartiendo la toma con el proyecto…");
    const motivo = await proyecto.compartir(id);
    setCompartiendo(null);
    setEstadoToma(motivo ?? "Compartida: ya la tienen los demás músicos del proyecto.");
  };
  useEffect(
    () => () => {
      if (relojBorrar.current) clearTimeout(relojBorrar.current);
    },
    [],
  );
  // ---- Las tomas guardadas con la canción, por grupos: las de la misma parte van juntas ----
  const [eligiendo, setEligiendo] = useState<string | null>(null);
  /** Una apartada pasa a ser «la buena» (y, con `escuchar`, suena la canción desde ahí) */
  const elegirGuardada = async (id: string, escuchar: boolean) => {
    if (!pistas || eligiendo !== null) return;
    pararEscucha();
    setEligiendo(id);
    const motivo = await pistas.tomas.elegir(id);
    setEligiendo(null);
    setEstadoToma(motivo);
    if (motivo || !escuchar) return;
    setVerTomas(false);
    void pistas.tomas.escuchar(id);
  };
  const tambienGuardada = async (id: string) => {
    if (!pistas || eligiendo !== null) return;
    setEligiendo(id);
    const motivo = await pistas.tomas.tambien(id);
    setEligiendo(null);
    setEstadoToma(motivo ?? "Ya suena también, como otra capa.");
  };
  const escucharGuardada = (id: string) => {
    pararEscucha();
    setVerTomas(false);
    void pistas?.tomas.escuchar(id);
  };
  const ocupadoToma = !!estadoToma?.startsWith("Preparando");
  const exportarGuardada = async (t: TomaCancion) => {
    if (!pistas) return;
    setEstadoToma(`Preparando la ${t.nombre.toLowerCase()}…`);
    try {
      await guardarToma({ id: t.id, nombre: t.nombre, toma: await pistas.tomas.leer(t.id) }, false);
    } catch (e) {
      setEstadoToma((e as Error).message || "No se ha podido preparar el archivo.");
    }
  };
  const gruposTomas: TomaCancion[][] = [];
  {
    const porGrupo = new Map<string, TomaCancion[]>();
    for (const t of pistas?.tomas.lista ?? []) {
      const ya = porGrupo.get(grupoDeToma(t));
      if (ya) ya.push(t);
      else {
        const nuevo = [t];
        porGrupo.set(grupoDeToma(t), nuevo);
        gruposTomas.push(nuevo);
      }
    }
    for (const g of gruposTomas) g.sort((a, b) => a.creada - b.creada);
    gruposTomas.sort((a, b) => Math.min(...a.map((t) => t.desde)) - Math.min(...b.map((t) => t.desde)));
  }
  /** «Estribillo · de 0:45 a 1:20» (la parte marcada en la que empieza, si la hay) */
  const etiquetaGrupo = (ts: TomaCancion[]) => {
    const ini = Math.min(...ts.map((t) => t.desde)) / FRECUENCIA;
    const fin = Math.max(...ts.map((t) => t.desde + t.frames)) / FRECUENCIA;
    const parte = (pistas?.tomas.partes ?? []).filter((m) => m.segundo <= ini + 1).pop();
    return `${parte ? `${parte.nombre} · ` : ""}de ${formatoTiempo(ini)} a ${formatoTiempo(fin)}`;
  };
  /** Una que suena (en un grupo de varias, «la buena»): volumen, silencio, a tiempo, compartir… */
  const filaQueSuena = (tc: TomasDeCancion, t: TomaCancion, enGrupo: boolean) => (
    <li key={t.id} className={`toma-fila toma-anadida${t.silencio ? " callada" : ""}${enGrupo ? " buena" : ""}`}>
      {enGrupo && <span className="toma-estrella">★ La buena</span>}
      {nombrando?.id === t.id ? (
        <input
          className="toma-nombre-campo"
          value={nombrando.texto}
          maxLength={40}
          autoFocus
          aria-label="Nombre de la toma"
          onChange={(e) => setNombrando({ id: t.id, texto: e.target.value })}
          onBlur={guardarNombreToma}
          onKeyDown={(e) => {
            if (e.key === "Enter") guardarNombreToma();
            else if (e.key === "Escape") setNombrando(null);
          }}
        />
      ) : (
        <button type="button" className="toma-nombre toma-nombre-boton" onClick={() => setNombrando({ id: t.id, texto: t.nombre })} aria-label={`Cambiar el nombre de ${t.nombre}`}>
          {t.nombre}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 20h4l10-10-4-4L4 16v4zM13 7l4 4" />
          </svg>
        </button>
      )}
      <span className="toma-dur">
        {t.musico && t.musico.uid !== tc.proyecto?.yo ? (
          <span className="toma-de">de {t.musico.nombre.split(" ")[0] || "otro músico"}</span>
        ) : (
          t.proyecto && <span className={`toma-de${t.proyecto.autor === tc.proyecto?.yo ? " tuya" : ""}`}>{t.proyecto.autor === tc.proyecto?.yo ? "Compartida" : `de ${t.proyecto.autorNombre}`}</span>
        )}
        desde {formatoTiempo(t.desde / FRECUENCIA)} · dura {formatoTiempo(t.frames / FRECUENCIA)}
      </span>
      <span className="toma-botones">
        <button type="button" className="boton-secundario toma-boton" onClick={() => escucharGuardada(t.id)}>
          Escuchar
        </button>
        <button type="button" className="boton-secundario toma-boton" aria-pressed={t.silencio} onClick={() => tc.onSilencio(t.id)}>
          {t.silencio ? "Callada" : "Suena"}
        </button>
        {tc.proyecto && !tc.proyecto.alDia && !t.proyecto && (
          <button type="button" className="boton-secundario toma-boton toma-compartir" disabled={compartiendo !== null} onClick={() => void compartirAnadida(t.id)}>
            {compartiendo === t.id ? "Compartiendo…" : "Compartir con el proyecto"}
          </button>
        )}
        <button type="button" className="boton-secundario toma-boton" onClick={() => void exportarGuardada(t)} disabled={ocupadoToma}>
          Exportar sola
        </button>
        {(!t.proyecto || !tc.proyecto || t.proyecto.autor === tc.proyecto.yo || tc.proyecto.dueno === tc.proyecto.yo) && (
          <button
            type="button"
            className={`boton-texto peligro toma-boton${borrarArmado === t.id ? " armado" : ""}`}
            onClick={() => borrarAnadida(t.id)}
            aria-label={borrarArmado === t.id ? (t.proyecto || tc.proyecto?.alDia ? `Sí, borrar ${t.nombre} de la canción y del proyecto` : `Sí, borrar ${t.nombre} de la canción`) : `Borrar ${t.nombre} de la canción`}
          >
            {borrarArmado === t.id ? (t.proyecto || tc.proyecto?.alDia ? "¿Seguro? Se borra para todos" : "¿Seguro? Borrar") : "Borrar"}
          </button>
        )}
      </span>
      <label className="toma-volumen">
        <span>Volumen</span>
        <input type="range" min={0} max={1.5} step={0.01} value={Math.min(1.5, t.volumen)} onChange={(e) => tc.onVolumen(t.id, Number(e.target.value))} aria-label={`Volumen de ${t.nombre}`} />
        <output>{Math.round(t.volumen * 100)} %</output>
      </label>
      <div className="toma-mover" role="group" aria-label={`Mover ${t.nombre}`}>
        <span>A tiempo</span>
        <button type="button" className="boton-secundario toma-boton" onClick={() => tc.onMover(t.id, -10)} disabled={(t.movida ?? 0) <= -500} aria-label="Que suene 10 milisegundos antes">
          ◀ Antes
        </button>
        <output>{t.movida ? `${t.movida > 0 ? "+" : "−"}${Math.abs(t.movida)} ms` : "en su sitio"}</output>
        <button type="button" className="boton-secundario toma-boton" onClick={() => tc.onMover(t.id, 10)} disabled={(t.movida ?? 0) >= 500} aria-label="Que suene 10 milisegundos después">
          Después ▶
        </button>
        {!!t.movida && (
          <button type="button" className="boton-texto toma-boton" onClick={() => tc.onMover(t.id, 0)}>
            Como estaba
          </button>
        )}
      </div>
    </li>
  );
  /** Una apartada en su grupo: se guarda sin sonar */
  const filaAparte = (tc: TomasDeCancion, t: TomaCancion) => (
    <li key={t.id} className="toma-fila toma-aparte">
      {nombrando?.id === t.id ? (
        <input
          className="toma-nombre-campo"
          value={nombrando.texto}
          maxLength={40}
          autoFocus
          aria-label="Nombre de la toma"
          onChange={(e) => setNombrando({ id: t.id, texto: e.target.value })}
          onBlur={guardarNombreToma}
          onKeyDown={(e) => {
            if (e.key === "Enter") guardarNombreToma();
            else if (e.key === "Escape") setNombrando(null);
          }}
        />
      ) : (
        <button type="button" className="toma-nombre toma-nombre-boton" onClick={() => setNombrando({ id: t.id, texto: t.nombre })} aria-label={`Cambiar el nombre de ${t.nombre}`}>
          {t.nombre}
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 20h4l10-10-4-4L4 16v4zM13 7l4 4" />
          </svg>
        </button>
      )}
      <span className="toma-dur">
        desde {formatoTiempo(t.desde / FRECUENCIA)} · dura {formatoTiempo(t.frames / FRECUENCIA)}
      </span>
      <span className="toma-botones">
        <button type="button" className="boton-principal toma-boton" onClick={() => void elegirGuardada(t.id, false)} disabled={eligiendo !== null}>
          {eligiendo === t.id ? "Poniéndola…" : "★ Que sea la buena"}
        </button>
        <button type="button" className="boton-secundario toma-boton" onClick={() => void elegirGuardada(t.id, true)} disabled={eligiendo !== null}>
          Escuchar
        </button>
        <button type="button" className="boton-secundario toma-boton" onClick={() => void tambienGuardada(t.id)} disabled={eligiendo !== null}>
          Que suene también
        </button>
        <button type="button" className="boton-secundario toma-boton" onClick={() => void exportarGuardada(t)} disabled={ocupadoToma}>
          Exportar sola
        </button>
        {(!t.proyecto || !tc.proyecto || t.proyecto.autor === tc.proyecto.yo || tc.proyecto.dueno === tc.proyecto.yo) && (
          <button
            type="button"
            className={`boton-texto peligro toma-boton${borrarArmado === t.id ? " armado" : ""}`}
            onClick={() => borrarAnadida(t.id)}
            aria-label={borrarArmado === t.id ? (t.proyecto || tc.proyecto?.alDia ? `Sí, borrar ${t.nombre} de la canción y del proyecto` : `Sí, borrar ${t.nombre} de la canción`) : `Borrar ${t.nombre} de la canción`}
          >
            {borrarArmado === t.id ? (t.proyecto || tc.proyecto?.alDia ? "¿Seguro? Se borra para todos" : "¿Seguro? Borrar") : "Borrar"}
          </button>
        )}
      </span>
    </li>
  );
  // Añadir una toma a la canción: se queda con ella y suena como una pista más
  const [anadiendo, setAnadiendo] = useState<number | null>(null);
  const anadirACancion = async (g: TomaGuardada) => {
    if (!pistas || anadiendo !== null) return;
    pararEscucha();
    setAnadiendo(g.id);
    setEstadoToma(`Guardando la ${g.nombre.toLowerCase()} con la canción…`);
    const r = await pistas.tomas.grabar(g.toma, encima === "capa");
    setAnadiendo(null);
    if ("error" in r) return setEstadoToma(r.error);
    if (preparada?.id === g.id) setPreparada(null);
    setTomas((ts) => ts.filter((x) => x.id !== g.id));
    setEstadoToma("Guardada: ya suena con la canción, también fuera de la Mesa.");
  };

  // Con ratón, al pasar por un botón o un mando sale lo que hace (su nombre para el lector de pantalla),
  // como en cualquier programa. Solo los que no traen su propio aviso; el marcado se pone al día si cambia.
  const avisoDelRaton = (e: { target: EventTarget }) => {
    const el = e.target instanceof Element ? e.target.closest("button, [role='slider'], [role='switch']") : null;
    if (!(el instanceof HTMLElement)) return;
    const nombre = el.getAttribute("aria-label");
    if (!nombre || (el.title && !el.dataset.avisoRaton)) return;
    el.title = nombre;
    el.dataset.avisoRaton = "1";
  };

  // ---------- Aviso de mezcla: cuando un instrumento tapa a otro ----------
  // Mientras suena la canción se mira la energía de cada pista (tras su fader) en los graves (donde
  // se pisan el bajo y la batería) y en los medios (donde la guitarra, el piano o el resto tapan la
  // voz). Si el choque dura un par de segundos, un consejo en la pantalla; el mismo no se repite enseguida.
  const [consejo, setConsejo] = useState<string | null>(null);
  // Venir de «● Grabar» (vista de pistas): REC se ilumina unos segundos para que se vea dónde se graba
  const [llamandoRec, setLlamandoRec] = useState(false);
  const llamarRec = pistas?.llamarRec;
  useEffect(() => {
    if (!llamarRec || Date.now() - llamarRec > 4000) return;
    setLlamandoRec(true);
    const t = setTimeout(() => setLlamandoRec(false), 7000);
    return () => clearTimeout(t);
  }, [llamarRec]);
  useEffect(() => {
    if (!conPistas || !tocandoCancion) return;
    const suave: { graves: number; medios: number }[] = [];
    const seguidos = new Map<string, number>();
    const ultimaVez = new Map<string, number>();
    let ticks = 0;
    let borrar: ReturnType<typeof setTimeout> | null = null;
    const banda = (d: Float32Array, hz: number, desde: number, hasta: number) => {
      let p = 0;
      let n = 0;
      for (let k = Math.max(1, Math.floor(desde / hz)); k <= Math.min(d.length - 1, Math.ceil(hasta / hz)); k++) {
        p += Math.pow(10, d[k] / 10);
        n++;
      }
      return n ? 10 * Math.log10(p / n + 1e-12) : -120;
    };
    const id = setInterval(() => {
      const e = ultimasPistas.current?.espectros();
      const nombres = ultimasPistas.current?.conArticulo;
      if (!e || !nombres) return;
      ticks++;
      e.datos.forEach((d, i) => {
        const g = banda(d, e.hz, 40, 160);
        const m = banda(d, e.hz, 800, 3500);
        const a = suave[i];
        suave[i] = a ? { graves: a.graves * 0.7 + g * 0.3, medios: a.medios * 0.7 + m * 0.3 } : { graves: g, medios: m };
      });
      if (ticks < 8 || suave.length < 6) return;
      // Los choques de ahora (con su fuerza)
      const ahora: { clave: string; fuerza: number; texto: string }[] = [];
      const voz = suave[0].medios;
      if (voz > -75) {
        for (const j of [1, 4, 5]) {
          const exceso = suave[j].medios - voz;
          if (exceso > 4) {
            const quien = nombres[j];
            ahora.push({ clave: `voz-${j}`, fuerza: exceso, texto: `${quien[0].toUpperCase()}${quien.slice(1)} tapa la voz: baja ${quien} o sus agudos (HIGH)` });
          }
        }
      }
      const [bajo, bateria] = [suave[2].graves, suave[3].graves];
      if (bajo > -48 && bateria > -48 && Math.abs(bajo - bateria) < 3) {
        ahora.push({ clave: "graves", fuerza: 3, texto: "El bajo y la batería se pisan en los graves: baja los graves (LOW) de uno de los dos" });
      }
      // Que dure 2 s (8 vueltas) y que no se haya dicho en los últimos 25 s
      const claves = new Set(ahora.map((c) => c.clave));
      for (const k of [...seguidos.keys()]) if (!claves.has(k)) seguidos.delete(k);
      const t = performance.now();
      let elegido: (typeof ahora)[number] | null = null;
      for (const c of ahora) {
        const veces = (seguidos.get(c.clave) ?? 0) + 1;
        seguidos.set(c.clave, veces);
        if (veces < 8 || t - (ultimaVez.get(c.clave) ?? -1e9) < 25000) continue;
        if (!elegido || c.fuerza > elegido.fuerza) elegido = c;
      }
      if (!elegido) return;
      ultimaVez.set(elegido.clave, t);
      setConsejo(elegido.texto);
      if (borrar) clearTimeout(borrar);
      borrar = setTimeout(() => setConsejo(null), 6000);
    }, 250);
    return () => {
      clearInterval(id);
      if (borrar) clearTimeout(borrar);
      setConsejo(null);
    };
  }, [conPistas, tocandoCancion]);

  // Espacio mientras grabas (o cuenta para grabar): para de grabar, como en Logic (antes de que lo oiga
  // el reproductor, que si no pararía solo la canción)
  const pararAhora = useRef<(() => void) | null>(null);
  useEffect(() => {
    pararAhora.current = grabando || cuenta !== null ? () => void parar() : null;
  });
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!pararAhora.current || !esEspacioParaTocar(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) pararAhora.current();
    };
    document.addEventListener("keydown", tecla, true);
    return () => document.removeEventListener("keydown", tecla, true);
  }, []);

  // «?»: qué hace cada mando
  const [verAyuda, setVerAyuda] = useState(false);
  useEffect(() => {
    if (!verAyuda) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setVerAyuda(false);
    };
    document.addEventListener("keydown", tecla, true);
    return () => document.removeEventListener("keydown", tecla, true);
  }, [verAyuda]);

  // ---------- Ajuste automático de la ganancia (TRIM) de una entrada ----------
  // Tocas fuerte 5 segundos; se mide el pico más alto de lo que entra (antes del TRIM) y se deja el
  // TRIM para que ese pico quede en PICO_OBJETIVO: margen para los efectos y sin saturar.
  const [autoGanancia, setAutoGanancia] = useState<{ canal: 0 | 1; quedan: number; nivel: number; error?: string } | null>(null);
  const relojAuto = useRef<ReturnType<typeof setInterval> | null>(null);
  const pararAuto = () => {
    if (relojAuto.current) clearInterval(relojAuto.current);
    relojAuto.current = null;
  };
  const ajustarGanancia = async (canal: 0 | 1, elegido = false) => {
    pararAuto();
    setAbierta(null);
    if (mesa.estado !== "encendida") {
      if (!elegido && !modo) return setPideModo({ que: "ganancia", canal });
      const r = await mesa.encender(conSolo(ajustes), { unaEntrada: conUnaEntrada(leerModoGrabar()) });
      if (r !== "encendida") return setAutoGanancia({ canal, quedan: 0, nivel: 0, error: "No se ha podido abrir la entrada: mira el permiso del micro." });
      setRetraso(mesa.retrasoMs());
    }
    const ganancia = ajustes.canales[canal].ganancia;
    let maximo = 0;
    let pasos = 0;
    const TOTAL = 100; // 5 s, cada 50 ms
    setAutoGanancia({ canal, quedan: 5, nivel: 0 });
    relojAuto.current = setInterval(() => {
      // El medidor está tras el TRIM: se quita lo que suma ahora para tener lo que entra de verdad
      const pico = (mesa.niveles().canales[canal] ?? 0) / Math.pow(10, ganancia / 20);
      maximo = Math.max(maximo, pico);
      pasos++;
      setAutoGanancia({ canal, quedan: Math.ceil((TOTAL - pasos) / 20), nivel: Math.min(1, pico) });
      if (pasos < TOTAL) return;
      pararAuto();
      const entra = 20 * Math.log10(Math.max(maximo, 1e-6));
      if (entra < -60) {
        setAutoGanancia({ canal, quedan: 0, nivel: 0, error: "No llega sonido por esta entrada: mira el cable, el volumen de la guitarra o del micro y la entrada elegida en Ajustes." });
        return;
      }
      const nueva = Math.max(-20, Math.min(GANANCIA_MAX_ENTRADA, Math.round(PICO_OBJETIVO - entra)));
      cambiarEntrada(canal, (x) => ({ ...x, ganancia: nueva }));
      setAutoGanancia(null);
      leer(`Entrada ${canal + 1}`, `Ganancia ajustada: ${nueva > 0 ? "+" : ""}${nueva} dB`);
    }, 50);
  };
  useEffect(() => () => pararAuto(), []);

  // El tamaño de la consola, para escalar la grabadora y la mesa
  const raiz = useRef<HTMLDivElement>(null);
  const [tam, setTam] = useState<Tam | null>(null);
  const medido = useRef<Tam | null>(null);
  // La vista (móvil) se acerca y se aleja con suavidad solo al tocar una parte o al volver; si lo que
  // cambia es el tamaño de la pantalla (al girar el móvil), se recoloca de golpe
  const [suave, setSuave] = useState(false);
  // Con la grabadora o la mesa de cerca y la vista ya quieta, la capa entera se deja preparada
  // (will-change, en mesa.css): pasar de una a otra es entonces mover una imagen que ya está pintada.
  // Sin esto, el móvil pintaba la parte que entra sobre la marcha y el paso iba a tirones. Solo se
  // fija con la vista en su tamaño mayor (así queda pintada con todo su detalle) y se suelta al
  // alejarse o al acercarse al selector, que se pintan a otro tamaño.
  const [fija, setFija] = useState(false);
  // Lo que no está a la vista deja de moverse: las agujas, el contador y las bobinas de la grabadora
  // con la mesa de cerca; las luces de la mesa con la grabadora de cerca. Se duerme un momento después
  // de que la vista se haya ido de allí (que no se vea pararse mientras se aleja) y despierta en cuanto
  // se toca para moverla.
  const [dormida, setDormida] = useState<Fuera>(null);
  // Se mide antes de pintar, y hasta entonces no se pinta nada: si no, en el móvil salía un instante
  // la vista del ordenador (un salto) y la grabadora y la mesa se montaban dos veces
  useLayoutEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const medir = () => {
      const marco = (el.offsetParent as HTMLElement | null) ?? el;
      const t: Tam = {
        w: el.clientWidth,
        h: el.clientHeight,
        tactil: matchMedia("(pointer: coarse)").matches,
        x0: el.offsetLeft,
        y0: el.offsetTop,
        ancho: marco.clientWidth,
        alto: marco.clientHeight,
      };
      const a = medido.current;
      if (a && (Object.keys(t) as (keyof Tam)[]).every((k) => a[k] === t[k])) return;
      medido.current = t;
      setSuave(false);
      setFija(false);
      setTam(t);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const W = tam?.w ?? 900;
  const H = tam?.h ?? 640;
  // Pantalla bajita (el móvil tumbado): juntas no se ven; primero las dos en pequeño y, al tocar
  // una, la vista se acerca a ella (tocar fuera de los mandos regresa a las dos)
  const partido = H < 520;
  // Al poner otra canción desde la placa de la grabadora, la Mesa se vuelve a montar con ella: si
  // estabas viendo la grabadora en grande (o su selector de cerca), sigues ahí
  const [parte, setParte] = useState<Parte>(() => seguirEn ?? "las-dos");
  // Las primeras veces que te acercas: cómo se vuelve (un letrero que se va solo). 0: no se ve;
  // cada vez que toca enseñarlo, un número nuevo (así su reloj vuelve a empezar).
  const [verComoVolver, setVerComoVolver] = useState(0);
  const decirComoVolver = (hace: boolean) => {
    const si = hace && tocaDecirComoVolver();
    setVerComoVolver((n) => (si ? n + 1 : 0));
  };
  useEffect(() => {
    if (!verComoVolver) return;
    const t = setTimeout(() => setVerComoVolver(0), PISTA_MS);
    return () => clearTimeout(t);
  }, [verComoVolver]);
  const escena = useRef<HTMLDivElement>(null);
  const irA = (p: Parte) => {
    // La vista empieza a moverse en el mismo toque: a la capa se le pone ya su encuadre. Lo demás
    // (qué parte se puede tocar, qué se duerme, los letreros) es repintar media Mesa, y en un móvil
    // eso tardaba lo bastante para que el movimiento arrancara tarde: se deja para después, a ratos,
    // con la vista ya de camino (startTransition).
    const destino = camara?.encuadres[p];
    const capa = escena.current;
    if (capa && destino) {
      capa.classList.add("suave");
      capa.style.transform = transformDe(destino);
    }
    startTransition(() => {
      setSuave(true);
      setParte(p);
      setDormida(null);
      if (p !== "cinta" && p !== "mesa") setFija(false);
      decirComoVolver(p !== "las-dos");
    });
  };
  useEffect(() => {
    seguirEn = null;
  }, []);
  // En la mesa en grande, tocar un canal lo abre a toda pantalla (CanalGrande)
  const [canalAbierto, setCanalAbierto] = useState<number | null>(null);
  const vista = partido ? (parte === "mesa" && canalAbierto !== null ? "canal" : parte) : "juntas";
  const abrirCanal = (i: number) => {
    setCanalAbierto(i);
    decirComoVolver(true);
  };
  // Volver, paso a paso: del canal a la mesa, del selector a la grabadora entera y de ahí a las dos
  const atras = () => {
    if (canalAbierto === null) return irA(parte === "placa" ? "cinta" : "las-dos");
    setCanalAbierto(null);
    decirComoVolver(false);
  };
  // Con la grabadora o la mesa de cerca, la otra asoma por un borde (cf-paso, en Pieza)
  const otra = vista === "cinta" ? "mesa" : vista === "mesa" ? "cinta" : null;
  // Los gestos de la vista acercada, sin botones:
  //  - tocar en cualquier sitio que no sea un mando: volver un paso (como alejarse). Tiene que ser un
  //    toque (no un arrastre que acaba ahí) y caer fuera de los mandos;
  //  - pasar de la grabadora a la mesa (o al revés): tocar la franja por la que asoma, o deslizar el
  //    dedo desde ella, o deslizarlo hacia arriba o hacia abajo desde cualquier sitio, también sobre
  //    un canal de la mesa o una tecla (lo pidió así: «poder tocar en cualquier lugar de la mesa»).
  //    Solo no vale sobre lo que se maneja arrastrando (SE_ARRASTRA): ahí el dedo mueve el mando.
  //    Basta el gesto: la vista va sola, no hay que llevarla con el dedo.
  // Un toque se atiende en el «clic» (lo último que llega) y un deslizamiento al levantar el dedo.
  // Tras un deslizamiento, el clic que pueda llegar detrás se descarta: con la vista ya cambiada
  // caería sobre lo que hay ahora bajo el dedo (un canal de la mesa, que se abriría solo).
  const bajo = useRef<{ x: number; y: number; paso: boolean; arrastra: boolean } | null>(null);
  const deslizado = useRef(-1e9);
  const gestos = {
    onClickCapture: (e: React.MouseEvent) => {
      if (e.timeStamp - deslizado.current > 500) return;
      e.stopPropagation();
      e.preventDefault();
    },
    onPointerDown: (e: React.PointerEvent) => {
      const el = e.target as Element;
      // (de lejos, las partes enteras ya tienen su toque)
      bajo.current = !e.isPrimary || el.closest(".cf-parte") ? null : { x: e.clientX, y: e.clientY, paso: !!el.closest(".cf-paso"), arrastra: !!el.closest(SE_ARRASTRA) };
    },
    onPointerUp: (e: React.PointerEvent) => {
      const b = bajo.current;
      if (!b || !e.isPrimary || !otra) return;
      const dx = Math.abs(e.clientX - b.x);
      const dy = Math.abs(e.clientY - b.y);
      // Desde la franja vale deslizar hacia donde sea; fuera de ella, hacia arriba o hacia abajo
      const desliza = b.paso ? Math.hypot(dx, dy) > TOQUE_PX : dy >= DESLIZAR_PX && dy > 1.5 * dx && !b.arrastra;
      if (!desliza) return;
      bajo.current = null;
      deslizado.current = e.timeStamp;
      irA(otra);
    },
    onClick: (e: React.MouseEvent) => {
      const b = bajo.current;
      bajo.current = null;
      if (vista === "juntas" || vista === "las-dos" || !b) return;
      // Un toque en la franja por la que asoma la otra parte
      if (b.paso) {
        if (otra) irA(otra);
        return;
      }
      if (Math.hypot(e.clientX - b.x, e.clientY - b.y) > TOQUE_PX || !esFuera(b.x, b.y)) return;
      atras();
    },
  };
  // El canal en grande va encima de la mesa (que sigue debajo, sin desmontarse): su luz de nivel
  const enCanal = useRef<HTMLDivElement>(null);
  // Juntas: la grabadora sobre la mesa, como una sola pieza (PIEZA), lo más grande que quepa; si así
  // queda demasiado pequeña, más grande y se desliza
  const escala = Math.min(1, Math.max(Math.min(W / ANCHO_MESA, H / PIEZA.alto), tam?.tactil ? 0.5 : 0.42));
  // En el móvil tumbado: las dos en pequeño y, al tocar una, la vista se acerca a ella (camaraDe)
  const camara = partido && tam ? camaraDe(tam) : null;
  const encuadre = camara?.encuadres[parte];
  // El estuche del disco de Galileo en el escritorio (solo si hay canciones suyas y selector donde ponerlas)
  const hayDisco = !!canciones && DISCO.temas.length > 0;
  const estuche = !hayDisco || !tam ? null : camara ? estucheEnCapa(camara.fondo) : estucheJuntas(tam, ANCHO_MESA * escala, PIEZA.alto * escala);
  // Guardado el disco: la canción elegida se pone en la grabadora (en el móvil, la vista va a ella)
  const alGuardarDisco = (poner?: Cancion) => {
    setDisco(null);
    if (!poner || !canciones) return;
    if (partido) {
      seguirLuegoEn("cinta");
      if (parte !== "cinta") irA("cinta");
    }
    canciones.onElegir(poner);
  };
  // El «atrás» del aparato (lib/atras), paso a paso como tocar fuera: del canal a la mesa y del
  // selector a la grabadora; y de la grabadora o la mesa, a las dos
  usePasoAtras(partido && parte !== "las-dos", 3, () => irA("las-dos"));
  usePasoAtras(vista === "placa" || vista === "canal", 4, atras);

  // Con la vista ya quieta: qué se duerme y si la capa se deja preparada (ver «dormida» y «fija»)
  const fuera: Fuera = !partido ? null : parte === "mesa" ? "cinta" : parte === "cinta" ? "mesa" : parte === "placa" ? "mesa-y-vu" : null;
  const zVista = encuadre?.z ?? 0;
  const zMayor = camara ? Math.max(camara.encuadres.cinta.z, camara.encuadres.mesa.z) : 0;
  useEffect(() => {
    const t = setTimeout(() => {
      setDormida(fuera);
      if (fuera === "cinta" || fuera === "mesa") {
        if (zVista >= zMayor - 1e-6) setFija(true);
      } else setFija(false);
    }, ASENTAR_MS);
    return () => clearTimeout(t);
  }, [fuera, zVista, zMayor]);
  const medida = tam !== null;
  const sinLuces = dormida === "mesa" || dormida === "mesa-y-vu";
  const sinAgujas = dormida === "cinta" || dormida === "mesa-y-vu";

  // Los medidores, sin pasar por React: las entradas si la Mesa está encendida y las pistas siempre.
  // Van a unos 30 por segundo (de sobra para el ojo) y solo se escribe lo que cambia: pintarlos en
  // cada fotograma era, con la canción sonando, lo que más frenaba la Mesa en un móvil modesto (la
  // altura de 9 luces y 10 agujas, 60 o 120 veces por segundo).
  useEffect(() => {
    // (hasta que la consola se ha medido no hay grabadora ni mesa pintadas: no hay a quién mover)
    if (!medida || (!encendida && !conPistas)) return;
    // Las luces de nivel de la mesa (en la ranura de cada fader); ninguna si la mesa no está a la vista
    const luz = (id: string) => (sinLuces ? null : ((vista === "canal" ? enCanal : abajo).current?.querySelector<HTMLSpanElement>(`[data-medidor="${id}"]`) ?? null));
    const vistas = salidasVistas.split(",").map(Number);
    const luces = [luz("0"), luz("1")];
    const lucesPistas = vistas.map((s) => luz(String(2 + s)));
    const general = luz("general");
    // Las agujas de los VU de la grabadora, con su inercia (suben deprisa y bajan despacio); ninguna
    // si no están a la vista
    const agujas = VUS.map((_, i) => (sinAgujas ? null : (cinta.current?.querySelector<SVGGElement>(`[data-vu="${i}"]`) ?? null)));
    const hayQuePintar = !sinLuces || !sinAgujas;
    const angulos = VUS.map(() => VU_REPOSO);
    const escritos = VUS.map(() => "");
    // `pasos`: los fotogramas de 1/60 s que han pasado (la inercia no depende de la pantalla)
    const aguja = (i: number, pico: number, pasos: number) => {
      const el = agujas[i];
      if (!el) return;
      const objetivo = anguloVu(pico);
      angulos[i] += (objetivo - angulos[i]) * (1 - Math.pow(objetivo > angulos[i] ? 0.65 : 0.9, pasos));
      const giro = angulos[i].toFixed(1);
      if (giro === escritos[i]) return;
      escritos[i] = giro;
      el.setAttribute("transform", `rotate(${giro} ${VUS[i].eje[0]} ${VUS[i].eje[1]})`);
    };
    let raf = 0;
    const pintados = new Map<HTMLSpanElement, number>();
    const pintar = (el: HTMLSpanElement | null | undefined, v: number) => {
      if (!el) return;
      // En tantos por ciento enteros, y con la saturación en el bit de arriba
      const nivel = Math.round(Math.min(1, Math.sqrt(v)) * 100) + (v > 0.97 ? 1000 : 0);
      if (pintados.get(el) === nivel) return;
      pintados.set(el, nivel);
      el.style.setProperty("--nivel", `${nivel % 1000}%`);
      el.classList.toggle("satura", nivel >= 1000);
    };
    let antes = 0;
    const bucle = (ahora: number) => {
      raf = requestAnimationFrame(bucle);
      if (antes && ahora - antes < 30) return;
      const pasos = antes ? Math.min(8, (ahora - antes) / (1000 / 60)) : 1;
      antes = ahora;
      const e = encendida ? mesa.niveles() : null;
      const p = ultimasPistas.current?.niveles();
      pintar(luces[0], e?.canales[0] ?? 0);
      pintar(luces[1], e?.canales[1] ?? 0);
      vistas.forEach((s, k) => pintar(lucesPistas[k], p?.pistas[s] ?? 0));
      pintar(general, Math.max(e?.general ?? 0, p?.general ?? 0));
      aguja(0, e?.canales[0] ?? 0, pasos);
      aguja(1, e?.canales[1] ?? 0, pasos);
      for (let k = 0; k < CANALES_BANCO; k++) aguja(2 + k, p?.pistas[vistas[k] ?? -1] ?? 0, pasos);
      aguja(8, Math.max(e?.izq ?? 0, p?.izq ?? 0), pasos);
      aguja(9, Math.max(e?.der ?? 0, p?.der ?? 0), pasos);
    };
    if (hayQuePintar) raf = requestAnimationFrame(bucle);
    const volver = () => void mesa.reanudar();
    document.addEventListener("visibilitychange", volver);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", volver);
      [...luces, ...lucesPistas, general].forEach((el) => el?.style.setProperty("--nivel", "0%"));
      agujas.forEach((el, i) => el?.setAttribute("transform", `rotate(${VU_REPOSO} ${VUS[i].eje[0]} ${VUS[i].eje[1]})`));
    };
    // «medida»: en el ordenador la vista es la misma antes y después de medir, y sin esto las agujas
    // y las luces se buscaban cuando aún no estaban pintadas y ya no se movían (fallo desde la v109,
    // al entrar en la Mesa con la canción ya puesta)
  }, [encendida, conPistas, vista, sinLuces, sinAgujas, medida, salidasVistas]);

  // Escape: en una parte en grande, vuelve a las dos (antes de que lo oiga el estudio)
  useEffect(() => {
    if (vista === "juntas" || vista === "las-dos") return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".hoja")) return;
      e.stopImmediatePropagation();
      if (vista === "canal") setCanalAbierto(null);
      else {
        setSuave(true);
        setParte(vista === "placa" ? "cinta" : "las-dos");
        setDormida(null);
        if (vista !== "placa") setFija(false);
      }
    };
    document.addEventListener("keydown", tecla, true);
    return () => document.removeEventListener("keydown", tecla, true);
  }, [vista]);

  // Escape cierra primero la hoja de efectos (antes de que lo oiga el estudio)
  useEffect(() => {
    if (abierta === null) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setAbierta(null);
    };
    document.addEventListener("keydown", tecla, true);
    return () => document.removeEventListener("keydown", tecla, true);
  }, [abierta]);

  const estadoTexto = encendida
    ? `${mesa.nombreEntrada || "Entrada"} · ${entradas === 1 ? (mesa.juntadas ? "1 entrada (tu micro manda lo mismo por los dos lados)" : "1 entrada") : "2 entradas"}`
    : estado === "abriendo"
      ? "Abriendo la entrada…"
      : estado === "denegada"
        ? "Sin permiso para el micro"
        : estado === "error" || estado === "sin-soporte"
          ? "Sin entrada de audio"
          : conPistas
            ? "Entradas apagadas"
            : "Apagada";

  // Lo que enseña la pantalla de la grabadora: el mando que se mueve o cómo están las entradas
  const aviso = lectura
    ? `${lectura.donde} · ${lectura.texto}`
    : llamandoRec && !grabando && cuenta === null
      ? "● Pulsa REC para grabar lo que tocas"
      : consejo
      ? `Consejo · ${consejo}`
      : cuenta !== null
        ? `● Prepárate: ${cuenta}…${avisoRec ? ` · ${avisoRec}` : ""}`
        : grabando
          ? `● Grabando lo que tocas (REC para parar)${avisoRec ? ` · ${avisoRec}` : ""}`
          : avisoRec
            ? `REC · ${avisoRec}`
            : pistas?.transporte.error
              ? `No se ha podido abrir la canción · ${pistas.transporte.error}`
              : pistas?.transporte.cargando
                ? pistas.transporte.esperaTocar
                  ? "Cargando la canción… sonará en cuanto esté lista"
                  : "Cargando la canción…"
                : encendida
                  ? `${estadoTexto}${!oirse ? (modo === "sin" ? " · sin interfaz: no te oyes al grabar" : " · sin oírte en los cascos") : retraso !== null ? ` · retraso ≈ ${retraso} ms` : ""}`
                  : estado !== "apagada"
                    ? estadoTexto
                    : conPistas
                      ? null
                      : "Toca INPUT 1 para encender las entradas · REC graba lo que tocas";

  const musicoAbierto = abierta?.tipo === "musico" ? (musicos?.find((m) => m.clave === abierta.clave) ?? null) : null;
  const tituloHoja = !abierta ? "" : abierta.tipo === "entrada" ? `la entrada ${abierta.i + 1}` : abierta.tipo === "musico" ? `«${musicoAbierto?.nombre ?? ""}»` : (pistas?.conArticulo[abierta.i] ?? "");

  const entrada = (i: 0 | 1): CanalFoto => {
    const c = ajustes.canales[i];
    return {
      nombre: `Entrada ${i + 1}`,
      titulo: `la entrada ${i + 1}`,
      c,
      // (hasta +40: un micro USB entra flojo y hay que subirlo mucho)
      ganancia: { min: -20, max: GANANCIA_MAX_ENTRADA },
      volumen: c.volumen,
      silencio: c.silencio,
      solo: soloEntradas[i],
      nFx: efectosActivos(c) + (ajustes.equipos[i] ? 1 : 0),
      onCanal: (f) => cambiarEntrada(i, f),
      onVolumen: (volumen) => cambiarEntrada(i, (x) => ({ ...x, volumen })),
      onSilencio: () => cambiarEntrada(i, (x) => ({ ...x, silencio: !x.silencio })),
      onSolo: () => setSoloEntradas((s) => (i === 0 ? [!s[0], s[1]] : [s[0], !s[1]])),
      onEfectos: () => setAbierta({ tipo: "entrada", i }),
      medidor: i,
    };
  };
  // Sin canción, los canales de las pistas están igualmente en la mesa, en reposo y ocultos bajo su
  // tapa (MesaFoto): al poner la primera canción ya están montados, como al cambiar de una a otra
  const pista = (j: number): CanalFoto => {
    if (!pistas || j >= n)
      return {
        nombre: PISTAS[j].nombre,
        titulo: PISTAS[j].conArticulo,
        c: AJUSTES_PISTA,
        ganancia: { min: -12, max: 12 },
        volumen: 1,
        silencio: false,
        solo: false,
        nFx: 0,
        onCanal: sinHacer,
        onVolumen: sinHacer,
        onSilencio: sinHacer,
        onSolo: sinHacer,
        onEfectos: sinHacer,
        medidor: 2 + j,
      };
    return {
      nombre: pistas.nombres[j],
      ...(pistas.propias ? { rotulo: pistas.nombres[j] } : {}),
      titulo: pistas.conArticulo[j],
      c: ajustesPistas[j],
      ganancia: { min: -12, max: 12 },
      volumen: pistas.volumen[j] * pistas.volumen[j],
      silencio: pistas.silencio[j],
      solo: pistas.solo[j],
      nFx: efectosActivos(ajustesPistas[j], true),
      onCanal: (f) => cambiarPista(j, f),
      onVolumen: (a) => pistas.onVolumen(j, Math.sqrt(a)),
      onSilencio: () => pistas.onSilencio(j),
      onSolo: () => pistas.onSolo(j),
      onEfectos: () => setAbierta({ tipo: "pista", i: j }),
      medidor: 2 + j,
    };
  };

  /** La pista de un músico, en uno de los seis canales */
  const deMusico = (m: CanalDeMusico): CanalFoto => ({
    nombre: m.nombre,
    rotulo: m.nombre,
    quien: m.quien,
    titulo: `«${m.nombre}»`,
    c: m.c,
    ganancia: { min: -12, max: 12 },
    volumen: m.c.volumen,
    silencio: m.c.silencio,
    solo: m.solo,
    nFx: efectosActivos(m.c, true),
    onCanal: m.onCanal,
    onVolumen: (volumen) => m.onCanal((x) => ({ ...x, volumen })),
    onSilencio: m.onSilencio,
    onSolo: m.onSolo,
    onEfectos: () => setAbierta({ tipo: "musico", clave: m.clave }),
    medidor: 2 + m.salida,
  });
  /** Dónde se ve lo que acaba de mover otro: en su canal o, si es del otro banco, en la tecla de ese banco */
  const dondeAjeno = (d: Ajeno["donde"]) => {
    if (typeof d === "number") return d >= 2 && banco > 0 ? ("cancion" as const) : d;
    if (d === "general") return d;
    const k = enBanco?.findIndex((m) => `m:${m.clave}` === d) ?? -1;
    return k >= 0 ? 2 + k : ("musicos" as const);
  };

  // En «¿En qué voz grabas?»: con el piano enchufado, dónde va lo suyo
  const avisoPiano =
    conPiano && pistas ? (
      <p className="toma-ayuda">
        Tienes el piano enchufado: lo que tocas en él se graba en <b>«{pistas.tomas.pistaPiano().nombre}»</b>, con sus notas. Aquí eliges dónde va lo que entre por la otra entrada.
      </p>
    ) : null;
  // (al cambiar de canción, la comparación A/B empieza de cero)
  const ab: ParAB = pistas && parAB.cancion === pistas.id ? parAB : { a: null, b: null };
  const propsCinta = {
    t: pistas?.transporte ?? null,
    aviso,
    contador: grabando && !conPistas ? transcurrido : null,
    rec: { grabando: !!grabando || cuenta !== null, ocupado: estado === "abriendo" || !!pistas?.transporte.cargando, onPulsar: () => void pulsarRec(), llama: llamandoRec },
    toma: (tomas.length > 0 || anadidas.length > 0) && !grabando && cuenta === null ? () => setVerTomas(true) : null,
    filas: pistas?.tomas.filas && !grabando && cuenta === null ? pistas.tomas.filas : null,
    mezclas: pistas?.mezclas
      ? {
          texto: (() => {
            if (!ab.a && !ab.b) return null;
            const suena = pistas.mezclas.queSuena();
            return suena && suena === ab.a ? "A" : suena && suena === ab.b ? "B" : null;
          })(),
          onAbrir: () => setVerMezclas(true),
        }
      : null,
    voz: pistas
      ? {
          texto: conPiano ? "PNO" : pistas.tomas.musico ? pistas.tomas.musico.corto : `V${pistas.tomas.vozRec + 1}`,
          nombre: conPiano ? pistas.tomas.pistaPiano().nombre : pistas.tomas.musico ? pistas.tomas.musico.nombre : pistas.tomas.voces[pistas.tomas.vozRec]?.nombre || `Voz ${pistas.tomas.vozRec + 1}`,
          libre: !grabando && cuenta === null,
          onAbrir: () => setVerVoces(true),
        }
      : null,
    metronomo: teclaMetro,
    onBucle: pistas ? () => setVerBucle(true) : undefined,
    onOrganizar: canciones ? () => setVerCarpetas(true) : undefined,
    alLeer: leer,
    canciones: canciones && {
      ...canciones,
      onElegir: (c: Cancion) => {
        seguirEn = parte === "cinta" || parte === "placa" ? parte : null;
        canciones.onElegir(c);
      },
    },
  };
  const propsMesa = {
    canales: [
      entrada(0),
      entrada(1),
      ...(enBanco
        ? Array.from({ length: CANALES_BANCO }, (_, k) => {
            const m = enBanco[k];
            return m ? deMusico(m) : null;
          })
        : PISTA_DE_CANAL.map(pista)),
    ],
    bancos: musicos
      ? {
          enMusicos: banco > 0,
          pagina: banco,
          paginas,
          hay: musicos.length,
          cambiando: cambiandoBanco,
          fuera: partido,
          onCancion: () => {
            verBanco(0);
            // (en el móvil, el aviso taparía las propias teclas)
            if (!partido) leer("Mesa", "Los canales de la canción");
          },
          // (otra vez: los seis siguientes, si hay más)
          onMusicos: () => {
            const b = banco === 0 ? 1 : (banco % paginas) + 1;
            verBanco(b);
            if (!partido) leer("Mesa", paginas > 1 ? `Los músicos · ${b} de ${paginas}` : "Los canales de los músicos");
          },
        }
      : undefined,
    sinEntrada2: encendida && entradas < 2,
    general: ajustes.general,
    onGeneral: (general: number) => cambiarGeneral({ ...ajustes, general }),
    maestros: ajustes.maestros,
    onMaestros: (maestros: AjustesMesa["maestros"]) => cambiarGeneral({ ...ajustes, maestros }),
    conCancion: conPistas,
    entradas: { encendidas: encendida, ocupadas: estado === "abriendo", onPulsar: () => void encender() },
    leer,
    ajenos: ajenos.map((a) => ({ ...a, donde: dondeAjeno(a.donde) })),
  };
  // El canal de al lado (saltando los de la canción si no hay canción: están en reposo, tapados). Tras el
  // último de la canción, en un equipo, siguen los de los músicos
  const hayCanal = (i: number) => i < 2 || conPistas;
  const sitios = [
    ...[0, 1].map((i) => ({ i, banco: 0 })),
    ...(conPistas ? PISTA_DE_CANAL.map((_, k) => ({ i: 2 + k, banco: 0 })) : []),
    ...(musicos ?? []).map((_, k) => ({ i: 2 + (k % CANALES_BANCO), banco: 1 + Math.floor(k / CANALES_BANCO) })),
  ];
  const vecino = (paso: 1 | -1) => {
    if (canalAbierto === null) return null;
    const aqui = sitios.findIndex((s) => s.i === canalAbierto && (s.i < 2 || s.banco === banco));
    const s = aqui < 0 ? undefined : sitios[aqui + paso];
    if (!s) return null;
    return () => {
      setCanalAbierto(s.i);
      if (s.i >= 2) setBanco(s.banco);
    };
  };
  // …y antes que nada, «atrás» cierra la hoja que haya abierta (las que están midiendo no se cierran)
  const hayHoja =
    verAyuda || autoGanancia !== null || verCalibrar || pideModo !== null || verMetro || verBucle || verCarpetas || abierta !== null || (verTomas && (tomas.length > 0 || anadidas.length > 0));
  usePasoAtras(hayHoja, 5, () => {
    setVerAyuda(false);
    setPideModo(null);
    setVerMetro(false);
    setVerBucle(false);
    setVerCarpetas(false);
    setAbierta(null);
    setVerTomas(false);
    if (!midiendo) setVerCalibrar(false);
    if (autoGanancia?.error) setAutoGanancia(null);
  });
  const alTeclear = (e: React.KeyboardEvent, p: "cinta" | "mesa") => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    irA(p);
  };
  // De lejos, las dos se tocan para acercarse: cada parte entera es un botón que lleva la vista a ella
  const tocar =
    parte === "las-dos"
      ? {
          cinta: {
            role: "button" as const,
            tabIndex: 0,
            "aria-label": "Ver la grabadora en grande",
            onClick: () => irA("cinta"),
            onKeyDown: (e: React.KeyboardEvent) => alTeclear(e, "cinta"),
          },
          mesa: {
            role: "button" as const,
            tabIndex: 0,
            "aria-label": "Ver la mesa de mezclas en grande",
            onClick: () => irA("mesa"),
            onKeyDown: (e: React.KeyboardEvent) => alTeclear(e, "mesa"),
          },
        }
      : undefined;
  // De cerca, la franja por la que asoma la otra. El toque y el deslizar los recoge la capa (gestos);
  // aquí, lo que hace de ella un botón para el teclado.
  const paso =
    otra && vista !== "canal"
      ? {
          role: "button" as const,
          tabIndex: 0,
          "aria-label": otra === "mesa" ? "Bajar a la mesa de mezclas" : "Subir a la grabadora",
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              irA(otra);
            }
          },
        }
      : undefined;

  return (
    <div className={`consola-foto vista-${vista}${disco ? " con-disco" : ""}`} ref={raiz} onMouseOver={avisoDelRaton}>
      {tam && vista === "juntas" && (
        // La grabadora sobre la mesa, una sola pieza (se desliza si no cabe)
        <div className="cf-abajo">
          <Pieza escala={escala} cinta={cinta} abajo={abajo} propsCinta={propsCinta} propsMesa={propsMesa} />
        </div>
      )}
      {estuche && vista === "juntas" && <EstucheMesa {...estuche} onAbrir={setDisco} />}

      {camara && encuadre && (
        // El móvil tumbado: el escritorio, la grabadora y la mesa en una sola capa (camaraDe). No se
        // desmonta al acercarse ni al abrir un canal: solo cambia desde dónde se mira
        <div className="cf-camara" style={camara.marco} inert={vista === "canal"} {...gestos}>
          <div ref={escena} className={`cf-escena${suave ? " suave" : ""}${fija ? " fija" : ""}`} style={{ width: camara.escena.w, height: camara.escena.h, transform: transformDe(encuadre) }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="cf-escritorio" src="/mesa/escritorio2.webp" alt="" draggable={false} style={{ left: camara.fondo.x, top: camara.fondo.y, width: camara.fondo.w, height: camara.fondo.h }} />
            {estuche && <EstucheMesa {...estuche} onAbrir={setDisco} />}
            <div className="cf-en-escena" style={{ left: camara.pieza.x, top: camara.pieza.y }}>
              <Pieza
                escala={camara.escala}
                cinta={cinta}
                abajo={abajo}
                propsCinta={parte === "cinta" ? { ...propsCinta, alAcercarPlaca: () => irA("placa") } : propsCinta}
                propsMesa={parte === "mesa" ? { ...propsMesa, alTocarCanal: abrirCanal } : propsMesa}
                tocar={tocar}
                paso={paso}
                cintaQuieta={dormida === "cinta"}
                activa={parte === "las-dos" ? undefined : parte === "mesa" ? "mesa" : "cinta"}
              />
            </div>
          </div>
        </div>
      )}
      {camara && (
        <p className="cf-ayuda-partes" aria-hidden={vista !== "las-dos"}>
          Toca la grabadora o la mesa para acercarte
        </p>
      )}

      {vista === "canal" && canalAbierto !== null && hayCanal(canalAbierto) && propsMesa.canales[canalAbierto] && (
        <div className="cf-grande" ref={enCanal} {...gestos}>
          <CanalGrande
            key={`${canalAbierto < 2 ? 0 : banco}:${canalAbierto}`}
            canal={propsMesa.canales[canalAbierto]}
            indice={canalAbierto}
            anterior={vecino(-1)}
            siguiente={vecino(1)}
            entradas={canalAbierto < 2 ? propsMesa.entradas : null}
            alAjustarGanancia={canalAbierto < 2 ? () => void ajustarGanancia(canalAbierto as 0 | 1) : null}
            leer={leer}
          />
        </div>
      )}
      {camara && (
        // Dónde asoma la otra parte: arriba con la mesa de cerca, abajo con la grabadora
        <>
          <span className="cf-marca arriba" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M6 15l6-6 6 6" />
            </svg>
          </span>
          <span className="cf-marca abajo" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </>
      )}
      {vista === "canal" && (
        // Con un canal en grande, su panel llena la pantalla y no se ve por dónde volver: una flecha
        // (con cola, para que no se confunda con las de «canal anterior» y «siguiente»). Tocar fuera
        // de los mandos sigue valiendo.
        <button type="button" className="estudio-boton cf-volver" onClick={atras} aria-label="Volver a la mesa con todos los canales">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 12H6M11 6l-6 6 6 6" />
          </svg>
        </button>
      )}
      {/* En el móvil, las teclas de los canales de la canción o de los músicos (en la foto las taparían las cámaras) */}
      {vista === "mesa" && conPistas && propsMesa.bancos && (
        <div className="cf-bancos">
          <TeclasBanco bancos={propsMesa.bancos} ajenos={propsMesa.ajenos} />
        </div>
      )}
      {camara && (
        <p className={`cf-ayuda-volver${verComoVolver && vista !== "las-dos" ? " visible" : ""}`} aria-hidden={!verComoVolver}>
          Toca fuera de los mandos para volver
        </p>
      )}
      {/* La canción no se ha podido abrir y la pantalla de la grabadora no está a la vista: se dice aquí */}
      {pistas?.transporte.error && (vista === "mesa" || vista === "canal" || vista === "placa") && !lectura && (
        <p className="cf-lectura cf-consejo" role="alert">
          No se ha podido abrir la canción · {pistas.transporte.error}
        </p>
      )}
      {/* En la mesa en grande no se ve la pantalla de la grabadora: el mando que mueves, aquí */}
      {(vista === "mesa" || vista === "canal") && (lectura || consejo) && (
        <p className={`cf-lectura${lectura ? "" : " cf-consejo"}`} role="status">
          {lectura ? `${lectura.donde} · ${lectura.texto}` : consejo}
        </p>
      )}

      <div className="cf-girar" aria-live="polite">
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <rect x="15" y="6" width="18" height="32" rx="3" />
          <path d="M8 30a16 16 0 0 0 16 12M40 18A16 16 0 0 0 24 6" />
        </svg>
        <p>Gira el móvil para usar la mesa</p>
        {hidratado && tumbada && puedeTumbarse() && (
          <button type="button" className="boton-principal cf-girar-boton" onClick={() => void tumbada.girar()}>
            Girar la pantalla
          </button>
        )}
        {tumbada?.fallo && <p className="cf-girar-nota">No se ha podido girar desde aquí. Activa el giro automático del móvil y gíralo.</p>}
        {/* El móvil que no gira la pantalla (el iPhone con el giro bloqueado): la Mesa, tumbada a mano */}
        {hidratado && alVerTumbada && (
          <button type="button" className="boton-texto cf-girar-tumbada" onClick={alVerTumbada}>
            Mi pantalla no gira: verla tumbada
          </button>
        )}
      </div>

      <button type="button" className="estudio-boton cf-ayuda" onClick={() => setVerAyuda(true)} aria-label="Qué hace cada mando">
        ?
      </button>
      {verAyuda && (
        <div className="hoja-fondo" onClick={() => setVerAyuda(false)}>
          <div className="hoja" role="dialog" aria-modal="true" aria-label="Qué hace cada mando" onClick={(e) => e.stopPropagation()}>
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>Qué hace cada mando</h2>
              <button type="button" className="boton-texto" onClick={() => setVerAyuda(false)}>
                Listo
              </button>
            </header>
            <div className="hoja-cuerpo">
              <AyudaMesa />
            </div>
          </div>
        </div>
      )}

      {autoGanancia && (
        <div className="hoja-fondo" onClick={() => autoGanancia.error && setAutoGanancia(null)}>
          <div className="hoja" role="dialog" aria-modal="true" aria-label="Ajustar la ganancia" onClick={(e) => e.stopPropagation()}>
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>Ganancia de la entrada {autoGanancia.canal + 1}</h2>
              <button
                type="button"
                className="boton-texto"
                onClick={() => {
                  pararAuto();
                  setAutoGanancia(null);
                }}
              >
                {autoGanancia.error ? "Listo" : "Cancelar"}
              </button>
            </header>
            <div className="hoja-cuerpo auto-hoja">
              {autoGanancia.error ? (
                <p className="toma-estado">{autoGanancia.error}</p>
              ) : (
                <>
                  <p className="auto-texto">
                    Canta o toca <strong>fuerte</strong>, como en la parte más fuerte de la canción… <span className="auto-quedan">{autoGanancia.quedan}</span>
                  </p>
                  <span className="auto-barra" aria-hidden="true">
                    <span style={{ width: `${Math.sqrt(autoGanancia.nivel) * 100}%` }} />
                  </span>
                  <p className="toma-ayuda">Al acabar, el TRIM se queda donde tu señal entra fuerte pero sin saturar.</p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {disco && canciones && <DiscoGalileo origen={disco} canciones={canciones} onCerrar={alGuardarDisco} />}
      {verPiano !== null && ajustes.equipos[verPiano] === "piano" && (
        <PianoMesa entrada={verPiano} encendida={encendida} ocupada={estado === "abriendo"} onEncender={() => void encender()} onCerrar={cerrarPiano} />
      )}
      {verEquipo !== null && ajustes.equipos[verEquipo] && ajustes.equipos[verEquipo] !== "piano" && (
        <Equipo
          key={`${verEquipo} ${ajustes.equipos[verEquipo]}`}
          tipo={ajustes.equipos[verEquipo]}
          enMesa={{ entrada: verEquipo, encendida, ocupada: estado === "abriendo", onPulsar: () => void encender() }}
          onCerrar={cerrarEquipo}
        />
      )}
      {verCarpetas && canciones && <CarpetasMesa canciones={canciones.lista} onCambiadas={canciones.onCambiadas ?? (() => undefined)} onCerrar={() => setVerCarpetas(false)} />}

      {verBucle && pistas && <BucleMesa t={pistas.transporte} onCerrar={() => setVerBucle(false)} />}

      {verMetro && (
        <MetronomoMesa
          cancion={metroCancion}
          posicion={pistas?.transporte.posicion ?? null}
          tocando={pistas?.transporte.tocando}
          bpm={metroAj.bpm}
          compas={metroAj.compas}
          sonando={sonandoLibre}
          alGolpe={(aviso) => {
            if (metroLibre.current) metroLibre.current.alGolpe = aviso;
          }}
          onBpm={(bpm) => cambiarMetro({ bpm })}
          onCompas={(compas) => cambiarMetro({ compas })}
          onAlternar={alternarMetro}
          cuenta={conCuenta}
          onCuenta={(si) => {
            setCuentaCambiada(si);
            guardarCuentaMesa(si);
          }}
          onCerrar={() => setVerMetro(false)}
        />
      )}

      {verCalibrar && (
        <div className="hoja-fondo" onClick={() => !midiendo && setVerCalibrar(false)}>
          <div className="hoja" role="dialog" aria-modal="true" aria-label="Calibrar el retraso" onClick={(e) => e.stopPropagation()}>
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>Calibrar el retraso</h2>
              <button type="button" className="boton-texto" onClick={() => setVerCalibrar(false)} disabled={midiendo}>
                Listo
              </button>
            </header>
            <div className="hoja-cuerpo cal-hoja">
              <p className="toma-ayuda">
                Para que lo que grabas caiga a tiempo con la canción, mido lo que tarda de verdad este aparato en sonar y en oírte. Suenan unos clics (unos 10 segundos) y el micrófono tiene que
                oírlos.
              </p>
              <ol className="cal-pasos">
                <li>Sube el volumen.</li>
                <li>Con cascos, acerca un auricular al micrófono. Con altavoz, déjalo como está.</li>
                <li>No hagas ruido mientras suenan.</li>
              </ol>
              <button type="button" className="boton-principal ancho" onClick={() => void empezarCalibrar()} disabled={midiendo}>
                {midiendo ? "Escuchando los clics…" : calibracion?.medido != null ? "Calibrar otra vez" : "Calibrar ahora"}
              </button>
              {avisoCal && (
                <p className="toma-estado" role="alert">
                  {avisoCal}
                </p>
              )}
              <section className="cal-resultado" aria-live="polite">
                {calibracion ? (
                  <p className="mm-estado">
                    <strong className="mm-bpm">
                      {ajusteMs > 0 ? "+" : ""}
                      {ajusteMs}
                    </strong>
                    <span>
                      milisegundos de ajuste.{" "}
                      {calibracion.medido !== null && calibracion.dicho !== null
                        ? `En la prueba, este aparato tardó ${Math.round(calibracion.medido * 1000)} ms; el navegador decía ${Math.round(calibracion.dicho * 1000)}.`
                        : "Puesto a mano."}
                      <br />
                      {ajusteMs === 0 ? "Lo que grabas ya cae en su sitio." : `Lo que grabes desde ahora se coloca ${Math.abs(ajusteMs)} ms ${ajusteMs > 0 ? "antes" : "después"}.`}
                    </span>
                  </p>
                ) : (
                  <p className="toma-ayuda">Sin calibrar: se usa el retraso que dice el navegador.</p>
                )}
                <div className="cal-mano">
                  <button type="button" className="boton-redondo" onClick={() => retocarCalibracion(-5)} disabled={midiendo} aria-label="5 milisegundos menos de ajuste">
                    −
                  </button>
                  <span>
                    Ajuste a mano
                    <br />
                    <small>de 5 en 5 ms</small>
                  </span>
                  <button type="button" className="boton-redondo" onClick={() => retocarCalibracion(5)} disabled={midiendo} aria-label="5 milisegundos más de ajuste">
                    +
                  </button>
                  {calibracion && (
                    <button type="button" className="boton-texto peligro" onClick={() => ponerCalibracion(null)} disabled={midiendo}>
                      Quitar el ajuste
                    </button>
                  )}
                </div>
              </section>
              <p className="toma-ayuda">
                A mano: si tu toma suena tarde respecto a la canción, sube el ajuste; si suena antes de tiempo, bájalo. Vale para lo que grabes a partir de ahora. Si cambias de cascos o de altavoz
                (sobre todo a Bluetooth), calibra otra vez.
              </p>
            </div>
          </div>
        </div>
      )}

      {pideModo && (
        <div className="hoja-fondo" onClick={() => setPideModo(null)}>
          <div className="hoja" role="dialog" aria-modal="true" aria-label="Cómo vas a grabar" onClick={(e) => e.stopPropagation()}>
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>¿Cómo vas a grabar?</h2>
              <button type="button" className="boton-texto" onClick={() => setPideModo(null)}>
                Ahora no
              </button>
            </header>
            <div className="hoja-cuerpo modo-hoja">
              <button type="button" className="modo-opcion" onClick={() => elegirModo("interfaz")}>
                <strong>Con interfaz de audio</strong>
                <span>La guitarra, el bajo o el micro van enchufados a una interfaz. Te oyes mientras tocas o cantas, con tus efectos.</span>
              </button>
              <button type="button" className="modo-opcion" onClick={() => elegirModo("usb")}>
                <strong>Con un micrófono USB</strong>
                <span>
                  El micro va enchufado por USB al móvil o al ordenador. Tu voz entra una sola vez, por INPUT 1, y te oyes con tus efectos. Al empezar, cantas fuerte 5 segundos y la Mesa ajusta su
                  volumen.
                </span>
              </button>
              <button type="button" className="modo-opcion" onClick={() => elegirModo("sin")}>
                <strong>Sin interfaz de audio</strong>
                <span>Con el micrófono del móvil o del ordenador. No te oyes mientras grabas: tu voz llegaría tarde y complica ir a tiempo. Al parar, escuchas la toma con la canción.</span>
              </button>
              <p className="toma-ayuda">
                Sin interfaz, ponte cascos para oír la canción: si suena por el altavoz, el micrófono la graba también. Se recuerda en este aparato y se cambia en los efectos de cada entrada.
              </p>
            </div>
          </div>
        </div>
      )}

      {verVoces && pistas?.tomas.musico && (
        <div className="hoja-fondo" onClick={() => setVerVoces(false)}>
          <div className="hoja" role="dialog" aria-modal="true" aria-label="Qué grabas" onClick={(e) => e.stopPropagation()}>
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>¿Qué grabas?</h2>
              <button type="button" className="boton-texto" onClick={() => setVerVoces(false)}>
                Listo
              </button>
            </header>
            <div className="hoja-cuerpo modo-hoja">
              {avisoPiano}
              {pistas.tomas.musico.mias.length > 0 && <h3 className="voz-seccion">Tus pistas</h3>}
              {pistas.tomas.musico.mias.map((m) => (
                <button
                  key={m.voz}
                  type="button"
                  className="modo-opcion voz-opcion"
                  aria-pressed={m.rec}
                  onClick={() => {
                    m.onElegir();
                    setVerVoces(false);
                    leer("REC", `Grabas en ${m.nombre}`);
                  }}
                >
                  <strong>
                    <span className="voz-punto" aria-hidden="true" />
                    {m.nombre}
                  </strong>
                  <span>
                    {m.tomas === 0 ? "Sin tomas" : m.tomas === 1 ? "1 toma" : `${m.tomas} tomas`}
                    {m.rec ? " · REC graba aquí" : ""}
                  </span>
                </button>
              ))}
              {pistas.tomas.musico.nueva && (
                <p className="toma-ayuda">
                  REC graba en <b>«{pistas.tomas.musico.nombre}»</b>: sale al grabar.
                </p>
              )}
              <h3 className="voz-seccion">Pista nueva</h3>
              {pistas.tomas.musico.llena ? (
                <p className="toma-ayuda">La canción ya tiene {MAX_VOCES} pistas: graba en una tuya, o borra alguna que no uses en la vista de pistas.</p>
              ) : (
                <div className="voz-nuevas">
                  {INSTRUMENTOS_PISTA.map((ins) => (
                    <button
                      key={ins.id}
                      type="button"
                      className="boton-secundario voz-nueva"
                      onClick={() => {
                        const m = pistas.tomas.musico!;
                        const nombre = m.otra(ins.id);
                        m.onOtra(ins.id);
                        setVerVoces(false);
                        leer("REC", `Grabas en ${nombre}: sale al grabar`);
                      }}
                    >
                      ＋ {ins.nombre}
                    </button>
                  ))}
                </div>
              )}
              <p className="toma-ayuda">
                En un equipo, cada uno graba en sus pistas, con su nombre y su instrumento, desde su aparato y su interfaz: lo tuyo nunca se mezcla con lo de los demás. Cada pista tiene sus
                tomas, sus carpetas y su «Lo mejor», y la ven y la oyen todos. En la mesa, la tecla MÚSICOS enseña el canal de cada pista: su volumen y sus efectos.
              </p>
            </div>
          </div>
        </div>
      )}

      {verVoces && pistas && !pistas.tomas.musico && (
        <div className="hoja-fondo" onClick={() => setVerVoces(false)}>
          <div className="hoja" role="dialog" aria-modal="true" aria-label="En qué voz grabas" onClick={(e) => e.stopPropagation()}>
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>¿En qué voz grabas?</h2>
              <button type="button" className="boton-texto" onClick={() => setVerVoces(false)}>
                Listo
              </button>
            </header>
            <div className="hoja-cuerpo modo-hoja">
              {avisoPiano}
              {pistas.tomas.voces.map((v, i) => {
                const n = pistas.tomas.lista.filter((t) => vozDe(t) === i).length;
                return (
                  <button
                    key={i}
                    type="button"
                    className="modo-opcion voz-opcion"
                    aria-pressed={i === pistas.tomas.vozRec}
                    onClick={() => {
                      pistas.tomas.onVozRec(i);
                      setVerVoces(false);
                      leer("REC", `Grabas en ${v.nombre || `Voz ${i + 1}`}`);
                    }}
                  >
                    <strong>
                      <span className="voz-punto" aria-hidden="true" />
                      {v.nombre || `Voz ${i + 1}`}
                    </strong>
                    <span>
                      {n === 0 ? "Sin tomas" : n === 1 ? "1 toma" : `${n} tomas`}
                      {/* (la de un músico de un equipo tiene el suyo, con la tecla MÚSICOS) */}
                      {(pistas.tomas.canales[i] ?? -1) >= PISTAS.length ? (musicos ? " · su canal, en MÚSICOS" : "") : (pistas.tomas.canales[i] ?? -1) >= 0 ? ` · canal ${canalDePista(pistas.tomas.canales[i])}` : ""}
                      {i === pistas.tomas.vozRec ? " · REC graba aquí" : ""}
                    </span>
                  </button>
                );
              })}
              {pistas.tomas.voces.length < MAX_VOCES && (
                <button
                  type="button"
                  className="boton-secundario ancho"
                  onClick={() => {
                    const i = pistas.tomas.voces.length;
                    pistas.tomas.onVozRec(i);
                    setVerVoces(false);
                    leer("REC", `Grabas en Voz ${i + 1}`);
                  }}
                >
                  ＋ Otra voz (Voz {pistas.tomas.voces.length + 1})
                </button>
              )}
              <p className="toma-ayuda">
                Cada voz tiene sus tomas, sus carpetas y su «Lo mejor». Grabar en una voz no calla a las demás: suenan juntas, como un coro.
                {pistas.tomas.canales.some((c) => c >= 0 && (musicos || c < PISTAS.length))
                  ? " Cada voz va por su canal de la Mesa (con su nombre escrito encima): ahí le pones su volumen, su lado y sus efectos (SELECT)."
                  : " Su volumen, su lado y sus efectos se ponen en la vista de pistas, tocando su nombre."}
              </p>
            </div>
          </div>
        </div>
      )}

      {verMezclas && pistas?.mezclas && <VersionesMezcla mezclas={pistas.mezclas} ab={ab} onAB={(x) => setParAB({ ...x, cancion: pistas.id })} onCerrar={() => setVerMezclas(false)} />}

      {verTomas && (tomas.length > 0 || anadidas.length > 0) && (
        <div className="hoja-fondo" onClick={() => setVerTomas(false)}>
          <div className="hoja" role="dialog" aria-modal="true" aria-label="Tus tomas" onClick={(e) => e.stopPropagation()}>
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>Tus tomas</h2>
              <button type="button" className="boton-texto" onClick={() => setVerTomas(false)}>
                Listo
              </button>
            </header>
            <div className="hoja-cuerpo toma-hoja">
              {pistas?.tomas.filas && pistas.tomas.lista.length > 0 && (
                <button
                  type="button"
                  className="boton-secundario ancho toma-filas"
                  onClick={() => {
                    setVerTomas(false);
                    pistas.tomas.filas?.();
                  }}
                >
                  Vista de pistas: tus tomas en carpetas
                </button>
              )}
              {modo === "sin" && tomas.length > 0 && <p className="toma-ayuda toma-oir">Pulsa «Escuchar» para oír cómo ha quedado{pistas ? ", con la canción" : ""}.</p>}
              {preparada && (
                <button type="button" className="boton-principal ancho" onClick={entregarToma}>
                  Guardar o compartir «{preparada.nombre}»
                </button>
              )}
              <ul className="tomas-lista">
                {tomas.map((g, i) => {
                  const ocupado = !!estadoToma?.startsWith("Preparando");
                  return (
                    <li key={g.id} className="toma-fila">
                      <span className="toma-nombre">
                        {g.nombre}
                        {i === 0 && <small> · la última</small>}
                      </span>
                      <span className="toma-dur">{formatoTiempo(duracionToma(g.toma))}</span>
                      <span className="toma-botones">
                        <button type="button" className="boton-secundario toma-boton" onClick={() => escucharToma(g.toma)}>
                          Escuchar
                        </button>
                        {pistas && g.toma.desde !== null && (
                          <button type="button" className="boton-principal toma-boton" onClick={() => void anadirACancion(g)} disabled={ocupado || anadiendo !== null}>
                            Guardar con la canción
                          </button>
                        )}
                        {pistas && g.toma.desde !== null && (
                          <button type="button" className="boton-secundario toma-boton" onClick={() => void guardarToma(g, true)} disabled={ocupado}>
                            Exportar con la canción
                          </button>
                        )}
                        <button type="button" className="boton-secundario toma-boton" onClick={() => void guardarToma(g, false)} disabled={ocupado}>
                          {pistas ? "Exportar sola" : "Guardar"}
                        </button>
                        <button type="button" className="boton-texto peligro toma-boton" onClick={() => borrarToma(g.id)} aria-label={`Borrar la ${g.nombre.toLowerCase()}`}>
                          Borrar
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {estadoToma && <p className="toma-estado">{estadoToma}</p>}
              {tomas.length > 0 && (
                <p className="toma-ayuda">
                  {pistas
                    ? `${tomas.length === 1 ? "Esta no se ha guardado" : "Estas no se han guardado"} con la canción: se quedan aquí mientras estés en la Mesa. «Guardar con la canción» lo vuelve a probar. «Exportar» saca un archivo: con la canción entera o la toma sola.`
                    : `Se guardan las ${MAX_TOMAS} últimas mientras estés en la Mesa. «Guardar» saca la toma en un archivo.`}
                </p>
              )}
              {tomas.length > 0 && <SelectorFormato />}
              {pistas && tomas.length > 0 && (
                <button type="button" className="boton-texto toma-calibrar" onClick={abrirCalibrar}>
                  ¿No cae a tiempo con la canción? Calibrar el retraso
                </button>
              )}
              {pistas && anadidas.length > 0 && (
                <section className="tomas-anadidas" aria-label="Tomas guardadas con la canción">
                  <h3>Con la canción</h3>
                  <div className="toma-encima">
                    <span>Si grabas otra vez donde ya hay una toma tuya:</span>
                    <div className="segmentado" role="group" aria-label="Al grabar donde ya hay una toma tuya" style={{ gridTemplateColumns: "1fr 1fr" }}>
                      <button type="button" aria-pressed={encima === "toma"} onClick={() => cambiarEncima("toma")}>
                        Otra toma de esa parte
                      </button>
                      <button type="button" aria-pressed={encima === "capa"} onClick={() => cambiarEncima("capa")}>
                        Otra capa encima
                      </button>
                    </div>
                    <small className="toma-encima-ayuda">
                      {encima === "toma"
                        ? "Mientras grabas, lo de antes calla. Al parar, en lo que has grabado suena lo nuevo; lo de antes queda en su carpeta."
                        : "Lo de antes sigue sonando mientras grabas, y después suenan los dos: para coros o voces dobladas."}
                    </small>
                  </div>
                  <ul className="tomas-lista">
                    {gruposTomas.map((ts) =>
                      ts.length === 1 && !ts[0].aparte ? (
                        filaQueSuena(pistas.tomas, ts[0], false)
                      ) : (
                        <li key={`g:${grupoDeToma(ts[0])}`} className="toma-grupo">
                          <p className="toma-grupo-cabeza">
                            {etiquetaGrupo(ts)} · {ts.length === 1 ? "1 toma" : `${ts.length} tomas`}
                          </p>
                          <ul className="tomas-lista">{ts.map((t) => (t.aparte ? filaAparte(pistas.tomas, t) : filaQueSuena(pistas.tomas, t, true)))}</ul>
                        </li>
                      ),
                    )}
                  </ul>
                  {!!pistas.tomas.proyecto?.sinSitio && (
                    <p className="toma-estado">
                      {pistas.tomas.proyecto.sinSitio === 1 ? "Hay 1 toma más en el proyecto" : `Hay ${pistas.tomas.proyecto.sinSitio} tomas más en el proyecto`}, pero aquí caben {pistas.tomas.tope}:
                      borra alguna para que llegue.
                    </p>
                  )}
                  <p className="toma-ayuda">
                    Se guardan con la canción y suenan desde su sitio (también en la vista de pistas y al exportar la mezcla). Si grabas otra vez la misma parte, la nueva queda como la buena (★) y la de antes
                    aparte, sin borrarse: «Escuchar» la pone a sonar y «★ Que sea la buena» la deja. Con «Otra capa encima» suenan todas (una voz, luego una guitarra…); «Que suene también» hace lo
                    mismo con una apartada. Con un trozo repitiéndose (Bucle), REC graba una toma en cada vuelta. Suenan {pistas.tomas.tope} a la vez como mucho y se guardan {MAX_TOMAS_GUARDADAS}.
                    Llevan los efectos con que las grabaste. Si una se oye tarde, «◀ Antes»; si se adelanta, «Después ▶» (de 10 en 10 ms, con la canción sonando). Toca su nombre para cambiarlo.
                    {pistas.tomas.proyecto &&
                      (pistas.tomas.proyecto.alDia
                        ? " En un proyecto, tus tomas se comparten solas: los demás músicos las oyen y las editan contigo al momento (y tú las suyas)."
                        : " «Compartir con el proyecto» se la manda a los demás músicos; las que compartan ellos llegan solas.")}
                  </p>
                </section>
              )}
            </div>
          </div>
        </div>
      )}

      {abierta !== null && (
        <div className="hoja-fondo" onClick={() => setAbierta(null)}>
          <div className="hoja" role="dialog" aria-modal="true" aria-label={`Efectos de ${tituloHoja}`} onClick={(e) => e.stopPropagation()}>
            <div className="hoja-asa" aria-hidden="true" />
            <header className="hoja-cabecera">
              <h2>Efectos de {tituloHoja}</h2>
              <button type="button" className="boton-texto" onClick={() => setAbierta(null)}>
                Listo
              </button>
            </header>
            <div className="hoja-cuerpo mesa-hoja">
              {/* Lo primero de una entrada: el ampli y la pedalera de la guitarra (lib/ampli) */}
              {abierta.tipo === "entrada" && (
                <section className="mesa-equipo">
                  <h3>Ampli, pedalera o piano</h3>
                  <div className="segmentado" role="group" aria-label={`Ampli, pedalera o piano de ${tituloHoja}`} style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
                    {(
                      [
                        [null, "Sin ampli"],
                        ["electrica", "Eléctrica"],
                        ["acustica", "Acústica"],
                        ["piano", "Piano"],
                      ] as const
                    ).map(([tipo, nombre]) => (
                      <button key={nombre} type="button" aria-pressed={ajustes.equipos[abierta.i] === tipo} onClick={() => ponerEquipo(abierta.i, tipo)}>
                        {nombre}
                      </button>
                    ))}
                  </div>
                  {ajustes.equipos[abierta.i] && (
                    <button
                      type="button"
                      className="boton-secundario ancho"
                      onClick={() => {
                        if (ajustes.equipos[abierta.i] === "piano") setVerPiano(abierta.i as 0 | 1);
                        else setVerEquipo(abierta.i as 0 | 1);
                        setAbierta(null);
                      }}
                    >
                      {ajustes.equipos[abierta.i] === "piano" ? "Abrir el piano" : "Abrir el ampli y los pedales"}
                    </button>
                  )}
                  <p className="toma-ayuda">
                    {ajustes.equipos[abierta.i] === "piano"
                      ? "Por esta entrada suena un piano de cola, en estéreo, con lo que tocas en tu piano USB: suena con la canción, con los efectos de este canal, y REC lo graba. La interfaz no entra por aquí."
                      : ajustes.equipos[abierta.i]
                        ? "La guitarra pasa por su ampli y sus pedales antes de este canal: suena con la canción y REC la graba así. Son los mismos mandos que en el afinador."
                        : "Para una guitarra: pásala por su ampli y sus pedales antes de este canal. Sonará con la canción y REC la grabará así. Con un piano USB, elige «Piano»."}
                  </p>
                </section>
              )}
              {abierta.tipo === "entrada" && (
                <section className="escucha-cascos" aria-live="polite">
                  <div className="segmentado modo-grabar" role="group" aria-label="Cómo grabas">
                    <button type="button" aria-pressed={modo === "interfaz"} onClick={() => ponerModo("interfaz")}>
                      Con interfaz
                    </button>
                    <button type="button" aria-pressed={modo === "usb"} onClick={() => ponerModo("usb")}>
                      Micro USB
                    </button>
                    <button type="button" aria-pressed={modo === "sin"} onClick={() => ponerModo("sin")}>
                      Sin interfaz
                    </button>
                  </div>
                  <button type="button" className={`interruptor escucha-interruptor${oirse ? " on" : ""}`} role="switch" aria-checked={oirse} onClick={() => cambiarEscucha(!oirse)}>
                    <span className="interruptor-pista" aria-hidden="true">
                      <span className="interruptor-bola" />
                    </span>
                    <span>Oírme en los cascos</span>
                  </button>
                  <p className="toma-ayuda">
                    {oirse
                      ? `${encendida && retraso !== null ? `Te oyes con unos ${retraso} ms de retraso${retraso >= RETRASO_BLUETOOTH ? " (¿cascos Bluetooth? Con cable baja mucho)" : ""}. ` : ""}${
                          retraso === null || retraso >= RETRASO_QUE_SE_NOTA ? "Si te cuesta cantar o tocar a tiempo, apágalo: " : "Si aun así te cuesta ir a tiempo, apágalo: "
                        }te oirás sin retraso con ${modo === "usb" ? "la salida de cascos de tu micro USB (si la tiene)" : "la escucha directa de tu interfaz («direct monitor»)"} o apartando un poco un auricular. REC graba igual.`
                      : modo === "sin"
                        ? "Sin interfaz no te oyes mientras grabas: tu voz llegaría tarde y complica ir a tiempo. La canción suena igual; al parar REC, escuchas la toma con la canción, con tus efectos ya puestos."
                        : `No te oyes en los cascos: óyete con ${modo === "usb" ? "la salida de cascos de tu micro USB (si la tiene)" : "la escucha directa de tu interfaz («direct monitor»)"} o apartando un poco un auricular. La canción suena igual y REC graba lo que tocas, con sus efectos.`}
                  </p>
                  <button type="button" className="boton-secundario ancho" onClick={abrirCalibrar}>
                    {calibracion ? `Retraso de lo grabado: ${ajusteMs > 0 ? "+" : ""}${ajusteMs} ms de ajuste` : "Calibrar el retraso de lo grabado"}
                  </button>
                </section>
              )}
              {abierta.tipo === "entrada" && (
                <button type="button" className="boton-secundario ancho auto-ganancia" onClick={() => void ajustarGanancia(abierta.i as 0 | 1)}>
                  Ajustar la ganancia sola (cantas o tocas fuerte 5 segundos)
                </button>
              )}
              {abierta.tipo === "entrada" ? (
                <EfectosMesa canal={ajustes.canales[abierta.i]} onCambio={(f) => cambiarEntrada(abierta.i, f)} reduccion={reduccionEntrada(abierta.i)} />
              ) : abierta.tipo === "musico" ? (
                musicoAbierto && <EfectosMesa canal={musicoAbierto.c} onCambio={musicoAbierto.onCanal} sinPuerta reduccion={reduccionPista(musicoAbierto.salida)} />
              ) : (
                <EfectosMesa canal={ajustesPistas[abierta.i]} onCambio={(f) => cambiarPista(abierta.i, f)} sinPuerta reduccion={reduccionPista(abierta.i)} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
