"use client";

// Quién está en la sesión en directo del proyecto (lib/proyectos/sala): la luz de «en directo», la
// cara (iniciales) de cada uno y, un momento, lo último que ha hecho otro («Marta ha dado al play»).
// Si llega un play y este aparato aún no puede sonar (el iPhone necesita un toque), un botón para oír.
// En la Mesa va pequeña, arriba a la derecha (`compacta`); en el reproductor, bajo el título.

import { colorDe, iniciales, type EstadoSala, type Persona } from "@/lib/proyectos/sala";

export interface VistaSala {
  gente: Persona[];
  estado: EstadoSala;
  /** Lo último que ha hecho otro (`n` cambia en cada aviso: vuelve a salir aunque diga lo mismo) */
  aviso: { texto: string; n: number } | null;
  sinSonido: boolean;
  onOir: () => void;
}

const enLista = (nombres: string[]) => (nombres.length < 2 ? nombres.join("") : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`);

export default function SalaProyecto({ sala, compacta = false }: { sala: VistaSala; compacta?: boolean }) {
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
      <div className="sala-fila" role="status" aria-label={texto} title={compacta ? texto : undefined}>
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
      </div>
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
