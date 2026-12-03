"use client";

// Quién está en la sesión en directo del proyecto (lib/proyectos/sala): la luz de «en directo», la
// cara (iniciales) de cada uno y, un momento, lo último que ha hecho otro («Marta ha dado al play»).
// Si llega un play y este aparato aún no puede sonar (el iPhone necesita un toque), un botón para oír.
// En la Mesa va pequeña, arriba a la derecha (`compacta`); en el reproductor, bajo el título.

import { colorDe, iniciales, type EstadoSala, type Persona } from "@/lib/proyectos/sala";
import type { VistaProyecto } from "./PanelProyecto";

export interface VistaSala {
  gente: Persona[];
  estado: EstadoSala;
  /** Lo último que ha hecho otro (`n` cambia en cada aviso: vuelve a salir aunque diga lo mismo) */
  aviso: { texto: string; n: number } | null;
  sinSonido: boolean;
  onOir: () => void;
  /** Las propuestas y las partituras del proyecto (PanelProyecto) */
  proyecto: VistaProyecto;
}

const enLista = (nombres: string[]) => (nombres.length < 2 ? nombres.join("") : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`);

export default function SalaProyecto({ sala, compacta = false, onAbrir }: { sala: VistaSala; compacta?: boolean; onAbrir?: () => void }) {
  const otros = sala.gente.filter((p) => !p.yo);
  const texto =
    sala.estado === "fallo"
      ? "Sin conexión con la sesión"
      : sala.estado === "conectando"
        ? "Entrando en la sesión…"
        : otros.length
          ? `En directo con ${enLista(otros.map((p) => p.nombre))}`
          : "En directo: aún no ha entrado nadie más";
  return (
    <div className={`sala sala-${sala.estado}${compacta ? " sala-compacta" : ""}`}>
      {/* En la Mesa es un botón: abre lo del proyecto (quién está, propuestas y partituras) */}
      <Fila className="sala-fila" role={onAbrir ? undefined : "status"} aria-label={onAbrir ? `${texto}. Abrir el proyecto` : texto} title={compacta ? texto : undefined} onClick={onAbrir}>
        <span className="sala-luz" aria-hidden="true" />
        {sala.gente.length > 0 && (
          <span className="sala-caras" aria-hidden="true">
            {sala.gente.map((p) => (
              <span key={p.uid} className={`sala-cara${p.yo ? " yo" : ""}`} style={{ background: colorDe(p.uid) }} title={p.yo ? `${p.nombre} (tú)` : p.nombre}>
                {iniciales(p.nombre)}
              </span>
            ))}
          </span>
        )}
        {!compacta && (
          <span className="sala-texto" aria-hidden="true">
            {texto}
          </span>
        )}
      </Fila>
      {sala.sinSonido && (
        <button type="button" className="sala-oir" onClick={sala.onOir}>
          Toca para oír la sesión
        </button>
      )}
      {sala.aviso && (
        <p className="sala-aviso" key={sala.aviso.n} role="status">
          {sala.aviso.texto}
        </p>
      )}
    </div>
  );
}

/** La fila: un botón si abre algo, si no un bloque */
function Fila({ onClick, ...resto }: React.HTMLAttributes<HTMLElement> & { onClick?: () => void }) {
  return onClick ? <button type="button" {...resto} onClick={onClick} /> : <div {...resto} />;
}
