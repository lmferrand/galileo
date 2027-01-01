// Las reacciones del equipo («¿Un café?», «¡Bien hecho!»…): se lanzan desde la fila de abajo
// (components/Reacciones) y salen en mitad de la pantalla de todos los del equipo con quién la lanzó.
// Viajan por el canal del equipo (lib/proyectos/sala, orden «reaccion») y no se guardan: son del
// momento. Aquí, la lista, cómo llegan a la pantalla (un evento de la ventana) y su sonido.

import { useSyncExternalStore } from "react";
import { seguirAltavoz } from "@/lib/salidaAudio";

export const REACCIONES = [
  { id: "cafe", emoji: "☕", texto: "¿Un café?" },
  { id: "bien", emoji: "👏", texto: "¡Bien hecho!" },
  { id: "encanta", emoji: "😍", texto: "¡Me encanta cómo suena!" },
  { id: "maquina", emoji: "💪", texto: "¡Eres una máquina!" },
  { id: "fiesta", emoji: "🎉", texto: "¡A celebrarlo!" },
  { id: "otra", emoji: "🔁", texto: "¡Otra vez!" },
  { id: "espera", emoji: "✋", texto: "¡Esperad un momento!" },
] as const;

export type IdReaccion = (typeof REACCIONES)[number]["id"];

/** Una reacción como sale en la pantalla */
export interface Reaccion {
  r: IdReaccion;
  uid: string;
  nombre: string;
  /** La has lanzado tú (en tu pantalla dice «Tú») */
  yo?: boolean;
}

/** Lo que tarda en poderse lanzar otra (la misma persona) */
export const ESPERA_MS = 2000;

export const datosDe = (r: IdReaccion) => REACCIONES.find((x) => x.id === r)!;

/** La reacción de algo que llega de fuera, si es buena */
export function reaccionValida(x: unknown): Reaccion | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (!REACCIONES.some((y) => y.id === o.r)) return null;
  if (typeof o.uid !== "string" || !/^[\w-]{1,64}$/.test(o.uid)) return null;
  const nombre = typeof o.nombre === "string" ? o.nombre.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  return { r: o.r as IdReaccion, uid: o.uid, nombre: nombre || "Alguien" };
}

const EVENTO = "galileo:reaccion";

/** Sale en la pantalla de este aparato */
export function avisarReaccion(x: Reaccion) {
  window.dispatchEvent(new CustomEvent<Reaccion>(EVENTO, { detail: x }));
}

export function escucharReaccion(f: (x: Reaccion) => void): () => void {
  const oir = (e: Event) => f((e as CustomEvent<Reaccion>).detail);
  window.addEventListener(EVENTO, oir);
  return () => window.removeEventListener(EVENTO, oir);
}

// ---------- El sonido (suave, se puede quitar; lo recuerda el aparato) ----------

const CLAVE_SONIDO = "galileo:reacciones:sonido";
const oyentes = new Set<() => void>();
let conSonidoAhora: boolean | null = null;

function leerSonido(): boolean {
  try {
    return localStorage.getItem(CLAVE_SONIDO) !== "0";
  } catch {
    return true;
  }
}

export function ponerSonidoReacciones(v: boolean) {
  conSonidoAhora = v;
  try {
    localStorage.setItem(CLAVE_SONIDO, v ? "1" : "0");
  } catch {
    /* sin almacenamiento: vale para esta vez */
  }
  oyentes.forEach((f) => f());
}

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};

export const useSonidoReacciones = () =>
  useSyncExternalStore(
    suscribir,
    () => conSonidoAhora ?? leerSonido(),
    () => true,
  );

/** Las notas de cada una (Hz): un timbre corto y bajito, sin archivos */
const NOTAS: Record<IdReaccion, number[]> = {
  cafe: [880, 1318.5],
  bien: [1046.5, 1568],
  encanta: [1318.5, 1760, 2093],
  maquina: [784, 1175],
  fiesta: [1046.5, 1318.5, 1568, 2093],
  otra: [1175, 1175],
  espera: [784, 587.3],
};

let contexto: AudioContext | null = null;

export function sonarReaccion(r: IdReaccion) {
  if (!(conSonidoAhora ?? leerSonido())) return;
  try {
    contexto ??= seguirAltavoz(new AudioContext());
    const c = contexto;
    if (c.state === "suspended") void c.resume();
    const t0 = c.currentTime + 0.02;
    NOTAS[r].forEach((hz, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = "sine";
      o.frequency.value = hz;
      const t = t0 + i * 0.09;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.45);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 0.5);
    });
  } catch {
    /* sin sonido en este aparato */
  }
}
