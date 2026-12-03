"use client";

// La videollamada del proyecto (lib/proyectos/llamada): ventanitas arriba a la izquierda, encima de
// todo (también de la Mesa), con los mandos debajo: micro, cámara, llamar a los que faltan y colgar.
// Tocar una ventanita la agranda; arrastrarlas las lleva a otro sitio (se quedan ahí la próxima vez);
// «Ocultar» deja solo los mandos (se sigue oyendo a todos).
// Y, si alguien te llama y no estás, el aviso para entrar.

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { colorDe, iniciales } from "@/lib/proyectos/sala";
import type { Ventana } from "@/lib/proyectos/llamada";

export interface VistaLlamada {
  dentro: boolean;
  entrando: boolean;
  error: string | null;
  ventanas: Ventana[];
  mic: boolean;
  cam: boolean;
  tieneCam: boolean;
  porInvitar: number;
  invitacion: { quien: string; n: number } | null;
  /** Los que están ya en la llamada (cuando tú no) */
  enLlamada: string[];
  entrar: () => void;
  salir: () => void;
  alternarMic: () => void;
  alternarCam: () => void;
  invitar: () => void;
  rechazar: () => void;
}

const CLAVE_SITIO = "galileo-llamada-sitio";

function leerSitio(): { x: number; y: number } | null {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE_SITIO) ?? "null") as { x: number; y: number } | null;
    return s && Number.isFinite(s.x) && Number.isFinite(s.y) ? s : null;
  } catch {
    return null;
  }
}

/** Va en un portal: pintarla solo con `dentro` o con `invitacion` (nunca al cargar la página) */
export default function Llamada({ llamada }: { llamada: VistaLlamada }) {
  const [grande, setGrande] = useState<string | null>(null);
  const [oculta, setOculta] = useState(false);
  const [llamados, setLlamados] = useState(0);
  const { ventanas, invitacion } = llamada;

  // Arrastrar las ventanitas: un toque sin moverse es un toque (agranda), si se mueve, se lleva
  const [sitio, setSitio] = useState(leerSitio);
  const caja = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ id: number; px: number; py: number; x: number; y: number; movido: boolean } | null>(null);
  const recienMovida = useRef(false);
  const empezar = (e: PointerEvent<HTMLElement>) => {
    const r = caja.current?.getBoundingClientRect();
    if (!r || e.button !== 0) return;
    arrastre.current = { id: e.pointerId, px: e.clientX, py: e.clientY, x: r.left, y: r.top, movido: false };
  };
  const mover = (e: PointerEvent<HTMLElement>) => {
    const a = arrastre.current;
    if (!a || a.id !== e.pointerId) return;
    const dx = e.clientX - a.px;
    const dy = e.clientY - a.py;
    if (!a.movido && Math.hypot(dx, dy) < 6) return;
    if (!a.movido) {
      a.movido = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setSitio({ x: Math.round(a.x + dx), y: Math.round(a.y + dy) });
  };
  const soltar = (e: PointerEvent<HTMLElement>) => {
    const a = arrastre.current;
    if (!a || a.id !== e.pointerId) return;
    arrastre.current = null;
    if (!a.movido) return;
    // (el «click» que sigue a soltar, si llega, llega antes que esto: no agranda)
    recienMovida.current = true;
    setTimeout(() => (recienMovida.current = false));
    const r = caja.current?.getBoundingClientRect();
    if (r) localStorage.setItem(CLAVE_SITIO, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) }));
  };
  const tocar = (aparato: string) => {
    if (recienMovida.current) return;
    setGrande((g) => (g === aparato ? null : aparato));
  };
  return createPortal(
    <>
      {invitacion && !llamada.dentro && (
        <div className="llamada-invita" role="alertdialog" aria-label={`${invitacion.quien} te llama a la videollamada`} key={invitacion.n}>
          <p>
            <strong>{invitacion.quien}</strong> te llama a la videollamada
          </p>
          <div className="llamada-invita-botones">
            <button type="button" className="boton-texto" onClick={llamada.rechazar}>
              Ahora no
            </button>
            <button type="button" className="llamada-entrar" onClick={llamada.entrar} disabled={llamada.entrando}>
              {llamada.entrando ? "Abriendo la cámara…" : "Entrar"}
            </button>
          </div>
        </div>
      )}
      {llamada.dentro && (
        <div
          ref={caja}
          className={`llamada${oculta ? " oculta" : ""}${sitio ? " movida" : ""}`}
          style={sitio ? ({ "--x": `${sitio.x}px`, "--y": `${sitio.y}px` } as CSSProperties) : undefined}
          role="region"
          aria-label="Videollamada"
        >
          <ul className="llamada-ventanas" onPointerDown={empezar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
            {ventanas.map((v) => (
              <li key={v.aparato}>
                <VentanaVideo v={v} grande={grande === v.aparato} onToque={() => tocar(v.aparato)} />
              </li>
            ))}
          </ul>
          <div className="llamada-mandos">
            <button type="button" className="llamada-mando" aria-pressed={!llamada.mic} onClick={llamada.alternarMic} aria-label={llamada.mic ? "Apagar tu micro" : "Encender tu micro"}>
              <IconoMicro apagado={!llamada.mic} />
            </button>
            <button
              type="button"
              className="llamada-mando"
              aria-pressed={!llamada.cam}
              onClick={llamada.alternarCam}
              disabled={!llamada.tieneCam}
              aria-label={!llamada.tieneCam ? "Sin cámara" : llamada.cam ? "Apagar tu cámara" : "Encender tu cámara"}
            >
              <IconoCamara apagada={!llamada.cam} />
            </button>
            {llamada.porInvitar > 0 && (
              <button
                type="button"
                className="llamada-mando"
                onClick={() => {
                  llamada.invitar();
                  setLlamados((n) => n + 1);
                }}
                aria-label={llamados ? "Llamar otra vez a los que no han entrado" : "Llamar a los de la sesión que no han entrado"}
              >
                <IconoLlamar />
              </button>
            )}
            <button type="button" className="llamada-mando" aria-pressed={oculta} onClick={() => setOculta((o) => !o)} aria-label={oculta ? "Ver las ventanitas" : "Ocultar las ventanitas (se sigue oyendo)"}>
              <IconoVentanas oculta={oculta} />
            </button>
            <button type="button" className="llamada-mando colgar" onClick={llamada.salir} aria-label="Salir de la videollamada">
              <IconoColgar />
            </button>
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}

function VentanaVideo({ v, grande, onToque }: { v: Ventana; grande: boolean; onToque: () => void }) {
  const conVideo = !!v.stream && v.cam && v.stream.getVideoTracks().length > 0;
  const nombre = v.yo ? "Tú" : v.nombre;
  return (
    <button
      type="button"
      className={`llamada-ventana${v.yo ? " yo" : ""}${v.hablando ? " hablando" : ""}${grande ? " grande" : ""}`}
      onClick={onToque}
      aria-label={`${nombre}${v.mic ? "" : ", con el micro apagado"}. ${grande ? "Hacerla pequeña" : "Verla más grande"}`}
    >
      {/* (el vídeo también suena: si no hay imagen, se queda escondido pero sigue sonando) */}
      <video
        ref={(el) => {
          if (el && el.srcObject !== v.stream) el.srcObject = v.stream;
        }}
        className={conVideo ? undefined : "sin-imagen"}
        autoPlay
        playsInline
        muted={v.yo}
      />
      {!conVideo && (
        <span className="llamada-cara" style={{ background: colorDe(v.uid || v.aparato) }} aria-hidden="true">
          {iniciales(v.nombre || "?")}
        </span>
      )}
      <span className="llamada-nombre" aria-hidden="true">
        {!v.mic && <IconoMicro apagado pequeno />}
        {nombre}
      </span>
      {!v.yo && v.estado !== "bien" && (
        <span className="llamada-estado" aria-hidden="true">
          {v.estado === "fallo" ? "Sin conexión" : "Conectando…"}
        </span>
      )}
    </button>
  );
}

function IconoMicro({ apagado = false, pequeno = false }: { apagado?: boolean; pequeno?: boolean }) {
  return (
    <svg className={pequeno ? "llamada-icono-pequeno" : undefined} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
      {apagado && <path d="M4 4l16 16" />}
    </svg>
  );
}

function IconoCamara({ apagada = false }: { apagada?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="7" width="13" height="10" rx="2" />
      <path d="M16 10.5l5-3v9l-5-3" />
      {apagada && <path d="M3 4l18 16" />}
    </svg>
  );
}

function IconoLlamar() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M18.5 7v6M15.5 10h6" />
    </svg>
  );
}

function IconoVentanas({ oculta }: { oculta: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {oculta ? <path d="M6 9l6 6 6-6" /> : <path d="M6 15l6-6 6 6" />}
    </svg>
  );
}

function IconoColgar() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 14.5c4.7-4.2 12.3-4.2 17 0l-2.2 2.6-3.3-1.6V13c-2-.6-4-.6-6 0v2.5l-3.3 1.6z" />
    </svg>
  );
}
