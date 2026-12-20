// El piano digital por USB (o cualquier teclado MIDI): el navegador lo ve con Web MIDI. Funciona en el
// ordenador (Chrome o Edge) y en Android. En el iPhone y el iPad no: Apple no deja que una web use
// teclados MIDI. La primera vez el navegador pide permiso («usar tus dispositivos MIDI»).
// Lo que tocas llega a quien escuche (lib/mesa/mesa enchufa el piano de cola); los aparatos se
// pueden enchufar y desenchufar con todo en marcha.

import { useSyncExternalStore } from "react";

export type EstadoMidi = "sin-soporte" | "sin-pedir" | "pidiendo" | "denegado" | "listo";

let acceso: MIDIAccess | null = null;
let estado: EstadoMidi = "sin-pedir";
let pedido: Promise<void> | null = null;
let aparatos: string[] = [];
const oyentesNotas = new Set<(d: Uint8Array, hora: number) => void>();
const oyentesEstado = new Set<() => void>();

const hayMidi = () => typeof navigator !== "undefined" && typeof navigator.requestMIDIAccess === "function";

function avisarEstado() {
  oyentesEstado.forEach((f) => f());
}

function llega(e: Event) {
  const d = (e as MIDIMessageEvent).data;
  if (!d || d.length < 2) return;
  oyentesNotas.forEach((f) => f(d, e.timeStamp));
}

/** Escucha a todos los teclados enchufados (también a los que se enchufen luego) */
function engancharTodos() {
  if (!acceso) return;
  const nombres: string[] = [];
  acceso.inputs.forEach((entrada) => {
    entrada.onmidimessage = llega;
    if (entrada.state === "connected") nombres.push(entrada.name || "Teclado sin nombre");
  });
  aparatos = nombres;
  avisarEstado();
}

/** Pide permiso y empieza a escuchar (una sola vez) */
export function pedirMidi(): Promise<void> {
  if (!hayMidi()) {
    estado = "sin-soporte";
    avisarEstado();
    return Promise.resolve();
  }
  if (pedido) return pedido;
  estado = "pidiendo";
  avisarEstado();
  pedido = navigator
    .requestMIDIAccess({ sysex: false })
    .then((a) => {
      acceso = a;
      estado = "listo";
      a.onstatechange = engancharTodos;
      engancharTodos();
    })
    .catch(() => {
      estado = "denegado";
      // (otro intento, si toca la tecla otra vez después de dar permiso)
      pedido = null;
      avisarEstado();
    });
  return pedido;
}

/** Lo que tocas, mensaje a mensaje y con su hora (reloj del aparato, ms). Devuelve cómo dejar de escuchar. */
export function escucharMidi(f: (d: Uint8Array, hora: number) => void): () => void {
  oyentesNotas.add(f);
  void pedirMidi();
  return () => {
    oyentesNotas.delete(f);
  };
}

// ---------- Para la pantalla ----------

interface VistaMidi {
  estado: EstadoMidi;
  aparatos: string[];
}
let vista: VistaMidi = { estado, aparatos };
const leer = (): VistaMidi => {
  const real = hayMidi() ? estado : "sin-soporte";
  if (vista.estado !== real || vista.aparatos !== aparatos) vista = { estado: real, aparatos };
  return vista;
};
const SERVIDOR: VistaMidi = { estado: "sin-pedir", aparatos: [] };

export function useMidi(): VistaMidi {
  return useSyncExternalStore(
    (f) => {
      oyentesEstado.add(f);
      return () => {
        oyentesEstado.delete(f);
      };
    },
    leer,
    () => SERVIDOR,
  );
}
