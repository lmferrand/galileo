"use client";

// Las cámaras del proyecto en la Mesa: una columna de pantallitas sobre la madera del escritorio, a la
// derecha de la consola. Una por cada uno de la sesión: con su imagen si tiene la cámara puesta, si no
// su inicial con su color. Se entra solo en la llamada, sin cámara ni micro (lo pone Reproduccion);
// debajo, «Cámara» y «Micro» para encender lo tuyo. Tocar una pantalla la agranda.
// Los vídeos van callados: el sonido de la llamada lo pone AudiosLlamada.
// La llamada es del equipo: salen también los que están en otra de sus canciones («En «…»»).

import { useEffect, useState, type CSSProperties } from "react";
import { colorDe, iniciales } from "@/lib/proyectos/sala";
import type { Ventana } from "@/lib/proyectos/llamada";
import type { VistaSala } from "./SalaProyecto";
import { IconoCamara, IconoColgar, IconoMicro, IconoMusica, IconoVentanas } from "./Llamada";

const CLAVE_OCULTA = "galileo-pantallas-ocultas";
const ANCHO_MIN = 104;
const ANCHO_MAX = 176;

interface Sitio {
  /** En columna a la derecha de la consola, o en fila encima de ella (la tableta de pie) */
  fila: boolean;
  ancho: number;
  alto: number;
  /** Alto de cada pantalla para que quepan todas sin deslizar (0: el suyo, 4:3) */
  pantalla: number;
}

/**
 * Con mucha gente (5 o más) las pantallas no caben en la columna: se hacen más bajas (la imagen se
 * recorta arriba y abajo, la cara sigue en el centro) hasta un mínimo; con más aún, se desliza
 */
function altoPantallas(alto: number): number {
  const lista = document.querySelector<HTMLElement>(".estudio-mesa .pm-pantallas");
  const celdas = lista ? ([...lista.children] as HTMLElement[]) : [];
  if (!lista || !celdas.length) return 0;
  const cols = getComputedStyle(lista).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
  const ancho = celdas[0].getBoundingClientRect().width;
  const filas = Math.ceil(celdas.length / cols);
  const mandos = document.querySelector<HTMLElement>(".estudio-mesa .pm-mandos")?.getBoundingClientRect().height ?? 0;
  const libre = alto - mandos - 8 - 4 - (filas - 1) * 8;
  const cabe = Math.floor(libre / filas);
  return cabe >= ancho * 0.75 - 1 ? 0 : Math.max(38, cabe);
}

/**
 * Dónde caben: en el hueco entre la consola y el borde derecho; si no lo hay pero sobra sitio encima
 * de la grabadora (la tableta de pie), en fila ahí; si no, en columna encima de la consola
 */
function medir(): Sitio {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const arriba = 64;
  const pieza = document.querySelector(".estudio-mesa .cf-pieza")?.getBoundingClientRect();
  const hueco = pieza && pieza.width > 0 ? w - pieza.right : 0;
  const encima = pieza && pieza.width > 0 ? pieza.top - arriba - 8 : 0;
  if (hueco < ANCHO_MIN + 16 && encima >= 100) return { fila: true, ancho: Math.round(w - 20), alto: Math.round(Math.min(150, encima)), pantalla: 0 };
  const ancho = Math.round(Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, hueco - 16)));
  // (abajo a la derecha está la caja de las canciones: la columna acaba antes)
  const caja = document.querySelector(".estudio-mesa .estuche-mesa")?.getBoundingClientRect();
  const fin = caja && caja.height > 0 && caja.left < w - 20 ? caja.top - 10 : h - 12;
  const alto = Math.max(120, Math.round(fin - arriba));
  return { fila: false, ancho, alto, pantalla: altoPantallas(alto) };
}

export default function PantallasMesa({ sala }: { sala: VistaSala }) {
  const l = sala.llamada;
  const [grande, setGrande] = useState<string | null>(null);
  const [oculta, setOculta] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(CLAVE_OCULTA) === "1");
  const [sitio, setSitio] = useState<Sitio>({ fila: false, ancho: ANCHO_MIN, alto: 320, pantalla: 0 });
  const [nota, setNota] = useState<{ texto: string; n: number } | null>(null);

  // La consola cambia de sitio (al acercarse, al girar, con el zoom del móvil): se vuelve a medir
  useEffect(() => {
    const poner = () =>
      setSitio((s) => {
        const n = medir();
        return n.fila === s.fila && n.ancho === s.ancho && n.alto === s.alto && n.pantalla === s.pantalla ? s : n;
      });
    poner();
    const t = setInterval(poner, 700);
    window.addEventListener("resize", poner);
    return () => {
      clearInterval(t);
      window.removeEventListener("resize", poner);
    };
  }, []);

  // Escape cierra la pantalla grande (y nada más: la Mesa no se va)
  useEffect(() => {
    if (!grande) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setGrande(null);
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, [grande]);

  const ocultar = () => {
    const o = !oculta;
    setOculta(o);
    localStorage.setItem(CLAVE_OCULTA, o ? "1" : "0");
  };

  // Los del equipo que no se ven en una pantalla: fuera de la llamada (en el reproductor, o que han
  // colgado) o, si el que ha colgado eres tú, todos
  const enLlamada = new Set(l.ventanas.map((v) => v.uid));
  const eq = sala.equipo;
  const fuera = (eq?.gente ?? sala.gente).filter((p) => !p.yo && !enLlamada.has(p.uid) && (!l.dentro || !p.llamada));
  /** La canción del equipo en la que está otro, si no es esta */
  const otraCancion = (pid: string | null | undefined) =>
    eq && pid && pid !== eq.actual ? (eq.canciones.find((c) => c.id === pid)?.cancion.nombre ?? "otra canción") : null;
  const otraDe = (aparato: string) => otraCancion(eq?.aparatos.find((a) => a.aparato === aparato)?.cancion);
  const verGrande = l.ventanas.find((v) => v.aparato === grande) ?? null;
  const ajustadas = !sitio.fila && sitio.pantalla > 0;
  const estilo = { "--pm-ancho": `${sitio.ancho}px`, "--pm-alto": `${sitio.alto}px`, ...(ajustadas ? { "--pm-h": `${sitio.pantalla}px` } : {}) } as CSSProperties;

  return (
    <>
      <aside className={`pm${oculta ? " oculta" : ""}${sitio.fila ? " fila" : sitio.alto < 320 ? " baja" : ""}${ajustadas ? " ajustadas" : ""}`} style={estilo} aria-label="Cámaras del proyecto">
        {!oculta && (
          <ul className="pm-pantallas">
            {l.ventanas.map((v) => (
              <li key={v.aparato}>
                <Pantalla v={v} otra={v.yo ? null : otraDe(v.aparato)} onToque={() => setGrande(v.aparato)} />
              </li>
            ))}
            {fuera.map((p) => (
              <li key={p.uid}>
                <div className="pm-pantalla fuera" title={p.llamada ? `${p.nombre} está en la llamada: entra para verle` : `${p.nombre} está en el proyecto, pero no en la llamada`}>
                  <span className="pm-cara" style={{ background: colorDe(p.uid) }} aria-hidden="true">
                    {iniciales(p.nombre)}
                  </span>
                  <span className="pm-nombre">{p.nombre}</span>
                  <span className="pm-estado">{otraCancion(p.cancion) ? `En «${otraCancion(p.cancion)}»` : p.llamada ? "En la llamada" : "Fuera de la llamada"}</span>
                </div>
              </li>
            ))}
            {!l.dentro && (
              <li>
                <div className="pm-pantalla fuera" title="Tú, fuera de la llamada">
                  <span className="pm-cara" style={{ background: "#5a4634" }} aria-hidden="true">
                    Tú
                  </span>
                  <span className="pm-nombre">Tú</span>
                </div>
              </li>
            )}
          </ul>
        )}

        {l.dentro ? (
          <div className="pm-mandos">
            <button type="button" className={`pm-tecla${l.cam ? " encendida" : ""}`} aria-pressed={l.cam} onClick={l.alternarCam} disabled={l.pidiendoCam}>
              <IconoCamara apagada={!l.cam} />
              <span>{l.pidiendoCam ? "Abriendo…" : "Cámara"}</span>
            </button>
            <button type="button" className={`pm-tecla${l.mic ? " encendida" : ""}`} aria-pressed={l.mic} onClick={l.alternarMic} disabled={l.pidiendoMic}>
              <IconoMicro apagado={!l.mic} />
              <span>{l.pidiendoMic ? "Abriendo…" : "Micro"}</span>
            </button>
            <div className="pm-pequenos">
              <button
                type="button"
                className="pm-mando"
                aria-pressed={l.musica}
                disabled={l.cambiandoMicro}
                onClick={() => {
                  setNota({ texto: l.musica ? "Modo voz: con quitaecos." : "Modo música: tu instrumento se oye tal cual. Ponte auriculares, o se acopla.", n: Date.now() });
                  l.alternarMusica();
                }}
                aria-label={l.musica ? "Quitar el modo música (volver al modo voz)" : "Modo música: que se oiga bien tu instrumento (con auriculares)"}
                title="Modo música"
              >
                <IconoMusica />
              </button>
              <button
                type="button"
                className="pm-mando"
                aria-pressed={oculta}
                onClick={ocultar}
                aria-label={oculta ? "Ver las cámaras" : "Ocultar las cámaras (se sigue oyendo)"}
                title={oculta ? "Ver las cámaras" : "Ocultar las cámaras"}
              >
                <IconoVentanas oculta={oculta} />
              </button>
              <button type="button" className="pm-mando colgar" onClick={l.salir} aria-label="Salir de la llamada" title="Salir de la llamada">
                <IconoColgar />
              </button>
            </div>
          </div>
        ) : (
          <div className="pm-mandos">
            <button type="button" className="pm-tecla entrar" onClick={l.entrarCallado} disabled={l.entrando}>
              <IconoCamara />
              <span>{l.entrando ? "Entrando…" : "Entrar en la llamada"}</span>
            </button>
            {oculta && (
              <div className="pm-pequenos">
                <button type="button" className="pm-mando" aria-pressed onClick={ocultar} aria-label="Ver las cámaras" title="Ver las cámaras">
                  <IconoVentanas oculta />
                </button>
              </div>
            )}
          </div>
        )}

        {(l.avisoCam || l.error) && (
          <div className="pm-aviso" role="alert">
            <p>{l.avisoCam ?? l.error}</p>
            {l.avisoCam && (
              <button type="button" className="boton-texto" onClick={l.cerrarAvisoCam}>
                Vale
              </button>
            )}
          </div>
        )}
        {nota && (
          <p className="pm-nota" role="status" key={nota.n} onAnimationEnd={() => setNota(null)}>
            {nota.texto}
          </p>
        )}
      </aside>

      {verGrande && (
        <div className="pm-grande" role="dialog" aria-label={`${verGrande.yo ? "Tu cámara" : verGrande.nombre}, en grande`} onClick={() => setGrande(null)}>
          <Pantalla v={verGrande} otra={verGrande.yo ? null : otraDe(verGrande.aparato)} grande onToque={() => setGrande(null)} />
          <p className="pm-grande-pie">Toca para volver</p>
        </div>
      )}
    </>
  );
}

function Pantalla({ v, otra = null, grande = false, onToque }: { v: Ventana; otra?: string | null; grande?: boolean; onToque: () => void }) {
  const conVideo = !!v.stream && v.cam && v.stream.getVideoTracks().length > 0;
  const nombre = v.yo ? "Tú" : v.nombre;
  return (
    <button
      type="button"
      className={`pm-pantalla${v.yo ? " yo" : ""}${v.hablando ? " hablando" : ""}${v.grabando ? " grabando" : ""}${grande ? " grande" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        onToque();
      }}
      aria-label={`${nombre}${otra ? `, en «${otra}»` : ""}${v.cam ? "" : ", sin cámara"}${v.mic ? "" : ", sin micro"}${v.grabando ? ", grabando" : ""}. ${grande ? "Volver" : "Ver en grande"}`}
    >
      {/* (callado: el sonido lo pone AudiosLlamada; otra vez al llegar la cámara) */}
      {conVideo && (
        <video
          key={v.stream?.getVideoTracks().length ?? 0}
          ref={(el) => {
            if (el && el.srcObject !== v.stream) el.srcObject = v.stream;
          }}
          autoPlay
          playsInline
          muted
        />
      )}
      {!conVideo && (
        <span className="pm-cara" style={{ background: colorDe(v.uid || v.aparato) }} aria-hidden="true">
          {v.yo ? "Tú" : iniciales(v.nombre || "?")}
        </span>
      )}
      <span className="pm-nombre" aria-hidden="true">
        {!v.mic && <IconoMicro apagado pequeno />}
        {v.musica && v.mic && <IconoMusica pequeno />}
        {nombre}
      </span>
      {v.grabando && (
        <span className="pm-rec" aria-hidden="true">
          REC
        </span>
      )}
      {!v.yo && v.estado !== "bien" ? (
        <span className="pm-estado" aria-hidden="true">
          {v.estado === "fallo" ? "Sin conexión" : "Conectando…"}
        </span>
      ) : (
        otra && (
          <span className="pm-estado pm-otra" aria-hidden="true">
            En «{otra}»
          </span>
        )
      )}
    </button>
  );
}
