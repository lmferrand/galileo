"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import Abriendo, { bajarCuandoPuedas } from "./Abriendo";
import Roseta from "./Roseta";
import Pala from "./Pala";
import Hoja from "./Hoja";
import SelectorAfinacion, { ID_CROMATICO } from "./SelectorAfinacion";
import EditorAfinacion from "./EditorAfinacion";
import Ajustes from "./Ajustes";
import Navegacion from "./Navegacion";
import FondoEstudio, { pedirPermisoMovimiento } from "./FondoEstudio";
import ElegirInstrumento from "./ElegirInstrumento";
import BarraAbajo from "./BarraAbajo";
import MetronomoPanel from "./MetronomoPanel";
import { leerAjusteRetraso, Looper, type EstadoLooper, type ModoLooper } from "@/lib/looper";
import { guardarAjustesMetronomo, leerAjustesMetronomo, Metronomo, type AjustesMetronomo, type Compas } from "@/lib/metronomo";
import { afinacionesDe, estandarDe, familiaDe, ESTANDAR, type Afinacion } from "@/lib/afinaciones";
import { enLetra, INSTRUMENTOS, instrumentoDe, marcarElegido, yaSeEligio, type InstrumentoId } from "@/lib/instrumentos";
import { abiertaPorElInicio, esOtro, guardarMiInstrumento, leerMiInstrumento, type OtroInstrumento } from "@/lib/miInstrumento";
import { consejoPermisoMicro } from "@/lib/permisoMicro";
import { sonarInstrumento } from "@/lib/sonidos";
import { instrumentoDelFondo, sitioDelFondo, type DelFondo } from "@/lib/fondoInstrumentos";
import { useHorizontal } from "@/lib/horizontal";
import { centsEntre, formatoHz, frecuenciaDe, midiDe, partesNota } from "@/lib/notas";
import { crearContextoAudio, Motor, type EstadoMicro, type LecturaEstable } from "@/lib/motor";
import { sonarAunqueEnSilencio } from "@/lib/sesionAudio";
import { tocarArpegio, tocarNota } from "@/lib/tono";
import type { EquipoId } from "@/lib/ampli/ajustes";
import { usePestanaVisible } from "@/lib/pestana";
import { guardarPreferencias, leerPreferencias, PREFERENCIAS_INICIALES, type Preferencias } from "@/lib/preferencias";

// (los amplis y pedales, el looper y la grabadora se bajan al abrirlos)
const cargarEquipo = () => import("./Equipo");
const Equipo = dynamic(cargarEquipo, { ssr: false, loading: () => <Abriendo /> });
const LooperPanel = dynamic(() => import("./LooperPanel"), { ssr: false });
const Grabadora = dynamic(() => import("./Grabadora"), { ssr: false });

const TOLERANCIA = 4; // cents
const TIEMPO_AFINADA = 350; // ms seguidos dentro de la tolerancia
const HISTERESIS = 60; // cents que tiene que ganar otra cuerda para cambiar en automático

type HojaAbierta = null | "afinacion" | "ajustes" | "editor" | "metronomo" | "grabar" | "looper";

const MS_TRANSICION = 900;
/** Al tocar un instrumento del fondo: lo que tarda en irse la pala que hay y en subir la nueva (como sus animaciones, en globals.css) */
const MS_BAJA_PALA = 430;
const MS_SUBE_PALA = 680;
/** Lo que no es fondo aunque tenga un instrumento detrás: los mandos, la pala y el círculo */
const NO_ES_FONDO = 'button, a, input, select, textarea, label, [role="button"], [role="switch"], [role="dialog"], .pala, .roseta, .cabecera, .barra-abajo, .elegir, .portada, .hoja-fondo, .equipo';

/** Lo que mide la pantalla («ancho alto»), al día: para saber dónde cae el ampli del fondo */
const alCambiarTamano = (aviso: () => void) => {
  window.addEventListener("resize", aviso);
  return () => window.removeEventListener("resize", aviso);
};
const useTamano = () =>
  useSyncExternalStore(
    alCambiarTamano,
    () => `${window.innerWidth} ${window.innerHeight}`,
    () => "",
  );

interface WakeLock {
  release: () => Promise<void>;
}

export default function Afinador() {
  const [prefs, setPrefs] = useState<Preferencias>(PREFERENCIAS_INICIALES);
  const [listo, setListo] = useState(false);
  const [estado, setEstado] = useState<EstadoMicro>("parado");
  // Lo que se oye y, en automático, la cuerda que se le asigna (con histéresis
  // para que no salte entre dos cuerdas cuando la nota cae a medio camino).
  const [senal, setSenal] = useState<{ lectura: LecturaEstable | null; auto: number | null }>({ lectura: null, auto: null });
  const [automatico, setAutomatico] = useState(true);
  const [cuerdaManual, setCuerdaManual] = useState(0);
  const [afinadas, setAfinadas] = useState<Set<number>>(() => new Set());
  const [hoja, setHoja] = useState<HojaAbierta>(null);
  // El botón «Mesa» de abajo lleva a la pestaña «Mesa»: es la misma Mesa, y la canción se pone allí
  // mismo. Antes abría aquí otra Mesa aparte que, al elegir canción, saltaba a «Pistas» para abrirla
  // («cuando selecciono la canción se sale la pantalla a Pistas, se salta»).
  const router = useRouter();
  const [celebrando, setCelebrando] = useState(false);
  const [tonoEn, setTonoEn] = useState<number | null>(null);
  // Pantalla de elegir instrumento: visible, yéndose (con la transición) o quitada.
  // «volviendo»: has tocado «Instrumentos» y la vista se aleja de tu instrumento hasta el estudio.
  // «espera»: al abrir la app, hasta saber si este músico ya eligió su instrumento (no se pinta nada).
  const [eleccion, setEleccion] = useState<{ fase: "espera" | "si" | "saliendo" | "volviendo" | "no"; id: InstrumentoId | OtroInstrumento | null }>(() => ({
    fase: yaSeEligio() ? "no" : "espera",
    id: null,
  }));
  // La primera vez de este músico: elige SU instrumento (Galileo se abre siempre con él)
  const [primeraVez, setPrimeraVez] = useState(false);
  const [subeLaPala, setSubeLaPala] = useState<boolean | "cambio">(false);
  // Has tocado un instrumento del fondo: la pala que hay se está yendo y viene la suya
  const [cambiandoA, setCambiandoA] = useState<InstrumentoId | null>(null);
  // El ampli y la pedalera de la guitarra que tienes: «yendo», la pala se está yendo para dejarles sitio
  const [equipo, setEquipo] = useState<"no" | "yendo" | "si">("no");
  // Metrónomo: vive aquí para que siga sonando con su hoja cerrada.
  const metronomo = useRef<Metronomo | null>(null);
  const [metro, setMetro] = useState<AjustesMetronomo>({ bpm: 90, compas: 4 });
  const [metroSonando, setMetroSonando] = useState(false);
  const [metroGolpe, setMetroGolpe] = useState<{ tiempo: number; n: number }>({ tiempo: -1, n: 0 });
  // Looper: también vive aquí (el bucle sigue sonando con su hoja cerrada).
  const looperRef = useRef<Looper | null>(null);
  const [looper, setLooper] = useState<Looper | null>(null);
  const [looperEstado, setLooperEstado] = useState<EstadoLooper>({ fase: "apagado", capas: 0, largo: 0, error: null });
  const [looperModo, setLooperModo] = useState<ModoLooper>("libre");

  const motor = useRef<Motor | null>(null);
  const ctxTono = useRef<AudioContext | null>(null);
  const cuerdaAuto = useRef<number | null>(null);
  const config = useRef<{ notas: number[]; la4: number }>({ notas: ESTANDAR.notas, la4: 440 });
  const dentroDesde = useRef<{ cuerda: number; t: number } | null>(null);
  const bloqueo = useRef<WakeLock | null>(null);
  const temporizadores = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Preferencias guardadas: se leen después de hidratar para no descuadrar el HTML. Esto vuelve a
  // pasar cada vez que vuelves a la pestaña: si no han cambiado se deja el mismo objeto, así no se
  // repinta todo el afinador (era parte del tirón al volver).
  useEffect(() => {
    const igual = <T,>(antes: T, ahora: T) => (JSON.stringify(antes) === JSON.stringify(ahora) ? antes : ahora);
    let leidas = leerPreferencias();
    // Al abrir la app: con el instrumento de este músico; si aún no lo ha elegido, se lo preguntamos.
    // El piano, la voz y la batería no se afinan: a quien los toca, Galileo le abre el Estudio.
    if (!yaSeEligio()) {
      const mio = leerMiInstrumento();
      if (mio === null) {
        setPrimeraVez(true);
        setEleccion({ fase: "si", id: null });
      } else {
        marcarElegido();
        if (esOtro(mio)) {
          if (abiertaPorElInicio()) router.replace("/estudio");
        } else if (leidas.instrumento !== mio) {
          leidas = { ...leidas, instrumento: mio };
          guardarPreferencias(leidas);
        }
        setEleccion({ fase: "no", id: null });
      }
    }
    setPrefs((p) => igual(p, leidas));
    setMetro((m) => igual(m, leerAjustesMetronomo()));
    setListo(true);
    return () => {
      metronomo.current?.cerrar();
      metronomo.current = null;
      looperRef.current?.cerrar();
      looperRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar (router no cambia)
  }, []);

  usePestanaVisible("afinar");
  // Al ocultarse (cambias de pestaña; ver next.config.ts) la pantalla no se desmonta y conserva su
  // estado. Lo que antes se perdía al salir se deja como al entrar: el micro, el metrónomo y el looper
  // ya se han apagado en sus efectos; aquí se pone su estado a juego, se cierran las hojas y se acaban
  // las transiciones a medias (sus temporizadores se han cancelado).
  useLayoutEffect(
    () => () => {
      setEstado("parado");
      setSenal((v) => (v.lectura === null && v.auto === null ? v : { lectura: null, auto: null }));
      setHoja(null);
      setCelebrando(false);
      setTonoEn(null);
      setSubeLaPala(false);
      setCambiandoA(null);
      setEquipo("no");
      setEleccion((e) => (e.fase === "saliendo" ? { fase: "no", id: null } : e.fase === "volviendo" ? { fase: "si", id: null } : e));
      setMetroSonando(false);
      setMetroGolpe((g) => (g.tiempo === -1 ? g : { tiempo: -1, n: g.n }));
      setLooper(null);
      setLooperEstado((e) => (e.fase === "apagado" && !e.capas && !e.error ? e : { fase: "apagado", capas: 0, largo: 0, error: null }));
      bloqueo.current?.release().catch(() => undefined);
      bloqueo.current = null;
    },
    [],
  );

  const abrirLooper = () => {
    if (!looperRef.current) {
      const l = new Looper();
      l.fijarAjuste(leerAjusteRetraso());
      l.alCambiar = setLooperEstado;
      looperRef.current = l;
      setLooper(l);
    }
    setHoja("looper");
  };

  // ---------- Metrónomo ----------
  const cambiarMetro = (cambio: Partial<AjustesMetronomo>) => {
    setMetro((m) => {
      const nuevo = { ...m, ...cambio };
      guardarAjustesMetronomo(nuevo);
      if (metronomo.current) {
        metronomo.current.bpm = nuevo.bpm;
        metronomo.current.compas = nuevo.compas;
      }
      return nuevo;
    });
  };
  const alternarMetronomo = () => {
    if (!metronomo.current) {
      metronomo.current = new Metronomo();
      metronomo.current.alGolpe = (tiempo) => setMetroGolpe((g) => ({ tiempo, n: g.n + 1 }));
    }
    const m = metronomo.current;
    if (m.sonando) {
      m.parar();
      setMetroSonando(false);
      setMetroGolpe((g) => ({ tiempo: -1, n: g.n }));
    } else {
      m.bpm = metro.bpm;
      m.compas = metro.compas;
      m.empezar();
      setMetroSonando(true);
    }
  };

  const cambiarPrefs = useCallback((cambio: Partial<Preferencias>) => {
    setPrefs((p) => {
      const nuevas = { ...p, ...cambio };
      guardarPreferencias(nuevas);
      return nuevas;
    });
  }, []);

  const instrumento = instrumentoDe(prefs.instrumento);
  const familia = instrumento.familia;
  const total = instrumento.cuerdas;
  const todas = useMemo<Afinacion[]>(
    () => [...prefs.propias.filter((a) => familiaDe(a) === familia), ...afinacionesDe(familia)],
    [prefs.propias, familia],
  );
  const afinacionId = familia === "bajo" ? prefs.afinacionBajoId : prefs.afinacionId;
  const cromatico = afinacionId === ID_CROMATICO;
  const afinacion = todas.find((a) => a.id === afinacionId) ?? estandarDe(familia);
  const elegirAfinacion = (id: string) => (familia === "bajo" ? { afinacionBajoId: id } : { afinacionId: id });

  // El bajo baja hasta el Si0 (31 Hz): el oído del motor se ajusta al instrumento.
  useEffect(() => {
    if (motor.current) motor.current.frecuenciaMin = instrumento.frecuenciaMin;
  }, [instrumento.frecuenciaMin]);

  const elegirAlEntrar = (id: InstrumentoId) => {
    sonarInstrumento(id);
    marcarElegido();
    if (primeraVez) {
      guardarMiInstrumento(id);
      setPrimeraVez(false);
    }
    pedirPermisoMovimiento();
    cambiarInstrumento(id);
    setSubeLaPala(true);
    setEleccion({ fase: "saliendo", id });
    temporizadores.current.push(setTimeout(() => setEleccion({ fase: "no", id: null }), MS_TRANSICION));
    temporizadores.current.push(setTimeout(() => setSubeLaPala(false), MS_TRANSICION + 900));
  };

  // La primera vez, el piano, la voz o la batería: la vista se acerca a él y se abre el Estudio
  const elegirOtroAlEntrar = (id: OtroInstrumento) => {
    marcarElegido();
    guardarMiInstrumento(id);
    setEleccion({ fase: "saliendo", id });
    temporizadores.current.push(setTimeout(() => router.push("/estudio"), MS_TRANSICION - 150));
  };

  const cambiarInstrumento = (id: InstrumentoId) => {
    if (id === instrumento.id) return;
    cambiarPrefs({ instrumento: id });
    setAutomatico(true);
    setCuerdaManual(0);
    setAfinadas(new Set());
  };

  // ---------- Los instrumentos del fondo ----------
  // Detrás, en el estudio, están los otros dos instrumentos (lib/fondoInstrumentos). Se tocan y se
  // cambia a ellos: la pala que tienes baja y se va por abajo y la del que has tocado sube desde
  // abajo. El fondo cambia en el mismo toque (el instrumento se va de su soporte: lo has cogido) y
  // el afinador, con su afinación y sus textos, cuando la pala vieja ya no se ve.
  const cambiarPorElFondo = (id: InstrumentoId) => {
    sonarInstrumento(id);
    setCambiandoA(id);
    temporizadores.current.push(
      setTimeout(() => {
        setSubeLaPala("cambio");
        cambiarInstrumento(id);
        setCambiandoA(null);
        temporizadores.current.push(setTimeout(() => setSubeLaPala(false), MS_SUBE_PALA + 200));
      }, MS_BAJA_PALA),
    );
  };
  /** Lo que hay bajo el dedo (o el ratón), si lo que se toca es el fondo: un instrumento o el ampli */
  const delFondo = (e: React.MouseEvent<HTMLElement>): DelFondo | null => {
    if (!listo || !instrumento.fondo || eleccion.fase !== "no" || cambiandoA || equipo !== "no") return null;
    if ((e.target as Element).closest(NO_ES_FONDO)) return null;
    const fondo = e.currentTarget.querySelector<HTMLElement>(".fondo-estudio");
    if (!fondo) return null;
    const caja = fondo.getBoundingClientRect();
    // (lo que el giroscopio tiene movida la foto en este momento)
    const movida = { x: parseFloat(fondo.style.getPropertyValue("--gx")) || 0, y: parseFloat(fondo.style.getPropertyValue("--gy")) || 0 };
    return instrumentoDelFondo(instrumento.id, { x: e.clientX - caja.left, y: e.clientY - caja.top }, { w: caja.width, h: caja.height }, movida);
  };
  const alTocarFondo = (e: React.MouseEvent<HTMLElement>) => {
    const id = delFondo(e);
    if (id === "ampli") abrirEquipo();
    else if (id) cambiarPorElFondo(id);
  };
  // ---------- El ampli del fondo ----------
  // Con una guitarra en las manos (la eléctrica o la acústica; el bajo no tiene), el botón «Ampli» de
  // abajo y el amplificador que hay junto a la batería abren su equipo: la pala baja y se va, y sube
  // el ampli con su pedalera (Equipo). El afinador deja de escuchar (el ampli abre la entrada por su
  // cuenta al encenderlo). Al volver, la pala sube otra vez.
  const equipoDe: EquipoId | null = instrumento.id === "electrica" || instrumento.id === "acustica" ? instrumento.id : null;
  // (con guitarra, el ampli se baja en cuanto el aparato está libre; y si no, mientras baja la pala)
  useEffect(() => (equipoDe ? bajarCuandoPuedas(cargarEquipo) : undefined), [equipoDe]);
  const abrirEquipo = () => {
    if (!equipoDe || equipo !== "no" || cambiandoA) return;
    void cargarEquipo();
    parar();
    setHoja(null);
    setEquipo("yendo");
    temporizadores.current.push(setTimeout(() => setEquipo("si"), MS_BAJA_PALA));
  };
  const cerrarEquipo = useCallback(() => {
    setEquipo("no");
    setSubeLaPala("cambio");
    temporizadores.current.push(setTimeout(() => setSubeLaPala(false), MS_SUBE_PALA + 200));
  }, []);
  // El ampli lleva además un botón de verdad encima (invisible): en el móvil queda pegado a una
  // clavija de la pala y, sin él, el navegador le daba el toque a la clavija. Sigue a la foto cuando
  // se mueve con el giroscopio (FondoEstudio, «data-sigue-fondo»).
  const tamano = useTamano();
  const sitioAmpli = useMemo(() => {
    const [w, h] = tamano.split(" ").map(Number);
    return w && h ? sitioDelFondo(instrumento.id, "ampli", { w, h }) : null;
  }, [tamano, instrumento.id]);
  const ampliALaVista = listo && !!instrumento.fondo && eleccion.fase === "no" && !cambiandoA && equipo === "no";
  // Con ratón: la mano sobre los instrumentos que se pueden coger
  const alMoverRaton = (e: React.MouseEvent<HTMLElement>) => {
    const cursor = delFondo(e) ? "pointer" : "";
    if (e.currentTarget.style.cursor !== cursor) e.currentTarget.style.cursor = cursor;
  };
  // Las fotos del fondo de los otros instrumentos, ya bajadas para cuando se toquen (con la pantalla ya quieta)
  const horizontal = useHorizontal();
  useEffect(() => {
    if (!listo || horizontal === null || eleccion.fase !== "no") return;
    const t = setTimeout(() => {
      for (const i of INSTRUMENTOS) {
        const foto = horizontal ? (i.fondoHorizontal ?? i.fondo) : i.fondo;
        if (foto && i.id !== instrumento.id) new Image().src = foto;
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [listo, horizontal, eleccion.fase, instrumento.id]);

  // Cambiar de afinación (o de La) deja todas las cuerdas por afinar.
  useEffect(() => {
    config.current = { notas: afinacion.notas, la4: prefs.la4 };
    setAfinadas(new Set());
    cuerdaAuto.current = null;
    dentroDesde.current = null;
  }, [afinacion.notas, prefs.la4]);

  const alLeer = useCallback((l: LecturaEstable | null) => {
    if (!l) {
      cuerdaAuto.current = null;
      setSenal({ lectura: null, auto: null });
      return;
    }
    const { notas, la4 } = config.current;
    const distancias = notas.map((n) => Math.abs(centsEntre(l.frecuencia, n, la4)));
    let mejor = 0;
    distancias.forEach((d, i) => {
      if (d < distancias[mejor]) mejor = i;
    });
    const previa = cuerdaAuto.current;
    const elegida = previa !== null && previa < notas.length && distancias[previa] - distancias[mejor] < HISTERESIS ? previa : mejor;
    cuerdaAuto.current = elegida;
    setSenal({ lectura: l, auto: elegida });
  }, []);

  // ---------- Qué está sonando ----------
  const lectura = senal.lectura;
  const f = lectura?.frecuencia ?? null;
  let cuerda: number | null = null;
  let objetivo: number | null = null;
  let cents: number | null = null;

  if (f !== null) {
    if (cromatico) {
      const m = midiDe(f, prefs.la4);
      objetivo = Math.round(m);
      cents = (m - objetivo) * 100;
    } else {
      cuerda = automatico ? senal.auto : cuerdaManual;
    }
    if (cuerda !== null) {
      objetivo = afinacion.notas[cuerda];
      cents = centsEntre(f, objetivo, prefs.la4);
    }
  }

  const enTolerancia = cents !== null && Math.abs(cents) <= TOLERANCIA;
  const viva = lectura !== null && !lectura.retenida;

  // Una cuerda cuenta como afinada si se mantiene dentro un momento.
  useEffect(() => {
    if (cromatico || cuerda === null || !viva || !enTolerancia) {
      dentroDesde.current = null;
      return;
    }
    const ahora = performance.now();
    if (!dentroDesde.current || dentroDesde.current.cuerda !== cuerda) {
      dentroDesde.current = { cuerda, t: ahora };
      return;
    }
    if (ahora - dentroDesde.current.t >= TIEMPO_AFINADA && !afinadas.has(cuerda)) {
      const nuevas = new Set(afinadas);
      nuevas.add(cuerda);
      setAfinadas(nuevas);
      try {
        navigator.vibrate?.(nuevas.size === afinacion.notas.length ? [18, 60, 18, 60, 40] : 14);
      } catch {
        /* sin vibración */
      }
      if (nuevas.size === afinacion.notas.length) {
        setCelebrando(true);
        temporizadores.current.push(setTimeout(() => setCelebrando(false), 2800));
      }
    }
  }, [lectura, cuerda, viva, enTolerancia, cromatico, afinadas, afinacion.notas.length]);

  // ---------- Micrófono ----------
  const pedirBloqueo = useCallback(async () => {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLock> } }).wakeLock;
      if (wl && document.visibilityState === "visible") bloqueo.current = await wl.request("screen");
    } catch {
      /* la pantalla se apagará sola, no pasa nada */
    }
  }, []);

  const empezar = useCallback(async () => {
    // El permiso de la inclinación (para mover el fondo) también hay que pedirlo en el toque.
    pedirPermisoMovimiento();
    if (!motor.current) motor.current = new Motor(alLeer);
    motor.current.frecuenciaMin = instrumento.frecuenciaMin;
    setEstado("pidiendo");
    const resultado = await motor.current.empezar();
    setEstado(resultado);
    if (resultado === "escuchando") pedirBloqueo();
  }, [pedirBloqueo, alLeer, instrumento.frecuenciaMin]);

  const parar = useCallback(() => {
    motor.current?.parar();
    setEstado("parado");
    bloqueo.current?.release().catch(() => undefined);
    bloqueo.current = null;
  }, []);

  useEffect(() => {
    const alVolver = async () => {
      if (document.visibilityState !== "visible" || !motor.current?.escuchando) return;
      const r = await motor.current.reanudar();
      if (r) setEstado(r);
      pedirBloqueo();
    };
    document.addEventListener("visibilitychange", alVolver);
    const timers = temporizadores.current;
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      timers.forEach(clearTimeout);
      motor.current?.parar();
    };
  }, [pedirBloqueo]);

  // ---------- Volver a la foto del estudio a elegir otro instrumento ----------
  const elegirOtroInstrumento = () => {
    parar();
    setHoja(null);
    setEleccion({ fase: "volviendo", id: instrumento.id });
    temporizadores.current.push(setTimeout(() => setEleccion({ fase: "si", id: null }), MS_TRANSICION));
  };

  // ---------- Nota de referencia ----------
  const contextoTono = () => {
    const ctx = motor.current?.contexto ?? ctxTono.current ?? crearContextoAudio();
    if (ctx && !motor.current?.contexto) ctxTono.current = ctx;
    sonarAunqueEnSilencio();
    ctx?.resume().catch(() => undefined);
    return ctx;
  };

  const marcarTono = (indice: number | null, desde: number, durante: number) => {
    temporizadores.current.push(setTimeout(() => setTonoEn(indice), desde));
    temporizadores.current.push(setTimeout(() => setTonoEn((v) => (v === indice ? null : v)), desde + durante));
  };

  const oirNota = (midi: number, indice: number | null) => {
    const ctx = contextoTono();
    if (!ctx) return;
    const ms = tocarNota(ctx, frecuenciaDe(midi, prefs.la4));
    motor.current?.ensordecer(ms + 250);
    marcarTono(indice, 0, Math.min(ms, 1600));
  };

  const oirTodas = () => {
    const ctx = contextoTono();
    if (!ctx) return;
    const ms = tocarArpegio(ctx, afinacion.notas.map((m) => frecuenciaDe(m, prefs.la4)));
    motor.current?.ensordecer(ms + 250);
    afinacion.notas.forEach((_, i) => marcarTono(i, i * 420, 420));
  };

  // ---------- Textos ----------
  const parteObjetivo = objetivo !== null ? partesNota(objetivo, prefs.notacion, cromatico ? false : afinacion.bemoles) : null;
  const cuerdaFoco = automatico ? senal.auto : cuerdaManual;
  const notaFoco = !cromatico && cuerdaFoco !== null ? partesNota(afinacion.notas[cuerdaFoco], prefs.notacion, afinacion.bemoles) : null;

  let principal = "";
  let detalle = "";
  if (estado === "pidiendo") {
    principal = "Permite el micrófono";
    detalle = `Solo lo usamos para oír ${instrumento.tuyo}. No se graba nada. ${consejoPermisoMicro()}`;
  } else if (estado === "denegado") {
    principal = "No hay permiso para el micrófono";
    detalle = "En el iPhone: Ajustes, Safari, Micrófono, y permite esta página. Luego vuelve a tocar el botón.";
  } else if (estado === "sin-soporte") {
    principal = "Este navegador no deja usar el micrófono";
    detalle = "Abre la página en Safari o en Chrome.";
  } else if (estado === "error") {
    principal = "No se ha podido abrir el micrófono";
    detalle = "Comprueba que ninguna otra app lo está usando y vuelve a intentarlo.";
  } else if (estado === "parado") {
    principal = `Afina ${instrumento.tuyo}`;
    detalle = "Toca el círculo para empezar a escuchar.";
  } else if (cents === null || !viva) {
    if (lectura?.retenida && cents !== null && Math.abs(cents) <= TOLERANCIA) {
      principal = "Afinada";
      detalle = cuerda !== null ? `La ${total - cuerda}.ª cuerda está lista.` : "Perfecta.";
    } else {
      principal = cromatico ? "Toca una nota" : automatico ? "Toca cualquier cuerda" : `Toca la ${total - cuerdaManual}.ª cuerda`;
      detalle = cromatico
        ? "Reconozco cualquier nota."
        : automatico
          ? "Sé cuál es por cómo suena."
          : `Tiene que sonar ${notaFoco?.base ?? ""}${notaFoco?.alteracion ?? ""}${notaFoco?.octava ?? ""}.`;
    }
  } else if (enTolerancia) {
    principal = "Afinada";
    detalle = cuerda !== null ? `La ${total - cuerda}.ª cuerda está lista.` : "Perfecta.";
  } else {
    const grave = cents < 0;
    const lejos = Math.abs(cents) > 50 ? "bastante" : Math.abs(cents) > 20 ? "" : "un poco";
    principal = `${grave ? "Sube" : "Baja"} ${lejos}`.trim();
    detalle = grave ? "Está grave: tensa la cuerda." : "Está aguda: afloja la cuerda.";
  }

  // El fondo es el del instrumento que afinas o, mientras cambias, ya el del que has tocado
  const enFondo = cambiandoA ? instrumentoDe(cambiandoA) : instrumento;
  const sonandoCuerda = tonoEn ?? (viva ? cuerda : null);
  const celebrandoAhora = celebrando && !cromatico;

  // Móvil tumbado: la pantalla es más alta que el móvil y se desliza. El límite lo marcó él: el borde
  // de abajo un poco por debajo del primer traste (la cejuela queda bajo el Metrónomo y asoma el
  // diapasón). Se mide dónde cae y la página acaba ahí; la pala se queda de su tamaño (--ancho-pala).
  const raiz = useRef<HTMLElement>(null);
  useEffect(() => {
    const app = raiz.current;
    if (!app) return;
    const tumbado = matchMedia("(orientation: landscape) and (max-height: 520px)");
    let marcoVisto: HTMLElement | null = null;
    const ro = new ResizeObserver(() => medir());
    const medir = () => {
      app.style.removeProperty("--fin-pala");
      app.style.removeProperty("--ancho-pala");
      const marco = app.querySelector<HTMLElement>(".pala-marco");
      const pala = marco?.querySelector<HTMLElement>(".pala");
      if (marco && marco !== marcoVisto) {
        marcoVisto = marco;
        ro.observe(marco);
      }
      if (!tumbado.matches || !marco || !pala) return;
      // Dónde cae ese punto del mástil dentro de la página, sin contar los movimientos (el giroscopio)
      let arriba = 0;
      for (let el: HTMLElement | null = pala; el && el !== app; el = el.offsetParent as HTMLElement | null) arriba += el.offsetTop;
      const g = instrumento.pala;
      const limite = arriba + ((g.mastil.cejuela + 1.3 * g.mastil.paso) / g.imagen.alto) * pala.offsetHeight;
      app.style.setProperty("--ancho-pala", `${pala.offsetWidth}px`);
      app.style.setProperty("--fin-pala", `${Math.round(limite)}px`);
    };
    medir();
    tumbado.addEventListener("change", medir);
    window.addEventListener("resize", medir);
    return () => {
      ro.disconnect();
      tumbado.removeEventListener("change", medir);
      window.removeEventListener("resize", medir);
      app.style.removeProperty("--fin-pala");
      app.style.removeProperty("--ancho-pala");
    };
  }, [listo, instrumento.id, instrumento.pala, eleccion.fase]);

  return (
    <main
      ref={raiz}
      className={`app ${listo ? "es-lista" : ""} ${instrumento.fondo ? "con-estudio" : ""} ${equipo === "si" ? "con-equipo" : ""}`}
      onClick={alTocarFondo}
      onMouseMove={alMoverRaton}
    >
      {/* (al tocar un instrumento del fondo, su foto se pone ya: se va de su soporte) */}
      {listo && instrumento.fondo && <FondoEstudio foto={enFondo.fondo ?? instrumento.fondo} fotoHorizontal={enFondo.fondoHorizontal} vertical velo={false} />}
      {eleccion.fase !== "no" && eleccion.fase !== "espera" && (
        <ElegirInstrumento
          saliendo={eleccion.fase === "saliendo" ? eleccion.id : null}
          volviendoDe={eleccion.fase === "volviendo" && eleccion.id && !esOtro(eleccion.id) ? eleccion.id : null}
          primeraVez={primeraVez}
          onElegir={elegirAlEntrar}
          onElegirOtro={elegirOtroAlEntrar}
        />
      )}
      <header className="cabecera">
        <Navegacion actual="afinar" sobreOscuro={!!instrumento.fondo} />
        <div className="cabecera-acciones">
          {(estado === "escuchando" || estado === "pidiendo") && (
            <button type="button" className="boton-icono activo" onClick={parar} aria-label="Pausar el micrófono">
              <IconoMicro />
            </button>
          )}
          <button type="button" className="boton-la" onClick={() => setHoja("ajustes")} aria-label={`Ajustes. La a ${prefs.la4} hercios`}>
            <IconoAjustes />
            <span className="boton-la-texto">La {prefs.la4}</span>
          </button>
        </div>
      </header>

      <button type="button" className="selector-boton" onClick={() => setHoja("afinacion")}>
        <span className="selector-boton-nombre">
          {INSTRUMENTOS.length > 1 && <span className="selector-boton-instrumento">{instrumento.nombre}</span>}
          {cromatico ? "Cromático" : afinacion.nombre}
        </span>
        <span className="selector-boton-notas">
          {cromatico
            ? "Cualquier nota"
            : afinacion.notas.map((m, i) => {
                const p = partesNota(m, prefs.notacion, afinacion.bemoles);
                return (
                  <span key={i} className={afinadas.has(i) ? "ok" : ""}>
                    {p.base}
                    {p.alteracion}
                  </span>
                );
              })}
        </span>
        <svg viewBox="0 0 16 16" className="selector-boton-flecha" aria-hidden="true">
          <path d="M4 6 L8 10 L12 6" />
        </svg>
      </button>

      <section className="escenario">
        <div className="zona-roseta">
          <div className={`estado ${enTolerancia && viva ? "ok" : ""} ${celebrandoAhora ? "fiesta" : ""}`} role="status" aria-live="polite">
            <p className="estado-principal">{celebrandoAhora ? instrumento.afinado : principal}</p>
            <p className="estado-detalle">{celebrandoAhora ? `Las ${enLetra(total)} cuerdas están en su sitio.` : detalle}</p>
          </div>

          <Roseta cents={viva || lectura?.retenida ? cents : null} afinada={enTolerancia} brillo={celebrandoAhora} apagada={estado !== "escuchando"}>
            {estado !== "escuchando" ? (
              <button type="button" className="boca-boton" onClick={empezar} disabled={estado === "pidiendo"}>
                <IconoMicro grande />
                <span>{estado === "parado" ? "Empezar" : estado === "pidiendo" ? "Un momento…" : "Intentar otra vez"}</span>
              </button>
            ) : parteObjetivo && cents !== null ? (
              <div className={`lectura ${lectura?.retenida ? "retenida" : ""}`} aria-live="off">
                <div className="lectura-nota">
                  <span className="lectura-base">{parteObjetivo.base}</span>
                  <span className="lectura-lado">
                    <span className="lectura-alt">{parteObjetivo.alteracion}</span>
                    <span className="lectura-octava">{parteObjetivo.octava}</span>
                  </span>
                </div>
                <div className={`lectura-cents ${enTolerancia ? "ok" : ""}`}>
                  {enTolerancia ? "0" : `${cents > 0 ? "+" : "−"}${Math.abs(Math.round(cents))}`}
                  <span> cents</span>
                </div>
                <div className="lectura-hz">{f !== null ? `${formatoHz(f)} Hz` : ""}</div>
              </div>
            ) : (
              <div className="escuchando">
                {notaFoco && !automatico ? (
                  <div className="lectura-nota tenue">
                    <span className="lectura-base">{notaFoco.base}</span>
                    <span className="lectura-lado">
                      <span className="lectura-alt">{notaFoco.alteracion}</span>
                      <span className="lectura-octava">{notaFoco.octava}</span>
                    </span>
                  </div>
                ) : (
                  <span className="ondas" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                )}
                <span className="escuchando-texto">Escuchando</span>
              </div>
            )}
          </Roseta>
        </div>

        <div className="zona-pala">
          <div className="pala-marco">
            {/* Hasta saber qué instrumento tienes elegido no se pinta ninguna pala */}
            {listo && eleccion.fase !== "si" && eleccion.fase !== "espera" && !(eleccion.id && esOtro(eleccion.id)) && equipo !== "si" && (
              <Pala
                key={instrumento.id}
                sube={subeLaPala}
                baja={cambiandoA || equipo === "yendo" ? "cambio" : eleccion.fase === "volviendo"}
                geometria={instrumento.pala}
                notas={afinacion.notas}
                notacion={prefs.notacion}
                bemoles={afinacion.bemoles}
                seleccionada={!cromatico && !automatico ? cuerdaManual : null}
                sonando={cromatico ? null : sonandoCuerda}
                afinadas={afinadas}
                desactivada={cromatico}
                onElegir={(i) => {
                  setAutomatico(false);
                  setCuerdaManual(i);
                }}
              />
            )}
          </div>

          {/* Base oscura bajo los botones de abajo: se leen sobre la pala y cierra el borde de la pantalla */}
          <div className="pie-mandos" aria-hidden="true" />
          {!cromatico && (
            <div className="pala-acciones">
              <button
                type="button"
                className={`interruptor ${automatico ? "on" : ""}`}
                role="switch"
                aria-checked={automatico}
                onClick={() => setAutomatico((a) => !a)}
              >
                <span className="interruptor-pista" aria-hidden="true">
                  <span className="interruptor-bola" />
                </span>
                <span>Automático</span>
              </button>

              <button
                type="button"
                className="boton-oir"
                onClick={() => (automatico ? oirTodas() : oirNota(afinacion.notas[cuerdaManual], cuerdaManual))}
              >
                <IconoAltavoz />
                <span>{automatico ? `Oír las ${enLetra(total)}` : `Oír ${notaFoco?.base ?? ""}${notaFoco?.alteracion ?? ""}`}</span>
              </button>
            </div>
          )}
          {cromatico && <p className="pala-nota">En modo cromático no hay cuerdas fijas: toca la nota que quieras.</p>}

        </div>
      </section>

      {eleccion.fase === "no" && (
        <BarraAbajo
          onInstrumentos={elegirOtroInstrumento}
          onAmpli={equipoDe ? abrirEquipo : undefined}
          onMetronomo={() => setHoja("metronomo")}
          onLooper={abrirLooper}
          onGrabar={() => setHoja("grabar")}
          looperActivo={["cuenta", "grabando", "sonando", "capa"].includes(looperEstado.fase)}
          metronomoSonando={metroSonando}
          golpe={metroGolpe.n}
        />
      )}

      {ampliALaVista && sitioAmpli && (
        <button
          type="button"
          className="ampli-fondo"
          data-sigue-fondo
          ref={(el) => {
            // (al aparecer, donde esté ya la foto: el fondo solo lo mueve cuando ella se mueve)
            const fondo = el?.parentElement?.querySelector<HTMLElement>(".fondo-estudio");
            if (el && fondo) el.style.transform = `translate3d(${fondo.style.getPropertyValue("--gx") || "0px"}, ${fondo.style.getPropertyValue("--gy") || "0px"}, 0)`;
          }}
          style={{ left: sitioAmpli.x, top: sitioAmpli.y, width: sitioAmpli.w, height: sitioAmpli.h }}
          aria-label="Amplificador y pedalera"
          onClick={(e) => {
            e.stopPropagation();
            abrirEquipo();
          }}
        />
      )}
      {equipo === "si" && equipoDe && <Equipo key={equipoDe} tipo={equipoDe} onCerrar={cerrarEquipo} />}

      <Hoja abierta={hoja === "metronomo"} titulo="Metrónomo" onCerrar={() => setHoja(null)}>
        <MetronomoPanel
          bpm={metro.bpm}
          compas={metro.compas}
          sonando={metroSonando}
          tiempo={metroSonando ? metroGolpe.tiempo : null}
          onBpm={(bpm) => cambiarMetro({ bpm })}
          onCompas={(compas: Compas) => cambiarMetro({ compas })}
          onAlternar={alternarMetronomo}
        />
      </Hoja>

      <Hoja abierta={hoja === "looper"} titulo="Looper" onCerrar={() => setHoja(null)}>
        {looper && (
          <LooperPanel
            looper={looper}
            estado={looperEstado}
            modo={looperModo}
            onModo={setLooperModo}
            bpm={metro.bpm}
            compas={metro.compas}
          />
        )}
      </Hoja>

      <Hoja abierta={hoja === "grabar"} titulo="Grabarte" onCerrar={() => setHoja(null)}>
        <Grabadora />
      </Hoja>

      <Hoja abierta={hoja === "afinacion"} titulo="Afinación" onCerrar={() => setHoja(null)}>
        <SelectorAfinacion
          cabecera={
            INSTRUMENTOS.length > 1 && (
              <div
                className="segmentado instrumentos"
                role="group"
                aria-label="Instrumento"
                style={{ gridTemplateColumns: `repeat(${INSTRUMENTOS.length}, 1fr)` }}
              >
                {INSTRUMENTOS.map((i) => (
                  <button key={i.id} type="button" aria-pressed={i.id === instrumento.id} onClick={() => {
                    if (i.id !== instrumento.id) sonarInstrumento(i.id);
                    cambiarInstrumento(i.id);
                  }}>
                    {i.nombre}
                  </button>
                ))}
              </div>
            )
          }
          afinaciones={todas}
          actualId={afinacionId}
          notacion={prefs.notacion}
          onElegir={(id) => {
            cambiarPrefs(elegirAfinacion(id));
            setAutomatico(true);
            setCuerdaManual(0);
            setHoja(null);
          }}
          onCrear={() => setHoja("editor")}
          onBorrar={(id) =>
            cambiarPrefs({
              propias: prefs.propias.filter((a) => a.id !== id),
              ...(afinacionId === id ? elegirAfinacion(estandarDe(familia).id) : {}),
            })
          }
        />
      </Hoja>

      <Hoja abierta={hoja === "editor"} titulo="Nueva afinación" onCerrar={() => setHoja("afinacion")}>
        <EditorAfinacion
          notasIniciales={afinacion.notas}
          rango={instrumento.rango}
          notacion={prefs.notacion}
          onProbar={(m, i) => oirNota(m, i)}
          onGuardar={(nombre, notas, bemoles) => {
            const nueva: Afinacion = {
              id: `mia-${Date.now().toString(36)}`,
              nombre,
              grupo: "mias",
              notas,
              bemoles,
              ...(familia === "bajo" ? { familia } : {}),
            };
            cambiarPrefs({ propias: [nueva, ...prefs.propias], ...elegirAfinacion(nueva.id) });
            setAutomatico(true);
            setHoja(null);
          }}
        />
      </Hoja>

      <Hoja abierta={hoja === "ajustes"} titulo="Ajustes" onCerrar={() => setHoja(null)}>
        <Ajustes
          la4={prefs.la4}
          notacion={prefs.notacion}
          onLa4={(la4) => cambiarPrefs({ la4 })}
          onNotacion={(notacion) => cambiarPrefs({ notacion })}
          onEntrada={() => {
            // Si estaba escuchando, se vuelve a abrir el micro con la entrada nueva.
            if (motor.current?.escuchando) {
              motor.current.parar();
              empezar();
            }
          }}
        />
      </Hoja>
    </main>
  );
}

function IconoMicro({ grande }: { grande?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={grande ? "icono grande" : "icono"} aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
    </svg>
  );
}

function IconoAjustes() {
  return (
    <svg viewBox="0 0 24 24" className="icono" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2.2" />
      <circle cx="10" cy="17" r="2.2" />
    </svg>
  );
}

function IconoAltavoz() {
  return (
    <svg viewBox="0 0 24 24" className="icono" aria-hidden="true">
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </svg>
  );
}
