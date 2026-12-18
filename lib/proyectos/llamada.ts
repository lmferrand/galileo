// La videollamada de un equipo: los que tienen abierta una de sus canciones se ven y se oyen (hasta 4 o 5),
// con conexiones directas de aparato a aparato (WebRTC, sin servidor de vídeo: gratis). Se avisan por
// el canal de la sesión en directo (lib/proyectos/sala): quién está en la llamada va en su presencia
// y las señales para conectarse, a cada aparato. De cada pareja ofrece la conexión el aparato de id
// menor: así no se cruzan dos ofertas.
//
// El micro va tal cual (con el quitaecos del navegador), nunca pasado por el audio de la app. Con el
// «modo música», sin quitaecos ni quitarruidos y con más calidad: para que se oiga bien un instrumento
// (con auriculares, o se acopla). El vídeo es pequeño (320×240, 15 imágenes por segundo): son
// ventanitas. Al dejar la pantalla (otra pestaña, o una canción de otro equipo) se sale de la llamada y
// se apagan cámara y micro; pasar a otra canción del mismo equipo desde la Mesa no la corta (va por el
// canal del equipo, useSala con `equipo`).
//
// En la Mesa se entra solo y «callado» (sin pedir cámara ni micro): ves y oyes a los demás, y cada uno
// enciende lo suyo si quiere. Las conexiones dejan sitio desde el principio para mandar sonido y vídeo,
// así encenderlos luego no obliga a volver a conectar.
//
// Si una conexión no llega a conectar (o se corta y no vuelve), se rehace entera, cada vez esperando un
// poco más; cada una lleva su número (`cx` en sus señales), así lo de una vieja no se mezcla con la
// nueva. Mientras la sesión se reconecta (el iPhone al volver a la app), las conexiones siguen: el vídeo
// va de aparato a aparato y no necesita la sesión para seguir.
//
// Cada conexión lleva además un canal de datos (sin esperas ni reenvíos: lo que se pierde, se pierde)
// para lo que cambia muchas veces por segundo, como el ratón de cada uno (components/RatonesLlamada).
// Va de aparato a aparato: no gasta mensajes del servidor de la sesión.

import { useCallback, useEffect, useRef, useState } from "react";
import { asegurarPermiso } from "@/lib/cuenta/cliente";
import { sesionActual } from "@/lib/nube/cliente";
import type { Aparato, EnLlamada, EstadoSala, MensajeLlamada, SenalLlamada } from "./sala";

const STUN: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const MUSICA: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
/** El sonido que mandas en modo música (la voz va con lo que decida el navegador, unos 32 kbps) */
const MUSICA_BPS = 128_000;
// (todo «ideal»: un «max» que la cámara no cumpla deja sin cámara)
const VIDEO: MediaTrackConstraints = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15 }, facingMode: "user" };
/** Lo que gasta como mucho el vídeo que mandas a cada uno */
const VIDEO_BPS = 300_000;
/**
 * El vídeo que mandas, según a cuántos: cada uno recibe el suyo, así que con muchos en la llamada
 * se manda más ligero (menos datos, menos imágenes por segundo y, con 6 o más, más pequeño)
 */
function videoSegun(otros: number) {
  if (otros >= 5) return { bps: 120_000, fps: 10, escala: 1.5 };
  if (otros >= 3) return { bps: 200_000, fps: 12, escala: 1 };
  return { bps: VIDEO_BPS, fps: 15, escala: 1 };
}

async function servidoresIce(): Promise<RTCIceServer[]> {
  try {
    const s = await sesionActual();
    const r = await fetch("/api/ice", { method: "POST", headers: s ? { Authorization: `Bearer ${s.access_token}` } : {} });
    const d = (await r.json()) as { iceServers?: RTCIceServer[] };
    return d.iceServers?.length ? d.iceServers : STUN;
  } catch {
    return STUN;
  }
}

export type EstadoConexion = "conectando" | "bien" | "fallo";

const esIphone = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
const nombreDe = (e: unknown) => (e instanceof Error || e instanceof DOMException ? e.name : "");

/** Por qué no hay cámara, dicho para arreglarlo */
function avisoDeCamara(e: unknown): string {
  const n = nombreDe(e);
  if (n === "NotAllowedError" || n === "SecurityError")
    return esIphone()
      ? "La cámara no tiene permiso. Cierra Galileo del todo y ábrela otra vez: al tocar la cámara, elige «Permitir». Si no te lo pregunta: Ajustes → Apps → Safari → Cámara → «Preguntar»."
      : "La cámara no tiene permiso. Dáselo en los ajustes del navegador (el candado junto a la dirección) y vuelve a tocar la cámara.";
  if (n === "NotReadableError" || n === "AbortError") return "La cámara la está usando otra app (una llamada, WhatsApp…). Ciérrala y vuelve a tocar la cámara.";
  return "No se encuentra la cámara de este aparato: se te oye, pero no se te ve.";
}

/** Por qué no hay micro, dicho para arreglarlo */
function avisoDeMicro(e: unknown): string {
  const n = nombreDe(e);
  if (n === "NotReadableError" || n === "AbortError") return "El micro lo está usando otra app (una llamada, WhatsApp…). Ciérrala y vuelve a tocar «Micro».";
  if (n === "NotFoundError") return "No se encuentra el micro de este aparato: se te ve, pero no se te oye.";
  return esIphone()
    ? "El micro no tiene permiso. Cierra Galileo del todo y ábrela otra vez: al tocar «Micro», elige «Permitir». Si no te lo pregunta: Ajustes → Apps → Safari → Micrófono → «Preguntar»."
    : "El micro no tiene permiso. Dáselo en los ajustes del navegador (el candado junto a la dirección) y vuelve a tocar «Micro».";
}

/** Por dónde va (o irá) lo tuyo de cada clase a otro aparato */
const transceptor = (pc: RTCPeerConnection, clase: "audio" | "video") => pc.getTransceivers().find((t) => t.receiver.track.kind === clase && t.currentDirection !== "stopped");

/** Una ventanita: tú o cada uno de los demás aparatos de la llamada */
export interface Ventana {
  aparato: string;
  uid: string;
  nombre: string;
  yo: boolean;
  stream: MediaStream | null;
  mic: boolean;
  cam: boolean;
  estado: EstadoConexion;
  hablando: boolean;
  /** Graba con REC en la Mesa */
  grabando: boolean;
  musica: boolean;
}

interface Conexion {
  pc: RTCPeerConnection;
  ofrezco: boolean;
  /** Su número (va en sus señales) y el de la del otro lado, cuando se sabe */
  id: string;
  suyo: string | null;
  /** Desde cuándo no está conectada (null: conectada) */
  malDesde: number | null;
  /** Lo que llega del otro (sonido y vídeo, juntos en una sola pista para su ventanita) */
  llegan: MediaStreamTrack[];
  /** Candidatos del otro que llegan antes que su descripción */
  esperando: RTCIceCandidateInit[];
  /** Los míos, que salen juntos cada poco */
  salida: RTCIceCandidateInit[];
  t: ReturnType<typeof setTimeout> | null;
  /** El canal de datos con ese aparato (lo abre el que ofrece) */
  canal: RTCDataChannel | null;
}

/** Lo que llega por los canales de datos: de qué aparato y qué (un objeto) */
export type OyenteDatos = (de: string, dato: Record<string, unknown>) => void;

interface Entrada {
  stream: MediaStream;
  ice: RTCIceServer[];
}

/** Lo que la llamada necesita de la sala (useSala) */
export interface SalaLlamada {
  pid: string | null;
  estado: EstadoSala;
  aparatos: Aparato[];
  enviarLlamada: (s: SenalLlamada) => void;
  escucharLlamada: (f: (m: MensajeLlamada) => void) => void;
  ponerLlamada: (l: EnLlamada | null) => void;
}

/** Lo que se espera a que conecte antes de rehacerla entera (luego, cada vez el doble, hasta 2 min) */
const REHACER_MS = 15_000;
const REHACER_TOPE_MS = 120_000;
const nuevoCx = () => Math.random().toString(36).slice(2, 10);
const ahora = () => Date.now();
/** Lo que se espera a alguien que deja de verse en la sesión con la conexión aún viva (se le cortó la sesión un momento) */
const AUSENTE_MS = 20_000;

/** (se entra «callado», sin cámara ni micro: así sigue viva hasta salir) */
const viva = (e: Entrada) => e.stream.getTracks().length === 0 || e.stream.getTracks().some((t) => t.readyState === "live");

export function useLlamada({ pid, estado, aparatos, enviarLlamada, escucharLlamada, ponerLlamada }: SalaLlamada) {
  const [entrada, setEntrada] = useState<Entrada | null>(null);
  const [entrando, setEntrando] = useState(false);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [remotos, setRemotos] = useState<Record<string, { stream: MediaStream | null; estado: EstadoConexion }>>({});
  const [hablando, setHablando] = useState("");
  const [invitacion, setInvitacion] = useState<{ quien: string; n: number } | null>(null);
  const [musica, setMusica] = useState(false);
  const [cambiandoMicro, setCambiandoMicro] = useState(false);
  const [pidiendoCam, setPidiendoCam] = useState(false);
  const [pidiendoMic, setPidiendoMic] = useState(false);
  /** Por qué no hay cámara (hasta que la haya o lo cierres) */
  const [avisoCam, setAvisoCam] = useState<string | null>(null);
  const musicaAhora = useRef(false);
  const conexiones = useRef(new Map<string, Conexion>());
  /** Cuántas veces se ha rehecho la conexión con cada aparato sin llegar a conectar (para esperar más cada vez) */
  const rehechas = useRef(new Map<string, number>());
  /** Los que han dejado de verse en la sesión con la conexión aún viva, y desde cuándo */
  const ausentes = useRef(new Map<string, number>());
  const oyenteDatos = useRef<OyenteDatos | null>(null);
  /** La entrada con la que se está de verdad en la llamada (null al salir o al dejar la pantalla) */
  const activa = useRef<Entrada | null>(null);

  const yo = aparatos.find((a) => a.yo) ?? null;
  const miAparato = yo?.aparato ?? null;
  const enSala = estado === "directo";

  const ponerRemoto = (ap: string, cambio: Partial<{ stream: MediaStream | null; estado: EstadoConexion }>) =>
    setRemotos((r) => ({ ...r, [ap]: { stream: r[ap]?.stream ?? null, estado: r[ap]?.estado ?? "conectando", ...cambio } }));

  /** Lo que gasta cada envío: el vídeo, poco; el sonido, más en modo música */
  const limitar = (pc: RTCPeerConnection) => {
    for (const s of pc.getSenders()) {
      const p = s.getParameters();
      if (!p.encodings?.length || !s.track) continue;
      if (s.track.kind === "video") {
        const v = videoSegun(conexiones.current.size);
        p.encodings[0].maxBitrate = v.bps;
        p.encodings[0].maxFramerate = v.fps;
        p.encodings[0].scaleResolutionDownBy = v.escala;
        // (si el navegador no admite alguno, al menos el límite de datos)
        void s.setParameters(p).catch(() => {
          const q = s.getParameters();
          if (!q.encodings?.length) return;
          q.encodings[0].maxBitrate = v.bps;
          return s.setParameters(q).catch(() => undefined);
        });
        continue;
      }
      if (musicaAhora.current) p.encodings[0].maxBitrate = MUSICA_BPS;
      else delete p.encodings[0].maxBitrate;
      void s.setParameters(p).catch(() => undefined);
    }
  };

  /** Al entrar o salir alguien, el vídeo de todas las conexiones se ajusta a cuántos sois */
  const limitarTodas = () => {
    for (const c of conexiones.current.values()) if (c.pc.connectionState === "connected") limitar(c.pc);
  };

  const cerrar = (ap: string) => {
    ausentes.current.delete(ap);
    const c = conexiones.current.get(ap);
    if (!c) return;
    if (c.t) clearTimeout(c.t);
    c.pc.close();
    conexiones.current.delete(ap);
    limitarTodas();
  };

  const crear = (ap: string, ofrezco: boolean, e: Entrada, suyo: string | null = null): Conexion => {
    const pc = new RTCPeerConnection({ iceServers: e.ice });
    const c: Conexion = { pc, ofrezco, id: nuevoCx(), suyo, malDesde: ahora(), llegan: [], esperando: [], salida: [], t: null, canal: null };
    conexiones.current.set(ap, c);
    // El canal de datos: lo abre el que ofrece (antes de su oferta, para que vaya en ella)
    const unir = (canal: RTCDataChannel) => {
      c.canal = canal;
      canal.onmessage = (ev) => {
        if (conexiones.current.get(ap) !== c || typeof ev.data !== "string" || ev.data.length > 2000) return;
        try {
          const d = JSON.parse(ev.data) as unknown;
          if (d && typeof d === "object" && !Array.isArray(d)) oyenteDatos.current?.(ap, d as Record<string, unknown>);
        } catch {
          /* no era para nosotros */
        }
      };
    };
    if (ofrezco) unir(pc.createDataChannel("datos", { ordered: false, maxRetransmits: 0 }));
    else pc.ondatachannel = (ev) => unir(ev.channel);
    pc.onicecandidate = (ev) => {
      if (!ev.candidate) return;
      c.salida.push(ev.candidate.toJSON());
      c.t ??= setTimeout(() => {
        c.t = null;
        const ice = c.salida.splice(0);
        if (ice.length && conexiones.current.get(ap) === c) enviarLlamada({ tipo: "ice", para: ap, ice, cx: c.id });
      }, 150);
    };
    pc.ontrack = (ev) => {
      if (conexiones.current.get(ap) !== c) return;
      // (el vídeo de quien entró sin cámara llega suelto, sin su sonido: se juntan)
      if (!c.llegan.includes(ev.track)) c.llegan.push(ev.track);
      ponerRemoto(ap, { stream: new MediaStream(c.llegan) });
    };
    pc.onconnectionstatechange = () => {
      if (conexiones.current.get(ap) !== c) return;
      const s = pc.connectionState;
      if (s === "connected") {
        c.malDesde = null;
        rehechas.current.delete(ap);
        ponerRemoto(ap, { estado: "bien" });
        limitarTodas();
        return;
      }
      c.malDesde ??= ahora();
      if (s === "failed") {
        // Se vuelve a buscar camino (solo al fallar: «disconnected» se arregla solo)
        ponerRemoto(ap, { estado: "fallo" });
        if (c.ofrezco) void ofrecer(ap, true);
      }
    };
    return c;
  };

  const soltar = async (c: Conexion) => {
    for (const i of c.esperando.splice(0)) await c.pc.addIceCandidate(i).catch(() => undefined);
  };

  const ofrecer = async (ap: string, reinicio = false) => {
    const e = activa.current;
    if (!e) return;
    let c = conexiones.current.get(ap);
    if (!c) {
      c = crear(ap, true, e);
      for (const t of e.stream.getTracks()) c.pc.addTrack(t, e.stream);
      // Sin cámara (o sin micro), igualmente se recibe la de los demás. Los dos quedan abiertos también
      // para mandar: si luego los enciendes, van por ahí sin volver a conectar
      if (!e.stream.getAudioTracks().length) c.pc.addTransceiver("audio", { direction: "sendrecv", streams: [e.stream] });
      if (!e.stream.getVideoTracks().length) c.pc.addTransceiver("video", { direction: "sendrecv", streams: [e.stream] });
    }
    const pc = c.pc;
    try {
      await pc.setLocalDescription(await pc.createOffer(reinicio ? { iceRestart: true } : undefined));
      if (conexiones.current.get(ap) === c && pc.localDescription) enviarLlamada({ tipo: "sdp", para: ap, sdp: pc.localDescription.toJSON(), cx: c.id });
    } catch {
      /* se vuelve a probar si cambia quién está (o al rehacerla) */
    }
  };

  const recibir = async (m: MensajeLlamada) => {
    if (m.tipo === "llamo") {
      if (!activa.current && miAparato && m.para.includes(miAparato)) setInvitacion({ quien: m.quien, n: Date.now() });
      return;
    }
    const e = activa.current;
    if (!e || m.para !== miAparato) return;
    const ap = m.de;
    if (m.tipo === "ice") {
      const c = conexiones.current.get(ap);
      // (de una conexión suya que ya no es la que tenemos: se tira)
      if (!c || (m.cx && c.suyo && m.cx !== c.suyo)) return;
      if (c.pc.remoteDescription) for (const i of m.ice) await c.pc.addIceCandidate(i).catch(() => undefined);
      else c.esperando.push(...m.ice);
      return;
    }
    let c = conexiones.current.get(ap);
    try {
      if (m.sdp.type === "offer") {
        // El otro ha rehecho su conexión (otro número): la de aquí ya no vale, se empieza otra
        if (c && m.cx && c.suyo && m.cx !== c.suyo) {
          cerrar(ap);
          c = undefined;
        }
        const nueva = !c;
        if (!c) c = crear(ap, false, e, m.cx ?? null);
        c.suyo = m.cx ?? c.suyo;
        const pc = c.pc;
        await pc.setRemoteDescription(m.sdp);
        // (después de su oferta: así van por los mismos canales que abre él)
        if (nueva) {
          for (const t of e.stream.getTracks()) pc.addTrack(t, e.stream);
          // Sin cámara o sin micro: abiertos también para mandar (por si luego los enciendes)
          for (const x of pc.getTransceivers()) if (!x.sender.track && (x.direction === "recvonly" || x.direction === "inactive")) x.direction = "sendrecv";
        }
        await soltar(c);
        await pc.setLocalDescription(await pc.createAnswer());
        if (conexiones.current.get(ap) === c && pc.localDescription) enviarLlamada({ tipo: "sdp", para: ap, sdp: pc.localDescription.toJSON(), cx: c.id });
      } else if (c && c.pc.signalingState === "have-local-offer") {
        c.suyo = m.cx ?? c.suyo;
        await c.pc.setRemoteDescription(m.sdp);
        await soltar(c);
      }
    } catch {
      /* esa conexión no sale: se ve en su ventanita («Conectando…») */
    }
  };
  useEffect(() => {
    escucharLlamada((m) => void recibir(m));
  });

  // Estar en la llamada: hasta salir, cambiar de canción o dejar la pantalla
  useEffect(() => {
    if (!entrada) return;
    if (!pid || !viva(entrada)) {
      // (se apagó al dejar la pantalla, o ya no hay sesión: fuera de la llamada)
      for (const t of entrada.stream.getTracks()) t.stop();
      const t = setTimeout(() => setEntrada(null));
      return () => clearTimeout(t);
    }
    activa.current = entrada;
    const mapa = conexiones.current;
    return () => {
      activa.current = null;
      for (const c of mapa.values()) {
        if (c.t) clearTimeout(c.t);
        c.pc.close();
      }
      mapa.clear();
      for (const t of entrada.stream.getTracks()) t.stop();
      ponerLlamada(null);
    };
  }, [entrada, pid, ponerLlamada]);

  // Que los demás sepan que estás (y con qué)
  useEffect(() => {
    if (entrada && pid && enSala && viva(entrada)) ponerLlamada({ mic, cam, ...(musica ? { musica } : {}) });
  }, [entrada, pid, enSala, mic, cam, musica, ponerLlamada]);

  // Conectar con los que están en la llamada (y soltar a los que se van)
  const otros = aparatos
    .filter((a) => !a.yo && a.llamada)
    .map((a) => a.aparato)
    .sort()
    .join(" ");
  useEffect(() => {
    // (mientras la sesión se reconecta no se sabe quién está: las conexiones siguen como estaban)
    if (!activa.current || !miAparato || !enSala) return;
    const quedan = new Set(otros ? otros.split(" ") : []);
    for (const ap of quedan) ausentes.current.delete(ap);
    // (con la conexión aún viva se le espera un poco: puede que solo se le haya cortado la sesión)
    const idos = [...conexiones.current.entries()]
      .filter(([ap, c]) => {
        if (quedan.has(ap)) return false;
        if (c.pc.connectionState !== "connected") return true;
        if (!ausentes.current.has(ap)) ausentes.current.set(ap, ahora());
        return false;
      })
      .map(([ap]) => ap);
    for (const ap of idos) cerrar(ap);
    for (const ap of quedan) if (!conexiones.current.has(ap) && miAparato < ap) void ofrecer(ap);
    if (!idos.length) return;
    const t = setTimeout(() =>
      setRemotos((r) => {
        const n = { ...r };
        for (const ap of idos) delete n[ap];
        return n;
      }),
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrada, pid, miAparato, otros, enSala]);

  // Una conexión que no conecta (o se cortó y no vuelve) se rehace entera: la del que ofrece, con otra
  // oferta; la del otro, se suelta para recibir la nueva. Cada vez se espera el doble (hasta 2 min).
  useEffect(() => {
    if (!entrada) return;
    const t = setInterval(() => {
      if (!activa.current || !miAparato || document.visibilityState !== "visible") return;
      const ya = ahora();
      // (quien dejó de verse en la sesión y no ha vuelto: fuera)
      for (const [ap, desde] of [...ausentes.current]) {
        if (ya - desde < AUSENTE_MS && conexiones.current.get(ap)?.pc.connectionState === "connected") continue;
        cerrar(ap);
        setRemotos((r) => {
          const n = { ...r };
          delete n[ap];
          return n;
        });
      }
      for (const [ap, c] of [...conexiones.current]) {
        if (ausentes.current.has(ap)) continue;
        if (c.malDesde === null) continue;
        const veces = rehechas.current.get(ap) ?? 0;
        const espera = Math.min(REHACER_TOPE_MS, REHACER_MS * 2 ** veces) + (c.ofrezco ? 0 : REHACER_MS);
        if (ya - c.malDesde < espera) continue;
        rehechas.current.set(ap, veces + 1);
        cerrar(ap);
        ponerRemoto(ap, { stream: null, estado: "conectando" });
        if (miAparato < ap) void ofrecer(ap);
      }
    }, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrada, miAparato]);


  // Quién habla: su ventanita se ilumina
  useEffect(() => {
    if (!entrada) return;
    const t = setInterval(() => {
      const quien: string[] = [];
      for (const [ap, c] of conexiones.current) {
        const r = c.pc.getReceivers().find((x) => x.track?.kind === "audio");
        if ((r?.getSynchronizationSources?.()[0]?.audioLevel ?? 0) > 0.04) quien.push(ap);
      }
      const k = quien.sort().join(" ");
      setHablando((h) => (h === k ? h : k));
    }, 300);
    return () => clearInterval(t);
  }, [entrada]);

  // Una llamada que no contestas se va sola
  useEffect(() => {
    if (!invitacion) return;
    const t = setTimeout(() => setInvitacion(null), 30_000);
    return () => clearTimeout(t);
  }, [invitacion]);

  /** Tu permiso para que tu imagen y tu voz lleguen al equipo (la primera vez se pregunta) */
  const conPermiso = () =>
    asegurarPermiso("camara").then(
      () => true,
      (e: unknown) => {
        setError((e as Error).message);
        return false;
      },
    );
  /** `callado`: sin pedir cámara ni micro (en la Mesa): ves y oyes, y enciendes lo tuyo si quieres */
  const entrar = async (callado = false) => {
    if (entrando || entrada || !pid) return;
    setError(null);
    setInvitacion(null);
    if (callado) {
      setEntrando(true);
      const ice = await servidoresIce();
      setEntrando(false);
      setRemotos({});
      setMusica(false);
      musicaAhora.current = false;
      setMic(false);
      setCam(false);
      setAvisoCam(null);
      setEntrada({ stream: new MediaStream(), ice });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Este navegador no deja usar la cámara ni el micro.");
      return;
    }
    if (!(await conPermiso())) return;
    setEntrando(true);
    // Con cámara si se puede; si no (no hay, o no la deja), solo con el micro
    let falloCam: unknown = null;
    const pedir = (video: MediaTrackConstraints | boolean) =>
      navigator.mediaDevices.getUserMedia({ audio: AUDIO, video }).catch((err: unknown) => {
        falloCam = err;
        return null;
      });
    let stream = await pedir(VIDEO);
    // (una cámara que no da lo que se le pide: tal cual venga)
    if (!stream && nombreDe(falloCam) === "OverconstrainedError") stream = await pedir(true);
    const sinCam = !stream;
    stream ??= await navigator.mediaDevices.getUserMedia({ audio: AUDIO }).catch(() => null);
    if (!stream) {
      setEntrando(false);
      setError("Sin permiso para el micro: dale permiso en el navegador para entrar en la videollamada.");
      return;
    }
    const ice = await servidoresIce();
    setEntrando(false);
    setRemotos({});
    setMusica(false);
    musicaAhora.current = false;
    setMic(true);
    setCam(stream.getVideoTracks().length > 0);
    // (sin cámara porque no hay, ni se avisa; sin permiso u ocupada, sí: es para arreglarlo)
    const n = nombreDe(falloCam);
    setAvisoCam(sinCam && n !== "NotFoundError" && n !== "OverconstrainedError" ? avisoDeCamara(falloCam) : null);
    setEntrada({ stream, ice });
  };
  /** Cambia el micro de la llamada por otro (con o sin quitaecos) sin cortar a nadie */
  const cambiarMicro = async (enMusica: boolean): Promise<boolean> => {
    const e = activa.current;
    if (!e) return false;
    const nuevo = await navigator.mediaDevices
      .getUserMedia({ audio: enMusica ? MUSICA : AUDIO })
      .then((s) => s.getAudioTracks()[0] ?? null)
      .catch(() => null);
    if (!nuevo) return false;
    if (activa.current !== e) {
      nuevo.stop();
      return false;
    }
    const viejo = e.stream.getAudioTracks()[0] ?? null;
    nuevo.enabled = viejo ? viejo.enabled : true;
    musicaAhora.current = enMusica;
    for (const c of conexiones.current.values()) {
      const s = c.pc.getSenders().find((x) => x.track === viejo) ?? transceptor(c.pc, "audio")?.sender;
      if (s) await s.replaceTrack(nuevo).catch(() => undefined);
      limitar(c.pc);
    }
    if (viejo) {
      e.stream.removeTrack(viejo);
      viejo.stop();
    }
    e.stream.addTrack(nuevo);
    return true;
  };
  const cambiarMicroAhora = useRef(cambiarMicro);
  useEffect(() => {
    cambiarMicroAhora.current = cambiarMicro;
  });
  /**
   * Tras grabar con REC: si el aparato le ha quitado el micro a la llamada (el iPhone solo deja uno),
   * se recupera. Siempre la misma función.
   */
  const revisarMicro = useCallback(() => {
    const t = activa.current?.stream.getAudioTracks()[0];
    // (sin micro, porque no lo has encendido, no se pide)
    if (activa.current && t && (t.readyState === "ended" || t.muted)) void cambiarMicroAhora.current(musicaAhora.current);
  }, []);
  const alternarMusica = async () => {
    if (!entrada || cambiandoMicro) return;
    // Sin micro todavía: solo se apunta (al encenderlo, ya irá en modo música o voz)
    if (!entrada.stream.getAudioTracks().length) {
      musicaAhora.current = !musica;
      setMusica(!musica);
      return;
    }
    setCambiandoMicro(true);
    if (await cambiarMicro(!musica)) setMusica(!musica);
    setCambiandoMicro(false);
  };
  /** Lo tuyo nuevo (micro o cámara) sale por su sitio en cada conexión, sin cortar a nadie */
  const mandar = async (clase: "audio" | "video", pista: MediaStreamTrack) => {
    for (const [ap, c] of conexiones.current) {
      const x = transceptor(c.pc, clase);
      if (!x) continue;
      await x.sender.replaceTrack(pista).catch(() => undefined);
      // (con quien se conectó sin dejar sitio para mandarlo: se vuelve a acordar la conexión)
      if (x.direction !== "sendrecv" && x.direction !== "sendonly") {
        x.direction = "sendrecv";
        if (c.ofrezco) void ofrecer(ap);
      }
      limitar(c.pc);
    }
  };
  /** Encender el micro cuando se entró sin él (callado, o sin permiso): se pide */
  const pedirMicro = async () => {
    const e = activa.current;
    if (!e || pidiendoMic) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Este navegador no deja usar el micro.");
      return;
    }
    if (!(await conPermiso())) return;
    setPidiendoMic(true);
    let fallo: unknown = null;
    const nuevo = await navigator.mediaDevices
      .getUserMedia({ audio: musicaAhora.current ? MUSICA : AUDIO })
      .then((s) => s.getAudioTracks()[0] ?? null)
      .catch((err: unknown) => {
        fallo = err;
        return null;
      });
    setPidiendoMic(false);
    if (!nuevo) {
      setError(avisoDeMicro(fallo));
      return;
    }
    if (activa.current !== e) {
      nuevo.stop();
      return;
    }
    e.stream.addTrack(nuevo);
    await mandar("audio", nuevo);
    setError(null);
    setMic(true);
  };
  const alternarMic = () => {
    if (!entrada) return;
    if (!entrada.stream.getAudioTracks().length) {
      void pedirMicro();
      return;
    }
    for (const t of entrada.stream.getAudioTracks()) t.enabled = !mic;
    setMic(!mic);
  };
  /** Encender la cámara cuando se entró sin ella (sin permiso, u ocupada): se pide otra vez */
  const pedirCamara = async () => {
    const e = activa.current;
    if (!e || pidiendoCam) return;
    if (!(await conPermiso())) return;
    setPidiendoCam(true);
    let fallo: unknown = null;
    const pedir = (video: MediaTrackConstraints | boolean) =>
      navigator.mediaDevices
        .getUserMedia({ video })
        .then((s) => s.getVideoTracks()[0] ?? null)
        .catch((err: unknown) => {
          fallo = err;
          return null;
        });
    let v = await pedir(VIDEO);
    if (!v && nombreDe(fallo) === "OverconstrainedError") v = await pedir(true);
    setPidiendoCam(false);
    if (!v) {
      setAvisoCam(avisoDeCamara(fallo));
      return;
    }
    if (activa.current !== e) {
      v.stop();
      return;
    }
    e.stream.addTrack(v);
    await mandar("video", v);
    setAvisoCam(null);
    setCam(true);
  };
  // Al volver a la app (el iPhone apaga la cámara y el micro al salir): lo que se apagó, se enciende otra vez
  useEffect(() => {
    if (!entrada) return;
    const volver = () => {
      const e = activa.current;
      if (document.visibilityState !== "visible" || !e) return;
      const audio = e.stream.getAudioTracks()[0];
      if (audio && audio.readyState === "ended") void cambiarMicro(musicaAhora.current);
      const video = e.stream.getVideoTracks()[0];
      if (video && video.readyState === "ended") {
        e.stream.removeTrack(video);
        setCam(false);
        void pedirCamara();
      }
    };
    document.addEventListener("visibilitychange", volver);
    return () => document.removeEventListener("visibilitychange", volver);
  });
  const alternarCam = () => {
    if (!entrada) return;
    if (!entrada.stream.getVideoTracks().length) {
      void pedirCamara();
      return;
    }
    for (const t of entrada.stream.getVideoTracks()) t.enabled = !cam;
    setCam(!cam);
  };
  const porInvitar = aparatos.filter((a) => !a.yo && !a.llamada).map((a) => a.aparato);
  const invitar = () => {
    if (porInvitar.length) enviarLlamada({ tipo: "llamo", para: porInvitar });
  };

  /** Manda algo pequeño a todos los de la llamada por su canal de datos (si está abierto). Siempre la misma */
  const mandarDatos = useCallback((dato: Record<string, unknown>) => {
    const texto = JSON.stringify(dato);
    for (const c of conexiones.current.values()) {
      if (c.canal?.readyState !== "open") continue;
      try {
        c.canal.send(texto);
      } catch {
        /* canal cerrándose */
      }
    }
  }, []);
  /** Quién recibe lo que llega por los canales de datos (uno solo). Siempre la misma */
  const escucharDatos = useCallback((f: OyenteDatos | null) => {
    oyenteDatos.current = f;
  }, []);

  const ventanas: Ventana[] = entrada
    ? [
        { aparato: miAparato ?? "yo", uid: yo?.uid ?? "", nombre: yo?.nombre ?? "", yo: true, stream: entrada.stream, mic, cam, estado: "bien", hablando: false, grabando: !!yo?.grabando, musica },
        ...aparatos
          .filter((a) => !a.yo && a.llamada)
          .map((a) => ({
            aparato: a.aparato,
            uid: a.uid,
            nombre: a.nombre,
            yo: false,
            stream: remotos[a.aparato]?.stream ?? null,
            mic: !!a.llamada?.mic,
            cam: !!a.llamada?.cam,
            estado: remotos[a.aparato]?.estado ?? "conectando",
            hablando: hablando.split(" ").includes(a.aparato),
            grabando: a.grabando,
            musica: !!a.llamada?.musica,
          })),
      ]
    : [];

  return {
    dentro: !!entrada,
    entrando,
    error,
    ventanas,
    mic,
    cam,
    musica,
    cambiandoMicro,
    alternarMusica: () => void alternarMusica(),
    revisarMicro,
    tieneCam: !!entrada && entrada.stream.getVideoTracks().length > 0,
    tieneMic: !!entrada && entrada.stream.getAudioTracks().length > 0,
    pidiendoCam,
    pidiendoMic,
    avisoCam: entrada ? avisoCam : null,
    cerrarAvisoCam: () => setAvisoCam(null),
    /** Los que están en la sesión pero no en la llamada (para llamarles) */
    porInvitar: porInvitar.length,
    invitacion,
    entrar,
    salir: () => setEntrada(null),
    alternarMic,
    alternarCam,
    invitar,
    rechazar: () => setInvitacion(null),
    mandarDatos,
    escucharDatos,
  };
}
