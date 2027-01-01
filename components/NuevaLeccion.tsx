"use client";

// «＋ Añadir lección»: de una canción que ya está en el Estudio (Galileo saca los acordes de oído:
// lib/aprender/delEstudio) o de un archivo de lección.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePasoAtras } from "@/lib/atras";
import { idDelEstudio } from "@/lib/aprender/corregir";
import type { LeccionLeida } from "@/lib/aprender/leer";
import { listarCanciones } from "@/lib/pistas/almacen";
import type { Cancion } from "@/lib/pistas/tipos";

/** Con más canciones que estas sale el buscador */
const SIN_BUSCAR = 8;
const llano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const dura = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

interface Props {
  /** Las que ya tienen lección (sus id) */
  hechas: string[];
  onHecha: (l: LeccionLeida) => Promise<void>;
  /** Abrir la que ya hay */
  onAbrir: (id: string) => void;
  onArchivo: () => void;
  onCerrar: () => void;
}

export default function NuevaLeccion({ hechas, onHecha, onAbrir, onArchivo, onCerrar }: Props) {
  const hoja = useRef<HTMLDialogElement>(null);
  const turno = useRef(0);
  const [canciones, setCanciones] = useState<Cancion[] | null>(null);
  const [busca, setBusca] = useState("");
  const [haciendo, setHaciendo] = useState<{ nombre: string; que: string; hecho: number } | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  usePasoAtras(true, 2, () => hoja.current?.close());

  useEffect(() => {
    const h = hoja.current;
    const t = turno;
    h?.showModal();
    listarCanciones()
      .then(setCanciones)
      .catch(() => setCanciones([]));
    return () => {
      // (lo que estuviera haciendo ya no vale)
      t.current++;
      h?.close();
    };
  }, []);

  // (en un móvil puede tardar más de lo que aguanta la pantalla encendida, y apagada se para)
  const ocupado = !!haciendo;
  useEffect(() => {
    if (!ocupado || !("wakeLock" in navigator)) return;
    const candado = navigator.wakeLock.request("screen").catch(() => null);
    return () => void candado.then((c) => c?.release()).catch(() => undefined);
  }, [ocupado]);

  const hacer = async (c: Cancion) => {
    const mio = ++turno.current;
    const vivo = () => turno.current === mio;
    setFallo(null);
    setHaciendo({ nombre: c.nombre, que: "Abriendo la canción…", hecho: 0 });
    try {
      const { leccionDeCancion } = await import("@/lib/aprender/delEstudio");
      const l = await leccionDeCancion(c, (que, hecho) => vivo() && setHaciendo({ nombre: c.nombre, que, hecho }), vivo);
      if (vivo()) await onHecha(l);
    } catch (e) {
      if (!vivo()) return;
      // (lo que siga a medias en otro hilo ya no puede volver a poner la barra)
      turno.current++;
      setFallo(e instanceof Error && e.message ? e.message : "No se ha podido sacar la lección de esa canción.");
      setHaciendo(null);
    }
  };
  const cancelar = () => {
    turno.current++;
    setHaciendo(null);
  };

  const salen = (canciones ?? []).filter((c) => llano(c.nombre).includes(llano(busca.trim())));
  return (
    <dialog
      ref={hoja}
      className="lc-hoja nl"
      aria-label="Añadir lección"
      onClose={onCerrar}
      onCancel={(e) => {
        // (a medias, «Escape» cancela lo que hace y se queda en la lista)
        if (!haciendo) return;
        e.preventDefault();
        cancelar();
      }}
      onClick={(e) => e.target === e.currentTarget && !haciendo && hoja.current?.close()}
    >
      {haciendo ? (
        <div className="nl-haciendo">
          <h2>{haciendo.nombre}</h2>
          <p role="status">{haciendo.que}</p>
          <div className="nl-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(haciendo.hecho * 100)}>
            <i style={{ transform: `scaleX(${haciendo.hecho})` }} />
          </div>
          <p>Se hace aquí, en tu aparato. Deja esta pantalla abierta hasta que acabe.</p>
          <button type="button" className="lc-pildora" onClick={cancelar}>
            Cancelar
          </button>
        </div>
      ) : (
        <div>
          <header className="nl-cab">
            <h2>Añadir lección</h2>
            <button type="button" onClick={() => hoja.current?.close()} aria-label="Cerrar">
              ✕
            </button>
          </header>
          {fallo && (
            <p className="nl-fallo" role="alert">
              {fallo}
            </p>
          )}
          <p>Elige una canción de tu Estudio. Galileo la escucha y saca sus acordes.</p>
          {canciones && canciones.length > SIN_BUSCAR && <input type="search" className="nl-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar canción" aria-label="Buscar canción" />}
          {canciones && !canciones.length && (
            <p className="nl-nada">
              Aún no tienes canciones en este aparato. <Link href="/estudio">Añade una en el Estudio</Link> y vuelve.
            </p>
          )}
          {!!salen.length && (
            <ul className="nl-lista">
              {salen.map((c) => {
                const hecha = hechas.includes(idDelEstudio(c.id));
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => (hecha ? onAbrir(idDelEstudio(c.id)) : void hacer(c))}>
                      <span className="nl-foto" style={c.caratula ? { backgroundImage: `url(${c.caratula})` } : undefined} aria-hidden="true" />
                      <b>{c.nombre}</b>
                      <small>{hecha ? "Ya tiene lección: abrirla" : dura(c.duracion)}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {canciones && canciones.length > 0 && !salen.length && <p className="nl-nada">No hay ninguna canción con ese nombre.</p>}
          <button type="button" className="lc-pildora nl-archivo" onClick={onArchivo}>
            Abrir un archivo de lección
          </button>
        </div>
      )}
    </dialog>
  );
}
