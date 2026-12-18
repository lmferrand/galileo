"use client";

// El chat del equipo: los mensajes se guardan en el equipo (app/api/proyectos: «escribir», «chat») y
// llegan al momento a los demás por el canal del equipo (lib/proyectos/sala). Lo leído se apunta en
// este aparato, por equipo.

import { useEffect, useState } from "react";
import { chatNuevos, type MensajeChat } from "./cliente";

/** Lo que llega por el canal del equipo: un mensaje nuevo, o que se ha quitado uno */
export type CambioChat = { tipo: "nuevo"; mensaje: MensajeChat } | { tipo: "fuera"; equipo: string; id: string };

const EVENTO_CHAT = "galileo:chat";
const EVENTO_LEIDO = "galileo:chat-leido";

const claveLeido = (eid: string) => `galileo:chat-leido:${eid}`;

/** Hasta qué hora has leído el chat de ese equipo (en este aparato) */
export function leidoChat(eid: string): number {
  try {
    return Number(localStorage.getItem(claveLeido(eid))) || 0;
  } catch {
    return 0;
  }
}

/** Has leído hasta `hora` (solo avanza) */
export function marcarLeido(eid: string, hora: number) {
  if (hora <= leidoChat(eid)) return;
  try {
    localStorage.setItem(claveLeido(eid), String(hora));
  } catch {
    /* sin almacenamiento: vale para esta visita */
  }
  window.dispatchEvent(new CustomEvent(EVENTO_LEIDO, { detail: eid }));
}

/** Lo que llega de otro aparato tiene que ser un mensaje */
export const esMensajeChat = (x: unknown): x is MensajeChat => {
  const m = x as Partial<MensajeChat> | null;
  return !!m && typeof m === "object" && typeof m.id === "string" && typeof m.equipo === "string" && typeof m.texto === "string" && typeof m.autor === "string" && typeof m.autorNombre === "string" && typeof m.creada === "number";
};

/** Un cambio del chat que ha llegado por el canal del equipo: a quien lo esté mirando */
export function avisarChat(c: CambioChat) {
  if (c.tipo === "nuevo" && !esMensajeChat(c.mensaje)) return;
  window.dispatchEvent(new CustomEvent<CambioChat>(EVENTO_CHAT, { detail: c }));
}

export function escucharChat(f: (c: CambioChat) => void): () => void {
  const oir = (e: Event) => f((e as CustomEvent<CambioChat>).detail);
  window.addEventListener(EVENTO_CHAT, oir);
  return () => window.removeEventListener(EVENTO_CHAT, oir);
}

/** Cuántos mensajes de los demás quedan por leer en el chat del equipo `eid` (`pid`: el equipo o una de sus canciones) */
export function useNoLeidos(pid: string | null, eid: string | null): number {
  const [cuenta, setCuenta] = useState<{ eid: string; n: number } | null>(null);
  useEffect(() => {
    if (!pid || !eid) return;
    let vivo = true;
    void chatNuevos(pid, leidoChat(eid))
      .then((n) => {
        if (vivo) setCuenta({ eid, n });
      })
      .catch(() => undefined);
    const fuera = escucharChat((c) => {
      if (c.tipo !== "nuevo" || c.mensaje.equipo !== eid || c.mensaje.creada <= leidoChat(eid)) return;
      setCuenta((x) => ({ eid, n: (x?.eid === eid ? x.n : 0) + 1 }));
    });
    const leido = (e: Event) => {
      if ((e as CustomEvent<string>).detail === eid) setCuenta({ eid, n: 0 });
    };
    window.addEventListener(EVENTO_LEIDO, leido);
    return () => {
      vivo = false;
      fuera();
      window.removeEventListener(EVENTO_LEIDO, leido);
    };
  }, [pid, eid]);
  return cuenta?.eid === eid ? cuenta.n : 0;
}
