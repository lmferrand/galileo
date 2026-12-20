// La sesión en directo de un proyecto: quién tiene abierta ahora mismo la canción del proyecto y lo
// que hace cada uno con ella (tocar, parar, moverse, el trozo que se repite, la velocidad, el tono y
// la mezcla), para que suene igual en todos los aparatos a la vez.
//
// Cada aparato suena con SU copia de la canción: por la red solo viajan las órdenes, por un canal de
// Supabase Realtime para cada proyecto («proyecto:<id>»), con la presencia de cada aparato.
// Para tocar a la vez, cada aparato mide la hora del servidor (/api/hora): cada orden lleva la hora
// común en que se dio y quien la recibe cuenta lo que ha pasado desde entonces (si la canción ya
// sonaba, salta lo que se ha perdido por el camino).
//
// El que más tiempo lleva conectado hace de reloj: cuenta cómo va todo al que entra y, mientras suena,
// cada pocos segundos dice por dónde va (los demás se corrigen solo si se han separado).
//
// EQUIPOS: además, cada equipo tiene su canal («equipo:<secreto>», useSala con `equipo`): en su
// presencia, en qué canción está cada aparato (las caras junto a cada canción) y por él va la
// videollamada, que es del equipo: no se corta al pasar de una canción a otra desde la Mesa.

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { nube, sesionActual } from "@/lib/nube/cliente";
import { verProyecto } from "./cliente";
import type { AjustesCanal } from "@/lib/mesa/ajustes";
import type { MaestrosCompartidos, MezclaMesa } from "@/lib/mesa/compartida";
import type { MensajeChat } from "./cliente";
import { avisarChat } from "./chat";
import { avisarReaccion, reaccionValida } from "./reacciones";
import type { Piezas } from "./edicionPiezas";

/** Lo que comparten todos: lo que se oye y cómo */
export interface Compartido {
  volumen: number[];
  silencio: boolean[];
  solo: boolean[];
  /** Las pistas de músicos con su «Solo» puesto (por su clave: lib/pistas/musicos) */
  soloMusicos?: string[];
  velocidad: number;
  tono: number;
  desde: number | null;
  hasta: number | null;
  repetir: boolean;
}

export type Orden =
  /** Acabo de entrar: que me cuenten cómo va */
  | { tipo: "hola" }
  /** Cómo va todo, para el que acaba de entrar (`para`: su aparato) */
  | { tipo: "todo"; para: string; tocando: boolean; segundo: number; hora: number; ajustes: Compartido; mesa?: MezclaMesa }
  /** Suena desde `segundo` a la hora común `hora` (puede ser un poco después: con la cuenta de entrada) */
  | { tipo: "tocar"; segundo: number; hora: number }
  | { tipo: "pausa"; segundo: number }
  | { tipo: "ir"; segundo: number; hora: number }
  /** Por dónde va (del que hace de reloj, mientras suena) */
  | { tipo: "pulso"; segundo: number; hora: number }
  | { tipo: "ajustes"; ajustes: Compartido }
  /** Los efectos de un canal de la canción en la Mesa (`canal`: en el orden de PISTAS) */
  | { tipo: "mesa"; canal: number; ajustes: AjustesCanal }
  /** El canal de la pista de un músico (su clave), con su volumen y su silencio */
  | { tipo: "mesa-musico"; clave: string; ajustes: AjustesCanal }
  /** La sección general de la Mesa (sin MONITOR: eso es de cada uno) */
  | { tipo: "mesa-general"; general: number; maestros: MaestrosCompartidos }
  /** Un mensaje del chat del equipo (por el canal del equipo), o que se ha quitado uno */
  | { tipo: "chat"; mensaje: MensajeChat }
  | { tipo: "chat-fuera"; equipo: string; id: string }
  /** Una reacción («¿Un café?», «¡Bien hecho!»…) para todo el equipo (lib/proyectos/reacciones) */
  | { tipo: "reaccion"; r: string; uid: string; nombre: string }
  /** Ha puesto una versión guardada de la mezcla entera (`nombre`: la versión) */
  | { tipo: "mesa-entera"; mesa: MezclaMesa; nombre: string }
  /** Alguien ha subido o quitado una partitura, una propuesta o una toma (`aviso`: «ha subido una partitura») */
  | { tipo: "cambios"; aviso: string }
  /** Piezas de la edición de la canción que acaban de cambiar (lib/proyectos/edicionPiezas); `leer`: alguna era grande, está en el proyecto */
  | { tipo: "edicion"; piezas: Piezas; leer?: boolean }
  /** Ya está en el proyecto el sonido de esa clave, con su largo (lib/proyectos/fuentes) */
  | { tipo: "fuente"; clave: string; frames: number };

/** Una orden como llega: de qué aparato y el nombre de quien la ha dado */
export type Mensaje = Orden & { de: string; quien: string };

export interface Persona {
  uid: string;
  nombre: string;
  yo: boolean;
  /** (canal del equipo) La canción que tiene abierta (su pid) */
  cancion: string | null;
  /** Está en la videollamada (desde alguno de sus aparatos) */
  llamada: boolean;
  /** Está grabando con REC en la Mesa */
  grabando: boolean;
}

/** En la videollamada: si tiene el micro y la cámara encendidos */
export interface EnLlamada {
  mic: boolean;
  cam: boolean;
  /** Manda su sonido sin quitaecos (para que se oiga bien un instrumento; con auriculares) */
  musica?: boolean;
}

/** Cada aparato conectado (una persona puede tener dos): la videollamada va de aparato a aparato */
export interface Aparato {
  aparato: string;
  uid: string;
  nombre: string;
  /** Es este aparato */
  yo: boolean;
  llamada: EnLlamada | null;
  grabando: boolean;
  /** (canal del equipo) La canción que tiene abierta (su pid) */
  cancion: string | null;
}

/** Las señales de la videollamada (lib/proyectos/llamada): van por el mismo canal, a un aparato */
export type SenalLlamada =
  /** `cx`: la conexión de quien la manda (cada vez que la rehace, otra): lo de una vieja no se mezcla con la nueva */
  | { tipo: "sdp"; para: string; sdp: RTCSessionDescriptionInit; cx?: string }
  | { tipo: "ice"; para: string; ice: RTCIceCandidateInit[]; cx?: string }
  /** Te llamo: que entren en la videollamada los aparatos `para` */
  | { tipo: "llamo"; para: string[] };
export type MensajeLlamada = SenalLlamada & { de: string; quien: string };

export type EstadoSala = "conectando" | "directo" | "fallo";

// ---------- Los canales de Supabase ----------
// Supabase da el MISMO canal a quien pide uno con el mismo nombre, y quitarlo tarda (se despide del
// servidor). Si una parte lo pide mientras otra lo está quitando (abrir una canción desde «Equipos»,
// volver a la misma canción…), se quedaba con un canal a medio cerrar: sin conectar nunca. Por eso,
// antes de abrir uno se espera a que el de ese nombre acabe de irse.
const quitando = new Map<string, Promise<unknown>>();
function soltarCanal(c: RealtimeChannel) {
  const t = c.topic;
  const p: Promise<unknown> = nube()
    .removeChannel(c)
    .catch(() => undefined)
    .finally(() => {
      if (quitando.get(t) === p) quitando.delete(t);
    });
  quitando.set(t, p);
}
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function canalLibre(nombre: string) {
  const t = `realtime:${nombre}`;
  for (let i = 0; i < 3; i++) {
    const p = quitando.get(t);
    if (!p) return;
    await Promise.race([p, pausa(5000)]);
  }
}
/** Lo que se espera antes de volver a conectar tras un corte (y luego, cada 20 s) */
const PAUSAS = [1500, 3000, 6000, 12000, 20000];
/** Si el canal no conecta en este tiempo, se vuelve a empezar */
const SIN_RESPUESTA_MS = 20000;

/** Lo que la pantalla necesita de la sala para mandar y responder */
export interface Sala {
  /**
   * Manda una orden a los demás. Con `agrupar`, como mucho una de su tipo cada poco (la última): al
   * mover un fader o arrastrar la barra salen muchas seguidas. Si `agrupar` es un texto, se agrupan
   * las que lo llevan (así, dos ruedas de canales distintos no se pisan).
   */
  enviar: (o: Orden, agrupar?: boolean | string) => void;
  /** Este aparato es el que más tiempo lleva conectado (hace de reloj) */
  soyElPrimero: () => boolean;
  aparato: string;
}

// ---------- La hora común ----------
let desfase = 0;
let medida: Promise<void> | null = null;

/** La hora del servidor, en milisegundos, según el reloj de este aparato */
export const horaComun = () => Date.now() + desfase;

function medirHora(): Promise<void> {
  if (!medida) {
    medida = (async () => {
      // Varias veces, y vale la que menos tarda en ir y volver: es la más fiable
      let mejor = Infinity;
      for (let i = 0; i < 4; i++) {
        const t0 = Date.now();
        const r = await fetch("/api/hora", { method: "POST" })
          .then((x) => x.json() as Promise<{ ahora?: number }>)
          .catch(() => null);
        const t1 = Date.now();
        if (typeof r?.ahora !== "number") continue;
        if (t1 - t0 < mejor) {
          mejor = t1 - t0;
          desfase = r.ahora - (t0 + t1) / 2;
        }
      }
      // Sin respuesta: se vuelve a probar la próxima vez
      if (mejor === Infinity) medida = null;
    })();
  }
  return medida;
}

// ---------- El canal del proyecto ----------
interface Presente {
  uid: string;
  nombre: string;
  /** Hora común a la que entró este aparato */
  desde: number;
  llamada?: EnLlamada;
  grabando?: boolean;
  cancion?: string;
}

const AGRUPAR_MS = 120;
const VACIA: Persona[] = [];
const NINGUNO: Aparato[] = [];

/** Lo último que ha dicho cada aparato de sí mismo (al cambiar, se vuelve a presentar) */
function aparatosDe(estado: Record<string, Presente[]>, miAparato: string): Aparato[] {
  return Object.entries(estado)
    .flatMap(([clave, lista]) => {
      const p = lista[lista.length - 1];
      return p ? [{ clave, p }] : [];
    })
    .sort((a, b) => a.p.desde - b.p.desde)
    .map(({ clave, p }) => ({
      aparato: clave,
      uid: p.uid,
      nombre: p.nombre,
      yo: clave === miAparato,
      llamada: p.llamada ?? null,
      grabando: !!p.grabando,
      cancion: typeof p.cancion === "string" ? p.cancion : null,
    }));
}

function genteDe(aparatos: Aparato[], miUid: string): Persona[] {
  const vistos = new Map<string, Persona>();
  for (const a of aparatos) {
    const ya = vistos.get(a.uid);
    if (ya) {
      ya.llamada ||= !!a.llamada;
      ya.grabando ||= a.grabando;
      ya.cancion ??= a.cancion;
    } else vistos.set(a.uid, { uid: a.uid, nombre: a.nombre, yo: a.uid === miUid, llamada: !!a.llamada, grabando: a.grabando, cancion: a.cancion });
  }
  const lista = [...vistos.values()];
  return [...lista.filter((p) => p.yo), ...lista.filter((p) => !p.yo)];
}

/**
 * Entra en la sesión del proyecto `pid` (con `null`, fuera). Lo que hacen los demás (nunca lo que
 * manda este mismo aparato) llega a la función que se dé con `escuchar` (desde un efecto, en cada
 * pintada: así está siempre al día), con la sala para responder.
 * Con `equipo`, en el canal del equipo de `pid` (que entonces es el del equipo), diciendo en qué
 * `cancion` estás: cambiarla no vuelve a conectar.
 */
export function useSala(pid: string | null, { equipo = false, cancion = null }: { equipo?: boolean; cancion?: string | null } = {}) {
  const [estado, setEstado] = useState<{ pid: string; gente: Persona[]; aparatos: Aparato[]; estado: EstadoSala; motivo: string | null } | null>(null);
  const canal = useRef<RealtimeChannel | null>(null);
  const yo = useRef<{ aparato: string; nombre: string } | null>(null);
  const presentes = useRef<Record<string, Presente[]>>({});
  const receptor = useRef<((m: Mensaje, sala: Sala) => void) | null>(null);
  const escuchar = useCallback((f: (m: Mensaje, sala: Sala) => void) => {
    receptor.current = f;
  }, []);
  // La videollamada: sus señales, a su propio receptor, y cómo está este aparato en ella
  const receptorLlamada = useRef<((m: MensajeLlamada) => void) | null>(null);
  const escucharLlamada = useCallback((f: (m: MensajeLlamada) => void) => {
    receptorLlamada.current = f;
  }, []);
  const presencia = useRef<{ yo: Presente | null; llamada: EnLlamada | null; grabando: boolean; cancion: string | null }>({ yo: null, llamada: null, grabando: false, cancion: null });
  const presentarse = useCallback(() => {
    const ch = canal.current;
    const { yo: p, llamada, grabando, cancion: c } = presencia.current;
    if (!ch || !p) return Promise.resolve();
    return ch.track({ ...p, ...(llamada ? { llamada } : {}), ...(grabando ? { grabando } : {}), ...(c ? { cancion: c } : {}) }).then(() => undefined);
  }, []);
  // (canal del equipo) Otra canción: se vuelve a presentar con ella, sin salir del canal
  useEffect(() => {
    if (presencia.current.cancion === cancion) return;
    presencia.current.cancion = cancion;
    void presentarse().catch(() => undefined);
  }, [cancion, presentarse]);
  /** Estás grabando con REC (o dejas de grabar): lo ven todos */
  const ponerGrabando = useCallback(
    (si: boolean) => {
      if (presencia.current.grabando === si) return;
      presencia.current.grabando = si;
      void presentarse().catch(() => undefined);
    },
    [presentarse],
  );
  /** Entra (con el micro y la cámara como estén) o sale (`null`) de la videollamada: lo ven todos */
  const ponerLlamada = useCallback(
    (l: EnLlamada | null) => {
      presencia.current.llamada = l;
      void presentarse().catch(() => undefined);
    },
    [presentarse],
  );
  const enviarLlamada = useCallback((s: SenalLlamada) => {
    const ch = canal.current;
    const y = yo.current;
    if (!ch || !y) return;
    void ch.send({ type: "broadcast", event: "llamada", payload: { ...s, de: y.aparato, quien: y.nombre } }).catch(() => undefined);
  }, []);
  /** Por tipo de orden: la que espera para salir y cuándo salió la última */
  const agrupadas = useRef(new Map<string, { t: ReturnType<typeof setTimeout> | null; ultimo: number; orden: Orden | null }>());

  const enviar = useCallback((o: Orden, agrupar: boolean | string = false) => {
    const mandar = (x: Orden) => {
      const ch = canal.current;
      const y = yo.current;
      if (!ch || !y) return;
      void ch.send({ type: "broadcast", event: "orden", payload: { ...x, de: y.aparato, quien: y.nombre } }).catch(() => undefined);
    };
    if (!canal.current) return;
    if (!agrupar) {
      // Lo que esperaba sale antes: que lleguen en el orden en que se hicieron
      for (const g of agrupadas.current.values()) {
        if (!g.t) continue;
        clearTimeout(g.t);
        g.t = null;
        g.ultimo = Date.now();
        if (g.orden) mandar(g.orden);
        g.orden = null;
      }
      return mandar(o);
    }
    const clave = typeof agrupar === "string" ? agrupar : o.tipo;
    let g = agrupadas.current.get(clave);
    if (!g) agrupadas.current.set(clave, (g = { t: null, ultimo: 0, orden: null }));
    const slot = g;
    slot.orden = o;
    if (slot.t) return;
    slot.t = setTimeout(
      () => {
        slot.t = null;
        slot.ultimo = Date.now();
        if (slot.orden) mandar(slot.orden);
        slot.orden = null;
      },
      Math.max(0, slot.ultimo + AGRUPAR_MS - Date.now()),
    );
  }, []);

  const soyElPrimero = useCallback(() => {
    const y = yo.current;
    if (!y) return false;
    let primero: { clave: string; desde: number } | null = null;
    for (const [clave, lista] of Object.entries(presentes.current)) {
      for (const p of lista) if (!primero || p.desde < primero.desde || (p.desde === primero.desde && clave < primero.clave)) primero = { clave, desde: p.desde };
    }
    return primero?.clave === y.aparato;
  }, []);

  useEffect(() => {
    if (!pid) return;
    let vivo = true;
    let ch: RealtimeChannel | null = null;
    // Para volver a conectar sola tras un corte (en el iPhone, al bloquear la pantalla o al caducar la sesión)
    let espera: ReturnType<typeof setTimeout> | null = null;
    let vigia: ReturnType<typeof setTimeout> | null = null;
    let intentos = 0;
    let enCurso = false;
    const poner = (cambio: Partial<{ gente: Persona[]; aparatos: Aparato[]; estado: EstadoSala; motivo: string | null }>) => {
      if (vivo)
        setEstado((e) => ({
          pid,
          gente: e?.pid === pid ? e.gente : VACIA,
          aparatos: e?.pid === pid ? e.aparatos : NINGUNO,
          estado: e?.pid === pid ? e.estado : "conectando",
          motivo: e?.pid === pid ? e.motivo : null,
          ...cambio,
        }));
    };
    const soltar = () => {
      if (vigia) clearTimeout(vigia);
      vigia = null;
      if (!ch) return;
      const viejo = ch;
      ch = null;
      canal.current = null;
      soltarCanal(viejo);
    };
    /** Algo ha fallado: se suelta lo que haya y se vuelve a probar dentro de un poco */
    const reintentar = (motivo: string) => {
      if (!vivo) return;
      soltar();
      presentes.current = {};
      poner({ estado: "fallo", motivo, gente: VACIA, aparatos: NINGUNO });
      if (espera) return;
      const ms = PAUSAS[Math.min(intentos, PAUSAS.length - 1)];
      intentos++;
      espera = setTimeout(() => {
        espera = null;
        void conectar();
      }, ms);
    };
    const conectar = async () => {
      if (!vivo || enCurso || ch) return;
      enCurso = true;
      try {
        const sesion = await sesionActual();
        if (!vivo) return;
        if (!sesion) return reintentar("Entra con tu cuenta (en Ajustes) para estar en la sesión.");
        const uid = sesion.user.id;
        // Que sea de verdad de este proyecto (y el nombre con el que le conocen en él)
        let nombre = "";
        // El canal en directo es secreto: solo lo da el servidor a los del proyecto (lib/proyectos/servidor, canalDe)
        let secreto = "";
        try {
          const v = await verProyecto(pid);
          nombre = v.miembros.find((m) => m.uid === uid)?.nombre ?? "";
          secreto = (equipo ? v.canalEquipo : v.canal) ?? "";
        } catch (e) {
          const m = (e as Error).message || "";
          // (no estar en el equipo o no aceptar la donación no se arregla probando otra vez)
          if (/equipo|donaci/i.test(m)) return poner({ estado: "fallo", motivo: m });
          return reintentar("Sin conexión con la sesión: vuelvo a probar…");
        }
        if (!vivo) return;
        if (!secreto) return poner({ estado: "fallo", motivo: "Aún no puedes entrar en la sesión de este equipo." });
        await medirHora().catch(() => undefined);
        if (!vivo) return;
        const nombreCanal = `${equipo ? "equipo" : "proyecto"}:${secreto}`;
        await canalLibre(nombreCanal);
        if (!vivo || ch) return;
        const aparato = yo.current?.aparato ?? crypto.randomUUID();
        yo.current = { aparato, nombre: nombre || "Alguien" };
        const sala: Sala = { enviar, soyElPrimero, aparato };
        const desde = horaComun();
        const este = nube().channel(nombreCanal, { config: { presence: { key: aparato }, broadcast: { self: false } } });
        ch = este;
        este.on("presence", { event: "sync" }, () => {
          if (!vivo || ch !== este) return;
          presentes.current = este.presenceState<Presente>();
          const aparatos = aparatosDe(presentes.current, aparato);
          poner({ aparatos, gente: genteDe(aparatos, uid) });
        });
        este.on("broadcast", { event: "orden" }, ({ payload }) => {
          if (!vivo || ch !== este) return;
          const m = payload as Mensaje;
          if (!m || m.de === aparato) return;
          // (el chat del equipo va a quien lo esté mirando: lib/proyectos/chat)
          if (pasarChat(m)) return;
          receptor.current?.(m, sala);
        });
        este.on("broadcast", { event: "llamada" }, ({ payload }) => {
          if (!vivo || ch !== este) return;
          const m = payload as MensajeLlamada;
          if (m && m.de !== aparato) receptorLlamada.current?.(m);
        });
        // Si no contesta, se vuelve a empezar (un canal que se quedó a medias no avisa de nada)
        vigia = setTimeout(() => {
          vigia = null;
          if (vivo && ch === este && canal.current !== este) reintentar("La sesión no contesta: vuelvo a probar…");
        }, SIN_RESPUESTA_MS);
        este.subscribe((s) => {
          if (!vivo || ch !== este) return;
          if (s === "SUBSCRIBED") {
            // (también al volver tras un corte: se vuelve a presentar y a pedir cómo va)
            if (vigia) clearTimeout(vigia);
            vigia = null;
            intentos = 0;
            canal.current = este;
            poner({ estado: "directo", motivo: null });
            presencia.current.yo = { uid, nombre: yo.current?.nombre ?? "", desde };
            // (en el del equipo no se toca: nadie tiene que contarte cómo va)
            void presentarse().then(() => (equipo ? undefined : enviar({ tipo: "hola" })));
          } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
            reintentar("Se ha cortado la sesión: vuelvo a conectar…");
          }
        });
      } finally {
        enCurso = false;
      }
    };
    void conectar();
    // Al volver a la app o recuperar la red: si estaba cortada, se prueba ya (sin esperar)
    const ya = () => {
      if (!vivo || document.visibilityState !== "visible" || ch || enCurso) return;
      if (espera) clearTimeout(espera);
      espera = null;
      void conectar();
    };
    document.addEventListener("visibilitychange", ya);
    window.addEventListener("online", ya);
    const esperando = agrupadas.current;
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", ya);
      window.removeEventListener("online", ya);
      if (espera) clearTimeout(espera);
      for (const g of esperando.values()) if (g.t) clearTimeout(g.t);
      esperando.clear();
      presentes.current = {};
      presencia.current = { yo: null, llamada: null, grabando: false, cancion: presencia.current.cancion };
      soltar();
      yo.current = null;
    };
  }, [pid, equipo, enviar, soyElPrimero, presentarse]);

  const actual = pid && estado?.pid === pid ? estado : null;
  return {
    /** Hay sesión (la canción es de un proyecto) */
    activa: !!pid,
    gente: actual?.gente ?? VACIA,
    /** Cada aparato conectado, con cómo está en la videollamada */
    aparatos: actual?.aparatos ?? NINGUNO,
    estado: actual?.estado ?? ("conectando" as EstadoSala),
    /** Por qué no está en directo (o null): «Se ha cortado la sesión: vuelvo a conectar…» */
    motivo: actual?.motivo ?? null,
    enviar,
    soyElPrimero,
    escuchar,
    enviarLlamada,
    escucharLlamada,
    ponerLlamada,
    ponerGrabando,
  };
}

/**
 * Quién está ahora en el equipo y en qué canción, sin entrar uno mismo (la pantalla del equipo, en
 * «Equipos»): se escucha la presencia del canal del equipo (`canal`: su secreto, de «ver»).
 */
export function useGenteEquipo(canal: string | null): { aparatos: Aparato[]; enviar: (o: Orden, quien: string) => void } {
  const [aparatos, setAparatos] = useState<{ canal: string; lista: Aparato[] } | null>(null);
  const abierto = useRef<{ ch: RealtimeChannel; clave: string } | null>(null);
  useEffect(() => {
    if (!canal) return;
    let vivo = true;
    let ch: RealtimeChannel | null = null;
    const clave = `mira-${crypto.randomUUID()}`;
    void (async () => {
      // (el canal del equipo lo puede estar soltando la canción que acabas de cerrar)
      await canalLibre(`equipo:${canal}`);
      if (!vivo) return;
      const este = nube().channel(`equipo:${canal}`, { config: { presence: { key: clave } } });
      ch = este;
      este.on("presence", { event: "sync" }, () => {
        if (vivo) setAparatos({ canal, lista: aparatosDe(este.presenceState<Presente>(), "") });
      });
      // (el chat del equipo también llega aquí)
      este.on("broadcast", { event: "orden" }, ({ payload }) => {
        const m = payload as Mensaje;
        if (vivo && m && m.de !== clave) pasarChat(m);
      });
      este.subscribe((s) => {
        if (vivo && s === "SUBSCRIBED") abierto.current = { ch: este, clave };
      });
    })();
    return () => {
      vivo = false;
      abierto.current = null;
      if (ch) soltarCanal(ch);
    };
  }, [canal]);
  const enviar = useCallback((o: Orden, quien: string) => {
    const a = abierto.current;
    if (a) void a.ch.send({ type: "broadcast", event: "orden", payload: { ...o, de: a.clave, quien } }).catch(() => undefined);
  }, []);
  return { aparatos: canal && aparatos?.canal === canal ? aparatos.lista : NINGUNO, enviar };
}

/** Si es del chat del equipo, a quien lo esté mirando (true: era del chat) */
function pasarChat(m: Mensaje): boolean {
  if (m.tipo === "chat") avisarChat({ tipo: "nuevo", mensaje: m.mensaje });
  else if (m.tipo === "chat-fuera") avisarChat({ tipo: "fuera", equipo: String(m.equipo), id: String(m.id) });
  else if (m.tipo === "reaccion") {
    // (las reacciones van por el mismo camino: no tocan la canción)
    const x = reaccionValida(m);
    if (x) avisarReaccion(x);
  } else return false;
  return true;
}

/** Las iniciales de un nombre («Marta López» → «ML») */
export function iniciales(nombre: string): string {
  const p = nombre.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "?") + (p[1]?.[0] ?? "")).toUpperCase();
}

/** Un color propio para cada músico (siempre el mismo) */
export function colorDe(uid: string): string {
  let h = 0;
  for (let i = 0; i < uid.length; i++) h = (h * 31 + uid.charCodeAt(i)) >>> 0;
  const tonos = [18, 34, 48, 140, 168, 198, 222, 268, 320, 352];
  return `hsl(${tonos[h % tonos.length]} 55% 46%)`;
}
