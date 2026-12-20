"use client";

// Cambiar el piano de una toma ya grabada: como REC guarda las notas, su sonido se puede volver a sacar
// con otro piano o con otros efectos (lib/piano/rehacer). Se oye antes de ponerlo: «Oír la toma» toca sus
// notas en bucle y los mandos se notan al moverlos (lib/piano/oir). Se abre desde la vista de pistas.

import { useEffect, useRef, useState } from "react";
import SonidoPiano from "./SonidoPiano";
import { usePasoAtras } from "@/lib/atras";
import type { AjustesPiano } from "@/lib/piano/ajustes";
import type { NotasPiano } from "@/lib/piano/notas";
import { OirPiano } from "@/lib/piano/oir";
import { PIANOS } from "@/lib/piano/pianos";
import type { ComoSeGrabo } from "@/lib/piano/rehacer";

export interface TomaDePiano {
  notas: NotasPiano;
  como: ComoSeGrabo;
}

export default function PianoDeToma({
  nombre,
  leer,
  onPoner,
  onCerrar,
}: {
  nombre: string;
  /** Las notas de la toma y con qué se grabó (o el motivo si no se puede) */
  leer: () => Promise<TomaDePiano | string>;
  onPoner: (a: AjustesPiano, progreso: (p: number) => void) => Promise<string | null>;
  onCerrar: () => void;
}) {
  const [toma, setToma] = useState<TomaDePiano | null>(null);
  const [ajustes, setAjustes] = useState<AjustesPiano | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [poniendo, setPoniendo] = useState<number | null>(null);
  const oir = useRef<OirPiano | null>(null);
  /** Lo que cuenta la escucha (cómo va la carga, si suena), copiado aquí cada vez que cambia */
  const [escucha, setEscucha] = useState<{ sonando: boolean; carga: OirPiano["carga"] }>({ sonando: false, carga: null });

  const cerrar = () => {
    if (poniendo === null) onCerrar();
  };
  usePasoAtras(true, 8, cerrar);
  const leerla = useRef(leer);
  useEffect(() => {
    let vivo = true;
    void leerla.current().then((r) => {
      if (!vivo) return;
      if (typeof r === "string") return setAviso(r);
      setToma(r);
      setAjustes(r.como.piano);
    });
    return () => {
      vivo = false;
      oir.current?.parar();
      oir.current = null;
    };
  }, []);

  // Escape cierra (la vista de pistas no se va)
  const alCerrar = useRef(cerrar);
  useEffect(() => {
    alCerrar.current = cerrar;
  });
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      alCerrar.current();
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, []);

  const cambiar = (a: AjustesPiano) => {
    if (poniendo !== null) return;
    setAjustes(a);
    setAviso(null);
    oir.current?.aplicar(a);
  };
  const escuchar = () => {
    if (!toma || !ajustes) return;
    if (oir.current?.sonando) {
      oir.current.parar();
      return;
    }
    const o = new OirPiano(toma.notas, { ...toma.como, piano: ajustes }, () => setEscucha({ sonando: o.sonando, carga: o.carga }));
    oir.current = o;
    void o.empezar();
  };
  const poner = async () => {
    if (!ajustes) return;
    oir.current?.parar();
    setAviso(null);
    setPoniendo(0);
    const motivo = await onPoner(ajustes, setPoniendo);
    setPoniendo(null);
    if (motivo) setAviso(motivo);
    else onCerrar();
  };

  const { sonando, carga } = escucha;
  const cargando = !!carga && !carga.lista && carga.hechas < carga.total;
  const falta = sonando && carga?.error ? `«${PIANOS[carga.piano].nombre}» no se ha podido bajar entero: comprueba la conexión y toca su ficha para volver a intentarlo.` : null;
  const igual = !!toma && JSON.stringify(ajustes) === JSON.stringify(toma.como.piano);
  return (
    <div className="piano-mesa de-toma" role="dialog" aria-modal="true" aria-label={`Piano de «${nombre}»`}>
      <button type="button" className="eq-volver" onClick={cerrar} disabled={poniendo !== null}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3 L5 8 L10 13" />
        </svg>
        Pistas
      </button>
      <div className="piano-placa">
        <h2>Cambiar de piano</h2>
        <p>«{nombre}» guarda las notas que tocaste: elige otro piano u otros efectos y suena con ellos.</p>
      </div>
      {ajustes ? (
        <>
          <SonidoPiano ajustes={ajustes} onCambio={cambiar} carga={sonando ? carga : null} sonando={sonando && carga?.lista ? carga.piano : null} />
          <div className="pc-poner">
            <button type="button" className="boton-secundario" onClick={escuchar} disabled={poniendo !== null || !toma?.notas.notas.length} aria-pressed={sonando}>
              {sonando ? (cargando ? "Preparando… (parar)" : "■ Parar") : "▶ Oír la toma"}
            </button>
            <button type="button" className="boton-principal" onClick={() => void poner()} disabled={poniendo !== null || igual}>
              {poniendo !== null ? `Poniéndolo… ${Math.round(poniendo * 100)} %` : "Poner este sonido"}
            </button>
          </div>
          <p className="piano-ayuda" role="status">
            {aviso ??
              falta ??
              (igual
                ? "Así suena ahora la toma. Dale a «Oír la toma» y mueve los mandos: se notan al momento."
                : "«Oír la toma» la toca sola, sin la canción. Al ponerlo, la toma suena así con la canción; ↶ lo deshace.")}
          </p>
        </>
      ) : (
        <p className="piano-ayuda" role="status">
          {aviso ?? "Leyendo la toma…"}
        </p>
      )}
    </div>
  );
}
