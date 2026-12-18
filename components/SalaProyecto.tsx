"use client";

// Quién está en la sesión en directo del proyecto (lib/proyectos/sala): la luz de «en directo», la
// cara (iniciales) de cada uno y, un momento, lo último que ha hecho otro («Marta ha dado al play»).
// Si llega un play y este aparato aún no puede sonar (el iPhone necesita un toque), un botón para oír.
// En la Mesa va pequeña, arriba a la derecha (`compacta`); en el reproductor, bajo el título.

import { colorDe, iniciales, type Aparato, type EstadoSala, type Persona } from "@/lib/proyectos/sala";
import { BotonChat, type VistaChat } from "./ChatEquipo";
import type { Proyecto } from "@/lib/proyectos/cliente";
import type { VistaProyecto } from "./PanelProyecto";
import type { VistaLlamada } from "./Llamada";

/** El equipo de la canción (lib/proyectos/sala, canal del equipo): sus canciones y quién está en cuál */
export interface VistaEquipo {
  nombre: string;
  canciones: Proyecto[];
  /** Quién está ahora en el equipo, cada uno con la canción que tiene abierta */
  gente: Persona[];
  /** Lo mismo por aparato (las pantallas de la llamada son de aparato a aparato) */
  aparatos: Aparato[];
  /** La canción abierta aquí (su pid) */
  actual: string | null;
  /** Abrir otra canción del equipo sin salir de la Mesa (si no está en el aparato, se baja antes) */
  abrir: (c: Proyecto, alProgreso: (f: number) => void) => Promise<void>;
}

export interface VistaSala {
  gente: Persona[];
  estado: EstadoSala;
  /** Por qué no está en directo: lo que se enseña en lugar de «Sin conexión con la sesión» */
  motivo?: string | null;
  /** Lo último que ha hecho otro (`n` cambia en cada aviso: vuelve a salir aunque diga lo mismo) */
  aviso: { texto: string; n: number } | null;
  sinSonido: boolean;
  onOir: () => void;
  /** Las propuestas y las partituras del proyecto (PanelProyecto) */
  proyecto: VistaProyecto;
  /** La videollamada (components/Llamada), que es del equipo */
  llamada: VistaLlamada;
  equipo?: VistaEquipo;
  /** El chat del equipo */
  chat?: VistaChat;
}

const enLista = (nombres: string[]) => (nombres.length < 2 ? nombres.join("") : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`);

export default function SalaProyecto({ sala, compacta = false, onAbrir }: { sala: VistaSala; compacta?: boolean; onAbrir?: () => void }) {
  const otros = sala.gente.filter((p) => !p.yo);
  const grabandoOtros = otros.filter((p) => p.grabando).map((p) => p.nombre);
  const texto =
    sala.estado === "fallo"
      ? sala.motivo || "Sin conexión con la sesión"
      : sala.estado === "conectando"
        ? "Entrando en la sesión…"
        : otros.length
          ? `En directo con ${enLista(otros.map((p) => p.nombre))}`
          : "En directo: aún no ha entrado nadie más";
  return (
    <div className={`sala sala-${sala.estado}${compacta ? " sala-compacta" : ""}`}>
      <div className="sala-linea">
        {/* En la Mesa es un botón: abre lo del proyecto (quién está, propuestas y partituras) */}
        <Fila className="sala-fila" role={onAbrir ? undefined : "status"} aria-label={onAbrir ? `${texto}. Abrir el proyecto` : texto} title={compacta ? texto : undefined} onClick={onAbrir}>
          <span className="sala-luz" aria-hidden="true" />
          {sala.gente.length > 0 && (
            <span className="sala-caras" aria-hidden="true">
              {sala.gente.map((p) => (
                <span
                  key={p.uid}
                  className={`sala-cara${p.yo ? " yo" : ""}${p.llamada ? " en-llamada" : ""}${p.grabando ? " grabando" : ""}`}
                  style={{ background: colorDe(p.uid) }}
                  title={`${p.yo ? `${p.nombre} (tú)` : p.nombre}${p.llamada ? ", en la videollamada" : ""}${p.grabando ? ", grabando" : ""}`}
                >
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
        {/* Entrar en la videollamada (dentro, los mandos van con las ventanitas) */}
        {sala.estado === "directo" && !sala.llamada.dentro && (
          <button
            type="button"
            className={`sala-llamar${sala.llamada.enLlamada.length ? " hay" : ""}`}
            onClick={sala.llamada.entrar}
            disabled={sala.llamada.entrando}
            aria-label={sala.llamada.enLlamada.length ? `Entrar en la videollamada con ${enLista(sala.llamada.enLlamada)}` : "Empezar una videollamada"}
            title={compacta ? "Videollamada" : undefined}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="7" width="13" height="10" rx="2" />
              <path d="M16 10.5l5-3v9l-5-3" />
            </svg>
            {!compacta && (
              <span>{sala.llamada.entrando ? "Abriendo la cámara…" : sala.llamada.enLlamada.length ? `Entrar en la videollamada (${enLista(sala.llamada.enLlamada)})` : "Videollamada"}</span>
            )}
          </button>
        )}
        {sala.chat && <BotonChat chat={sala.chat} compacto={compacta} />}
      </div>
      {/* Mientras otro graba con REC: que se sepa (y no se toque la canción sin querer) */}
      {grabandoOtros.length > 0 && (
        <p className="sala-grabando" role="status">
          <span className="sala-rec" aria-hidden="true" />
          {enLista(grabandoOtros)} {grabandoOtros.length > 1 ? "están" : "está"} grabando
        </p>
      )}
      {/* (en la Mesa, los fallos de la llamada salen en sus pantallas) */}
      {sala.llamada.error && !compacta && (
        <p className="sala-aviso" role="alert">
          {sala.llamada.error}
        </p>
      )}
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
