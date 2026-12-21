"use client";

// Un botón − o + que, mantenido pulsado, sigue solo: el primer paso al tocarlo (como siempre) y, si no
// lo sueltas, uno cada `cada` ms tras `espera` ms. Se para al soltar en cualquier sitio (también si el
// botón se apaga al llegar al tope). Con el teclado (Intro, espacio), un paso por pulsación.

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

export function useRepetir(accion: () => void, espera = 420, cada = 110) {
  const ref = useRef(accion);
  useEffect(() => {
    ref.current = accion;
  });
  const estado = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval>; repitio: boolean }>({ repitio: false });
  const parar = useRef(() => {
    clearTimeout(estado.current.t);
    clearInterval(estado.current.i);
    estado.current.t = undefined;
    estado.current.i = undefined;
  });
  useEffect(() => {
    const p = parar.current;
    return () => {
      p();
      window.removeEventListener("pointerup", p);
      window.removeEventListener("pointercancel", p);
    };
  }, []);
  return {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      const p = parar.current;
      p();
      estado.current.repitio = false;
      window.addEventListener("pointerup", p, { once: true });
      window.addEventListener("pointercancel", p, { once: true });
      estado.current.t = setTimeout(() => {
        estado.current.repitio = true;
        ref.current();
        estado.current.i = setInterval(() => ref.current(), cada);
      }, espera);
    },
    onContextMenu: (e: MouseEvent<HTMLButtonElement>) => e.preventDefault(),
    onClick: () => {
      // Si ya fue repitiendo, el clic de soltar no da otro paso
      if (estado.current.repitio) {
        estado.current.repitio = false;
        return;
      }
      ref.current();
    },
  };
}
