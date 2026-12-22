// ¿Se maneja con el dedo (móvil, tableta)? Entonces las ayudas no hablan de teclas ni del ratón.
// La misma consulta está en el CSS (los atajos `.vp-atajo` se esconden con ella).

import { useSyncExternalStore } from "react";

const CONSULTA_TACTIL = "(pointer: coarse)";

function suscribir(aviso: () => void) {
  const m = matchMedia(CONSULTA_TACTIL);
  m.addEventListener("change", aviso);
  return () => m.removeEventListener("change", aviso);
}

/** true con el dedo; false con ratón (y en el servidor, que no lo sabe: la ayuda de siempre) */
export function useTactil(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => matchMedia(CONSULTA_TACTIL).matches,
    () => false,
  );
}

// Lo que solo se hace con teclado o ratón
const DE_TECLAS = /\b(?:Alt|Supr|Mayús|Ctrl)\b|doble clic|ratón|\bflechas\b/i;
// Las teclas de una letra: «S corta en la línea, D duplica, J une»
const DE_LETRAS = /(?:^|[\s,])[A-Z] (?:corta|duplica|une|parte|borra|elige)\b/;

/**
 * Una ayuda escrita para el ratón, para el dedo: «Ctrl + Z» es ↶ (el botón de deshacer), «Ctrl + V» es
 * «Pegar», y se quitan los paréntesis y las frases que solo van con teclas (Alt, Supr, Mayús…) o el ratón.
 * Si no quedara nada, la de siempre. (Sin «(?<=…)» en las expresiones: los iPhone viejos no las entienden.)
 */
export function paraDedo(texto: string): string {
  const limpio = texto
    .replace(/pulsa Ctrl \+ V \(o «Pegar»\)/g, "pulsa «Pegar»")
    .replace(/Ctrl \+ Z/g, "↶")
    .replace(/\s*\([^()]*(?:\b(?:Alt|Supr|Mayús|Ctrl)\b|clic|ratón)[^()]*\)/gi, "")
    .replace(/\s*\([A-Z0-9]\)/g, "");
  const frases = limpio.match(/[^.;]+[.;]?/g) ?? [];
  const quedan = frases.filter((f) => !DE_TECLAS.test(f) && !DE_LETRAS.test(f)).map((f) => f.trim());
  // (al quitar frases, «fila; Las esquinas» o «fundidos. las flechas»: punto y mayúscula donde toca)
  const junto = quedan
    .join(" ")
    .replace(/;\s+(?=[A-ZÁÉÍÓÚ↶])/g, ". ")
    .replace(/\.\s+([a-záéíóúñ])/g, (_, c: string) => `. ${c.toUpperCase()}`)
    .replace(/;$/, ".")
    .trim();
  return junto || texto;
}
