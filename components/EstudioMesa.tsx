"use client";

// Al pulsar «Mesa»: la sala de control del estudio (foto) mirando a los músicos por el cristal.
// Tocas la mesa de mezclas, la vista se acerca a ella y aparece la consola de verdad
// (ConsolaMesa). «Salir del estudio» vuelve a alejarse; la ✕ cierra (la Mesa sigue sonando si está
// encendida). Igual que al elegir instrumento: la foto y la zona para tocar van en UNA capa que se
// acerca entera con una transformación CSS (fluida en el iPhone). Medidas en píxeles de la foto.
// Las canciones se eligen en la placa de metal de la grabadora (PlacaCanciones), por carpetas: elegir
// otra la pone en la Mesa sin salir de ella. Las carpetas se organizan ahí mismo (CarpetasMesa).

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useHorizontal } from "@/lib/horizontal";
import ConsolaMesa, { type PistasMesa } from "./ConsolaMesa";
import { usePantallaTumbada } from "@/lib/mesa/tumbada";
import { usePasoAtras } from "@/lib/atras";
import Navegacion from "./Navegacion";
import SalaProyecto, { type VistaSala } from "./SalaProyecto";
import PantallasMesa from "./PantallasMesa";
import PanelProyecto from "./PanelProyecto";
import CancionesEquipo from "./CancionesEquipo";
import Hoja from "./Hoja";
import LetraKaraoke from "./LetraKaraoke";
import { conMomentos } from "@/lib/pistas/letra";
import { colorDe, iniciales } from "@/lib/proyectos/sala";
import type { Cancion } from "@/lib/pistas/tipos";

/** Para el selector de canciones de la grabadora */
export interface SelectorMesa {
  canciones: Cancion[];
  actual: string;
  onElegir: (c: Cancion) => void;
  /** Han cambiado las carpetas: hay que volver a leer las canciones */
  onCambiadas: () => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Foto {
  src: string;
  ancho: number;
  alto: number;
  /** La mesa de mezclas con la grabadora, con su madera */
  mesa: Rect;
}

// Dos fotos: la apaisada (PC, iPad tumbado, móvil tumbado) y la vertical (móviles de pie)
const HORIZONTAL: Foto = { src: "/mesa/estudio4-h.webp", ancho: 1536, alto: 1024, mesa: { x: 355, y: 404, w: 877, h: 596 } };
const VERTICAL: Foto = { src: "/mesa/estudio4-v.webp", ancho: 1024, alto: 1536, mesa: { x: 190, y: 714, w: 676, h: 514 } };

type Fase = "estudio" | "entrando" | "consola" | "volviendo";
const ACERCARSE_MS = 820;
const IRSE_MS = 220;

const sinMovimiento = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Cuántas Mesas hay en pantalla (al cambiar de canción, un instante, la que se va y la que llega) */
let enPantalla = 0;

export default function EstudioMesa({
  onCerrar,
  pistas,
  enConsola = false,
  selector,
  pagina = false,
  enMarco,
  alVerTumbada,
}: {
  /** La ✕ (y Escape en el estudio). En la pestaña «Mesa», sin canción, no hay. */
  onCerrar?: () => void;
  /** Es la pestaña «Mesa»: en el estudio, arriba va la cabecera con las pestañas */
  pagina?: boolean;
  /** Desde Pistas: las 6 pistas de la canción */
  pistas?: PistasMesa;
  /** Abrir ya en la consola (al cambiar de canción desde el selector) */
  enConsola?: boolean;
  selector?: SelectorMesa;
  /**
   * La Mesa tumbada a mano (PaginaMesa: va dentro de un marco girado, para el móvil que no gira la
   * pantalla): se abre ya en la consola y «Salir del estudio» sale del marco.
   */
  enMarco?: { alSalir: () => void };
  /** En el aviso «Gira el móvil»: abrir la Mesa tumbada a mano */
  alVerTumbada?: () => void;
}) {
  // Hasta saber si la pantalla es apaisada no se pinta ninguna foto (así no se descarga la que no toca)
  const horizontal = useHorizontal();
  const FOTO = horizontal ? HORIZONTAL : VERTICAL;
  const caja = useRef<HTMLDivElement>(null);
  const [tam, setTam] = useState<{ w: number; h: number } | null>(null);
  const [fase, setFase] = useState<Fase>(enConsola || enMarco ? "consola" : "estudio");
  // En el móvil, MESA va tumbada desde que se entra (ya en la foto del estudio): se le pide al
  // aparato; en un ordenador o una tableta no se toca nada (lib/mesa/tumbada)
  const tumbada = usePantallaTumbada(!enMarco);
  // La hoja del proyecto (quién está, propuestas y partituras), desde la pastilla de «en directo»
  const [verProyecto, setVerProyecto] = useState(false);
  // La letra que avanza con la canción (si tiene líneas marcadas): se ve salvo que la escondas (lo recuerda el aparato)
  const hayLetra = !!pistas?.letra && conMomentos(pistas.letra);
  const [verLetra, setVerLetra] = useState(leerVerLetra);
  const cambiarVerLetra = (v: boolean) => {
    setVerLetra(v);
    try {
      localStorage.setItem(CLAVE_LETRA, v ? "1" : "0");
    } catch {
      /* sin almacenamiento: vale para esta vez */
    }
  };
  const cerrarProyecto = useCallback(() => setVerProyecto(false), []);
  const sala = pistas?.sala;

  // Se mide antes de pintar: si no, el primer fotograma sale vacío (negro) y parece que parpadea
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    el.focus();
    const medir = () => setTam({ w: el.clientWidth, h: el.clientHeight });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Con la Mesa en pantalla, la página de detrás se queda quieta (html.con-mesa, en mesa.css): tirar
  // hacia abajo con el dedo no recarga la app. La clase se pone aquí y no con «html:has(…)»: las
  // pestañas ocultas siguen en la página (ver lib/pestana).
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    enPantalla++;
    raiz.classList.add("con-mesa");
    return () => {
      if (--enPantalla <= 0) {
        enPantalla = 0;
        raiz.classList.remove("con-mesa");
      }
    };
  }, []);

  // Escape: en la consola vuelve al estudio (paso a paso, como tocar fuera); en el estudio cierra la Mesa
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // (con la hoja del proyecto abierta, Escape solo la cierra a ella)
      if (e.key !== "Escape" || verProyecto) return;
      if (fase === "consola") {
        if (enMarco) enMarco.alSalir();
        else setFase("volviendo");
      } else if (fase === "estudio") onCerrar?.();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [onCerrar, fase, enMarco, verProyecto]);

  // El «atrás» del aparato (lib/atras): de la consola al estudio y, si la Mesa se abrió desde Pistas,
  // cerrarla. (En el marco, «atrás» ya cierra el marco entero: lo pone PaginaMesa.)
  usePasoAtras(!pagina, 1, () => onCerrar?.());
  usePasoAtras(!enMarco && (fase === "entrando" || fase === "consola"), 2, () => setFase("volviendo"));

  // Acercarse y, al llegar, la consola; volver: la consola se va y la vista se aleja
  useEffect(() => {
    if (fase !== "entrando" && fase !== "volviendo") return;
    const t = setTimeout(() => setFase(fase === "entrando" ? "consola" : "estudio"), sinMovimiento() ? 0 : fase === "entrando" ? ACERCARSE_MS : IRSE_MS);
    return () => clearTimeout(t);
  }, [fase]);

  const entrar = () => fase === "estudio" && setFase("entrando");
  const cerca = fase === "entrando" || fase === "consola";

  // La apaisada, lo más grande posible sin cortarla de alto (y al menos con la mesa de lado a lado).
  // La vertical llena la pantalla, siempre que la mesa quepa a lo ancho. Centradas en la mesa.
  let marco = { left: 0, top: 0, width: 0, height: 0 };
  let transformacion = "none";
  let borde = "";
  if (tam && horizontal !== null) {
    const m = FOTO.mesa;
    const e = horizontal ? Math.min(tam.h / FOTO.alto, Math.max(tam.w / FOTO.ancho, tam.w / (m.w * 1.08))) : Math.min(Math.max(tam.h / FOTO.alto, tam.w / FOTO.ancho), tam.w / (m.w * 1.04));
    const W = FOTO.ancho * e;
    const H = FOTO.alto * e;
    const left = W <= tam.w ? (tam.w - W) / 2 : Math.min(0, Math.max(tam.w - W, tam.w / 2 - (m.x + m.w / 2) * e));
    marco = { left, top: (tam.h - H) / 2, width: W, height: H };
    borde = W < tam.w - 1 ? "borde-h" : H < tam.h - 1 ? "borde-v" : "";
    if (cerca) {
      // La mesa llenando la pantalla, sin que asome el borde de la foto. En el móvil la mesa ya
      // ocupa el ancho: se acerca igualmente (×1,8) para que se note que entras.
      const z = Math.max(1.8, Math.min(tam.w / (m.w * e), tam.h / (m.h * e)) * 0.96);
      const px = marco.left + (m.x + m.w / 2) * e;
      const py = marco.top + (m.y + m.h / 2) * e;
      const encaja = (t: number, desde: number, largo: number, pantalla: number) =>
        largo * z <= pantalla ? pantalla / 2 - z * (desde + largo / 2) : Math.min(-z * desde, Math.max(pantalla - z * (desde + largo), t));
      // Lo fundido del borde (4 % a los lados o 6 % arriba y abajo) tampoco debe asomar
      const fh = borde === "borde-h" ? 0.04 * W : 0;
      const fv = borde === "borde-v" ? 0.06 * H : 0;
      const tx = encaja(tam.w / 2 - z * px, marco.left + fh, W - 2 * fh, tam.w);
      const ty = encaja(tam.h / 2 - z * py, marco.top + fv, H - 2 * fv, tam.h);
      transformacion = `translate3d(${tx}px, ${ty}px, 0) scale(${z})`;
    }
  }

  return (
    <div
      ref={caja}
      className={`estudio-mesa fase-${fase}${horizontal === false ? " foto-vertical" : ""}${pagina ? " es-pagina" : ""}`}
      role={pagina ? undefined : "dialog"}
      aria-modal={pagina ? undefined : true}
      aria-label="Mesa"
      tabIndex={-1}
    >
      {tam && horizontal !== null && (
        <div className="estudio-escena" style={{ transform: transformacion }}>
          <div className="estudio-marco" style={marco}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={`estudio-img ${borde}`} src={FOTO.src} alt="" draggable={false} />
            <svg viewBox={`0 0 ${FOTO.ancho} ${FOTO.alto}`} className="estudio-toques">
              <defs>
                <radialGradient id="estudio-halo">
                  <stop offset="0%" stopColor="#ffe2ad" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#ffe2ad" stopOpacity="0" />
                </radialGradient>
              </defs>
              <ellipse className="estudio-halo" cx={FOTO.mesa.x + FOTO.mesa.w / 2} cy={FOTO.mesa.y + FOTO.mesa.h / 2} rx={FOTO.mesa.w * 0.62} ry={FOTO.mesa.h * 0.66} fill="url(#estudio-halo)" />
              <rect
                className="estudio-toque"
                x={FOTO.mesa.x}
                y={FOTO.mesa.y}
                width={FOTO.mesa.w}
                height={FOTO.mesa.h}
                rx={14}
                role="button"
                tabIndex={fase === "estudio" ? 0 : -1}
                aria-label="Entrar en la mesa de mezclas"
                onClick={entrar}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    entrar();
                  }
                }}
              />
            </svg>
          </div>
        </div>
      )}

      <p className="estudio-pista" aria-hidden={fase !== "estudio"}>
        Toca la mesa de mezclas
      </p>

      {fase === "consola" || fase === "volviendo" ? (
        // La barra va dentro de la consola: así la hoja de efectos la tapa
        <div className="estudio-consola">
          {/* Dentro de la consola no hay ✕: se sale hacia atrás (canal → mesa → las dos) y «Salir del estudio» */}
          <Arriba
            onEstudio={() => (enMarco ? enMarco.alSalir() : setFase("volviendo"))}
            sala={sala}
            onAbrirSala={() => setVerProyecto(true)}
            letra={hayLetra ? { ver: verLetra, onCambiar: cambiarVerLetra } : undefined}
          />
          {hayLetra && verLetra && pistas && <LetraKaraoke letra={pistas.letra!} posicion={pistas.transporte.posicion} className="en-mesa" />}
          <ConsolaMesa
            tumbada={tumbada}
            alVerTumbada={alVerTumbada}
            pistas={pistas}
            canciones={selector ? { lista: selector.canciones, actual: selector.actual, onElegir: selector.onElegir, onCambiadas: selector.onCambiadas } : undefined}
          />
        </div>
      ) : pagina ? (
        // La pestaña «Mesa»: la cabecera de la app, y la ✕ si hay canción (la quita)
        <header className="cabecera estudio-cabecera">
          <Navegacion actual="mesa" />
          {onCerrar && (
            <button type="button" className="estudio-boton estudio-cerrar" onClick={onCerrar} aria-label="Quitar la canción de la Mesa">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </header>
      ) : (
        <Arriba onCerrar={onCerrar} sala={sala} onAbrirSala={() => setVerProyecto(true)} />
      )}

      {/* Las cámaras del proyecto, a la derecha (en el estudio y en la consola) */}
      {sala && <PantallasMesa sala={sala} />}

      {sala && (
        <Hoja abierta={verProyecto} titulo={sala.equipo ? "El equipo" : "El proyecto"} onCerrar={cerrarProyecto}>
          {sala.equipo && sala.equipo.canciones.length > 1 && <CancionesEquipo equipo={sala.equipo} onAbierta={cerrarProyecto} />}
          {sala.equipo && <p className="ce-titulo">En esta canción</p>}
          <ul className="pp-gente" aria-label="En la sesión ahora">
            {sala.gente.map((p) => (
              <li key={p.uid}>
                <span className="sala-cara" style={{ background: colorDe(p.uid) }} aria-hidden="true">
                  {iniciales(p.nombre)}
                </span>
                {p.yo ? `${p.nombre} (tú)` : p.nombre}
              </li>
            ))}
          </ul>
          <PanelProyecto proyecto={sala.proyecto} />
        </Hoja>
      )}
    </div>
  );
}

const CLAVE_LETRA = "galileo:mesa:letra";
function leerVerLetra(): boolean {
  try {
    return localStorage.getItem(CLAVE_LETRA) !== "0";
  } catch {
    return true;
  }
}

function Arriba({
  onCerrar,
  onEstudio,
  sala,
  onAbrirSala,
  letra,
}: {
  onCerrar?: () => void;
  onEstudio?: () => void;
  sala?: VistaSala;
  onAbrirSala?: () => void;
  /** La canción tiene letra marcada: enseñarla o no */
  letra?: { ver: boolean; onCambiar: (v: boolean) => void };
}) {
  return (
    <div className="estudio-arriba">
      {onEstudio && (
        <button type="button" className="estudio-boton" onClick={onEstudio}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Salir del estudio
        </button>
      )}
      {letra && (
        <button type="button" className={`estudio-boton estudio-letra${letra.ver ? " on" : ""}`} onClick={() => letra.onCambiar(!letra.ver)} aria-pressed={letra.ver} title={letra.ver ? "Esconder la letra" : "Ver la letra mientras suena"}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 6h16M4 11h12M4 16h9" />
          </svg>
          Letra
        </button>
      )}
      {/* Las canciones del equipo (cambiar de canción sin salir del estudio) y la sesión en directo:
          a la derecha (a la izquierda queda «Salir del estudio») */}
      {sala?.equipo && sala.equipo.canciones.length > 1 && onAbrirSala && (
        <button type="button" className="estudio-boton estudio-canciones" onClick={onAbrirSala}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 18V6l10-2v12" />
            <circle cx="6.5" cy="18" r="2.5" />
            <circle cx="16.5" cy="16" r="2.5" />
          </svg>
          Canciones
        </button>
      )}
      {sala && <SalaProyecto sala={sala} compacta onAbrir={onAbrirSala} />}
      {onCerrar && (
        <button type="button" className="estudio-boton estudio-cerrar" onClick={onCerrar} aria-label="Cerrar la Mesa">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </div>
  );
}
