// Si se ve la letra en la pantalla de la grabadora de la Mesa (el botón «Letra» de arriba). Lo
// recuerda el aparato; la Mesa y el botón lo leen del mismo sitio.

import { useSyncExternalStore } from "react";

const CLAVE = "galileo:mesa:letra";
const oyentes = new Set<() => void>();

export function verLetraMesa(): boolean {
  try {
    return localStorage.getItem(CLAVE) !== "0";
  } catch {
    return true;
  }
}

let ahora: boolean | null = null;

export function ponerVerLetraMesa(v: boolean) {
  ahora = v;
  try {
    localStorage.setItem(CLAVE, v ? "1" : "0");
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

/** ¿Se ve la letra en la Mesa? (se repinta al cambiarlo) */
export const useVerLetraMesa = () =>
  useSyncExternalStore(
    suscribir,
    () => ahora ?? verLetraMesa(),
    () => true,
  );
