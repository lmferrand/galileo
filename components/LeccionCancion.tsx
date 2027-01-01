"use client";

// La lección de una canción: el acorde que toca con su dibujo en el mástil, los que vienen por secciones y
// compases, y abajo lo que suena (la grabación, con la guitarra guía o solo la guía), con su tono, su
// velocidad y los trozos que se repiten. Las lecciones salen de lib/aprender/leccion; el sonido, de
// lib/aprender/tocador.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import CorregirAcorde from "./CorregirAcorde";
import DiagramaAcorde from "./DiagramaAcorde";
import { leerAcorde } from "@/lib/aprender/acordes";
import { esEspacioParaTocar } from "@/lib/espacio";
import { usePasoAtras } from "@/lib/atras";
import { partir, unirIguales } from "@/lib/aprender/corregir";
import { bajoDe, finDeSeccion, reloj, ultimoEn, type Leccion } from "@/lib/aprender/leccion";
import { posturasDe } from "@/lib/aprender/mastil";
import { Tocador, type Fuentes, type Modo } from "@/lib/aprender/tocador";

const MODOS: { modo: Modo; nombre: string; que: string }[] = [
  { modo: "cancion", nombre: "Canción", que: "La grabación sola" },
  { modo: "sin", nombre: "Sin guitarra", que: "La grabación sin su guitarra, para que la toques tú" },
  { modo: "guia", nombre: "Con guía", que: "La grabación, con un rasgueo en cada cambio de acorde" },
  { modo: "acordes", nombre: "Solo acordes", que: "Solo la guitarra guía" },
];
const VELOCIDADES = [0.5, 0.65, 0.75, 0.85, 0.9, 1, 1.15, 1.25];
/** Tras mover la lista con el dedo, cuánto se espera para volver a seguir la canción (ms) */
const ESPERA_LISTA = 4000;
const TRAMOS_MAX = 12;

interface Tramo {
  a: number;
  b: number;
}
const claveTramos = (id: string) => `galileo:leccion-tramos:${id}`;
function leerTramos(id: string): Tramo[] {
  try {
    const l = JSON.parse(localStorage.getItem(claveTramos(id)) ?? "[]") as Tramo[];
    return Array.isArray(l) ? l.filter((x) => Number.isFinite(x?.a) && Number.isFinite(x?.b) && x.b > x.a).slice(0, TRAMOS_MAX) : [];
  } catch {
    return [];
  }
}

/** Ya se ha leído que los acordes los ha sacado Galileo de oído */
const CLAVE_DE_OIDO = "galileo:leccion-de-oido";
const avisarDeOido = (l: Leccion) => {
  try {
    return !!l.estudio && !localStorage.getItem(CLAVE_DE_OIDO);
  } catch {
    return !!l.estudio;
  }
};

interface Props {
  leccion: Leccion;
  fuentes: Fuentes;
  onSalir: () => void;
  /** Elegir el archivo con la grabación (si aún no está en este aparato) */
  onPonerGrabacion: () => void;
  /** Guarda la lección corregida; sin esto, no se puede corregir */
  onCorregir?: (l: Leccion) => void;
  /** La canción sin su guitarra: ya hecha, o cómo hacerla; sin esto, no se puede */
  sinGuitarra?: "hecha" | ((avance: (hecho: number) => void) => Promise<void>);
}

export default function LeccionCancion({ leccion, fuentes, onSalir, onPonerGrabacion, onCorregir, sinGuitarra }: Props) {
  // (al corregir cambia aquí, sin parar lo que suena)
  const [l, setL] = useState(leccion);
  const viva = useRef(leccion);
  const conGrabacion = !!fuentes.grabacion;
  const [modo, setModo] = useState<Modo>(conGrabacion ? "cancion" : "acordes");
  const [vel, setVel] = useState(1);
  const [tono, setTono] = useState(0);
  const [tocando, setTocando] = useState(false);
  /** El acorde en el que está (−1: aún no ha empezado) */
  const [visto, setI] = useState(0);
  const i = Math.min(visto, l.acordes.length - 1);
  const [seguir, setSeguir] = useState(true);
  const [repite, setRepite] = useState<number | null>(null);
  const [ab, setAb] = useState<{ abierto: boolean; a: number | null; b: number | null; puesto: boolean }>({ abierto: false, a: null, b: null, puesto: false });
  const [tramos, setTramos] = useState<Tramo[]>(() => leerTramos(l.id));
  const [ayuda, setAyuda] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [deOido, setDeOido] = useState(() => avisarDeOido(leccion));
  /** El acorde que se corrige; null: no se está corrigiendo */
  const [elegido, setElegido] = useState<number | null>(null);
  /** Cómo se llamaba antes del último cambio, para cambiar los demás iguales */
  const [deAntes, setDeAntes] = useState<string | null>(null);
  const [trozo, setTrozo] = useState(false);
  /** Quitando la guitarra de la canción: cuánto lleva (0–1) */
  const [quitando, setQuitando] = useState<number | null>(null);
  const [pasos, setPasos] = useState<{ l: Leccion; k: number }[]>([]);

  const motor = useRef<Tocador | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const hora = useRef<HTMLSpanElement>(null);
  const barra = useRef<HTMLInputElement>(null);
  const pulsos = useRef<HTMLSpanElement>(null);
  const aMano = useRef(0);
  const arrastrando = useRef(false);
  const corrigiendo = useRef(false);

  usePasoAtras(true, 1, onSalir);

  const seccion = i < 0 ? 0 : Math.max(0, ultimoEn(l.secciones, l.acordes[i].t));
  const actual = l.acordes[Math.max(0, i)];
  const siguiente = l.acordes[i + 1];

  // ---- Lo que se mueve: fuera de React, para que no se repinte todo en cada fotograma ----
  const pintar = useCallback(
    (t: number) => {
      const l = viva.current;
      const k = ultimoEn(l.acordes, t);
      setI(k);
      const de = k < 0 ? 0 : l.acordes[k].t;
      const hasta = l.acordes[k + 1]?.t ?? l.fin;
      raiz.current?.style.setProperty("--va", String(Math.max(0, Math.min(1, (t - de) / (hasta - de)))));
      raiz.current?.style.setProperty("--donde", `${(t / l.fin) * 100}%`);
      if (hora.current) hora.current.textContent = reloj(t);
      if (barra.current && !arrastrando.current) {
        barra.current.value = String(t);
        barra.current.setAttribute("aria-valuetext", `${reloj(t)}, ${k < 0 ? "entrada" : l.acordes[k].c}`);
      }
      if (pulsos.current && l.pulsos) {
        let n = 0;
        while (n < l.pulsos.length && l.pulsos[n] <= t + 0.001) n++;
        const ultimo = l.pulsos[l.pulsos.length - 1];
        pulsos.current.dataset.tiempo = n === 0 || t > ultimo + 1 ? "0" : String(((n - 1) % l.compas) + 1);
      }
    },
    [],
  );

  useEffect(() => {
    const l = viva.current;
    const m = new Tocador(l, fuentes);
    motor.current = m;
    m.alCambiar = (que) => {
      setTocando(m.tocando);
      if (que) setAviso(que);
      pintar(m.posicion());
    };
    if (fuentes.grabacion) {
      m.ponerModo("cancion");
      m.ir(0);
    }
    void m.calentar();
    m.preparar(l.acordes.slice(0, 3).map((a) => a.c));
    pintar(m.posicion());
    return () => {
      motor.current = null;
      m.cerrar();
    };
  }, [fuentes, pintar]);

  useEffect(() => {
    if (!tocando) return;
    let raf = 0;
    const paso = () => {
      if (motor.current && !arrastrando.current) pintar(motor.current.posicion());
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [tocando, pintar]);

  // La pantalla, encendida mientras suena (con la guitarra en las manos no se toca)
  useEffect(() => {
    if (!tocando || !("wakeLock" in navigator)) return;
    let candado: WakeLockSentinel | null = null;
    let vale = true;
    navigator.wakeLock
      .request("screen")
      .then((c) => (vale ? (candado = c) : void c.release()))
      .catch(() => undefined);
    return () => {
      vale = false;
      void candado?.release().catch(() => undefined);
    };
  }, [tocando]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 4500);
    return () => clearTimeout(t);
  }, [aviso]);

  // ---- La lista sigue a la canción ----
  const irEnLista = useCallback((suave: boolean) => {
    const c = lista.current;
    const el = c?.querySelector<HTMLElement>("[data-ahora]");
    if (!c || !el) return;
    const y = el.getBoundingClientRect().top - c.getBoundingClientRect().top;
    if (y > c.clientHeight * 0.12 && y < c.clientHeight * 0.55) return;
    c.scrollTo({ top: c.scrollTop + y - c.clientHeight * 0.28, behavior: suave && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
  }, []);
  useLayoutEffect(() => {
    if (seguir && performance.now() > aMano.current) irEnLista(true);
  }, [i, seguir, irEnLista]);

  // ---- Lo que se pulsa ----
  const ahora = () => motor.current?.posicion() ?? 0;
  const alternar = () => {
    const m = motor.current;
    if (!m) return;
    if (m.tocando) m.pausar();
    else void m.tocar();
  };
  /** A ese segundo. Si cae fuera de lo que se está repitiendo, deja de repetirse */
  const irAHora = (t: number) => {
    if (repite !== null && (t < l.secciones[repite].t - 0.05 || t >= finDeSeccion(l, repite))) cambiarRepite(null);
    if (ab.puesto && ab.a !== null && ab.b !== null && (t < ab.a || t >= ab.b)) ponerAb({ ...ab, puesto: false });
    motor.current?.ir(t);
  };
  /** Al acorde `k`: suena y, si la canción iba sonando, sigue desde ahí */
  const irA = (k: number, suena = true) => {
    const m = motor.current;
    const a = l.acordes[k];
    if (!m || !a) return;
    irAHora(a.t);
    if (suena && !m.tocando) m.rasguear(a.c);
    pintar(a.t);
  };
  // ---- Corregir los acordes ----
  /** El trozo del acorde `k` de la canción, una y otra vez (null: deja de sonar) */
  const oirTrozo = (k: number | null, de = l) => {
    const m = motor.current;
    setTrozo(k !== null);
    if (!m) return;
    if (k === null) {
      m.pausar();
      m.ponerBucle(null);
      return;
    }
    const a = de.acordes[k].t;
    m.ponerBucle({ a, b: Math.max(a + 0.4, de.acordes[k + 1]?.t ?? de.fin) });
    m.ir(a);
    void m.tocar();
  };
  const aplicar = (n: Leccion, k: number, antes?: string) => {
    if (n === l) return;
    setPasos((x) => [...x.slice(-60), { l, k: elegido ?? k }]);
    ponerCorregida(n, k);
    // (la nota y la clase se eligen de una en una: vale el nombre que tenía al empezar)
    setDeAntes(antes ? (deAntes ?? antes) : null);
  };
  const ponerCorregida = (n: Leccion, k: number) => {
    const m = motor.current;
    viva.current = n;
    m?.ponerLeccion(n);
    setL(n);
    setElegido(k);
    onCorregir?.(n);
    if (trozo) oirTrozo(k, n);
    m?.rasguear(n.acordes[k].c);
  };
  const empezarACorregir = () => {
    const m = motor.current;
    if (m?.tocando) m.pausar();
    if (repite !== null) cambiarRepite(null);
    if (ab.abierto) ponerAb({ ...ab, abierto: false, puesto: false });
    if (modo !== "cancion" && conGrabacion) cambiarModo("cancion");
    setPasos([]);
    setDeAntes(null);
    setElegido(Math.max(0, i));
    quitarDeOido();
  };
  const acabarDeCorregir = () => {
    if (trozo) oirTrozo(null);
    const n = unirIguales(l);
    if (n !== l) {
      viva.current = n;
      motor.current?.ponerLeccion(n);
      setL(n);
      onCorregir?.(n);
    }
    setElegido(null);
    setPasos([]);
    pintar(ahora());
  };
  const deshacer = () => {
    const p = pasos[pasos.length - 1];
    if (!p) return;
    setPasos(pasos.slice(0, -1));
    setDeAntes(null);
    ponerCorregida(p.l, p.k);
  };
  /** Elegir el acorde `k` para corregirlo: suena, y la canción se coloca ahí */
  const elegir = (k: number) => {
    setElegido(k);
    setDeAntes(null);
    if (trozo) oirTrozo(k);
    else irA(k);
  };
  const quitarDeOido = () => {
    setDeOido(false);
    try {
      localStorage.setItem(CLAVE_DE_OIDO, "1");
    } catch {
      /* sin almacenamiento: vuelve a salir */
    }
  };
  usePasoAtras(elegido !== null, 2, acabarDeCorregir);

  const cambiarModo = (x: Modo) => {
    if (x === "sin" && sinGuitarra !== "hecha") return void quitarGuitarra();
    if (x !== "acordes" && !conGrabacion) {
      setAviso("Para oír la canción hace falta tu archivo de la lección: pulsa «Poner la grabación».");
      return;
    }
    setModo(x);
    motor.current?.ponerModo(x);
  };
  /** La primera vez hay que hacerla (unos segundos); luego se queda guardada */
  const quitarGuitarra = async () => {
    if (!sinGuitarra || sinGuitarra === "hecha" || quitando !== null) return;
    setQuitando(0);
    setAviso("Quitando la guitarra de la canción: solo hace falta la primera vez.");
    try {
      let visto = 0;
      await sinGuitarra((x) => x - visto >= 0.01 && setQuitando((visto = x)));
      // (si mientras tanto te has puesto a corregir, no se cambia lo que oyes)
      if (motor.current && !corrigiendo.current) {
        setModo("sin");
        motor.current.ponerModo("sin");
      }
    } catch (e) {
      setAviso(e instanceof Error && e.message ? e.message : "No se ha podido quitar la guitarra: inténtalo otra vez.");
    }
    setQuitando(null);
  };
  // ---- Otras posturas del acorde, por el mástil ----
  const nombre = actual.c;
  const forma = l.formas[nombre];
  const formas = useMemo(() => {
    const a = onCorregir ? leerAcorde(nombre) : null;
    const p = a ? posturasDe(a) : [];
    return p.length && !p.includes(forma) ? [forma, ...p] : p;
  }, [nombre, forma, onCorregir]);
  const otraPostura = () => {
    if (formas.length < 2) return;
    const n: Leccion = { ...l, formas: { ...l.formas, [nombre]: formas[(formas.indexOf(forma) + 1) % formas.length] } };
    viva.current = n;
    motor.current?.ponerLeccion(n);
    setL(n);
    onCorregir?.(n);
    if (!motor.current?.tocando) motor.current?.rasguear(nombre);
  };
  const cambiarVel = (v: number) => {
    setVel(v);
    motor.current?.ponerVel(v);
  };
  const cambiarTono = (n: number) => {
    setTono(n);
    motor.current?.ponerTono(n);
  };
  const cambiarRepite = (s: number | null) => {
    setRepite(s);
    if (s !== null) setAb((x) => ({ ...x, puesto: false }));
    motor.current?.ponerBucle(s === null ? null : { a: l.secciones[s].t, b: finDeSeccion(l, s) });
  };
  const ponerAb = (x: typeof ab) => {
    setAb(x);
    const vale = x.puesto && x.a !== null && x.b !== null;
    if (vale) setRepite(null);
    motor.current?.ponerBucle(vale ? { a: x.a!, b: x.b! } : null);
  };
  /** La marca A o B, aquí o un poco antes o después; con las dos puestas, se repite */
  const marcar = (cual: "a" | "b", s: number) => {
    const t = Math.round(Math.max(0, Math.min(l.fin, s)) * 10) / 10;
    const x = { ...ab, abierto: true, [cual]: t };
    if (x.a !== null && x.b !== null && x.b - x.a < 0.5) {
      // (al revés o casi juntas: manda la que se acaba de poner)
      if (cual === "a") x.b = null;
      else x.a = null;
    }
    ponerAb({ ...x, puesto: x.a !== null && x.b !== null });
  };
  const guardarTramos = (t: Tramo[]) => {
    setTramos(t);
    try {
      localStorage.setItem(claveTramos(l.id), JSON.stringify(t));
    } catch {
      /* sin almacenamiento: duran hasta salir */
    }
  };
  /** El segundo de la canción que hay bajo el dedo o el ratón, en la onda */
  const horaEn = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * l.fin;
  };

  const teclas = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    corrigiendo.current = elegido !== null;
    teclas.current = (e) => {
      if (ayuda) return;
      if (esEspacioParaTocar(e)) {
        e.preventDefault();
        if (!e.repeat) alternar();
        return;
      }
      const o = e.target;
      if (elegido !== null && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        deshacer();
        return;
      }
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (o instanceof HTMLElement && o.matches("select, textarea, input:not([type=range])"))) return;
      const k = e.key.toLowerCase();
      if (elegido !== null) {
        if (k === "arrowleft") elegir(Math.max(0, elegido - 1));
        else if (k === "arrowright") elegir(Math.min(l.acordes.length - 1, elegido + 1));
        else if (k === "a") motor.current?.rasguear(l.acordes[elegido].c);
        else if (k === "escape") acabarDeCorregir();
        else if (k === "z") deshacer();
        else return;
      } else if (k === "arrowleft") irA(Math.max(0, i - 1));
      else if (k === "arrowright") irA(Math.min(l.acordes.length - 1, i + 1));
      else if (k === "r") cambiarRepite(repite === null ? seccion : null);
      else if (k === "a") motor.current?.rasguear(actual.c);
      else if (k === "p") otraPostura();
      else if (k === "i") marcar("a", ahora());
      else if (k === "f") marcar("b", ahora());
      else return;
      e.preventDefault();
    };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => teclas.current(e);
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  // La onda, en un solo trazo (una raya cada dos muestras: 824 no caben en un móvil)
  const laOnda = l.onda;
  const onda = useMemo(() => {
    const n = Math.min(220, laOnda.length);
    let d = "";
    for (let k = 0; k < n; k++) {
      const trozo = laOnda.slice(Math.floor((k * laOnda.length) / n), Math.max(1, Math.ceil(((k + 1) * laOnda.length) / n)));
      const h = Math.max(1.5, (Math.max(0, ...trozo) / 100) * 21);
      d += `M${(k + 0.5).toFixed(1)} ${(24 - h).toFixed(1)}V${(24 + h).toFixed(1)}`;
    }
    return { d, n };
  }, [laOnda]);
  const pct = (t: number) => `${(t / l.fin) * 100}%`;
  const bucle = repite !== null ? { a: l.secciones[repite].t, b: finDeSeccion(l, repite) } : ab.a !== null && ab.b !== null ? { a: ab.a, b: ab.b } : null;
  const sePuedeGuardar = ab.a !== null && ab.b !== null && !tramos.some((t) => t.a === ab.a && t.b === ab.b);

  return (
    <div className={`lc${elegido !== null ? " corrigiendo" : ""}`} ref={raiz} style={{ "--va": 0, "--donde": "0%" } as CSSProperties}>
      <header className="lc-cab">
        <button type="button" className="lc-atras" onClick={onSalir} aria-label="Volver a las lecciones">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14.5 5.5 8 12l6.5 6.5" />
          </svg>
        </button>
        <div className="lc-titulo">
          <h1>{l.titulo}</h1>
          <p>
            {l.credito}
            <span>
              {[l.tono, `${l.compas}/4`, l.bpm ? `${l.bpm} por minuto` : ""].filter(Boolean).map((x) => (
                <i key={x}>{x}</i>
              ))}
            </span>
          </p>
        </div>
        <div className={`lc-modos${sinGuitarra ? " cuatro" : ""}`} role="group" aria-label="Qué se oye">
          {MODOS.filter((x) => x.modo !== "sin" || sinGuitarra).map((x) => (
            <button key={x.modo} type="button" className={`${modo === x.modo ? "activo" : ""}${x.modo !== "acordes" && !conGrabacion ? " falta" : ""}`} aria-pressed={modo === x.modo} onClick={() => cambiarModo(x.modo)} title={x.que}>
              {x.modo === "sin" && quitando !== null ? `Quitando ${Math.round(quitando * 100)} %` : x.nombre}
            </button>
          ))}
        </div>
        <button type="button" className="lc-ayuda" onClick={() => setAyuda(true)} aria-label="Cómo practicar" title="Cómo practicar">
          ?
        </button>
      </header>

      {!conGrabacion && (
        <p className="lc-sin">
          <span>Suena la guitarra guía. Para oír la canción, pon tu archivo.</span>
          <button type="button" onClick={onPonerGrabacion}>
            Poner la grabación
          </button>
        </p>
      )}

      {deOido && onCorregir && (
        <p className="lc-sin">
          <span>Galileo ha sacado estos acordes de oído y alguno puede estar mal. Toca el que no cuadre y pulsa «Corregir».</span>
          <button type="button" onClick={quitarDeOido}>
            Entendido
          </button>
        </p>
      )}

      <div className="lc-cuerpo">
        {elegido !== null ? (
          <CorregirAcorde
            leccion={l}
            k={Math.min(elegido, l.acordes.length - 1)}
            antes={deAntes}
            sonando={trozo}
            onCambio={aplicar}
            onOirCancion={conGrabacion ? () => oirTrozo(trozo ? null : elegido) : null}
            onOirAcorde={() => motor.current?.rasguear(l.acordes[elegido].c)}
          />
        ) : (
          <section className="lc-acorde" aria-label="El acorde que toca">
            <div className="lc-nombre">
              <span className="lc-seccion">{i < 0 ? "Entrada" : l.secciones[seccion].nombre}</span>
              <h2 className={actual.c.length > 6 ? "largo" : undefined}>{actual.c}</h2>
              <p>Bajo en {bajoDe(actual.c)}</p>
              <div className="lc-acciones">
                <button type="button" className="lc-oir" onClick={() => motor.current?.rasguear(actual.c)} title="Oír el acorde (A)">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.5 4.5 0 0 1 0 6M18.2 6.5a8 8 0 0 1 0 11" />
                  </svg>
                  Oír
                </button>
                {onCorregir && (
                  <button type="button" className="lc-oir lc-mal" onClick={empezarACorregir} title="Si este acorde no es, pon el bueno">
                    Corregir
                  </button>
                )}
              </div>
            </div>
            {formas.length > 1 ? (
              <button type="button" className="lc-dibujo" onClick={otraPostura} aria-label={`Otra postura de ${nombre}. Esta es la ${formas.indexOf(forma) + 1} de ${formas.length}`} title="Otra postura (P)">
                <DiagramaAcorde nombre={nombre} forma={forma} />
                <span>
                  Postura {formas.indexOf(forma) + 1} de {formas.length}
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9.5 5.5 16 12l-6.5 6.5" />
                  </svg>
                </span>
              </button>
            ) : (
              <div className="lc-dibujo">
                <DiagramaAcorde nombre={nombre} forma={forma} />
              </div>
            )}
            <button type="button" className="lc-siguiente" disabled={!siguiente} onClick={() => irA(i + 1)}>
              <span>Siguiente</span>
              <b>{siguiente?.c ?? "Fin"}</b>
            </button>
          </section>
        )}

        <section className="lc-lista" aria-label="Los acordes de la canción">
          <div className="lc-lista-cab">
            <select value={seccion} onChange={(e) => irA(Math.max(0, ultimoEn(l.acordes, l.secciones[Number(e.target.value)].t)), false)} aria-label="Ir a una sección">
              {l.secciones.map((s, k) => (
                <option key={k} value={k}>
                  {s.nombre}
                </option>
              ))}
            </select>
            {elegido !== null ? (
              <span className="co-fin">
                <button type="button" className="lc-pildora" onClick={deshacer} disabled={!pasos.length} title="Deshacer (Ctrl + Z)">
                  ↶ Deshacer
                </button>
                <button type="button" className="lc-pildora activo" onClick={acabarDeCorregir}>
                  Listo
                </button>
              </span>
            ) : (
              <button
                type="button"
                role="switch"
                aria-checked={seguir}
                className={`lc-seguir${seguir ? " activo" : ""}`}
                onClick={() => {
                  aMano.current = 0;
                  setSeguir(!seguir);
                }}
              >
                Seguir la canción
              </button>
            )}
          </div>
          <div
            className="lc-acordes"
            ref={lista}
            tabIndex={0}
            role="region"
            aria-label="Acordes por sección"
            onWheel={() => (aMano.current = performance.now() + ESPERA_LISTA)}
            onTouchMove={() => (aMano.current = performance.now() + ESPERA_LISTA)}
          >
            {l.secciones.map((s, k) => (
              <div key={k} className={`lc-parte${k === seccion ? " ahora" : ""}${repite === k ? " repite" : ""}`}>
                <h3>
                  {s.nombre} <span>{reloj(s.t)}</span>
                </h3>
                <div className="lc-compases">
                  {s.compases.map((c, n) => (
                    <div key={n} className="lc-compas">
                      {c.map((a) => (
                        <button
                          key={a}
                          type="button"
                          data-ahora={a === i ? "" : undefined}
                          className={[a === i ? "ahora" : a < i ? "pasado" : "", a === elegido ? "elegido" : ""].filter(Boolean).join(" ") || undefined}
                          aria-current={a === i ? "true" : undefined}
                          onClick={() => {
                            aMano.current = performance.now() + ESPERA_LISTA;
                            if (elegido === null) irA(a);
                            else elegir(a);
                          }}
                        >
                          {l.acordes[a].c}
                        </button>
                      ))}
                      {/* (un compás en el que sigue el acorde de antes: al corregir, se puede poner uno) */}
                      {!c.length && s.horas && (
                        <button
                          type="button"
                          className="sigue"
                          aria-label={`${elegido === null ? "Sigue el mismo acorde" : "Poner un acorde aquí"}, ${reloj(s.horas[n])}`}
                          onClick={() => {
                            const h = s.horas![n];
                            aMano.current = performance.now() + ESPERA_LISTA;
                            if (elegido !== null) {
                              const k = Math.max(0, ultimoEn(l.acordes, h));
                              aplicar(partir(l, k, h), k + 1);
                            } else {
                              irAHora(h);
                              pintar(h);
                            }
                          }}
                        >
                          {elegido === null ? (
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M5.5 18.5 18.5 5.5" />
                              <circle cx="7" cy="8" r="1.7" />
                              <circle cx="17" cy="16" r="1.7" />
                            </svg>
                          ) : (
                            "＋"
                          )}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer className="lc-abajo">
        {ab.abierto && (
          <div className="lc-ab" role="group" aria-label="Repetir un trozo">
            {(["a", "b"] as const).map((c) => (
              <span key={c} className="lc-marca">
                <button type="button" disabled={ab[c] === null} onClick={() => marcar(c, ab[c]! - 0.1)} aria-label={`La marca ${c.toUpperCase()}, una décima antes`}>
                  −
                </button>
                <button type="button" className={ab[c] !== null ? "puesta" : ""} onClick={() => marcar(c, ahora())} title={c === "a" ? "El principio, aquí (I)" : "El final, aquí (F)"}>
                  <b>{c.toUpperCase()}</b> {ab[c] === null ? (c === "a" ? "Empieza aquí" : "Acaba aquí") : reloj(ab[c]!, true)}
                </button>
                <button type="button" disabled={ab[c] === null} onClick={() => marcar(c, ab[c]! + 0.1)} aria-label={`La marca ${c.toUpperCase()}, una décima después`}>
                  +
                </button>
              </span>
            ))}
            {ab.a !== null && ab.b !== null && (
              <button type="button" className={`lc-pildora${ab.puesto ? " activo" : ""}`} aria-pressed={ab.puesto} onClick={() => ponerAb({ ...ab, puesto: !ab.puesto })}>
                Repetir
              </button>
            )}
            {sePuedeGuardar && tramos.length < TRAMOS_MAX && (
              <button type="button" className="lc-pildora" onClick={() => guardarTramos([...tramos, { a: ab.a!, b: ab.b! }].sort((x, y) => x.a - y.a))}>
                Guardar
              </button>
            )}
            {tramos.map((t) => (
              <span key={`${t.a}:${t.b}`} className={`lc-tramo${t.a === ab.a && t.b === ab.b ? " activo" : ""}`}>
                <button type="button" onClick={() => ponerAb({ abierto: true, a: t.a, b: t.b, puesto: true })}>
                  {reloj(t.a)}–{reloj(t.b)}
                </button>
                <button type="button" onClick={() => guardarTramos(tramos.filter((x) => x !== t))} aria-label={`Quitar el trozo de ${reloj(t.a)} a ${reloj(t.b)}`}>
                  ✕
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="lc-linea">
          {/* (la hora y la barra las mueve `pintar`: si aquí cambiaran con el acorde, React las devolvería a su principio) */}
          <span ref={hora} className="lc-hora">
            0:00
          </span>
          <div
            className="lc-onda"
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              arrastrando.current = true;
              pintar(horaEn(e));
            }}
            onPointerMove={(e) => arrastrando.current && pintar(horaEn(e))}
            onPointerUp={(e) => {
              if (!arrastrando.current) return;
              arrastrando.current = false;
              irAHora(horaEn(e));
            }}
            onPointerCancel={() => {
              arrastrando.current = false;
              pintar(ahora());
            }}
          >
            <svg viewBox={`0 0 ${onda.n} 48`} preserveAspectRatio="none" aria-hidden="true">
              <path d={onda.d} />
            </svg>
            <svg className="hecha" viewBox={`0 0 ${onda.n} 48`} preserveAspectRatio="none" aria-hidden="true">
              <path d={onda.d} />
            </svg>
            {l.secciones.map((s, k) => k > 0 && <i key={k} style={{ left: pct(s.t) }} aria-hidden="true" />)}
            {bucle && <em className={repite !== null || ab.puesto ? "" : "quieto"} style={{ left: pct(bucle.a), width: pct(bucle.b - bucle.a) }} aria-hidden="true" />}
            {/* (para el teclado y el lector de pantalla: con el dedo y el ratón se coge la onda) */}
            <input
              ref={barra}
              type="range"
              min={0}
              max={l.fin}
              step={0.01}
              defaultValue={0}
              aria-label="Por dónde va la canción"
              onChange={(e) => {
                irAHora(Number(e.target.value));
                pintar(Number(e.target.value));
              }}
            />
          </div>
          <span className="lc-hora">{reloj(l.fin)}</span>
        </div>
        <div className="lc-mandos">
          <div className="lc-tocar">
            <button type="button" onClick={() => irA(Math.max(0, i - 1))} disabled={i <= 0} aria-label="Acorde anterior" title="Acorde anterior (←)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18 6v12l-9-6ZM6 6h2v12H6Z" />
              </svg>
            </button>
            <button type="button" className="lc-play" onClick={alternar} aria-label={tocando ? "Pausa" : "Tocar"} title={tocando ? "Pausa (espacio)" : "Tocar (espacio)"}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={tocando ? "M7 5h3.5v14H7ZM13.5 5H17v14h-3.5Z" : "M8 4.8v14.4L19.5 12Z"} />
              </svg>
            </button>
            <button type="button" onClick={() => irA(i + 1)} disabled={!siguiente} aria-label="Acorde siguiente" title="Acorde siguiente (→)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6v12l9-6ZM16 6h2v12h-2Z" />
              </svg>
            </button>
            {l.pulsos && (
              <span className="lc-pulsos" ref={pulsos} data-tiempo="0" aria-hidden="true">
                {Array.from({ length: l.compas }, (_, k) => (
                  <i key={k} />
                ))}
              </span>
            )}
          </div>
          <div className="lc-ajustes">
            {l.tonos.length > 1 && (
              <label title="Baja la canción y la guía; los acordes se tocan igual, con la guitarra afinada más abajo">
                <span>Tono</span>
                <select value={tono} onChange={(e) => cambiarTono(Number(e.target.value))}>
                  {l.tonos.map((t, k) => (
                    <option key={k} value={k}>
                      {t.nombre}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span>Velocidad</span>
              <select value={vel} onChange={(e) => cambiarVel(Number(e.target.value))}>
                {VELOCIDADES.map((v) => (
                  <option key={v} value={v}>
                    {Math.round(v * 100)} %
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={`lc-pildora${ab.puesto ? " activo" : ""}`} aria-expanded={ab.abierto} onClick={() => (ab.abierto ? ponerAb({ ...ab, abierto: false, puesto: false }) : setAb({ ...ab, abierto: true }))} title="Marcar un trozo y repetirlo">
              A–B
            </button>
            <button type="button" className={`lc-pildora${repite !== null ? " activo" : ""}`} aria-pressed={repite !== null} onClick={() => cambiarRepite(repite === null ? seccion : null)} title="Repetir la sección en la que estás (R)">
              ↻ <span>Sección</span>
            </button>
          </div>
        </div>
      </footer>

      {aviso && (
        <p className="lc-aviso" role="status">
          {aviso}
        </p>
      )}
      {ayuda && <Ayuda leccion={l} onCerrar={() => setAyuda(false)} />}
    </div>
  );
}

/** Lo que bajan las cuerdas para tocar igual en los otros tonos */
const CUERDAS = ["Mi La Re Sol Si Mi", "Mi♭ La♭ Re♭ Sol♭ Si♭ Mi♭", "Re Sol Do Fa La Re"];

function Ayuda({ leccion: l, onCerrar }: { leccion: Leccion; onCerrar: () => void }) {
  const hoja = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const h = hoja.current;
    h?.showModal();
    return () => h?.close();
  }, []);
  return (
    <dialog ref={hoja} className="lc-hoja" onClose={onCerrar} onClick={(e) => e.target === e.currentTarget && onCerrar()} aria-label="Cómo practicar">
      <div>
        <h2>Cómo practicar</h2>
        <p>
          <b>Toca un acorde</b> de la lista para oírlo y ver cómo se pone. Si la canción está sonando, sigue desde ahí.
        </p>
        <p>
          <b>En el mástil</b>, la cuerda más grave está a la izquierda. Los puntos son los trastes que pisas; el círculo, una cuerda al aire, y la ×, una que no se toca.
        </p>
        <p>
          <b>Si un cambio se te resiste</b>, baja la velocidad y pulsa «↻ Sección», o marca solo ese trozo con «A–B».
        </p>
        {l.estudio && (
          <p>
            <b>Estos acordes los ha sacado Galileo de oído</b> y alguno puede estar mal. Toca el que no cuadre, pulsa «Corregir» y elige el bueno: con «Oír canción» su trozo se repite mientras pruebas. Las secciones son las partes que tengas marcadas en el Estudio.
          </p>
        )}
        {l.estudio && (
          <p>
            <b>Toca el dibujo del mástil</b> para ver otra postura del mismo acorde: se queda puesta en toda la lección. Con «Sin guitarra» suena la canción sin la suya, para que la toques tú; sale en las canciones que tienen la guitarra en su pista.
          </p>
        )}
        {l.tonos.length > 1 && (
          <p>
            <b>El tono</b> baja la canción para cantarla más cómodo. Los acordes se ponen igual si bajas también las cuerdas:{" "}
            {l.tonos
              .filter((t) => t.baja && CUERDAS[t.baja])
              .map((t) => `${CUERDAS[t.baja]} (${t.baja === 1 ? "medio tono" : "un tono"})`)
              .join("; ")}
            .
          </p>
        )}
        <p className="lc-solo-raton">
          <b>Teclas:</b> espacio toca y para, ← y → cambian de acorde, A oye el acorde,{l.estudio ? " P cambia de postura," : ""} R repite la sección, I y F marcan el trozo.
        </p>
        <button type="button" className="boton-principal" onClick={onCerrar}>
          Entendido
        </button>
      </div>
    </dialog>
  );
}
