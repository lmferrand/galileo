"use client";

// «Proyectos»: canciones compartidas con otros músicos. Quien crea un proyecto pone una de sus
// canciones como base e invita a cada músico con un enlace personal (con él se crea la cuenta y
// entra). Cada uno baja la base a su aparato y la abre como una canción más.

import { useCallback, useEffect, useState } from "react";
import { entrar, nube, salir, sesionActual } from "@/lib/nube/cliente";
import { subirCancion } from "@/lib/nube/subir";
import { ID_EJEMPLO } from "@/lib/pistas/ejemplo";
import { formatoTiempo, type Cancion } from "@/lib/pistas/tipos";
import {
  anularInvitacion,
  bajarBase,
  borrarProyecto,
  crearProyecto,
  enlaceDe,
  idLocal,
  invitar,
  listarProyectos,
  salirDelProyecto,
  verProyecto,
  type Invitacion,
  type Miembro,
  type Proyecto,
  type ProyectoEnLista,
} from "@/lib/proyectos/cliente";

interface Props {
  canciones: Cancion[];
  /** Abrir directamente este proyecto (al volver de una invitación) */
  abrirPid: string | null;
  onCambio: () => Promise<void> | void;
  onAbrir: (c: Cancion) => void;
}

type Vista = { tipo: "lista" } | { tipo: "nuevo" } | { tipo: "proyecto"; pid: string };
type Detalle = { proyecto: Proyecto; miembros: Miembro[]; invitaciones: Invitacion[] };

const fecha = (t: number) => new Date(t).toLocaleDateString("es-ES", { day: "numeric", month: "short" });

export default function Proyectos({ canciones, abrirPid, onCambio, onAbrir }: Props) {
  const [sesion, setSesion] = useState<{ uid: string; correo: string; nombre: string } | null | undefined>(undefined);
  const [vista, setVista] = useState<Vista>(abrirPid ? { tipo: "proyecto", pid: abrirPid } : { tipo: "lista" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const deSesion = (s: Awaited<ReturnType<typeof sesionActual>>) =>
      s ? { uid: s.user.id, correo: s.user.email ?? "", nombre: String(s.user.user_metadata?.nombre ?? "") } : null;
    sesionActual().then((s) => setSesion(deSesion(s)));
    const { data } = nube().auth.onAuthStateChange((_e, s) => setSesion(deSesion(s)));
    return () => data.subscription.unsubscribe();
  }, []);

  if (sesion === undefined) return null;
  if (!sesion) return <Entrar />;

  const irA = (v: Vista) => {
    setError(null);
    setVista(v);
  };

  return (
    <section className="tarjeta nube proyectos" aria-label="Tus proyectos">
      {error && <p className="nube-error">{error}</p>}
      {vista.tipo === "lista" && <Lista correo={sesion.correo} onAbrir={(pid) => irA({ tipo: "proyecto", pid })} onNuevo={() => irA({ tipo: "nuevo" })} />}
      {vista.tipo === "nuevo" && (
        <Nuevo
          canciones={canciones}
          nombreCuenta={sesion.nombre}
          onCreado={async (p) => {
            await onCambio();
            irA({ tipo: "proyecto", pid: p.id });
          }}
          onVolver={() => irA({ tipo: "lista" })}
        />
      )}
      {vista.tipo === "proyecto" && (
        <DeProyecto
          key={vista.pid}
          pid={vista.pid}
          yo={sesion.uid}
          canciones={canciones}
          onVolver={() => irA({ tipo: "lista" })}
          onAbrir={async (c) => {
            await onCambio();
            onAbrir(c);
          }}
        />
      )}
    </section>
  );
}

/** Sin sesión: entrar con la cuenta de Galileo */
function Entrar() {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [entrando, setEntrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="tarjeta nube" aria-label="Proyectos">
      <p className="nube-titulo">Proyectos con otros músicos</p>
      <p className="nube-texto">
        Una canción base y los músicos que invites, cada uno desde donde esté. Entra con tu cuenta de Galileo; si te han invitado, abre el
        enlace que te mandaron.
      </p>
      <form
        className="nube-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setEntrando(true);
          setError(null);
          try {
            await entrar(correo, clave);
            setClave("");
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setEntrando(false);
          }
        }}
      >
        <label className="campo">
          <span>Correo</span>
          <input type="email" autoComplete="username" value={correo} onChange={(e) => setCorreo(e.target.value)} required />
        </label>
        <label className="campo">
          <span>Contraseña</span>
          <input type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required />
        </label>
        <button type="submit" className="boton-secundario ancho" disabled={entrando}>
          {entrando ? "Entrando…" : "Entrar"}
        </button>
        {error && <p className="nube-error">{error}</p>}
      </form>
    </section>
  );
}

function Lista({ correo, onAbrir, onNuevo }: { correo: string; onAbrir: (pid: string) => void; onNuevo: () => void }) {
  const [lista, setLista] = useState<ProyectoEnLista[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = useCallback(async () => {
    try {
      setLista(await listarProyectos());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  return (
    <>
      <div className="nube-cabeza">
        <p className="nube-titulo">Tus proyectos</p>
        <button type="button" className="boton-texto suave" onClick={() => salir()}>
          Salir
        </button>
      </div>
      <p className="nube-texto">Has entrado como {correo}. Una canción base y los músicos que invites: cada uno graba su parte desde donde esté.</p>
      {error && <p className="nube-error">{error}</p>}
      {lista === null && !error && <p className="nube-texto suave">Cargando…</p>}
      {lista !== null && lista.length === 0 && <p className="nube-texto suave">Todavía no tienes proyectos.</p>}
      {lista !== null && lista.length > 0 && (
        <ul className="proyectos-lista">
          {lista.map((p) => (
            <li key={p.id}>
              <button type="button" className="proyecto-fila" onClick={() => onAbrir(p.id)}>
                <span className="nube-fila-textos">
                  <span className="nube-nombre">{p.nombre}</span>
                  <span className="nube-datos">
                    {p.cancion.nombre} · {p.musicos === 1 ? "1 músico" : `${p.musicos} músicos`}
                    {p.rol === "dueno" ? " · tuyo" : ""}
                  </span>
                </span>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="boton-principal ancho" onClick={onNuevo}>
        Nuevo proyecto
      </button>
    </>
  );
}

function Nuevo({
  canciones,
  nombreCuenta,
  onCreado,
  onVolver,
}: {
  canciones: Cancion[];
  nombreCuenta: string;
  onCreado: (p: Proyecto) => void;
  onVolver: () => void;
}) {
  const elegibles = canciones.filter((c) => c.id !== ID_EJEMPLO && !c.proyecto);
  const [nombre, setNombre] = useState("");
  const [miNombre, setMiNombre] = useState(nombreCuenta);
  const [cancionId, setCancionId] = useState<string | null>(null);
  const [haciendo, setHaciendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="nube-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const c = elegibles.find((x) => x.id === cancionId);
        if (!c) return setError("Elige la canción base.");
        setError(null);
        try {
          // La base sale de tu nube: si la canción aún no está, se sube primero
          if (!c.nube) {
            setHaciendo("Subiendo la canción a tu nube… 0 %");
            await subirCancion(c, (f) => setHaciendo(`Subiendo la canción a tu nube… ${Math.round(f * 100)} %`));
          }
          setHaciendo("Creando el proyecto…");
          onCreado(await crearProyecto(nombre, c.id, miNombre));
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setHaciendo(null);
        }
      }}
    >
      <button type="button" className="boton-texto suave proyecto-volver" onClick={onVolver}>
        ‹ Tus proyectos
      </button>
      <p className="proyectos-titulo">Nuevo proyecto</p>
      <label className="campo">
        <span>Nombre del proyecto</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} required placeholder="Por ejemplo, la maqueta del disco" />
      </label>
      <label className="campo">
        <span>Tu nombre (lo verán los músicos)</span>
        <input value={miNombre} onChange={(e) => setMiNombre(e.target.value)} maxLength={60} required autoComplete="name" />
      </label>
      <p className="proyectos-sub">La canción base</p>
      {elegibles.length === 0 ? (
        <p className="nube-texto suave">Primero añade una canción en el Estudio: será la base sobre la que grabe cada uno.</p>
      ) : (
        <ul className="proyectos-canciones" role="radiogroup" aria-label="La canción base">
          {elegibles.map((c) => (
            <li key={c.id}>
              <label className={`proyecto-cancion${cancionId === c.id ? " elegida" : ""}`}>
                <input type="radio" name="base" checked={cancionId === c.id} onChange={() => setCancionId(c.id)} />
                <span className="nube-fila-textos">
                  <span className="nube-nombre">{c.nombre}</span>
                  <span className="nube-datos">
                    {formatoTiempo(c.duracion)} · {c.nube ? "ya en tu nube" : "se subirá a tu nube"}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <button type="submit" className="boton-principal ancho" disabled={haciendo !== null || !cancionId}>
        {haciendo ?? "Crear el proyecto"}
      </button>
      {error && <p className="nube-error">{error}</p>}
    </form>
  );
}

function DeProyecto({
  pid,
  yo,
  canciones,
  onVolver,
  onAbrir,
}: {
  pid: string;
  yo: string;
  canciones: Cancion[];
  onVolver: () => void;
  onAbrir: (c: Cancion) => void;
}) {
  const [d, setD] = useState<Detalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bajando, setBajando] = useState<number | null>(null);
  const [para, setPara] = useState("");
  const [invitando, setInvitando] = useState(false);
  const [nueva, setNueva] = useState<Invitacion | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setD(await verProyecto(pid));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [pid]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (!d) {
    return (
      <>
        <button type="button" className="boton-texto suave proyecto-volver" onClick={onVolver}>
          ‹ Tus proyectos
        </button>
        {error ? <p className="nube-error">{error}</p> : <p className="nube-texto suave">Cargando…</p>}
      </>
    );
  }

  const { proyecto: p, miembros, invitaciones } = d;
  const soyDueno = p.dueno === yo;
  const enAparato = canciones.some((c) => c.id === idLocal(p.id));

  const abrir = async () => {
    setError(null);
    setBajando(0);
    try {
      onAbrir(await bajarBase(p, setBajando));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBajando(null);
    }
  };

  const mandar = async (inv: Invitacion) => {
    const url = enlaceDe(inv.token);
    const texto = `${inv.de} te invita al proyecto «${inv.proyecto}» en Galileo`;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (/iPhone|iPad|Android/i.test(navigator.userAgent) && nav.share) {
      try {
        await nav.share({ title: "Galileo", text: texto, url });
        return;
      } catch (e) {
        if ((e as DOMException)?.name === "AbortError") return;
      }
    }
    await copiar(inv.token);
  };
  const copiar = async (token: string) => {
    try {
      await navigator.clipboard.writeText(enlaceDe(token));
      setCopiado(token);
      setTimeout(() => setCopiado((c) => (c === token ? null : c)), 1800);
    } catch {
      setError("No se ha podido copiar: mantén pulsado el enlace para copiarlo.");
    }
  };

  return (
    <>
      <button type="button" className="boton-texto suave proyecto-volver" onClick={onVolver}>
        ‹ Tus proyectos
      </button>
      <p className="proyectos-titulo">{p.nombre}</p>
      <p className="nube-datos">
        Canción base: {p.cancion.nombre} · {formatoTiempo(p.cancion.duracion)}
      </p>
      <button type="button" className="boton-principal ancho" onClick={() => void abrir()} disabled={bajando !== null}>
        {bajando !== null ? `Bajando la canción… ${Math.round(bajando * 100)} %` : enAparato ? "Abrir la canción" : "Bajar y abrir la canción"}
      </button>
      {error && <p className="nube-error">{error}</p>}

      <p className="proyectos-sub">Músicos</p>
      <ul className="proyectos-musicos">
        {miembros.map((m) => (
          <li key={m.uid}>
            <span className="proyecto-inicial" aria-hidden="true">
              {m.nombre.slice(0, 1).toUpperCase()}
            </span>
            <span className="nube-fila-textos">
              <span className="nube-nombre">
                {m.nombre}
                {m.uid === yo ? " (tú)" : ""}
              </span>
              <span className="nube-datos">{m.rol === "dueno" ? "Creó el proyecto" : `Desde el ${fecha(m.desde)}`}</span>
            </span>
          </li>
        ))}
      </ul>

      {soyDueno && (
        <>
          <p className="proyectos-sub">Invitar a un músico</p>
          <form
            className="proyecto-invitar"
            onSubmit={async (e) => {
              e.preventDefault();
              setInvitando(true);
              setError(null);
              try {
                const inv = await invitar(p.id, para);
                setNueva(inv);
                setPara("");
                await cargar();
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setInvitando(false);
              }
            }}
          >
            <label className="campo">
              <span>Su nombre (para acordarte de quién es)</span>
              <input value={para} onChange={(e) => setPara(e.target.value)} maxLength={60} placeholder="Por ejemplo, Marta (bajo)" />
            </label>
            <button type="submit" className="boton-secundario ancho" disabled={invitando}>
              {invitando ? "Creando la invitación…" : "Crear su invitación"}
            </button>
          </form>
          {nueva && (
            <div className="proyecto-enlace" role="status">
              <p className="nube-texto">
                Mándale este enlace{nueva.para ? ` a ${nueva.para}` : ""}: con él crea su cuenta y entra en el proyecto. Vale para una sola persona y
                caduca en dos semanas.
              </p>
              <code>{enlaceDe(nueva.token)}</code>
              <div className="nube-acciones">
                <button type="button" className="chip" onClick={() => void mandar(nueva)}>
                  Enviar
                </button>
                <button type="button" className="chip" onClick={() => void copiar(nueva.token)}>
                  {copiado === nueva.token ? "Copiado" : "Copiar"}
                </button>
              </div>
            </div>
          )}
          {invitaciones.length > 0 && (
            <>
              <p className="proyectos-sub">Invitaciones sin usar</p>
              <ul className="nube-lista">
                {invitaciones.map((i) => (
                  <li key={i.token}>
                    <span className="nube-fila-textos">
                      <span className="nube-nombre">{i.para || "Sin nombre"}</span>
                      <span className="nube-datos">{i.caducada ? "Caducada" : `Caduca el ${fecha(i.caduca)}`}</span>
                    </span>
                    <span className="nube-acciones">
                      <button type="button" className="chip" onClick={() => void copiar(i.token)}>
                        {copiado === i.token ? "Copiado" : "Copiar"}
                      </button>
                      <button
                        type="button"
                        className="boton-texto suave"
                        onClick={async () => {
                          try {
                            await anularInvitacion(p.id, i.token);
                            if (nueva?.token === i.token) setNueva(null);
                            await cargar();
                          } catch (e) {
                            setError((e as Error).message);
                          }
                        }}
                      >
                        Anular
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      <div className="proyecto-pie">
        {confirmar ? (
          <span className="biblioteca-confirmar">
            <span className="nube-texto">{soyDueno ? "¿Borrar el proyecto para todos?" : "¿Salir del proyecto?"}</span>
            <button
              type="button"
              className="boton-texto peligro"
              onClick={async () => {
                try {
                  if (soyDueno) await borrarProyecto(p.id);
                  else await salirDelProyecto(p.id);
                  onVolver();
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              {soyDueno ? "Borrar" : "Salir"}
            </button>
            <button type="button" className="boton-texto" onClick={() => setConfirmar(false)}>
              No
            </button>
          </span>
        ) : (
          <button type="button" className="boton-texto peligro" onClick={() => setConfirmar(true)}>
            {soyDueno ? "Borrar el proyecto" : "Salir del proyecto"}
          </button>
        )}
      </div>
    </>
  );
}
