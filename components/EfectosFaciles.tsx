"use client";

// Los efectos de una pista, fáciles: sonidos ya hechos de un toque y cuatro barras anchas (reverb, eco, compresión
// y brillo). Sale abajo, en el pie de la vista de pistas, con las pistas y el ▶ a la vista. En «Ajustar a fondo»
// están los aparatos de siempre, uno a uno (InspectorPistas: VentanaEfecto). Lo de dentro, en lib/mesa/faciles.

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { usePasoAtras } from "@/lib/atras";
import { TIPOS_SALA, type AjustesCanal, type Efecto } from "@/lib/mesa/ajustes";
import { BARRAS_FACILES, ecoDe, ponerSonido, sonidosFaciles, suenaAsi, type EfectosPista, type Familia } from "@/lib/mesa/faciles";
import { BarraAncha, Dibujo } from "./BarraDedo";
import { EFECTOS } from "./EfectosMesa";
import { VentanaEfecto, type CanalInspector } from "./InspectorPistas";

interface Props {
  canal: CanalInspector;
  /** Qué clase de pista es: cada una tiene sus sonidos */
  familia: Familia;
  /** El tempo de la canción (para que el eco vaya con ella); null si no se sabe */
  bpm: number | null;
  tocando: boolean;
  onTocar: () => void;
  onCerrar: () => void;
}

const soloEfectos = ({ compresor, distorsion, ecualizador, chorus, delay, reverb }: AjustesCanal): EfectosPista => ({ compresor, distorsion, ecualizador, chorus, delay, reverb });

const cien = (v: number) => `${Math.round(v * 100)} %`;
const conSigno = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");
/** Cómo está cada aparato, en dos palabras */
function resumen(id: Efecto, a: AjustesCanal): string {
  if (!a[id].activo) return "Apagado";
  if (id === "compresor") return `Fuerza ${cien(a.compresor.cantidad)}`;
  if (id === "distorsion") return `Saturación ${cien(a.distorsion.drive)}`;
  if (id === "ecualizador") return `Graves ${conSigno(a.ecualizador.graves)}, medios ${conSigno(a.ecualizador.medios)}, agudos ${conSigno(a.ecualizador.agudos)}`;
  if (id === "chorus") return `Mezcla ${cien(a.chorus.mezcla)}`;
  if (id === "delay") return `${Math.round(a.delay.tiempo)} ms, ${cien(a.delay.mezcla)}`;
  if (id === "reverb") return `${TIPOS_SALA.find((t) => t.id === a.reverb.tipo)?.nombre ?? ""}, ${cien(a.reverb.mezcla)}`;
  return "Encendida";
}

/** (con `key` por pista: al pasar a otra, «Como estaba» es lo de esa) */
export default function EfectosFaciles({ canal, familia, bpm, tocando, onTocar, onCerrar }: Props) {
  const a = canal.ajustes;
  const [antes] = useState(() => (a ? structuredClone(soloEfectos(a)) : null));
  const [aFondo, setAFondo] = useState(false);
  const [aparato, setAparato] = useState<Efecto | null>(null);
  usePasoAtras(true, 8, () => (aFondo ? setAFondo(false) : onCerrar()));
  useEffect(() => {
    if (aparato) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onCerrar();
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, [aparato, onCerrar]);

  const sonidos = useMemo(() => sonidosFaciles(familia, bpm), [familia, bpm]);
  const cambiado = !!a && !!antes && JSON.stringify(soloEfectos(a)) !== JSON.stringify(antes);

  return (
    <section className="vp-fx" aria-label={`Efectos de ${canal.nombre}`} style={{ "--color": canal.color } as CSSProperties}>
      <header className="vp-fx-cabeza">
        <h3>
          Efectos <span>{canal.nombre}</span>
        </h3>
        {a && (
          <button type="button" className="vp-fx-boton vp-fx-fondo" onClick={() => setAFondo((x) => !x)}>
            {aFondo ? "Volver a los sonidos" : "Ajustar a fondo"}
          </button>
        )}
        <button type="button" className="vp-fx-boton" onClick={onTocar}>
          <Dibujo d={tocando ? "parar" : "escuchar"} />
          <span>{tocando ? "Parar" : "Oír"}</span>
        </button>
        <button type="button" className="vp-fx-boton" aria-pressed={canal.solo} onClick={canal.onSolo} title="Oír solo esta pista">
          <Dibujo d="solo" />
          <span>Sola</span>
        </button>
        {a && (
          <button type="button" className="vp-fx-boton" disabled={!cambiado} onClick={() => antes && canal.onAjustes((x) => ({ ...x, ...structuredClone(antes) }))} title="Volver a como estaba al abrir los efectos">
            <Dibujo d="antes" />
            <span>Como estaba</span>
          </button>
        )}
        <button type="button" className="vp-fx-listo" onClick={onCerrar}>
          Listo
        </button>
      </header>

      {!a ? (
        <p className="vp-ayuda">{canal.sinCanal}</p>
      ) : aFondo ? (
        <div className="vp-fx-aparatos">
          {/* (la puerta de ruido es de las entradas de la Mesa: en una pista no hace nada) */}
          {EFECTOS.filter((e) => e.id !== "puerta").map((e) => (
            <div key={e.id} className={`vp-fx-aparato${a[e.id].activo ? " on" : ""}`}>
              <button
                type="button"
                className="vp-fx-luz"
                aria-pressed={a[e.id].activo}
                aria-label={`${a[e.id].activo ? "Apagar" : "Encender"} ${e.nombre}`}
                onClick={() => canal.onAjustes((x) => ({ ...x, [e.id]: { ...x[e.id], activo: !x[e.id].activo } }))}
              />
              <button type="button" className="vp-fx-abre" onClick={() => setAparato(e.id)}>
                <b>{e.nombre}</b>
                <span>{resumen(e.id, a)}</span>
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="vp-fx-cuerpo">
          <div className="vp-fx-sonidos" role="group" aria-label="Sonidos ya hechos">
            {sonidos.map((s) => (
              <button key={s.id} type="button" aria-pressed={suenaAsi(a, s)} onClick={() => canal.onAjustes((x) => ponerSonido(x, s))}>
                {s.nombre}
              </button>
            ))}
          </div>
          <div className="vp-fx-barras">
            {BARRAS_FACILES.map((b) => (
              <BarraAncha key={b.id} nombre={b.nombre} valor={b.leer(a)} min={b.min} max={b.max} paso={1} ver={b.ver} onCambio={(v) => canal.onAjustes((x) => b.poner(x, v, ecoDe(bpm), familia))} />
            ))}
          </div>
        </div>
      )}
      {aparato && a && <VentanaEfecto id={aparato} canal={canal} ajustes={a} tocando={tocando} onCerrar={() => setAparato(null)} />}
    </section>
  );
}
