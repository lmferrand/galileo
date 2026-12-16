// La lupa de los mandos (pantallas táctiles): al poner el dedo en una rueda o un fader, sale encima una
// copia grande con su valor (components/LupaMandos). Aquí se guarda cuál está abierta y si se quiere
// la lupa (en este aparato; con ratón no sale nunca).

import { useSyncExternalStore } from "react";
import type { PropsMando } from "@/components/MandosMesa";

/** Rueda, fader de pie o fader tumbado (el canal en grande del móvil) */
export type FormaLupa = "rueda" | "fader" | "fader-x";
/** El color de la tapa de la rueda (los de la Mesa) */
export type ColorLupa = "plata" | "azul" | "rojo" | "oro";

export interface Lupa {
  id: string;
  p: PropsMando;
  forma: FormaLupa;
  color: ColorLupa;
  /** Dónde está el mando en la pantalla */
  caja: { x: number; y: number; w: number; h: number };
  /** Se abrió con un toque y se maneja en ella; si no, solo enseña lo que hace el dedo en el mando */
  fija: boolean;
}

let abierta: Lupa | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export function suscribir(f: () => void) {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
}
export const lupaAbierta = () => abierta;

export function abrirLupa(l: Lupa) {
  abierta = l;
  avisar();
}
/** El mando ha cambiado (su valor, su texto…): la lupa lo enseña al momento */
export function refrescarLupa(id: string, p: PropsMando) {
  if (abierta?.id !== id || abierta.p === p) return;
  abierta = { ...abierta, p };
  avisar();
}
export function fijarLupa(id: string) {
  if (abierta?.id !== id || abierta.fija) return;
  abierta = { ...abierta, fija: true };
  avisar();
}
/** Sin `id`, la que esté abierta */
export function cerrarLupa(id?: string) {
  if (!abierta || (id !== undefined && abierta.id !== id)) return;
  abierta = null;
  avisar();
}

const CLAVE = "galileo:mandos:lupa";
let activa: boolean | null = null;

export function lupaActiva(): boolean {
  if (activa === null) {
    try {
      activa = localStorage.getItem(CLAVE) !== "0";
    } catch {
      activa = true;
    }
  }
  return activa;
}
export function ponerLupaActiva(si: boolean) {
  activa = si;
  try {
    localStorage.setItem(CLAVE, si ? "1" : "0");
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
  if (!si) abierta = null;
  avisar();
}

const siempre = () => true;
export const useLupaActiva = () => useSyncExternalStore(suscribir, lupaActiva, siempre);
