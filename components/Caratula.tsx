"use client";

// La carátula de la canción (lib/pistas/caratula), como la funda de un disco:
//  - FundaCaratula: la funda junto al nombre de la canción, con el disco asomando por un lado. Mientras
//    suena, el disco sale un poco más y gira (33⅓ vueltas por minuto). Sin carátula, una funda de papel
//    vacía que invita a ponerla. Tocarla abre el editor.
//  - EditorCaratula: elegir la foto (carrete o cámara en el móvil, un archivo en el ordenador), encuadrarla
//    en cuadrado (arrastrar, dos dedos, la rueda o «Acercar»), el acabado (tal cual o vintage) y el nombre
//    impreso encima. Se guarda la carátula pequeña con la canción y la foto aparte, para volver a encuadrarla.

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type WheelEvent } from "react";
import Hoja from "./Hoja";
import { guardarCaratula, leerCancion, leerFotoCaratula } from "@/lib/pistas/almacen";
import { abrirImagen, aDataUrl, AJUSTE_INICIAL, encajar, LADO_GUARDADA, pintarCaratula, prepararFoto, recorte, ZOOM_MAX, type AjusteCaratula } from "@/lib/pistas/caratula";
import { caratulaEnNube } from "@/lib/nube/subir";
import type { Cancion } from "@/lib/pistas/tipos";

/** Lo que se pinta en la vista previa del editor (px) */
const LADO_VISTA = 520;

export function FundaCaratula({ caratula, tocando, onAbrir }: { caratula?: string; tocando: boolean; onAbrir: () => void }) {
  return (
    <button
      type="button"
      className={`funda ${caratula ? "con-foto" : "vacia"} ${tocando ? "gira" : ""}`}
      onClick={onAbrir}
      aria-label={caratula ? "Cambiar la carátula" : "Poner carátula"}
      title={caratula ? "Cambiar la carátula" : "Poner carátula"}
    >
      <span className="funda-disco" aria-hidden="true">
        <span className="funda-surcos" />
        <span className="funda-etiqueta" style={caratula ? ({ backgroundImage: `url(${caratula})` } as CSSProperties) : undefined} />
        <span className="funda-brillo" />
      </span>
      <span className="funda-sobre" aria-hidden="true" style={caratula ? ({ backgroundImage: `url(${caratula})` } as CSSProperties) : undefined}>
        {!caratula && (
          <span className="funda-vacia">
            <span className="funda-mas">＋</span>
            Carátula
          </span>
        )}
      </span>
    </button>
  );
}

/** Con el nombre impreso: al cambiar el nombre de la canción se vuelve a hacer */
export async function rehacerConNombre(id: string, nombre: string): Promise<string | undefined> {
  const c = await leerCancion(id);
  if (!c?.caratula || !c.ajusteCaratula?.conNombre) return c?.caratula;
  const foto = await leerFotoCaratula(id);
  if (!foto) return c.caratula;
  const caratula = aDataUrl(await pintarCaratula(await abrirImagen(foto), c.ajusteCaratula, nombre, LADO_GUARDADA));
  await guardarCaratula(id, { caratula, ajuste: c.ajusteCaratula });
  if (c.nube && !c.proyecto) void caratulaEnNube(id, caratula).catch(() => {});
  return caratula;
}

interface Props {
  cancion: Cancion;
  nombre: string;
  abierta: boolean;
  onCerrar: () => void;
  /** Ya guardada (o quitada: undefined) */
  onGuardada: (caratula: string | undefined) => void;
}

export function EditorCaratula({ cancion, nombre, abierta, onCerrar, onGuardada }: Props) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  /** La foto nueva elegida (se guarda al guardar); null: la de antes */
  const [fotoNueva, setFotoNueva] = useState<Blob | null>(null);
  /** La de antes no tenía foto guardada (viene de la nube): se guarda la carátula misma como foto */
  const [sinFoto, setSinFoto] = useState(false);
  const [ajuste, setAjuste] = useState<AjusteCaratula>(AJUSTE_INICIAL);
  const [tieneCaratula, setTieneCaratula] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vista = useRef<HTMLCanvasElement>(null);
  const elegir = useRef<HTMLInputElement>(null);

  // Al abrir: la foto y el ajuste de antes (o la carátula misma, si la foto no está en este aparato)
  useEffect(() => {
    if (!abierta) return;
    let vivo = true;
    setError(null);
    setFotoNueva(null);
    setCargando(true);
    (async () => {
      const c = await leerCancion(cancion.id);
      if (!vivo) return;
      setTieneCaratula(!!c?.caratula);
      const foto = c?.caratula ? await leerFotoCaratula(cancion.id) : null;
      if (foto && c?.ajusteCaratula) {
        const i = await abrirImagen(foto);
        if (!vivo) return;
        setImg(i);
        setAjuste(c.ajusteCaratula);
        setSinFoto(false);
      } else if (c?.caratula) {
        const i = await abrirImagen(c.caratula);
        if (!vivo) return;
        setImg(i);
        setAjuste(AJUSTE_INICIAL);
        setSinFoto(true);
      } else {
        setImg(null);
        setAjuste(AJUSTE_INICIAL);
        setSinFoto(false);
      }
    })()
      .catch(() => vivo && setError("No se ha podido abrir la carátula."))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [abierta, cancion.id]);

  // La vista previa: la carátula tal como quedará (se pinta una vez por fotograma como mucho)
  const pintando = useRef<{ ocupado: boolean; otra: boolean }>({ ocupado: false, otra: false });
  const ultimo = useRef({ img, ajuste, nombre });
  useEffect(() => {
    ultimo.current = { img, ajuste, nombre };
    const p = pintando.current;
    if (p.ocupado) {
      p.otra = true;
      return;
    }
    const pintar = async () => {
      p.ocupado = true;
      p.otra = false;
      const { img: i, ajuste: a, nombre: n } = ultimo.current;
      const lienzo = vista.current;
      if (i && lienzo) {
        try {
          const hecho = await pintarCaratula(i, a, n, LADO_VISTA);
          lienzo.getContext("2d")?.drawImage(hecho, 0, 0);
        } catch {
          /* la siguiente */
        }
      }
      requestAnimationFrame(() => {
        p.ocupado = false;
        if (p.otra) void pintar();
      });
    };
    void pintar();
  }, [img, ajuste, nombre]);

  const ponerFoto = async (archivo: File | undefined) => {
    if (!archivo) return;
    setError(null);
    setCargando(true);
    try {
      const { foto, img: i } = await prepararFoto(archivo);
      setImg(i);
      setFotoNueva(foto);
      setSinFoto(false);
      setAjuste((a) => ({ ...AJUSTE_INICIAL, acabado: a.acabado, conNombre: a.conNombre }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  };

  // ---- Encuadrar: arrastrar, dos dedos y la rueda ----
  const dedos = useRef(new Map<number, { x: number; y: number }>());
  const inicio = useRef<{ ajuste: AjusteCaratula; centro: { x: number; y: number }; dist: number; lado: number } | null>(null);
  const medir = () => {
    const ps = [...dedos.current.values()];
    const centro = { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length };
    const dist = ps.length > 1 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0;
    return { centro, dist };
  };
  const empezar = () => {
    const el = vista.current;
    if (!el) return;
    inicio.current = { ajuste, ...medir(), lado: el.getBoundingClientRect().width };
  };
  const alPoner = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!img) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    empezar();
  };
  const alMover = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!img || !dedos.current.has(e.pointerId)) return;
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ini = inicio.current;
    if (!ini) return;
    const { centro, dist } = medir();
    const zoom = ini.dist > 0 && dist > 0 ? ini.ajuste.zoom * (dist / ini.dist) : ini.ajuste.zoom;
    // Lo que se ve de la foto (px de la foto) por cada px de la vista
    const r = recorte(img, { ...ini.ajuste, zoom });
    const k = r.lado / ini.lado;
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    setAjuste(encajar(img, { ...ini.ajuste, zoom, x: ini.ajuste.x - ((centro.x - ini.centro.x) * k) / w, y: ini.ajuste.y - ((centro.y - ini.centro.y) * k) / h }));
  };
  const alLevantar = (e: PointerEvent<HTMLCanvasElement>) => {
    dedos.current.delete(e.pointerId);
    if (dedos.current.size) empezar();
    else inicio.current = null;
  };
  const alRueda = (e: WheelEvent<HTMLCanvasElement>) => {
    if (!img) return;
    setAjuste((a) => encajar(img, { ...a, zoom: a.zoom * Math.exp(-e.deltaY * 0.0015) }));
  };
  // (la rueda sin desplazar la hoja: React pone las de rueda como pasivas)
  useEffect(() => {
    const el = vista.current;
    if (!el) return;
    const parar = (e: Event) => e.preventDefault();
    el.addEventListener("wheel", parar, { passive: false });
    return () => el.removeEventListener("wheel", parar);
  }, [img]);

  const guardar = async () => {
    if (!img) return;
    setGuardando(true);
    setError(null);
    try {
      const caratula = aDataUrl(await pintarCaratula(img, ajuste, nombre, LADO_GUARDADA));
      // La foto de la que sale: la nueva; o, si venía de la nube, la carátula de antes
      const foto = fotoNueva ?? (sinFoto ? await (await fetch(img.src)).blob() : undefined);
      await guardarCaratula(cancion.id, { caratula, ajuste, foto });
      if (cancion.nube && !cancion.proyecto) void caratulaEnNube(cancion.id, caratula).catch(() => {});
      onGuardada(caratula);
      onCerrar();
    } catch (e) {
      setError((e as Error).message || "No se ha podido guardar la carátula.");
    } finally {
      setGuardando(false);
    }
  };

  const quitar = async () => {
    setGuardando(true);
    try {
      await guardarCaratula(cancion.id, null);
      if (cancion.nube && !cancion.proyecto) void caratulaEnNube(cancion.id, undefined).catch(() => {});
      onGuardada(undefined);
      onCerrar();
    } catch {
      setError("No se ha podido quitar la carátula.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja
      abierta={abierta}
      titulo="Carátula"
      onCerrar={onCerrar}
      pie={
        <div className="caratula-pie">
          {tieneCaratula && (
            <button type="button" className="boton-texto peligro" onClick={quitar} disabled={guardando}>
              Quitar la carátula
            </button>
          )}
          <button type="button" className="boton-principal" onClick={guardar} disabled={!img || guardando || cargando}>
            {guardando ? "Guardando…" : "Guardar carátula"}
          </button>
        </div>
      }
    >
      <div className="caratula-editor">
        <div className={`caratula-marco ${img ? "" : "vacio"}`}>
          {img ? (
            <canvas
              ref={vista}
              className="caratula-vista"
              width={LADO_VISTA}
              height={LADO_VISTA}
              onPointerDown={alPoner}
              onPointerMove={alMover}
              onPointerUp={alLevantar}
              onPointerCancel={alLevantar}
              onWheel={alRueda}
              aria-label="Encuadre de la carátula: arrastra para moverla, acerca con dos dedos o con la rueda"
            />
          ) : (
            <button type="button" className="caratula-elegir-grande" onClick={() => elegir.current?.click()} disabled={cargando}>
              <span className="funda-mas" aria-hidden="true">
                ＋
              </span>
              {cargando ? "Abriendo…" : "Elegir foto"}
            </button>
          )}
        </div>
        {img && <p className="caratula-ayuda">Arrastra la foto para encuadrarla; acerca con dos dedos o con la rueda.</p>}

        <input
          ref={elegir}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void ponerFoto(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        {img && (
          <>
            <button type="button" className="boton-secundario caratula-otra" onClick={() => elegir.current?.click()} disabled={cargando}>
              {cargando ? "Abriendo…" : "Elegir otra foto"}
            </button>
            <label className="caratula-mando">
              <span>Acercar</span>
              <input
                type="range"
                className="metro-barra"
                min={1}
                max={ZOOM_MAX}
                step={0.01}
                value={ajuste.zoom}
                onChange={(e) => setAjuste((a) => encajar(img, { ...a, zoom: Number(e.target.value) }))}
                style={{ "--hecho": `${((ajuste.zoom - 1) / (ZOOM_MAX - 1)) * 100}%` } as CSSProperties}
                aria-valuetext={`×${ajuste.zoom.toFixed(1).replace(".", ",")}`}
              />
            </label>
            <div className="segmentado" role="group" aria-label="Acabado">
              <button type="button" aria-pressed={ajuste.acabado === "tal"} onClick={() => setAjuste((a) => ({ ...a, acabado: "tal" }))}>
                Tal cual
              </button>
              <button type="button" aria-pressed={ajuste.acabado === "vintage"} onClick={() => setAjuste((a) => ({ ...a, acabado: "vintage" }))}>
                Vintage
              </button>
            </div>
            <div className="segmentado" role="group" aria-label="Nombre de la canción">
              <button type="button" aria-pressed={!ajuste.conNombre} onClick={() => setAjuste((a) => ({ ...a, conNombre: false }))}>
                Sin nombre
              </button>
              <button type="button" aria-pressed={ajuste.conNombre} onClick={() => setAjuste((a) => ({ ...a, conNombre: true }))}>
                Con el nombre
              </button>
            </div>
          </>
        )}
        {error && (
          <p className="caratula-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Hoja>
  );
}
