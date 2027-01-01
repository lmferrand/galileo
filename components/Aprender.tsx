"use client";

// «Aprender»: lecciones de canciones. La lista, con las que trae Galileo (solo acordes y rasgueos: la
// grabación es un disco comercial y no está en la web) y las que añade cada uno desde su archivo, que se
// quedan en su aparato con su grabación, o saca de una canción de su Estudio (components/NuevaLeccion). Al
// tocar una, la lección (components/LeccionCancion).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Navegacion from "./Navegacion";
import FondoEstudio from "./FondoEstudio";
import LeccionCancion from "./LeccionCancion";
import NuevaLeccion from "./NuevaLeccion";
import { conMarcasAlDia } from "@/lib/aprender/corregir";
import { CATALOGO, comprobar, type Leccion } from "@/lib/aprender/leccion";
import { corregirLeccion, grabacionDe, guardadas, guardarLeccion, guardarSinGuitarra, quitarLeccion, rasgueoGuardado, sinGuitarraDe, type LeccionGuardada } from "@/lib/aprender/guardadas";
import type { LeccionLeida } from "@/lib/aprender/leer";
import { SIN_GUITARRA, type Fuentes } from "@/lib/aprender/tocador";
import { usePestanaVisible } from "@/lib/pestana";

interface Ficha {
  id: string;
  titulo: string;
  credito: string;
  tono: string;
  bpm: number | null;
  /** La que se ha puesto en este aparato */
  mia?: LeccionGuardada;
  deGalileo: boolean;
}

const bajar = async (ruta: string) => {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error(String(r.status));
  return r;
};

export default function Aprender() {
  const [mias, setMias] = useState<LeccionGuardada[]>([]);
  const [abierta, setAbierta] = useState<Leccion | null>(null);
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [quitando, setQuitando] = useState<string | null>(null);
  const [anadiendo, setAnadiendo] = useState(false);
  /** La canción del Estudio a la que se le puede quitar la guitarra (su id) */
  const [conGuitarra, setConGuitarra] = useState<string | null>(null);
  const elegir = useRef<HTMLInputElement>(null);
  usePestanaVisible("aprender");

  const recargar = useCallback(
    () =>
      guardadas()
        .then(setMias)
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    void recargar();
  }, [recargar]);
  // Al ocultarse (cambias de pestaña; ver next.config.ts) se sale de la lección: al volver se ve la lista
  useLayoutEffect(
    () => () => {
      setAbierta(null);
      setAviso(null);
      setQuitando(null);
      setAnadiendo(false);
    },
    [],
  );

  const lista: Ficha[] = [
    ...CATALOGO.map((c) => ({ ...c, mia: mias.find((m) => m.id === c.id), deGalileo: true })),
    ...mias.filter((m) => !CATALOGO.some((c) => c.id === m.id)).map((m) => ({ id: m.id, titulo: m.leccion.titulo, credito: m.leccion.credito, tono: m.leccion.tono, bpm: m.leccion.bpm, mia: m, deGalileo: false })),
  ];

  const abrir = async (f: Ficha) => {
    setAviso(null);
    setQuitando(null);
    if (f.mia) return setAbierta(conMarcasAlDia(f.mia.leccion));
    setAbriendo(f.id);
    try {
      setAbierta(comprobar(await (await bajar(`/lecciones/${f.id}/leccion.json`)).json()));
    } catch {
      setAviso("No se ha podido abrir la lección: comprueba la conexión y vuelve a tocarla.");
    }
    setAbriendo(null);
  };

  const anadir = async (archivos: FileList | null) => {
    const archivo = archivos?.[0];
    if (!archivo) return;
    setLeyendo(true);
    setAviso(null);
    try {
      const { leerLeccion } = await import("@/lib/aprender/leer");
      const leida = await leerLeccion(archivo);
      const nueva = await guardarLeccion(leida);
      await recargar();
      setAbierta(nueva.leccion);
    } catch (e) {
      setAviso(e instanceof Error && e.message ? e.message : "No se ha podido leer ese archivo.");
      setAbierta(null);
    }
    setLeyendo(false);
  };

  const delEstudio = async (l: LeccionLeida) => {
    const nueva = await guardarLeccion(l);
    await recargar();
    setAnadiendo(false);
    setAbierta(nueva.leccion);
  };
  const corregir = (l: Leccion) => {
    setMias((m) => m.map((x) => (x.id === l.id ? { ...x, leccion: l } : x)));
    corregirLeccion(l).catch(() => setAviso("No se ha podido guardar la corrección: puede que el aparato esté lleno."));
  };

  const quitar = async (id: string) => {
    setQuitando(null);
    await quitarLeccion(id).catch(() => setAviso("No se ha podido quitar: inténtalo otra vez."));
    await recargar();
  };

  // ¿Sigue en el Estudio la canción de esta lección, con su guitarra aparte?
  const delAparato = abierta?.estudio;
  useEffect(() => {
    if (!delAparato) return;
    let vale = true;
    void Promise.all([import("@/lib/pistas/almacen"), import("@/lib/aprender/delEstudio")])
      .then(async ([{ leerCancion }, { tieneGuitarra }]) => {
        const c = await leerCancion(delAparato);
        if (vale && c && tieneGuitarra(c)) setConGuitarra(c.id);
      })
      .catch(() => undefined);
    return () => {
      vale = false;
    };
  }, [delAparato]);
  const quitarGuitarra = async (avance: (hecho: number) => void) => {
    if (!abierta?.estudio) return;
    const [{ leerCancion }, { sinSuGuitarra }] = await Promise.all([import("@/lib/pistas/almacen"), import("@/lib/aprender/delEstudio")]);
    const c = await leerCancion(abierta.estudio);
    if (!c) throw new Error("Esa canción ya no está en tu Estudio.");
    await guardarSinGuitarra(abierta.id, await sinSuGuitarra(c, avance));
    await recargar();
  };

  const mia = abierta ? mias.find((m) => m.id === abierta.id) : undefined;
  const esMia = !!mia;
  const graba = !!mia?.grabaciones;
  const fuentes = useMemo<Fuentes | null>(() => {
    if (!abierta) return null;
    const { id, rasgueos, estudio } = abierta;
    return {
      rasgueo: async (acorde, forma) => {
        // (las del Estudio no traen rasgueos: los hace el aparato)
        if (estudio) return (await import("@/lib/aprender/guitarra")).archivoDeRasgueo(forma);
        return esMia ? rasgueoGuardado(id, acorde) : (await bajar(`/lecciones/${id}/${rasgueos.indexOf(acorde)}.mp3`)).arrayBuffer();
      },
      grabacion: graba ? (n) => (n === SIN_GUITARRA ? sinGuitarraDe(id) : grabacionDe(id, n)) : null,
    };
  }, [abierta, esMia, graba]);

  const archivo = (
    <input
      ref={elegir}
      type="file"
      accept=".html,.htm,text/html"
      hidden
      aria-label="Archivo de la lección"
      onChange={(e) => {
        void anadir(e.target.files);
        e.target.value = "";
      }}
    />
  );

  if (abierta && fuentes) {
    return (
      <main className="app app-aprender en-leccion">
        {archivo}
        <LeccionCancion key={`${abierta.id}:${mia?.creada ?? 0}`} leccion={abierta} fuentes={fuentes} onSalir={() => setAbierta(null)} onPonerGrabacion={() => elegir.current?.click()} onCorregir={abierta.estudio && esMia ? corregir : undefined} sinGuitarra={mia?.sinGuitarra ? "hecha" : abierta.estudio && conGuitarra === abierta.estudio ? quitarGuitarra : undefined} />
        {leyendo && (
          <p className="lc-aviso" role="status">
            Leyendo el archivo…
          </p>
        )}
      </main>
    );
  }

  return (
    <main className="app app-aprender">
      <FondoEstudio foto="/estudio/pistas-3.webp" fotoHorizontal="/estudio/completo-h3.webp" vertical />
      <header className="cabecera">
        <Navegacion actual="aprender" />
      </header>
      {archivo}

      <section className="aprender-intro">
        <h1>Aprender</h1>
        <p>Elige una canción y toca sus acordes con ella.</p>
      </section>

      {aviso && (
        <p className="aprender-aviso" role="status">
          {aviso}
        </p>
      )}

      <ul className="lecciones">
        {lista.map((f) => (
          <li key={f.id} className="leccion-ficha">
            <button type="button" className="leccion-abrir" onClick={() => void abrir(f)} disabled={abriendo !== null}>
              {f.mia?.caratula ? <span className="leccion-disco foto" style={{ backgroundImage: `url(${f.mia.caratula})` }} aria-hidden="true" /> : <Disco />}
              <span className="leccion-datos">
                <b>{f.titulo}</b>
                <span>{f.credito}</span>
                <small>{abriendo === f.id ? "Abriendo…" : [f.tono, f.bpm ? `${f.bpm} por minuto` : ""].filter(Boolean).join(", ")}</small>
              </span>
            </button>
            <div className="leccion-pie">
              {quitando === f.id ? (
                <>
                  <span>{f.deGalileo ? "¿Quitar la grabación de este aparato?" : "¿Quitar la lección de este aparato?"}</span>
                  <button type="button" className="si" onClick={() => void quitar(f.id)}>
                    Quitar
                  </button>
                  <button type="button" onClick={() => setQuitando(null)}>
                    No
                  </button>
                </>
              ) : f.mia ? (
                <>
                  <span>{f.mia.leccion.estudio ? "Sacada de oído, en este aparato" : f.mia.grabaciones ? "Con la grabación, en este aparato" : "En este aparato, sin grabación"}</span>
                  <button type="button" onClick={() => setQuitando(f.id)} aria-label={`Quitar «${f.titulo}» de este aparato`}>
                    Quitar
                  </button>
                </>
              ) : (
                <span>Acordes y guitarra guía</span>
              )}
            </div>
          </li>
        ))}
        <li className="leccion-ficha nueva">
          <button type="button" className="leccion-abrir" onClick={() => setAnadiendo(true)} disabled={leyendo}>
            <span className="leccion-mas" aria-hidden="true">
              ＋
            </span>
            <span className="leccion-datos">
              <b>{leyendo ? "Leyendo el archivo…" : "Añadir lección"}</b>
              <span>De una canción de tu Estudio o de un archivo. Se queda solo en este aparato.</span>
            </span>
          </button>
        </li>
      </ul>
      {anadiendo && (
        <NuevaLeccion
          hechas={mias.map((m) => m.id)}
          onHecha={delEstudio}
          onAbrir={(id) => {
            const f = lista.find((x) => x.id === id);
            setAnadiendo(false);
            if (f) void abrir(f);
          }}
          onArchivo={() => {
            setAnadiendo(false);
            elegir.current?.click();
          }}
          onCerrar={() => setAnadiendo(false)}
        />
      )}
    </main>
  );
}

/** El disco de cada lección */
function Disco() {
  return (
    <svg className="leccion-disco" viewBox="0 0 72 72" aria-hidden="true">
      <circle cx="36" cy="36" r="35" fill="#120c0a" />
      {[31, 27.5, 24, 20.5].map((r) => (
        <circle key={r} cx="36" cy="36" r={r} fill="none" stroke="#3b2c22" strokeWidth="0.9" />
      ))}
      <path d="M36 36 58 11A33 33 0 0 1 68 27Z" fill="#fff" opacity="0.07" />
      <path d="M36 36 14 61A33 33 0 0 1 4 45Z" fill="#fff" opacity="0.07" />
      <circle cx="36" cy="36" r="13" fill="#d9b26a" />
      <circle cx="36" cy="36" r="2.4" fill="#120c0a" />
    </svg>
  );
}
