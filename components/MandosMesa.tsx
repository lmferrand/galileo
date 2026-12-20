"use client";

// El manejo de los mandos de la mesa (las ruedas y los faders de MesaFoto): se mueven arrastrando
// arriba y abajo desde donde se toquen (nunca saltan a otro valor), vuelven a su valor de serie con
// dos toques y se manejan con las flechas del teclado. Con el dedo sale la lupa (LupaMandos): mientras
// se arrastra va el doble de fino, y con un toque se queda abierta para manejarlo en grande.

import { useEffect, useId, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { abrirLupa, cerrarLupa, fijarLupa, lupaActiva, refrescarLupa, type ColorLupa, type FormaLupa } from "@/lib/lupa";

export interface PropsMando {
  nombre: string;
  valor: number;
  min: number;
  max: number;
  paso: number;
  /** Al que vuelve con dos toques */
  porDefecto: number;
  ver: (v: number) => string;
  onCambio: (v: number) => void;
  desactivado?: boolean;
}

export const DOS_TOQUES_MS = 320;

/** Dentro de su recorrido y en su paso */
export function ajustarMando(p: PropsMando, v: number) {
  const dentro = Math.min(p.max, Math.max(p.min, v));
  return Number((Math.round((dentro - p.min) / p.paso) * p.paso + p.min).toFixed(4));
}

/** La lupa de un mando: se abre al ponerle el dedo y va con su valor de cada momento */
export function useLupaMando(p: PropsMando, forma: FormaLupa, color: ColorLupa = "plata") {
  const id = useId();
  useEffect(() => {
    refrescarLupa(id, p);
  });
  useEffect(() => () => cerrarLupa(id), [id]);
  return {
    /** Al poner el dedo (nunca con ratón): true si se ha abierto */
    abrir(e: PointerEvent<HTMLElement>): boolean {
      if (p.desactivado || e.pointerType === "mouse" || !lupaActiva()) return false;
      const r = e.currentTarget.getBoundingClientRect();
      abrirLupa({ id, p, forma, color, caja: { x: r.left, y: r.top, w: r.width, h: r.height }, fija: false });
      return true;
    },
    /** Al levantar el dedo: si se arrastró, se va; si fue un toque, se queda para manejarlo en ella */
    soltar(movido: boolean) {
      if (movido) cerrarLupa(id);
      else fijarLupa(id);
    },
  };
}

/** `eje`: "y" (arriba sube) o "x" (a la derecha sube, para los faders tumbados). `lupa`: cómo se ve en
 * grande (por defecto, rueda; con eje "x", fader tumbado) */
export function useArrastre(p: PropsMando, recorrido: (el: HTMLElement) => number, eje: "x" | "y" = "y", lupa?: { forma?: FormaLupa; color?: ColorLupa }) {
  const inicio = useRef<{ y: number; v: number; alto: number; movido: boolean; lupa: boolean } | null>(null);
  const donde = (e: PointerEvent<HTMLElement>) => (eje === "x" ? -e.clientX : e.clientY);
  // Cuándo acabó el último toque sin arrastrar (dos seguidos = valor de serie)
  const ultimoToque = useRef(0);
  const rango = p.max - p.min;
  const lente = useLupaMando(p, lupa?.forma ?? (eje === "x" ? "fader-x" : "rueda"), lupa?.color);

  const ajustar = (v: number) => ajustarMando(p, v);
  const poner = (v: number) => {
    const a = ajustar(v);
    if (a !== p.valor) p.onCambio(a);
  };

  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (p.desactivado) return;
      e.preventDefault();
      e.currentTarget.focus({ preventScroll: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      inicio.current = { y: donde(e), v: p.valor, alto: recorrido(e.currentTarget), movido: false, lupa: lente.abrir(e) };
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const i = inicio.current;
      if (!i) return;
      if (!i.movido && Math.abs(i.y - donde(e)) < 4) return;
      i.movido = true;
      // Con mayúsculas, cuatro veces más fino; con el dedo (la lupa), el doble
      const fino = (e.shiftKey ? 0.25 : 1) * (i.lupa ? 0.5 : 1);
      poner(i.v + ((i.y - donde(e)) / i.alto) * rango * fino);
    },
    onPointerUp() {
      const i = inicio.current;
      inicio.current = null;
      if (!i) return;
      if (i.lupa) lente.soltar(i.movido);
      const ahora = performance.now();
      if (i.movido) ultimoToque.current = 0;
      else if (ahora - ultimoToque.current < DOS_TOQUES_MS) {
        ultimoToque.current = 0;
        p.onCambio(p.porDefecto);
      } else ultimoToque.current = ahora;
    },
    onPointerCancel() {
      if (inicio.current?.lupa) lente.soltar(true);
      inicio.current = null;
    },
    onKeyDown(e: KeyboardEvent<HTMLElement>) {
      if (p.desactivado) return;
      const pasos: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };
      if (e.key in pasos) poner(p.valor + pasos[e.key] * p.paso);
      else if (e.key === "Home") poner(p.min);
      else if (e.key === "End") poner(p.max);
      else return;
      e.preventDefault();
    },
  };
}

export const accesible = (p: PropsMando) => ({
  role: "slider" as const,
  tabIndex: p.desactivado ? -1 : 0,
  "aria-label": p.nombre,
  "aria-valuemin": p.min,
  "aria-valuemax": p.max,
  "aria-valuenow": p.valor,
  "aria-valuetext": p.ver(p.valor),
  "aria-disabled": p.desactivado || undefined,
});

/**
 * Una rueda de latón (la de los amplis, los pedales y el piano; equipo.css): gira tres cuartos de vuelta.
 * Mientras se mueve, enseña su valor encima.
 */
export function Rueda({ p, etiqueta }: { p: PropsMando; etiqueta: string }) {
  const manejo = useArrastre(p, () => 150);
  const frac = (p.valor - p.min) / (p.max - p.min);
  return (
    <div className="eq-mando">
      <span className="eq-rueda" {...accesible(p)} {...manejo} style={{ "--giro": `${-135 + frac * 270}deg` } as CSSProperties}>
        <span className="eq-rueda-tapa" aria-hidden="true" />
      </span>
      <output className="eq-valor" aria-hidden="true">
        {p.ver(p.valor)}
      </output>
      <span className="eq-mando-nombre" aria-hidden="true">
        {etiqueta}
      </span>
    </div>
  );
}
