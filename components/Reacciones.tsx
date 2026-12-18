"use client";

// Las reacciones del equipo: la fila de abajo del todo para lanzarlas y la tarjeta que sale en mitad de
// la pantalla con quién la lanzó y el mensaje (lib/proyectos/reacciones). Si llegan varias a la vez,
// salen una detrás de otra. Mientras alguien graba, no suenan (para que no entren en su toma).

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { colorDe, iniciales } from "@/lib/proyectos/sala";
import {
  datosDe,
  ESPERA_MS,
  escucharReaccion,
  ponerSonidoReacciones,
  REACCIONES,
  sonarReaccion,
  useSonidoReacciones,
  type IdReaccion,
  type Reaccion,
} from "@/lib/proyectos/reacciones";

/** Lo que dura cada una en pantalla */
const DURA_MS = 2800;
/** Las que pueden esperar su turno (las más viejas se pierden) */
const COLA_MAX = 4;

export function BarraReacciones({ onLanzar }: { onLanzar: (r: IdReaccion) => void }) {
  const [quieta, setQuieta] = useState(false);
  const sonido = useSonidoReacciones();
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (reloj.current) clearTimeout(reloj.current);
    },
    [],
  );
  const lanzar = (r: IdReaccion) => {
    if (quieta) return;
    onLanzar(r);
    setQuieta(true);
    reloj.current = setTimeout(() => setQuieta(false), ESPERA_MS);
  };
  return (
    <div className="reacciones-barra" role="toolbar" aria-label="Reacciones para el equipo">
      {REACCIONES.map((x) => (
        <button key={x.id} type="button" className="reaccion-boton" onClick={() => lanzar(x.id)} disabled={quieta} aria-label={x.texto} title={x.texto}>
          <span aria-hidden="true">{x.emoji}</span>
        </button>
      ))}
      <button
        type="button"
        className={`reaccion-sonido${sonido ? "" : " sin"}`}
        onClick={() => ponerSonidoReacciones(!sonido)}
        aria-pressed={sonido}
        aria-label={sonido ? "Quitar el sonido de las reacciones" : "Poner el sonido de las reacciones"}
        title={sonido ? "Con sonido" : "Sin sonido"}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 9h4l5-4v14l-5-4H4z" />
          {sonido ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l5 6M22 9l-5 6" />}
        </svg>
      </button>
    </div>
  );
}

/** Las que llegan, en mitad de la pantalla (también las tuyas) */
export function ReaccionesEnPantalla({ silencio }: { silencio: boolean }) {
  const [ahora, setAhora] = useState<(Reaccion & { n: number }) | null>(null);
  const cola = useRef<Reaccion[]>([]);
  const ultima = useRef(new Map<string, number>());
  const contador = useRef(0);
  const silencioAhora = useRef(silencio);
  useEffect(() => {
    silencioAhora.current = silencio;
  });
  const mostrando = useRef(false);

  useEffect(() => {
    let reloj: ReturnType<typeof setTimeout> | null = null;
    const siguiente = () => {
      const x = cola.current.shift();
      if (!x) {
        mostrando.current = false;
        setAhora(null);
        return;
      }
      mostrando.current = true;
      setAhora({ ...x, n: ++contador.current });
      if (!silencioAhora.current) sonarReaccion(x.r);
      reloj = setTimeout(siguiente, DURA_MS);
    };
    const quitar = escucharReaccion((x) => {
      // (una misma persona, como mucho una cada poco: que nadie llene la pantalla)
      const t = Date.now();
      if (!x.yo && t - (ultima.current.get(x.uid) ?? 0) < ESPERA_MS - 500) return;
      ultima.current.set(x.uid, t);
      cola.current.push(x);
      if (cola.current.length > COLA_MAX) cola.current.splice(0, cola.current.length - COLA_MAX);
      if (!mostrando.current) siguiente();
    });
    return () => {
      quitar();
      if (reloj) clearTimeout(reloj);
      mostrando.current = false;
    };
  }, []);

  if (!ahora) return null;
  const d = datosDe(ahora.r);
  return (
    <div className="reacciones-pantalla" aria-live="polite">
      <div key={ahora.n} className={`reaccion-carta r-${ahora.r}`} role="status">
        <Adornos r={ahora.r} />
        <span className="reaccion-emoji" aria-hidden="true">
          {d.emoji}
        </span>
        <p className="reaccion-texto">{d.texto}</p>
        <p className="reaccion-quien">
          <span className="sala-cara" style={{ background: colorDe(ahora.uid) }} aria-hidden="true">
            {iniciales(ahora.nombre)}
          </span>
          {ahora.yo ? "Tú" : ahora.nombre}
        </p>
      </div>
    </div>
  );
}

/** Lo que acompaña a cada una: vapor en el café, corazones, confeti */
function Adornos({ r }: { r: IdReaccion }) {
  if (r === "cafe")
    return (
      <span className="reaccion-vapor" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    );
  if (r === "encanta")
    return (
      <span className="reaccion-corazones" aria-hidden="true">
        {CORAZONES.map((c, k) => (
          <i key={k} style={c}>
            ♥
          </i>
        ))}
      </span>
    );
  if (r === "fiesta" || r === "bien" || r === "maquina")
    return (
      <span className="reaccion-confeti" aria-hidden="true">
        {CONFETI.slice(0, r === "fiesta" ? CONFETI.length : 12).map((c, k) => (
          <i key={k} style={c} />
        ))}
      </span>
    );
  return null;
}

// (siempre los mismos: sin azar en cada pintada)
const CORAZONES: CSSProperties[] = Array.from({ length: 8 }, (_, k) => ({ "--x": `${(k * 37) % 100}%`, "--d": `${(k * 0.17) % 0.9}s`, "--t": `${12 + ((k * 7) % 10)}px` }) as CSSProperties);
const COLORES = ["#ffcf5a", "#ff7a5c", "#7ad1ff", "#9bf08a", "#e59bff", "#fff3d6"];
const CONFETI: CSSProperties[] = Array.from({ length: 26 }, (_, k) => {
  const angulo = (k / 26) * 360 + ((k * 23) % 14);
  const lejos = 90 + ((k * 53) % 80);
  return {
    "--dx": `${Math.cos((angulo * Math.PI) / 180) * lejos}px`,
    "--dy": `${Math.sin((angulo * Math.PI) / 180) * lejos * 0.75}px`,
    "--giro": `${(k * 67) % 360}deg`,
    background: COLORES[k % COLORES.length],
  } as CSSProperties;
});
