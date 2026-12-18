"use client";

// Lo que ve quien abre su enlace de invitación (/invitacion?t=…): quién le invita y a qué equipo.
// Si no tiene cuenta, la crea aquí mismo (nombre, correo y contraseña); si ya la tiene, entra.
// Para entrar hay que aceptar las condiciones y la privacidad (la casilla): queda apuntado en la cuenta.
// Después va al Estudio con el equipo abierto.

import { useEffect, useState } from "react";
import { entrar, nube, sesionActual } from "@/lib/nube/cliente";
import { aceptarInvitacion, verInvitacion, type InfoInvitacion } from "@/lib/proyectos/cliente";
import { DONACION, TEXTO_DONACION } from "@/lib/legal";

type Modo = "nueva" | "entrar";

export default function Invitacion() {
  const [token, setToken] = useState<string | null>(null);
  const [info, setInfo] = useState<InfoInvitacion | null>(null);
  const [correoSesion, setCorreoSesion] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>("nueva");
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [acepto, setAcepto] = useState(false);
  /** En un equipo de obra voluntaria: la donación (segunda casilla) */
  const [dono, setDono] = useState(false);
  const [haciendo, setHaciendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  useEffect(() => {
    const t = new URLSearchParams(location.search).get("t");
    if (!t) {
      setFallo("A este enlace le falta un trozo: vuelve a abrir el que te mandaron.");
      return;
    }
    setToken(t);
    verInvitacion(t)
      .then((i) => {
        setInfo(i);
        // Sin la nota de quien invita: «Marta (bajo)» → «Marta»
        setNombre(i.para.replace(/\s*\(.*\)\s*$/, ""));
      })
      .catch((e) => setFallo((e as Error).message));
    sesionActual().then((s) => setCorreoSesion(s?.user.email ?? null));
  }, []);

  const irAlProyecto = async (pid: string) => {
    // (la cuenta ya dice que aceptaste: que lo sepa también la sesión de este aparato)
    await nube()
      .auth.refreshSession()
      .catch(() => undefined);
    location.href = `/estudio?proyecto=${pid}`;
  };

  const aceptar = async () => {
    if (!token) return;
    setHaciendo(true);
    setError(null);
    try {
      if (correoSesion) {
        await irAlProyecto((await aceptarInvitacion(token, undefined, dono)).pid);
      } else if (modo === "entrar") {
        await entrar(correo, clave);
        await irAlProyecto((await aceptarInvitacion(token, undefined, dono)).pid);
      } else {
        const r = await aceptarInvitacion(token, { nombre, correo, contrasena: clave }, dono);
        await entrar(correo, clave);
        await irAlProyecto(r.pid);
      }
    } catch (e) {
      const err = e as Error & { existe?: boolean };
      if (err.existe) setModo("entrar");
      setError(err.message);
      setHaciendo(false);
    }
  };

  return (
    <main className="invitacion">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="invitacion-logo" src="/logo-galileo-disco.webp" alt="Galileo" width={380} height={128} />
      <section className="tarjeta nube invitacion-tarjeta">
        {fallo ? (
          <>
            <p className="nube-titulo">No se puede abrir la invitación</p>
            <p className="nube-texto">{fallo}</p>
          </>
        ) : !info ? (
          <p className="nube-texto suave">Abriendo la invitación…</p>
        ) : info.usada && !correoSesion ? (
          <>
            <p className="nube-titulo">Esta invitación ya se ha usado</p>
            <p className="nube-texto">Si eres tú quien la usó, entra en Galileo con tu cuenta y abre «Equipos» en el Estudio. Si no, pide otra a {info.de}.</p>
            <a className="boton-secundario ancho" href="/estudio">
              Ir a Galileo
            </a>
          </>
        ) : info.terminado ? (
          <>
            <p className="nube-titulo">Este equipo ya está terminado</p>
            <p className="nube-texto">{info.de} lo dio por terminado: ya no entra nadie más.</p>
          </>
        ) : info.caducada ? (
          <>
            <p className="nube-titulo">Esta invitación ha caducado</p>
            <p className="nube-texto">Pide otra a {info.de}.</p>
          </>
        ) : (
          <>
            <p className="invitacion-de">{info.de} te invita a su equipo</p>
            <p className="nube-titulo invitacion-proyecto">{info.proyecto}</p>
            <p className="nube-texto">
              {(info.canciones ?? 1) > 1 ? `Tiene ${info.canciones} canciones. Podrás bajarlas` : `Canción: ${info.cancion}. Podrás bajarla`} a tu móvil u
              ordenador, grabar tu parte encima y escuchar lo que graban los demás.
            </p>
            {info.obra && (
              <div className="invitacion-obra">
                <p className="invitacion-obra-titulo">Es una obra voluntaria</p>
                <p>
                  Todo lo que se graba y se crea en este equipo se dona, sin cobrar, a {DONACION.entidad} ({DONACION.comun}), para que lo use sin ánimo de lucro. Cuando {info.de} dé el equipo por terminado, quedará cedido y ya no se podrá cambiar.
                </p>
              </div>
            )}
            <form
              className="nube-form"
              onSubmit={(e) => {
                e.preventDefault();
                void aceptar();
              }}
            >
              {correoSesion ? (
                <p className="nube-texto">Has entrado como {correoSesion}.</p>
              ) : (
                <>
                  <p className="proyectos-sub">{modo === "nueva" ? "Crea tu cuenta de Galileo" : "Entra con tu cuenta de Galileo"}</p>
                  {modo === "nueva" && (
                    <label className="campo">
                      <span>Tu nombre (lo verán los demás)</span>
                      <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} required autoComplete="name" />
                    </label>
                  )}
                  <label className="campo">
                    <span>Correo</span>
                    <input type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} required autoComplete={modo === "nueva" ? "email" : "username"} />
                  </label>
                  <label className="campo">
                    <span>{modo === "nueva" ? "Contraseña (8 letras o números como mínimo)" : "Contraseña"}</span>
                    <input
                      type="password"
                      value={clave}
                      onChange={(e) => setClave(e.target.value)}
                      required
                      minLength={modo === "nueva" ? 8 : undefined}
                      autoComplete={modo === "nueva" ? "new-password" : "current-password"}
                    />
                  </label>
                </>
              )}
              <label className="aceptar-casilla">
                <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} required />
                <span>
                  He leído y acepto las{" "}
                  <a href="/condiciones" target="_blank" rel="noopener">
                    condiciones de uso
                  </a>{" "}
                  y la{" "}
                  <a href="/privacidad" target="_blank" rel="noopener">
                    privacidad
                  </a>
                  . Lo que grabe o suba en el equipo lo
                  verán sus músicos, y lo que vea del equipo no saldrá de él.
                </span>
              </label>
              {info.obra && (
                <label className="aceptar-casilla">
                  <input type="checkbox" checked={dono} onChange={(e) => setDono(e.target.checked)} required />
                  <span>
                    {TEXTO_DONACION}{" "}
                    <a href="/condiciones#obra-voluntaria" target="_blank" rel="noopener">
                      Más detalle
                    </a>
                    .
                  </span>
                </label>
              )}
              <button type="submit" className="boton-principal ancho" disabled={haciendo || !acepto || (!!info.obra && !dono)}>
                {haciendo ? "Entrando en el equipo…" : correoSesion ? "Entrar en el equipo" : modo === "nueva" ? "Crear mi cuenta y entrar" : "Entrar en el equipo"}
              </button>
              {error && <p className="nube-error">{error}</p>}
              {!correoSesion && (
                <button
                  type="button"
                  className="boton-texto suave"
                  onClick={() => {
                    setModo(modo === "nueva" ? "entrar" : "nueva");
                    setError(null);
                  }}
                >
                  {modo === "nueva" ? "Ya tengo cuenta en Galileo" : "No tengo cuenta: crearla"}
                </button>
              )}
            </form>
          </>
        )}
      </section>
    </main>
  );
}
