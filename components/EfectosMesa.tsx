"use client";

// Los efectos de un canal de la Mesa: los sonidos de partida y, en el orden en que pasa el
// sonido, cada efecto con su interruptor y sus mandos. Se abre desde la consola (ConsolaMesa).

import { useEffect, useRef, type CSSProperties } from "react";
import { compresorDeCantidad, REVERB_MAX_MEZCLA, REVERB_MAX_TIEMPO, SONIDOS, TIPOS_SALA, type AjustesCanal, type Efecto } from "@/lib/mesa/ajustes";

interface Mando {
  k: string;
  nombre: string;
  min: number;
  max: number;
  paso: number;
  ver: (v: number) => string;
  /** Si mueve más de un valor a la vez (la «Fuerza» del compresor pone umbral, razón y ganancia) */
  aplicar?: (v: number) => Record<string, number>;
}

export const pct = (v: number) => `${Math.round(v * 100)} %`;
export const dB = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v)} dB`;
const medio = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
const dBmedio = (v: number) => `${v > 0 ? "+" : ""}${medio(v)} dB`;
const ms = (v: number) => `${v < 10 ? medio(v) : Math.round(v)} ms`;

// En el orden en que pasa el sonido
export const EFECTOS: { id: Efecto; nombre: string; mandos: Mando[] }[] = [
  { id: "puerta", nombre: "Puerta de ruido", mandos: [{ k: "umbral", nombre: "Umbral", min: -90, max: -20, paso: 1, ver: dB }] },
  {
    id: "compresor",
    nombre: "Compresor",
    mandos: [
      // La rueda COMP: pone umbral, razón y ganancia; luego se afinan uno a uno
      { k: "cantidad", nombre: "Fuerza", min: 0, max: 1, paso: 0.01, ver: pct, aplicar: (v) => ({ cantidad: v, ...compresorDeCantidad(v) }) },
      { k: "umbral", nombre: "Umbral", min: -60, max: 0, paso: 1, ver: dB },
      { k: "razon", nombre: "Ratio", min: 1, max: 20, paso: 0.5, ver: (v) => `${medio(v)}:1` },
      { k: "ataque", nombre: "Ataque", min: 0.5, max: 100, paso: 0.5, ver: ms },
      { k: "suelta", nombre: "Relajación", min: 20, max: 1000, paso: 10, ver: ms },
      { k: "ganancia", nombre: "Ganancia", min: -12, max: 24, paso: 0.5, ver: dBmedio },
    ],
  },
  {
    id: "distorsion",
    nombre: "Distorsión",
    mandos: [
      { k: "drive", nombre: "Saturación", min: 0, max: 1, paso: 0.01, ver: pct },
      { k: "tono", nombre: "Tono", min: 0, max: 1, paso: 0.01, ver: pct },
      { k: "nivel", nombre: "Nivel", min: 0, max: 1, paso: 0.01, ver: pct },
    ],
  },
  {
    id: "ecualizador",
    nombre: "Ecualizador",
    mandos: [
      { k: "graves", nombre: "Graves", min: -12, max: 12, paso: 1, ver: dB },
      { k: "medios", nombre: "Medios", min: -12, max: 12, paso: 1, ver: dB },
      { k: "agudos", nombre: "Agudos", min: -12, max: 12, paso: 1, ver: dB },
    ],
  },
  {
    id: "chorus",
    nombre: "Chorus",
    mandos: [
      { k: "velocidad", nombre: "Velocidad", min: 0, max: 1, paso: 0.01, ver: pct },
      { k: "profundidad", nombre: "Profundidad", min: 0, max: 1, paso: 0.01, ver: pct },
      { k: "mezcla", nombre: "Mezcla", min: 0, max: 1, paso: 0.01, ver: pct },
    ],
  },
  {
    id: "delay",
    nombre: "Delay (eco)",
    mandos: [
      { k: "tiempo", nombre: "Tiempo", min: 60, max: 1200, paso: 10, ver: (v) => `${Math.round(v)} ms` },
      { k: "repeticiones", nombre: "Repeticiones", min: 0, max: 0.85, paso: 0.01, ver: pct },
      { k: "mezcla", nombre: "Mezcla", min: 0, max: 1, paso: 0.01, ver: pct },
    ],
  },
  {
    id: "reverb",
    nombre: "Reverb",
    mandos: [
      { k: "tiempo", nombre: "Tiempo", min: 0.3, max: REVERB_MAX_TIEMPO, paso: 0.1, ver: (v) => `${v.toFixed(1)} s` },
      { k: "predelay", nombre: "Pre-delay", min: 0, max: 200, paso: 5, ver: ms },
      { k: "brillo", nombre: "Brillo", min: 0, max: 1, paso: 0.01, ver: pct },
      { k: "mezcla", nombre: "Mezcla", min: 0, max: REVERB_MAX_MEZCLA, paso: 0.01, ver: pct },
    ],
  },
];

/** Cuántos efectos tiene encendidos un canal. */
export const efectosActivos = (c: AjustesCanal, sinPuerta = false) => EFECTOS.filter((e) => c[e.id].activo && !(sinPuerta && e.id === "puerta")).length;

function Deslizador({
  nombre,
  valor,
  min,
  max,
  paso,
  ver,
  onCambio,
}: {
  nombre: string;
  valor: number;
  min: number;
  max: number;
  paso: number;
  ver: (v: number) => string;
  onCambio: (v: number) => void;
}) {
  return (
    <label className="mesa-mando">
      <span className="mesa-mando-nombre">{nombre}</span>
      <input
        type="range"
        className="metro-barra"
        min={min}
        max={max}
        step={paso}
        value={valor}
        onChange={(e) => onCambio(Number(e.target.value))}
        style={{ "--hecho": `${((valor - min) / (max - min)) * 100}%` } as CSSProperties}
      />
      <output className="mesa-mando-valor">{ver(valor)}</output>
    </label>
  );
}

/** Lo que está bajando el compresor ahora mismo: una barra que crece hacia la izquierda */
function Aprieta({ leer }: { leer: () => number }) {
  const barra = useRef<HTMLSpanElement>(null);
  const texto = useRef<HTMLOutputElement>(null);
  // (la función cambia en cada pintado: se lee la última sin volver a empezar la animación)
  const ultima = useRef(leer);
  useEffect(() => {
    ultima.current = leer;
  });
  useEffect(() => {
    let id = 0;
    let visto = 0;
    const paso = () => {
      const r = Math.min(0, ultima.current());
      // (sube al momento y baja despacio, como la aguja de un compresor)
      visto = r < visto ? r : visto + (r - visto) * 0.15;
      if (barra.current) barra.current.style.width = `${Math.min(100, (-visto / 24) * 100)}%`;
      if (texto.current) texto.current.textContent = visto > -0.5 ? "0 dB" : `${visto.toFixed(1)} dB`;
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div className="mesa-mando mesa-aprieta">
      <span className="mesa-mando-nombre">Aprieta</span>
      <span className="mesa-aprieta-pista" aria-hidden="true">
        <span ref={barra} className="mesa-aprieta-barra" />
      </span>
      <output ref={texto} className="mesa-mando-valor">
        0 dB
      </output>
    </div>
  );
}

export default function EfectosMesa({
  canal: c,
  onCambio,
  sinPuerta,
  reduccion,
}: {
  canal: AjustesCanal;
  onCambio: (f: (c: AjustesCanal) => AjustesCanal) => void;
  /** Las pistas de la canción no llevan puerta de ruido (no hay ruido que cortar) */
  sinPuerta?: boolean;
  /** Lo que está bajando ahora el compresor de este canal (dB, 0 o negativo) */
  reduccion?: () => number;
}) {
  return (
    <div className="mesa-fx">
      <div className="mesa-sonidos" aria-label="Sonidos">
        {SONIDOS.map((s) => (
          <button key={s.nombre} type="button" onClick={() => onCambio((x) => ({ ...x, ...structuredClone(s.efectos) }))}>
            {s.nombre}
          </button>
        ))}
      </div>

      <ul className="mesa-efectos">
        {EFECTOS.filter((e) => !(sinPuerta && e.id === "puerta")).map((e) => {
          const valores = c[e.id] as unknown as Record<string, number> & { activo: boolean };
          return (
            <li key={e.id} className={valores.activo ? "activo" : ""}>
              <button
                type="button"
                className={`interruptor${valores.activo ? " on" : ""}`}
                role="switch"
                aria-checked={valores.activo}
                onClick={() => onCambio((x) => ({ ...x, [e.id]: { ...x[e.id], activo: !x[e.id].activo } }))}
              >
                <span className="interruptor-pista" aria-hidden="true">
                  <span className="interruptor-bola" />
                </span>
                <span>{e.nombre}</span>
              </button>
              {valores.activo && e.id === "reverb" && (
                <div className="mesa-tipos" role="radiogroup" aria-label="Tipo de reverb">
                  {TIPOS_SALA.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={c.reverb.tipo === t.id}
                      className={c.reverb.tipo === t.id ? "on" : ""}
                      onClick={() => onCambio((x) => ({ ...x, reverb: { ...x.reverb, tipo: t.id } }))}
                    >
                      {t.nombre}
                    </button>
                  ))}
                </div>
              )}
              {valores.activo &&
                e.mandos.map((m) => (
                  <Deslizador
                    key={m.k}
                    nombre={m.nombre}
                    valor={Math.max(m.min, Math.min(m.max, valores[m.k]))}
                    min={m.min}
                    max={m.max}
                    paso={m.paso}
                    ver={m.ver}
                    onCambio={(v) => onCambio((x) => ({ ...x, [e.id]: { ...x[e.id], ...(m.aplicar ? m.aplicar(v) : { [m.k]: v }) } }))}
                  />
                ))}
              {valores.activo && e.id === "compresor" && reduccion && <Aprieta leer={reduccion} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
