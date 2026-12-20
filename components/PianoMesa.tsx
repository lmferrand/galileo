"use client";

// La pantalla del piano de cola de la Mesa (lib/piano): si el piano USB está conectado, cómo va la
// carga del sonido, los pedales y un teclado de 88 teclas que se ilumina con lo que tocas. Las teclas
// de la pantalla también suenan (con el ratón o el dedo: más abajo en la tecla, más fuerte), para
// probar sin piano. Se abre desde los efectos de la entrada que tiene el piano.

import { useEffect, useSyncExternalStore, type PointerEvent } from "react";
import { mesa } from "@/lib/mesa/mesa";
import { NOTA_MAX, NOTA_MIN, type PianoCola } from "@/lib/piano/cola";
import { pedirMidi, useMidi } from "@/lib/piano/midi";
import { usePasoAtras } from "@/lib/atras";

const NEGRAS = new Set([1, 3, 6, 8, 10]);
const DO = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const nombreNota = (n: number) => `${DO[n % 12]}${Math.floor(n / 12) - 1}`;

/** Las teclas: las blancas en fila y cada negra sobre la raya entre dos blancas */
const BLANCAS: number[] = [];
const NEGRAS_EN: { n: number; tras: number }[] = [];
for (let n = NOTA_MIN; n <= NOTA_MAX; n++) {
  if (NEGRAS.has(n % 12)) NEGRAS_EN.push({ n, tras: BLANCAS.length });
  else BLANCAS.push(n);
}
const ANCHO_BLANCA = 100 / BLANCAS.length;

function usePianoDeLaMesa(): PianoCola | null {
  return useSyncExternalStore(
    (f) => {
      const quitar = mesa.alCambiar(() => f());
      return () => {
        quitar();
      };
    },
    () => mesa.pianoCola,
    () => null,
  );
}

function useCambiosDe(piano: PianoCola | null): number {
  return useSyncExternalStore(
    (f) => (piano ? piano.suscribir(f) : () => undefined),
    () => piano?.version ?? -1,
    () => -1,
  );
}

export default function PianoMesa({
  entrada,
  encendida,
  ocupada,
  onEncender,
  onCerrar,
}: {
  entrada: number;
  encendida: boolean;
  ocupada: boolean;
  onEncender: () => void;
  onCerrar: () => void;
}) {
  const piano = usePianoDeLaMesa();
  useCambiosDe(piano);
  const midi = useMidi();
  usePasoAtras(true, 5, onCerrar);

  // Escape cierra (la Mesa no se va)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onCerrar();
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, [onCerrar]);

  // Al abrir, se pide permiso para el piano USB (si no se había pedido)
  useEffect(() => {
    void pedirMidi();
  }, []);

  const carga = piano?.carga;
  const porcentaje = carga && carga.total ? Math.round((carga.hechas / carga.total) * 100) : 0;
  const cargando = !!carga && carga.hechas < carga.total;

  let conexion: string;
  if (midi.estado === "sin-soporte")
    conexion =
      "Este navegador no deja conectar pianos USB. En el ordenador, ábrelo en Chrome o Edge. En el iPhone y el iPad Apple no lo permite: ahí, conecta la salida de sonido del piano a la interfaz y elige «Sin ampli».";
  else if (midi.estado === "denegado") conexion = "No hay permiso para usar el piano USB. Dalo en el candado junto a la dirección («Dispositivos MIDI») y toca «Volver a probar».";
  else if (midi.estado === "sin-pedir" || midi.estado === "pidiendo") conexion = "Pidiendo permiso para usar tu piano USB…";
  else if (!midi.aparatos.length) conexion = "Enchufa tu piano por USB y tócalo. Si ya está enchufado, apágalo y vuelve a encenderlo.";
  else conexion = `Conectado: ${midi.aparatos.join(", ")}`;

  const tocar = (n: number) => (e: PointerEvent<HTMLButtonElement>) => {
    if (!piano) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const caja = e.currentTarget.getBoundingClientRect();
    const abajo = Math.min(1, Math.max(0, (e.clientY - caja.top) / caja.height));
    piano.tocar(n, Math.round(40 + abajo * 80));
  };
  const soltar = (n: number) => () => piano?.soltar(n);

  return (
    <div className="piano-mesa" role="dialog" aria-modal="true" aria-label="Piano de cola">
      <button type="button" className="eq-volver" onClick={onCerrar}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3 L5 8 L10 13" />
        </svg>
        Mesa
      </button>

      <div className="piano-placa">
        <h2>Piano de cola</h2>
        <p>Enchufado a la entrada {entrada + 1} de la Mesa: suena con la canción, con los efectos de su canal, y REC lo graba.</p>
      </div>

      <div className="piano-estado">
        <p className={`piano-linea${midi.estado === "listo" && midi.aparatos.length ? " bien" : ""}`} role="status">
          <span className="piano-luz" aria-hidden="true" />
          {conexion}
        </p>
        {midi.estado === "denegado" && (
          <button type="button" className="boton-secundario" onClick={() => void pedirMidi()}>
            Volver a probar
          </button>
        )}
        {!encendida && (
          <div className="piano-apagada">
            <p>La Mesa está apagada: enciéndela para que suene el piano.</p>
            <button type="button" className="boton-principal" onClick={onEncender} disabled={ocupada}>
              {ocupada ? "Encendiendo…" : "Encender la Mesa"}
            </button>
          </div>
        )}
        {encendida && cargando && (
          <div className="piano-carga" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={porcentaje} aria-label="Preparando el piano">
            <span style={{ width: `${porcentaje}%` }} />
            <p>{carga?.lista ? `Ya puedes tocar. Terminando de preparar el piano: ${porcentaje} %` : `Preparando el piano: ${porcentaje} %`}</p>
          </div>
        )}
        {encendida && carga?.error && !cargando && <p className="piano-aviso">Faltan algunas notas: comprueba la conexión y vuelve a abrir el piano.</p>}
      </div>

      <div className="piano-pedales" aria-label="Pedales">
        <span className={`piano-pedal${piano?.suave ? " on" : ""}`}>Suave</span>
        <span className={`piano-pedal${piano?.pedal ? " on" : ""}`}>Pedal</span>
      </div>

      <div className="piano-tapa">
        <div className="piano-teclado" role="group" aria-label="Teclado: tócalo para probar el sonido">
          {BLANCAS.map((n) => (
            <button
              key={n}
              type="button"
              className={`piano-blanca${piano?.pulsadas.has(n) ? " on" : ""}`}
              aria-label={nombreNota(n)}
              onPointerDown={tocar(n)}
              onPointerUp={soltar(n)}
              onPointerCancel={soltar(n)}
              onLostPointerCapture={soltar(n)}
            >
              {n % 12 === 0 && <span className="piano-do">{nombreNota(n)}</span>}
            </button>
          ))}
          {NEGRAS_EN.map(({ n, tras }) => (
            <button
              key={n}
              type="button"
              className={`piano-negra${piano?.pulsadas.has(n) ? " on" : ""}`}
              style={{ left: `${tras * ANCHO_BLANCA - ANCHO_BLANCA * 0.31}%`, width: `${ANCHO_BLANCA * 0.62}%` }}
              aria-label={nombreNota(n)}
              onPointerDown={tocar(n)}
              onPointerUp={soltar(n)}
              onPointerCancel={soltar(n)}
              onLostPointerCapture={soltar(n)}
            />
          ))}
        </div>
      </div>

      <p className="piano-ayuda">REC graba las notas que tocas, con su fuerza y el pedal, en la pista del piano. Se ven en la vista de pistas y en «Partitura».</p>
      <p className="piano-credito">Piano de cola: «Salamander Grand Piano», de Alexander Holm (licencia CC BY 3.0).</p>
    </div>
  );
}
