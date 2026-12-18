"use client";

// «Tu cuenta y tus datos» (en Ajustes y desde la nube del Estudio): lo que aceptaste y cuándo, tus
// permisos (retirarlos), descargar todo lo tuyo y borrar la cuenta con todo lo suyo.

import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { nube, sesionActual } from "@/lib/nube/cliente";
import { borrarMiCuenta, cambiarPermiso, cuentaDeUsuario, misDatos } from "@/lib/cuenta/cliente";
import { PERMISOS, type Permiso } from "@/lib/legal";

const PERMISO: Record<Permiso, { nombre: string; alRetirar: string }> = {
  nube: { nombre: "Subir tus canciones a tu nube", alRetirar: "Ya no se sube nada nuevo. Lo que ya está en tu nube sigue ahí hasta que lo borres." },
  equipo: { nombre: "Trabajar en equipo", alRetirar: "No podrás entrar en tus equipos hasta que lo vuelvas a dar. Lo que ya está en ellos se queda." },
  camara: { nombre: "Cámara y micro en la llamada", alRetirar: "Se te volverá a preguntar la próxima vez que los enciendas." },
};

const fecha = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }) : "");

/** `conTitulo`: sin él cuando va en su propia hoja (que ya lo dice arriba) */
export default function MisDatos({ conTitulo = true }: { conTitulo?: boolean }) {
  const [usuario, setUsuario] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    let vivo = true;
    void sesionActual().then((s) => {
      if (vivo) setUsuario(s?.user ?? null);
    });
    const { data } = nube().auth.onAuthStateChange((_e, s) => setUsuario(s?.user ?? null));
    return () => {
      vivo = false;
      data.subscription.unsubscribe();
    };
  }, []);

  if (usuario === undefined) return null;
  const enlaces = (
    <>
      <Link href="/condiciones">Condiciones de uso</Link> y <Link href="/privacidad">Privacidad</Link>
    </>
  );
  if (!usuario)
    return (
      <section className="mis-datos">
        {conTitulo && <h3>Tu cuenta y tus datos</h3>}
        <p className="ajustes-ayuda">Sin entrar con tu cuenta, nada tuyo sale de este aparato. Más en {enlaces}.</p>
      </section>
    );

  const c = cuentaDeUsuario(usuario);
  return (
    <section className="mis-datos">
      {conTitulo && <h3>Tu cuenta y tus datos</h3>}
      <p className="ajustes-ayuda">
        Has entrado como {usuario.email}.{c.condiciones ? ` Aceptaste las condiciones el ${fecha(c.condiciones.fecha)}.` : ""} Léelas cuando quieras: {enlaces}.
      </p>

      <h4>Permisos</h4>
      <ul className="mis-permisos">
        {PERMISOS.map((p) => (
          <FilaPermiso key={p} permiso={p} desde={c.permisos?.[p]} />
        ))}
      </ul>

      <h4>Tus datos</h4>
      <Descargar />
      <Borrar />
    </section>
  );
}

function FilaPermiso({ permiso, desde }: { permiso: Permiso; desde?: string }) {
  const [haciendo, setHaciendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = PERMISO[permiso];
  return (
    <li>
      <div className="mis-permiso-textos">
        <span className="mis-permiso-nombre">{t.nombre}</span>
        <span className="mis-permiso-estado">{desde ? `Lo diste el ${fecha(desde)}` : "Se te preguntará cuando haga falta"}</span>
        {error && <span className="nube-error">{error}</span>}
      </div>
      {desde && (
        <button
          type="button"
          className="boton-texto peligro"
          disabled={haciendo}
          title={t.alRetirar}
          onClick={async () => {
            if (!confirm(`¿Retirar «${t.nombre}»? ${t.alRetirar}`)) return;
            setHaciendo(true);
            setError(null);
            try {
              await cambiarPermiso(permiso, false);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setHaciendo(false);
            }
          }}
        >
          {haciendo ? "Retirando…" : "Retirar"}
        </button>
      )}
    </li>
  );
}

function Descargar() {
  const [estado, setEstado] = useState<"" | "haciendo" | "hecho">("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mis-datos-accion">
      <p className="ajustes-ayuda">Un archivo con tu cuenta, tus permisos, tus canciones de la nube y lo tuyo en cada equipo, con enlaces para bajar tus archivos durante 24 horas.</p>
      <button
        type="button"
        className="boton-secundario ancho"
        disabled={estado === "haciendo"}
        onClick={async () => {
          setEstado("haciendo");
          setError(null);
          try {
            const datos = await misDatos();
            const blob = new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `mis-datos-galileo-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
            setEstado("hecho");
          } catch (e) {
            setError((e as Error).message);
            setEstado("");
          }
        }}
      >
        {estado === "haciendo" ? "Preparando tus datos…" : "Descargar mis datos"}
      </button>
      {estado === "hecho" && <p className="ajustes-ayuda">Listo: está en tus descargas.</p>}
      {error && <p className="nube-error">{error}</p>}
    </div>
  );
}

/** Borra todo lo de Galileo de este aparato (canciones, tomas, ajustes y la sesión) */
async function borrarElAparato() {
  try {
    const bases = (await indexedDB.databases?.()) ?? [];
    await Promise.all(
      bases.map(
        (b) =>
          new Promise<void>((listo) => {
            if (!b.name) return listo();
            const r = indexedDB.deleteDatabase(b.name);
            r.onsuccess = r.onerror = r.onblocked = () => listo();
          }),
      ),
    );
  } catch {
    /* (sin lista de bases: se queda lo que haya) */
  }
  localStorage.clear();
  sessionStorage.clear();
}

function Borrar() {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [aparato, setAparato] = useState(false);
  const [haciendo, setHaciendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!abierto)
    return (
      <button type="button" className="boton-texto peligro mis-datos-borrar" onClick={() => setAbierto(true)}>
        Borrar mi cuenta…
      </button>
    );
  return (
    <div className="mis-datos-confirmar" role="group" aria-label="Borrar tu cuenta">
      <p>
        Se borra para siempre, en el momento: tu cuenta, tu nube, los equipos que creaste (con todas sus canciones y lo que grabaron los demás en ellos) y lo que subiste o
        grabaste en equipos de otros. No se puede deshacer.
      </p>
      <label className="aceptar-casilla">
        <input type="checkbox" checked={aparato} onChange={(e) => setAparato(e.target.checked)} />
        <span>Borrar también lo guardado en este aparato (canciones, tomas y ajustes).</span>
      </label>
      <label className="campo">
        <span>Escribe BORRAR para confirmar</span>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </label>
      <button
        type="button"
        className="boton-principal ancho mis-datos-peligro"
        disabled={haciendo || texto.trim().toUpperCase() !== "BORRAR"}
        onClick={async () => {
          setHaciendo(true);
          setError(null);
          try {
            await borrarMiCuenta();
            if (aparato) await borrarElAparato();
            location.href = "/";
          } catch (e) {
            setError((e as Error).message);
            setHaciendo(false);
          }
        }}
      >
        {haciendo ? "Borrando todo…" : "Borrar mi cuenta para siempre"}
      </button>
      <button type="button" className="boton-texto suave ancho" disabled={haciendo} onClick={() => setAbierto(false)}>
        No, déjala
      </button>
      {error && <p className="nube-error">{error}</p>}
    </div>
  );
}
