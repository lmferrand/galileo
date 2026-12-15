"use client";

// La vista de pistas, como en un estudio: cada pista de la canción en una fila con su onda, tus tomas
// como bloques en su sitio y la línea que avanza con la canción. Las tomas se mueven arrastrándolas
// (si una entra tarde o pronto). Las de una misma parte van en una fila: se ve la buena (★) y, al
// abrir el grupo, las apartadas, para elegir otra. Tocar la regla o una pista lleva la canción ahí.

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent as EventoRaton, type PointerEvent as EventoPuntero, type ReactNode } from "react";
import { formatoTiempo, FRECUENCIA, grupoDeToma, type TomaCancion } from "@/lib/pistas/tipos";
import type { Marca } from "@/lib/pistas/ajustesCancion";
import type { Posicion } from "@/lib/pistas/posicion";
import { usePasoAtras } from "@/lib/atras";

export interface FilaPista {
  id: string;
  nombre: string;
  onda: Float32Array | null;
  apagada: boolean;
  onSilencio: () => void;
}

interface Props {
  nombre: string;
  duracion: number;
  posicion: Posicion;
  tocando: boolean;
  onAlternar: () => void;
  onIr: (s: number) => void;
  /** Las pistas de la canción que tienen algo */
  pistas: FilaPista[];
  /** Tus tomas: las que suenan y las apartadas en su grupo */
  tomas: TomaCancion[];
  partes: Marca[];
  /** La onda de una toma (se lee al abrir la vista) */
  ondaToma: (t: TomaCancion) => Promise<Float32Array | null>;
  /** Llevar una toma a otro sitio (fotograma de la canción) */
  onSitio: (id: string, desde: number) => void;
  onSilencioToma: (id: string) => void;
  /** Una apartada pasa a ser la buena de su grupo; el motivo si no se puede */
  onElegir: (id: string) => Promise<string | null>;
  onCerrar: () => void;
}

/** Cuánto se acerca: veces la canción entera en la pantalla */
const ZOOMS = [1, 2, 4, 8, 16, 32];
/** Lo que hay que mover el dedo para que sea arrastrar y no tocar */
const UMBRAL = 6;

/** El dibujo de una onda (de arriba abajo, simétrica): se estira con el zoom */
function caminoDe(onda: Float32Array): string {
  const n = onda.length;
  if (!n) return "";
  const arriba: string[] = [];
  const abajo: string[] = [];
  for (let k = 0; k < n; k++) {
    const v = Math.max(0.015, onda[k]);
    arriba.push(`L${k} ${(1 - v).toFixed(3)}L${k + 1} ${(1 - v).toFixed(3)}`);
    abajo.push(`L${k + 1} ${(1 + v).toFixed(3)}L${k} ${(1 + v).toFixed(3)}`);
  }
  return `M0 1${arriba.join("")}${abajo.reverse().join("")}Z`;
}

function Onda({ onda }: { onda: Float32Array }) {
  return (
    <svg className="vp-onda" viewBox={`0 0 ${Math.max(1, onda.length)} 2`} preserveAspectRatio="none" aria-hidden="true">
      <path d={caminoDe(onda)} />
    </svg>
  );
}

/** Cada cuántos segundos una marca en la regla, para que no se pisen */
function pasoDeRegla(pxs: number) {
  for (const p of [1, 2, 5, 10, 15, 30, 60]) if (p * pxs >= 56) return p;
  return 120;
}

/** «1:05,3»: con décimas, para ver lo que se mueve una toma */
function tiempoFino(s: number) {
  const d = Math.floor(Math.max(0, s) * 10) / 10;
  return `${Math.floor(d / 60)}:${String(Math.floor(d % 60)).padStart(2, "0")},${Math.round((d % 1) * 10) % 10}`;
}

/** «+120 ms», «−1,3 s» */
function textoMovida(ms: number) {
  const signo = ms > 0 ? "+" : "−";
  const a = Math.abs(ms);
  return a < 1000 ? `${signo}${a} ms` : `${signo}${(a / 1000).toLocaleString("es", { maximumFractionDigits: 1 })} s`;
}

export default function VistaPistas({ nombre, duracion, posicion, tocando, onAlternar, onIr, pistas, tomas, partes, ondaToma, onSitio, onSilencioToma, onElegir, onCerrar }: Props) {
  usePasoAtras(true, 2, onCerrar);
  const carriles = useRef<HTMLDivElement>(null);
  const linea = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  const [zoom, setZoom] = useState(0);
  const pxs = ancho > 0 ? (ancho / Math.max(1, duracion)) * ZOOMS[zoom] : 0;
  const lienzo = Math.ceil(duracion * pxs);

  // Lo que se ve de las pistas (para que la canción entera quepa con el zoom más lejano)
  useEffect(() => {
    const el = carriles.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAncho(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // La línea que avanza: fuera de React (la posición cambia muchas veces por segundo). Sonando, la
  // vista la sigue si se sale por la derecha (salvo mientras arrastras una toma).
  const arrastre = useRef<{ id: string; x0: number; desde0: number; movido: boolean } | null>(null);
  useEffect(() => {
    const pintar = () => {
      const x = posicion.leer() * pxs;
      if (linea.current) linea.current.style.transform = `translateX(${x}px)`;
      const el = carriles.current;
      if (tocando && el && !arrastre.current && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 16)) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.15);
    };
    pintar();
    return posicion.suscribir(pintar);
  }, [posicion, pxs, tocando]);

  // Al acercar o alejar, la línea se queda a la vista
  const zoomVisto = useRef(zoom);
  useLayoutEffect(() => {
    if (zoomVisto.current === zoom) return;
    zoomVisto.current = zoom;
    const el = carriles.current;
    if (el) el.scrollLeft = Math.max(0, posicion.leer() * pxs - el.clientWidth / 2);
  }, [zoom, pxs, posicion]);

  // Las ondas de las tomas: se leen una vez cada una
  const [ondas, setOndas] = useState<Record<string, Float32Array>>({});
  const pedidas = useRef(new Set<string>());
  useEffect(() => {
    for (const t of tomas) {
      if (pedidas.current.has(t.id)) continue;
      pedidas.current.add(t.id);
      void ondaToma(t).then((o) => {
        if (o) setOndas((ya) => ({ ...ya, [t.id]: o }));
      });
    }
  }, [tomas, ondaToma]);

  // Las tomas por grupos (las de una misma parte), por dónde empiezan
  const grupos: TomaCancion[][] = [];
  {
    const porGrupo = new Map<string, TomaCancion[]>();
    for (const t of tomas) {
      const ya = porGrupo.get(grupoDeToma(t));
      if (ya) ya.push(t);
      else {
        const nuevo = [t];
        porGrupo.set(grupoDeToma(t), nuevo);
        grupos.push(nuevo);
      }
    }
    for (const g of grupos) g.sort((a, b) => a.creada - b.creada);
    grupos.sort((a, b) => Math.min(...a.map((t) => t.desde)) - Math.min(...b.map((t) => t.desde)));
  }
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set());
  const abrirGrupo = (g: string) =>
    setAbiertos((ya) => {
      const otro = new Set(ya);
      if (otro.has(g)) otro.delete(g);
      else otro.add(g);
      return otro;
    });

  const [elegida, setElegida] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [movida, setMovida] = useState<{ id: string; dx: number } | null>(null);
  const tomaSel = tomas.find((t) => t.id === elegida) ?? null;

  // ---- Arrastrar una toma: a la izquierda entra antes; a la derecha, después ----
  const empezar = (e: EventoPuntero<HTMLDivElement>, t: TomaCancion) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    arrastre.current = { id: t.id, x0: e.clientX, desde0: t.desde, movido: false };
  };
  const mover = (e: EventoPuntero<HTMLDivElement>) => {
    const a = arrastre.current;
    if (!a) return;
    const dx = e.clientX - a.x0;
    if (!a.movido && Math.abs(dx) < UMBRAL) return;
    if (!a.movido) {
      a.movido = true;
      setElegida(a.id);
      setAviso(null);
    }
    setMovida({ id: a.id, dx });
  };
  const soltar = (e: EventoPuntero<HTMLDivElement>) => {
    const a = arrastre.current;
    arrastre.current = null;
    setMovida(null);
    if (!a) return;
    if (!a.movido) {
      setElegida(a.id);
      setAviso(null);
      return;
    }
    const dx = e.clientX - a.x0;
    if (pxs > 0) onSitio(a.id, Math.max(0, Math.round(a.desde0 + (dx / pxs) * FRECUENCIA)));
    setElegida(a.id);
  };
  const cancelar = () => {
    arrastre.current = null;
    setMovida(null);
  };
  /** Dónde empieza una toma ahora (mientras se arrastra, donde va el dedo) */
  const desdeDe = (t: TomaCancion) => (movida?.id === t.id && pxs > 0 ? Math.max(0, t.desde + (movida.dx / pxs) * FRECUENCIA) : t.desde);

  // Tocar la regla o una pista (no una toma): la canción va ahí
  const irAlToque = (e: EventoRaton<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest(".vp-bloque") || pxs <= 0) return;
    const caja = e.currentTarget.getBoundingClientRect();
    onIr(Math.max(0, Math.min(duracion, (e.clientX - caja.left) / pxs)));
  };

  const elegirBuena = async (id: string) => {
    setAviso(null);
    const motivo = await onElegir(id);
    if (motivo) setAviso(motivo);
  };

  const paso = pxs > 0 ? pasoDeRegla(pxs) : 0;
  const marcas: number[] = [];
  if (paso) for (let s = 0; s <= duracion; s += paso) marcas.push(s);

  const bloque = (t: TomaCancion) => {
    const ancho = (t.frames / FRECUENCIA) * pxs;
    return (
      <div
        key={t.id}
        className={`vp-bloque${t.aparte ? " aparte" : ""}${t.silencio ? " callada" : ""}${elegida === t.id ? " elegida" : ""}${movida?.id === t.id ? " moviendo" : ""}`}
        style={{ left: (desdeDe(t) / FRECUENCIA) * pxs, width: Math.max(4, ancho) }}
        onPointerDown={(e) => empezar(e, t)}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={cancelar}
        role="button"
        tabIndex={0}
        aria-label={`${t.nombre}, desde ${formatoTiempo(t.desde / FRECUENCIA)}: arrástrala para moverla`}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") setElegida(t.id);
          else if (e.key === "ArrowLeft" || e.key === "ArrowRight") onSitio(t.id, Math.max(0, t.desde + (e.key === "ArrowLeft" ? -1 : 1) * Math.round(FRECUENCIA / 100)));
        }}
      >
        {ondas[t.id] && <Onda onda={ondas[t.id]} />}
        <span className="vp-bloque-nombre">{t.nombre}</span>
      </div>
    );
  };

  // Las filas: las pistas, y las tomas por grupos (abierto: también las apartadas)
  const filasTomas: { clave: string; nombre: ReactNode; tomas: TomaCancion[]; aparte?: boolean }[] = [];
  for (const g of grupos) {
    const clave = grupoDeToma(g[0]);
    const buena = g.find((t) => !t.aparte) ?? g[g.length - 1];
    const abierto = abiertos.has(clave);
    filasTomas.push({
      clave: `g:${clave}`,
      tomas: [buena],
      nombre:
        g.length > 1 ? (
          <button type="button" className="vp-nombre vp-grupo" aria-expanded={abierto} onClick={() => abrirGrupo(clave)}>
            <span>{buena.aparte ? buena.nombre : `★ ${buena.nombre}`}</span>
            <small>
              {g.length} tomas {abierto ? "▴" : "▾"}
            </small>
          </button>
        ) : (
          <button type="button" className={`vp-nombre${buena.silencio ? " apagada" : ""}`} onClick={() => setElegida(buena.id)}>
            <span>{buena.nombre}</span>
          </button>
        ),
    });
    if (abierto)
      for (const t of g)
        if (t !== buena)
          filasTomas.push({
            clave: `t:${t.id}`,
            tomas: [t],
            aparte: true,
            nombre: (
              <button type="button" className="vp-nombre vp-apartada" onClick={() => setElegida(t.id)}>
                <span>{t.nombre}</span>
                <small>aparte</small>
              </button>
            ),
          });
  }

  const desdeSel = tomaSel ? desdeDe(tomaSel) : 0;
  const original = tomaSel ? tomaSel.desde - Math.round(((tomaSel.movida ?? 0) / 1000) * FRECUENCIA) : 0;

  return (
    <div className="vp" role="dialog" aria-modal="true" aria-label={`Vista de pistas de ${nombre}`}>
      <header className="vp-cabecera">
        <button type="button" className="boton-texto" onClick={onCerrar}>
          Listo
        </button>
        <h2>{nombre}</h2>
        <div className="vp-mandos">
          <button type="button" className="boton-redondo" onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label="Alejar">
            −
          </button>
          <button type="button" className="boton-redondo" onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label="Acercar">
            +
          </button>
          <button type="button" className="boton-principal vp-tocar" onClick={onAlternar} aria-label={tocando ? "Pausa" : "Tocar"}>
            {tocando ? "❚❚" : "▶"}
          </button>
        </div>
      </header>

      <div className="vp-cuerpo">
        <div className="vp-nombres">
          <div className="vp-regla-hueco" />
          {pistas.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`vp-nombre${p.apagada ? " apagada" : ""}`}
              onClick={p.onSilencio}
              aria-pressed={p.apagada}
              aria-label={p.apagada ? `Volver a oír ${p.nombre}` : `Quitar ${p.nombre}`}
            >
              <span>{p.nombre}</span>
            </button>
          ))}
          {filasTomas.length > 0 && <div className="vp-separador">Tus tomas</div>}
          {filasTomas.map((f) => (
            <div key={f.clave} className="vp-nombre-hueco">
              {f.nombre}
            </div>
          ))}
        </div>

        <div className="vp-carriles" ref={carriles}>
          <div className="vp-lienzo" style={{ width: lienzo }} onClick={irAlToque}>
            <div className="vp-regla">
              {marcas.map((s) => (
                <span key={s} style={{ left: s * pxs }}>
                  {formatoTiempo(s)}
                </span>
              ))}
              {partes.map((m) => (
                <span key={`p${m.segundo}`} className="vp-parte" style={{ left: m.segundo * pxs }}>
                  {m.nombre}
                </span>
              ))}
            </div>
            {pistas.map((p) => (
              <div key={p.id} className={`vp-carril${p.apagada ? " apagada" : ""}`}>
                {p.onda && <Onda onda={p.onda} />}
              </div>
            ))}
            {filasTomas.length > 0 && <div className="vp-separador" />}
            {filasTomas.map((f) => (
              <div key={f.clave} className={`vp-carril vp-carril-tomas${f.aparte ? " aparte" : ""}`}>
                {f.tomas.map(bloque)}
              </div>
            ))}
            <div className="vp-linea" ref={linea} aria-hidden="true" />
          </div>
        </div>
      </div>

      <footer className="vp-pie" aria-live="polite">
        {tomaSel ? (
          <>
            <p>
              <b>{tomaSel.nombre}</b> · desde {tiempoFino(desdeSel / FRECUENCIA)}
              {movida?.id === tomaSel.id ? ` (${textoMovida(Math.round(((desdeSel - original) / FRECUENCIA) * 1000))})` : tomaSel.movida ? ` · movida ${textoMovida(tomaSel.movida)}` : ""}
              {tomaSel.aparte ? " · aparte, no suena" : ""}
            </p>
            <div className="vp-pie-botones">
              {tomaSel.aparte ? (
                <button type="button" className="boton-principal" onClick={() => void elegirBuena(tomaSel.id)}>
                  ★ Que sea la buena
                </button>
              ) : (
                <>
                  <button type="button" className="boton-secundario" aria-pressed={tomaSel.silencio} onClick={() => onSilencioToma(tomaSel.id)}>
                    {tomaSel.silencio ? "Callada" : "Suena"}
                  </button>
                  <button
                    type="button"
                    className="boton-secundario"
                    onClick={() => {
                      onIr(Math.max(0, tomaSel.desde / FRECUENCIA - 1));
                      if (!tocando) onAlternar();
                    }}
                  >
                    Escuchar
                  </button>
                </>
              )}
              {!!tomaSel.movida && (
                <button type="button" className="boton-texto" onClick={() => onSitio(tomaSel.id, original)}>
                  Como estaba
                </button>
              )}
            </div>
            {aviso && <p className="vp-aviso">{aviso}</p>}
          </>
        ) : (
          <p className="vp-ayuda">
            {tomas.length
              ? "Arrastra una toma para que entre antes o después. Toca una para verla; toca la regla o una pista para ir ahí."
              : "Graba en la Mesa con REC: tus tomas salen aquí, cada una en su sitio. Toca la regla o una pista para ir ahí."}
          </p>
        )}
      </footer>
    </div>
  );
}
