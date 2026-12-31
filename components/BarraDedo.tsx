"use client";

// Los mandos de lo elegido en la vista de pistas, para el dedo (iPad, móvil): una barra de botones grandes, con su
// dibujo y su nombre, y encima, de uno en uno, el ajuste que se abre (volumen, fundidos…) con barras anchas en vez de
// casillas de números. Con ratón siguen los de siempre (VistaPistas).

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const DIBUJOS = {
  escuchar: "M8 5.5v13l10.5-6.5Z",
  parar: "M7 7h10v10H7Z",
  cortar: "M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8.6 7.9 20 18M8.6 16.1 20 6",
  volumen: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.5 4.5 0 0 1 0 6M18.2 6.5a8 8 0 0 1 0 11",
  callar: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM16 9.5l5 5M21 9.5l-5 5",
  fundidos: "M3 18 9 6h6l6 12Z",
  afinar: "M9 17.5V6l10-2v11.5M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  partitura: "M3 6h18M3 10h18M3 14h18M3 18h18M13 16.4V8M13 16.4a2 1.6 0 1 1-4 0 2 1.6 0 0 1 4 0Z",
  duplicar: "M9 9h11v11H9ZM5 15V4h11",
  copiar: "M9 4h6v3H9ZM9 5.5H6v14h12v-14h-3",
  pegar: "M9 4h6v3H9ZM9 5.5H6v14h12v-14h-3M12 10v6M9.5 13.5 12 16l2.5-2.5",
  unir: "M3 8h7v8H3ZM14 8h7v8h-7ZM10 12h4",
  bucle: "M5 12a6 6 0 0 1 6-6h6M14 3l3 3-3 3M19 12a6 6 0 0 1-6 6H7M10 21l-3-3 3-3",
  borrar: "M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 10.5v6M13.5 10.5v6",
  mas: "M5.5 12h.01M12 12h.01M18.5 12h.01",
  solo: "M5 14v-2a7 7 0 0 1 14 0v2M5 14h3v5H5ZM16 14h3v5h-3Z",
  candado: "M7.5 11V8a4.5 4.5 0 0 1 9 0v3M5.5 11h13v9h-13Z",
  grabar: "M12 17.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Z",
  nombre: "M5 19l1-4L16 5l3 3L9 18Z",
  lado: "M4 12h16M7 8l-4 4 4 4M17 8l4 4-4 4",
  hueco: "M3 6v12M21 6v12M6 12h4M18 12h-4M8 10l2 2-2 2M16 10l-2 2 2 2",
  suena: "M5 12.5 10 17.5 19.5 7",
  tomas: "M4 5.5h16v5H4ZM4 13.5h16v5H4Z",
  quitar: "M6 6l12 12M18 6 6 18",
  ritmo: "M8 20h8l-2-15h-4ZM12 14l5-7",
  piano: "M4 5h16v14H4ZM9 5v9M15 5v9M9 14v5M15 14v5",
  efectos: "M6 4v5M6 13v7M12 4v9M12 17v3M18 4v2M18 10v10M3.8 11h4.4M9.8 15h4.4M15.8 8h4.4",
  antes: "M9 5.5 4.5 10 9 14.5M4.5 10H15a4.5 4.5 0 0 1 0 9h-3",
} as const;

export type DibujoDedo = keyof typeof DIBUJOS;

export const Dibujo = ({ d }: { d: DibujoDedo }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={`d-${d}`}>
    <path d={DIBUJOS[d]} />
  </svg>
);

export interface AccionDedo {
  id: string;
  dibujo: DibujoDedo;
  nombre: string;
  /** Abre su ajuste encima de la barra (si no, hace algo al momento) */
  abre?: boolean;
  puesta?: boolean;
  apagada?: boolean;
  peligro?: boolean;
}

interface Props {
  titulo: string;
  detalle: string;
  /** `detalle` es algo que no se ha podido hacer */
  esAviso?: boolean;
  acciones: AccionDedo[];
  /** El ajuste abierto (el `id` de su botón) y lo que se ve encima de la barra */
  abierta: string | null;
  panel: ReactNode;
  onAbrir: (id: string | null) => void;
  onHacer: (id: string) => void;
}

export default function BarraDedo({ titulo, detalle, esAviso, acciones, abierta, panel, onAbrir, onHacer }: Props) {
  return (
    <div className="vp-dedo">
      <p className="vp-dedo-titulo">
        <b>{titulo}</b> <span className={esAviso ? "aviso" : undefined}>{detalle}</span>
      </p>
      {panel && <div className="vp-dedo-panel">{panel}</div>}
      <div className="vp-dedo-barra" role="toolbar" aria-label={`Qué hacer con ${titulo}`}>
        {acciones.map((a) => (
          <button
            key={a.id}
            type="button"
            className={a.peligro ? "peligro" : undefined}
            disabled={a.apagada}
            {...(a.abre ? { "aria-expanded": abierta === a.id } : a.puesta === undefined ? {} : { "aria-pressed": a.puesta })}
            onClick={() => (a.abre ? onAbrir(abierta === a.id ? null : a.id) : onHacer(a.id))}
          >
            <Dibujo d={a.dibujo} />
            <span>{a.nombre}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Una barra ancha para el dedo. `onCambio`, en cada paso (lo que no va a ↶); `onListo`, al dejarla quieta: un solo
 * cambio que deshacer. (La lupa de los mandos la mueve sin que el navegador diga «ya»: por eso se espera un momento.)
 */
export function BarraAncha({
  nombre,
  valor,
  min,
  max,
  paso,
  ver,
  onCambio,
  onListo,
}: {
  nombre: string;
  valor: number;
  min: number;
  max: number;
  paso: number;
  ver: (v: number) => string;
  onCambio?: (v: number) => void;
  onListo?: (v: number) => void;
}) {
  const [v, setV] = useState(valor);
  const [visto, setVisto] = useState(valor);
  if (valor !== visto) {
    setVisto(valor);
    setV(valor);
  }
  const barra = useRef<HTMLInputElement>(null);
  const pendiente = useRef<{ v: number; reloj: ReturnType<typeof setTimeout> } | null>(null);
  const listo = useRef(onListo);
  useEffect(() => {
    listo.current = onListo;
  });
  const acabar = useRef(() => {
    const p = pendiente.current;
    if (!p) return;
    clearTimeout(p.reloj);
    pendiente.current = null;
    listo.current?.(p.v);
  });
  // («change» del navegador: al soltar la barra. El de React salta en cada paso)
  useEffect(() => {
    const el = barra.current;
    const fin = acabar.current;
    el?.addEventListener("change", fin);
    return () => {
      el?.removeEventListener("change", fin);
      fin();
    };
  }, []);
  const x = Math.max(min, Math.min(max, v));
  return (
    <label className="vp-ancha">
      <span>{nombre}</span>
      <input
        ref={barra}
        type="range"
        min={min}
        max={max}
        step={paso}
        value={x}
        onChange={(e) => {
          const n = Number(e.target.value);
          setV(n);
          onCambio?.(n);
          if (!onListo) return;
          if (pendiente.current) clearTimeout(pendiente.current.reloj);
          pendiente.current = { v: n, reloj: setTimeout(acabar.current, 600) };
        }}
        aria-valuetext={ver(x)}
        style={{ "--hecho": `${((x - min) / (max - min || 1)) * 100}%` } as CSSProperties}
      />
      <output>{ver(x)}</output>
    </label>
  );
}
