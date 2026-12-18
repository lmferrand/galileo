"use client";

// El chat del equipo: mensajes de texto que llegan al momento y se guardan en el equipo
// (lib/proyectos/chat). Se abre con «Chat» en la pantalla del equipo, en la canción y en la Mesa;
// el número dice cuántos mensajes de los demás quedan por leer.

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { escribirChat, leerChat, quitarMensajeChat, type MensajeChat } from "@/lib/proyectos/cliente";
import { escucharChat, marcarLeido, useNoLeidos } from "@/lib/proyectos/chat";
import { colorDe } from "@/lib/proyectos/sala";

export interface VistaChat {
  /** El equipo o una de sus canciones (para hablar con el servidor) */
  pid: string;
  /** El equipo */
  eid: string;
  yo: string;
  dueno: string;
  /** No se escribe (equipo terminado): por qué */
  soloLeer?: string;
  /** Avisa a los demás al momento, por el canal del equipo */
  enviarDirecto: (o: { tipo: "chat"; mensaje: MensajeChat } | { tipo: "chat-fuera"; equipo: string; id: string }) => void;
}

/** Los colores de donde está el botón (el chat se abre encima de todo, fuera de la pantalla que lo tiene) */
const COLORES = ["--bg", "--superficie", "--superficie-2", "--linea", "--texto", "--texto-2", "--texto-3", "--laton", "--laton-claro", "--laton-osc", "--peligro", "--sombra-hoja", "color-scheme"];

/** El botón «Chat» con los mensajes sin leer; abre el chat */
export function BotonChat({ chat, compacto = false }: { chat: VistaChat; compacto?: boolean }) {
  const [abierto, setAbierto] = useState<React.CSSProperties | null>(null);
  const n = useNoLeidos(chat.pid, chat.eid);
  const cerrar = useCallback(() => setAbierto(null), []);
  const abrir = (e: React.MouseEvent<HTMLButtonElement>) => {
    const cs = getComputedStyle(e.currentTarget);
    const tema: Record<string, string> = { color: cs.getPropertyValue("--texto").trim() };
    for (const v of COLORES) {
      const x = cs.getPropertyValue(v).trim();
      if (x) tema[v] = x;
    }
    setAbierto(tema as React.CSSProperties);
  };
  return (
    <>
      <button
        type="button"
        className={`chat-boton${compacto ? " compacto" : ""}${n > 0 ? " hay" : ""}`}
        onClick={abrir}
        aria-label={n > 0 ? `Chat del equipo: ${n} ${n === 1 ? "mensaje" : "mensajes"} sin leer` : "Chat del equipo"}
        title={compacto ? "Chat del equipo" : undefined}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" />
        </svg>
        {!compacto && <span>Chat</span>}
        {n > 0 && (
          <span className="chat-cuenta" aria-hidden="true">
            {n > 99 ? "99+" : n}
          </span>
        )}
      </button>
      {abierto && createPortal(<ChatEquipo chat={chat} tema={abierto} onCerrar={cerrar} />, document.body)}
    </>
  );
}

const mismoDia = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const hora = (t: number) => new Date(t).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
function dia(t: number) {
  const ahora = Date.now();
  if (mismoDia(t, ahora)) return "Hoy";
  if (mismoDia(t, ahora - 864e5)) return "Ayer";
  return new Date(t).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
}

function ChatEquipo({ chat, tema, onCerrar }: { chat: VistaChat; tema: React.CSSProperties; onCerrar: () => void }) {
  const { pid, eid } = chat;
  const [mensajes, setMensajes] = useState<MensajeChat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  /** El mensaje que se va a quitar (pide confirmación) */
  const [quitando, setQuitando] = useState<string | null>(null);
  const lista = useRef<HTMLOListElement>(null);
  const hoja = useRef<HTMLDivElement>(null);

  // Escape la cierra (solo a ella: no la ventana que haya debajo) y el foco vuelve a donde estaba
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    hoja.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onCerrar();
    };
    window.addEventListener("keydown", tecla, true);
    return () => {
      window.removeEventListener("keydown", tecla, true);
      previo?.focus?.();
    };
  }, [onCerrar]);

  useEffect(() => {
    let vivo = true;
    void leerChat(pid)
      .then((ms) => {
        if (!vivo) return;
        setMensajes(ms);
        const ultimo = ms[ms.length - 1];
        if (ultimo) marcarLeido(eid, ultimo.creada);
      })
      .catch((e: unknown) => {
        if (vivo) setError((e as Error).message || "No se ha podido abrir el chat. Comprueba la conexión.");
      });
    // Lo que escriben los demás mientras está abierto: se ve y queda leído
    const fuera = escucharChat((c) => {
      if (c.tipo === "nuevo" && c.mensaje.equipo === eid) {
        setMensajes((ms) => (ms && !ms.some((x) => x.id === c.mensaje.id) ? [...ms, c.mensaje] : ms));
        marcarLeido(eid, c.mensaje.creada);
      } else if (c.tipo === "fuera" && c.equipo === eid) setMensajes((ms) => ms?.filter((x) => x.id !== c.id) ?? ms);
    });
    return () => {
      vivo = false;
      fuera();
    };
  }, [pid, eid]);

  // Siempre a la vista el último
  const cuantos = mensajes?.length ?? 0;
  useEffect(() => {
    const el = lista.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [cuantos]);

  const enviar = async () => {
    const t = texto.trim();
    if (!t || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const m = await escribirChat(pid, t);
      setMensajes((ms) => [...(ms ?? []), m]);
      marcarLeido(eid, m.creada);
      chat.enviarDirecto({ tipo: "chat", mensaje: m });
      setTexto("");
    } catch (e) {
      setError((e as Error).message || "No se ha podido enviar. Comprueba la conexión.");
    } finally {
      setEnviando(false);
    }
  };
  const quitar = async (m: MensajeChat) => {
    setError(null);
    try {
      await quitarMensajeChat(pid, m.id);
      setMensajes((ms) => ms?.filter((x) => x.id !== m.id) ?? ms);
      chat.enviarDirecto({ tipo: "chat-fuera", equipo: eid, id: m.id });
      setQuitando(null);
    } catch (e) {
      setError((e as Error).message || "No se ha podido quitar. Comprueba la conexión.");
    }
  };

  return (
    <div className="hoja-fondo chat-fondo" style={tema} onClick={onCerrar}>
      <div ref={hoja} className="hoja chat-hoja" role="dialog" aria-modal="true" aria-label="Chat del equipo" tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="hoja-asa" aria-hidden="true" />
        <header className="hoja-cabecera">
          <h2>Chat del equipo</h2>
          <button type="button" className="boton-texto" onClick={onCerrar}>
            Listo
          </button>
        </header>
        <div className="hoja-cuerpo chat">
          {mensajes === null ? (
            !error && <p className="chat-vacio">Abriendo el chat…</p>
          ) : mensajes.length === 0 ? (
            <p className="chat-vacio">Aún no hay mensajes. Escribe el primero: lo leerán todos los del equipo.</p>
          ) : (
            <ol className="chat-lista" ref={lista} aria-live="polite">
              {mensajes.map((m, i) => {
                const antes = mensajes[i - 1];
                const nuevoDia = !antes || !mismoDia(antes.creada, m.creada);
                const seguido = !!antes && !nuevoDia && antes.autor === m.autor && m.creada - antes.creada < 5 * 60e3;
                const mio = m.autor === chat.yo;
                const puedeQuitar = !chat.soloLeer && (mio || chat.dueno === chat.yo);
                return (
                  <li key={m.id} className="chat-item">
                    {nuevoDia && <p className="chat-dia">{dia(m.creada)}</p>}
                    <div className={`chat-msj${mio ? " mio" : ""}${seguido ? " seguido" : ""}`}>
                      {!mio && !seguido && (
                        <span className="chat-quien" style={{ color: colorDe(m.autor || m.id) }}>
                          {m.autorNombre}
                        </span>
                      )}
                      <p className="chat-texto">{m.texto}</p>
                      <span className="chat-pie">
                        {hora(m.creada)}
                        {puedeQuitar &&
                          (quitando === m.id ? (
                            <>
                              {" · "}
                              <button type="button" className="chat-quitar si" onClick={() => void quitar(m)}>
                                Sí, quitar
                              </button>
                              <button type="button" className="chat-quitar" onClick={() => setQuitando(null)}>
                                No
                              </button>
                            </>
                          ) : (
                            <>
                              {" · "}
                              <button type="button" className="chat-quitar" onClick={() => setQuitando(m.id)} aria-label={`Quitar el mensaje de las ${hora(m.creada)}`}>
                                Quitar
                              </button>
                            </>
                          ))}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {error && (
            <p className="chat-error" role="alert">
              {error}
            </p>
          )}

          {chat.soloLeer ? (
            <p className="chat-vacio">{chat.soloLeer}</p>
          ) : (
            <form
              className="chat-escribir"
              onSubmit={(e) => {
                e.preventDefault();
                void enviar();
              }}
            >
              <textarea
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  // Intro envía; Mayús + Intro, otra línea
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void enviar();
                  }
                }}
                rows={2}
                maxLength={1000}
                placeholder="Escribe al equipo…"
                aria-label="Tu mensaje al equipo"
              />
              <button type="submit" className="boton-principal" disabled={enviando || !texto.trim()}>
                {enviando ? "Enviando…" : "Enviar"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
