import { useEffect, useRef, type PointerEvent as PE } from "react";

/** Con el dedo, lo que se espera a ver si es un toque o va a deslizar el papel (ms) */
const ESPERA = 220;
/** Lo que se puede mover el dedo sin que cuente como deslizar (px) */
const QUIETO = 6;

interface AlPulsar {
  onElegir: (i: number) => void;
  onPulsar: (i: number) => void;
  /** `no`: era para deslizar el papel */
  onLevantar: (no?: boolean) => void;
}

/**
 * Tocar una nota que no se arrastra (un número de la tablatura, una nota de la vista «Notas»): con el ratón, al
 * momento; con el dedo, al levantarlo o al mantenerlo quieto, para que deslizar el papel no la elija ni la haga sonar.
 * Da los gestos de la nota `i`.
 */
export function usePulsar({ onElegir, onPulsar, onLevantar }: AlPulsar) {
  const toque = useRef<{ x: number; y: number; reloj?: ReturnType<typeof setTimeout>; pulsado: boolean } | null>(null);
  const dejar = () => {
    const t = toque.current;
    if (t?.reloj) clearTimeout(t.reloj);
    toque.current = null;
    return t;
  };
  useEffect(() => () => void dejar(), []);
  const pulsar = (i: number) => {
    onElegir(i);
    onPulsar(i);
  };
  const fuera = () => {
    if (dejar()?.pulsado) onLevantar(true);
  };
  return (i: number) => ({
    onPointerDown: (e: PE<Element>) => {
      e.stopPropagation();
      dejar();
      if (e.button) return;
      const t: NonNullable<typeof toque.current> = { x: e.clientX, y: e.clientY, pulsado: e.pointerType === "mouse" };
      toque.current = t;
      if (t.pulsado) pulsar(i);
      else
        t.reloj = setTimeout(() => {
          t.pulsado = true;
          pulsar(i);
        }, ESPERA);
    },
    onPointerMove: (e: PE<Element>) => {
      const t = toque.current;
      if (t && e.pointerType !== "mouse" && Math.hypot(e.clientX - t.x, e.clientY - t.y) > QUIETO) fuera();
    },
    onPointerLeave: fuera,
    onPointerCancel: fuera,
    onPointerUp: (e: PE<Element>) => {
      e.stopPropagation();
      const t = dejar();
      if (!t) return;
      if (!t.pulsado) pulsar(i);
      onLevantar();
    },
  });
}
