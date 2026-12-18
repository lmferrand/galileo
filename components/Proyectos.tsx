"use client";

// «Equipos»: canciones compartidas con otros músicos. Quien crea un equipo pone una de sus canciones
// como base, añade las que quiera después (solo él) e invita a cada músico con un enlace personal (con
// él se crea la cuenta y entra en el equipo, con todas sus canciones). Cada uno baja la canción que
// quiere trabajar a su aparato y la abre como una canción más.

import { useCallback, useEffect, useState } from "react";
import { BotonChat } from "./ChatEquipo";
import { entrar, nube, salir, sesionActual } from "@/lib/nube/cliente";
import { subirCancion } from "@/lib/nube/subir";
import { ID_EJEMPLO } from "@/lib/pistas/ejemplo";
import { formatoTiempo, type Cancion } from "@/lib/pistas/tipos";
import { colorDe, iniciales, useGenteEquipo } from "@/lib/proyectos/sala";
import {
  anadirCancionAlEquipo,
  anularInvitacion,
  bajarBase,
  borrarProyecto,
  crearProyecto,
  enlaceDe,
  idLocal,
  invitar,
  listarProyectos,
  marcarObra,
  quitarCancionDelEquipo,
  salirDelProyecto,
  terminarEquipo,
  verProyecto,
  type Invitacion,
  type Miembro,
  type Proyecto,
  type ProyectoEnLista,
} from "@/lib/proyectos/cliente";
import { DONACION, VERSION_DONACION } from "@/lib/legal";

interface Props {
  canciones: Cancion[];
  /** Abrir directamente este proyecto (al volver de una invitación) */
  abrirPid: string | null;
  onCambio: () => Promise<void> | void;
  onAbrir: (c: Cancion) => void;
}

type Vista = { tipo: "lista" } | { tipo: "nuevo" } | { tipo: "proyecto"; pid: string };
type Detalle = { proyecto: Proyecto; equipo?: Proyecto; canciones?: Proyecto[]; miembros: Miembro[]; invitaciones: Invitacion[]; canalEquipo?: string };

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
    <section className="tarjeta nube proyectos" aria-label="Tus equipos">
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
    <section className="tarjeta nube" aria-label="Equipos">
      <p className="nube-titulo">Equipos con otros músicos</p>
      <p className="nube-texto">
        Tus canciones y los músicos que invites, cada uno desde donde esté. Entra con tu cuenta de Galileo; si te han invitado, abre el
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
        <p className="nube-titulo">Tus equipos</p>
        <button type="button" className="boton-texto suave" onClick={() => salir()}>
          Salir
        </button>
      </div>
      <p className="nube-texto">Has entrado como {correo}. Cada equipo tiene sus canciones y sus músicos: cada uno graba su parte desde donde esté.</p>
      {error && <p className="nube-error">{error}</p>}
      {lista === null && !error && <p className="nube-texto suave">Cargando…</p>}
      {lista !== null && lista.length === 0 && <p className="nube-texto suave">Todavía no tienes equipos.</p>}
      {lista !== null && lista.length > 0 && (
        <ul className="proyectos-lista">
          {lista.map((p) => (
            <li key={p.id}>
              <button type="button" className="proyecto-fila" onClick={() => onAbrir(p.id)}>
                <span className="nube-fila-textos">
                  <span className="nube-nombre">{p.nombre}</span>
                  <span className="nube-datos">
                    {p.canciones === 1 ? (p.sinCancion ? "1 canción" : p.cancion.nombre) : `${p.canciones ?? 1} canciones`} ·{" "}
                    {p.musicos === 1 ? "1 músico" : `${p.musicos} músicos`}
                    {p.rol === "dueno" ? " · tuyo" : ""}
                    {p.obra ? " · obra voluntaria" : ""}
                    {p.terminado ? " · terminado" : ""}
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
        Nuevo equipo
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
        if (!c) return setError("Elige la primera canción.");
        setError(null);
        try {
          // La base sale de tu nube: si la canción aún no está, se sube primero
          if (!c.nube) {
            setHaciendo("Subiendo la canción a tu nube… 0 %");
            await subirCancion(c, (f) => setHaciendo(`Subiendo la canción a tu nube… ${Math.round(f * 100)} %`));
          }
          setHaciendo("Creando el equipo…");
          onCreado(await crearProyecto(nombre, c.id, miNombre));
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setHaciendo(null);
        }
      }}
    >
      <button type="button" className="boton-texto suave proyecto-volver" onClick={onVolver}>
        ‹ Tus equipos
      </button>
      <p className="proyectos-titulo">Nuevo equipo</p>
      <label className="campo">
        <span>Nombre del equipo</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} required placeholder="Por ejemplo, la maqueta del disco" />
      </label>
      <label className="campo">
        <span>Tu nombre (lo verán los músicos)</span>
        <input value={miNombre} onChange={(e) => setMiNombre(e.target.value)} maxLength={60} required autoComplete="name" />
      </label>
      <p className="proyectos-sub">La primera canción</p>
      <p className="nube-texto suave">Luego puedes añadir más desde el equipo.</p>
      {elegibles.length === 0 ? (
        <p className="nube-texto suave">Primero añade una canción en el Estudio: será la base sobre la que grabe cada uno.</p>
      ) : (
        <ul className="proyectos-canciones" role="radiogroup" aria-label="La primera canción">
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
        {haciendo ?? "Crear el equipo"}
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
  // La canción que se está bajando para abrirla, y cuánto lleva
  const [bajando, setBajando] = useState<{ pid: string; f: number } | null>(null);
  const [para, setPara] = useState("");
  const [invitando, setInvitando] = useState(false);
  const [nueva, setNueva] = useState<Invitacion | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  // Añadir otra canción (solo el dueño) y quitar una (con su confirmación)
  const [anadiendo, setAnadiendo] = useState(false);
  const [quitando, setQuitando] = useState<string | null>(null);
  // Obra voluntaria y darlo por terminado (solo el dueño)
  const [cambiandoObra, setCambiandoObra] = useState(false);
  /** Lo que se acaba de tocar, mientras contesta el servidor (para que la casilla cambie al momento) */
  const [obraTocada, setObraTocada] = useState<boolean | null>(null);
  const [terminando, setTerminando] = useState(false);
  const [palabra, setPalabra] = useState("");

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
  // Quién está ahora en el equipo y en qué canción (se escucha su canal, sin entrar uno mismo)
  const { aparatos: conectados, enviar: enviarAlEquipo } = useGenteEquipo(d?.canalEquipo ?? null);

  if (!d) {
    return (
      <>
        <button type="button" className="boton-texto suave proyecto-volver" onClick={onVolver}>
          ‹ Tus equipos
        </button>
        {error ? <p className="nube-error">{error}</p> : <p className="nube-texto suave">Cargando…</p>}
      </>
    );
  }

  const { miembros, invitaciones } = d;
  // (el equipo: si se abrió desde una de sus canciones, el servidor da también el equipo)
  const p = d.equipo ?? d.proyecto;
  const lasCanciones = d.canciones ?? (p.sinCancion ? [] : [p]);
  const soyDueno = p.dueno === yo;
  /** Terminado: se ve y se oye, pero ya no se cambia nada */
  const cerrado = !!p.terminado;
  /** En una obra voluntaria: los músicos que aún no han aceptado la donación (sin ellos no se termina) */
  const sinAceptar = p.obra ? miembros.filter((m) => m.rol !== "dueno" && m.donacion?.version !== VERSION_DONACION) : [];
  /** Los que están dentro de cada canción (una vez cada uno, aunque tenga dos aparatos) */
  const dentroDe = (pid: string) => [...new Map(conectados.filter((a) => a.cancion === pid).map((a) => [a.uid, a])).values()];
  const conectado = new Set(conectados.map((a) => a.uid));

  const abrir = async (c: Proyecto) => {
    setError(null);
    setBajando({ pid: c.id, f: 0 });
    try {
      onAbrir(await bajarBase(c, (f) => setBajando({ pid: c.id, f }), p.nombre));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBajando(null);
    }
  };

  const mandar = async (inv: Invitacion) => {
    const url = enlaceDe(inv.token);
    const texto = `${inv.de} te invita al equipo «${inv.proyecto}» en Galileo`;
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
        ‹ Tus equipos
      </button>
      <div className="equipo-titulo">
        <p className="proyectos-titulo">{p.nombre}</p>
        <BotonChat
          chat={{
            pid: p.id,
            eid: p.id,
            yo,
            dueno: p.dueno,
            soloLeer: cerrado ? "Equipo terminado: el chat ya solo se lee." : undefined,
            enviarDirecto: (o) => enviarAlEquipo(o, miembros.find((m) => m.uid === yo)?.nombre || "Alguien"),
          }}
        />
      </div>
      {(p.obra || cerrado) && (
        <div className={`equipo-estado${cerrado ? " cerrado" : ""}`}>
          {p.obra && (
            <p>
              <strong>Obra voluntaria.</strong> Lo que se graba y se crea aquí se dona a {DONACION.entidad}.
            </p>
          )}
          {cerrado && (
            <p>
              <strong>Terminado el {fecha(p.terminado!)}.</strong> {p.obra ? "Lo grabado ya está cedido. " : ""}Se puede escuchar, pero ya no se graba, ni se edita, ni se añade ni se
              quita nada.
            </p>
          )}
        </div>
      )}
      {error && <p className="nube-error">{error}</p>}

      <p className="proyectos-sub">Canciones</p>
      <ul className="proyectos-lista equipo-canciones">
        {lasCanciones.map((c) => {
          const enAparato = canciones.some((x) => x.id === idLocal(c.id));
          const esta = bajando?.pid === c.id;
          const dentro = dentroDe(c.id);
          return (
            <li key={c.id}>
              <div className="equipo-cancion">
                <button type="button" className="proyecto-fila" onClick={() => void abrir(c)} disabled={bajando !== null}>
                  <span
                    className={`equipo-funda${c.cancion.caratula ? " con-caratula" : ""}`}
                    style={c.cancion.caratula ? { backgroundImage: `url(${c.cancion.caratula})` } : undefined}
                    aria-hidden="true"
                  />
                  <span className="nube-fila-textos">
                    <span className="nube-nombre">{c.cancion.nombre}</span>
                    <span className="nube-datos">
                      {esta
                        ? `Bajando… ${Math.round((bajando?.f ?? 0) * 100)} %`
                        : `${formatoTiempo(c.cancion.duracion)} · ${enAparato ? "en tu aparato" : "se baja al abrirla"}`}
                    </span>
                  </span>
                  {dentro.length > 0 && (
                    <span className="ce-caras" aria-label={`Dentro ahora: ${dentro.map((a) => (a.uid === yo ? "tú" : a.nombre)).join(", ")}`}>
                      {dentro.map((a) => (
                        <span key={a.uid} className="sala-cara" style={{ background: colorDe(a.uid) }} title={a.uid === yo ? "Tú" : a.nombre} aria-hidden="true">
                          {iniciales(a.nombre)}
                        </span>
                      ))}
                    </span>
                  )}
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </button>
                {soyDueno && !cerrado && lasCanciones.length > 1 && quitando !== c.id && (
                  <button type="button" className="boton-texto suave equipo-quitar" onClick={() => setQuitando(c.id)} aria-label={`Quitar ${c.cancion.nombre} del equipo`}>
                    Quitar
                  </button>
                )}
              </div>
              {quitando === c.id && (
                <span className="biblioteca-confirmar equipo-confirmar">
                  <span className="nube-texto">¿Quitar «{c.cancion.nombre}» del equipo, con sus tomas, partituras y mezcla, para todos?</span>
                  <button
                    type="button"
                    className="boton-texto peligro"
                    onClick={async () => {
                      try {
                        await quitarCancionDelEquipo(p.id, c.id);
                        setQuitando(null);
                        await cargar();
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  >
                    Quitar
                  </button>
                  <button type="button" className="boton-texto" onClick={() => setQuitando(null)}>
                    No
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {soyDueno &&
        !cerrado &&
        (anadiendo ? (
          <AnadirCancion
            canciones={canciones}
            pid={p.id}
            onHecho={async () => {
              setAnadiendo(false);
              await cargar();
            }}
            onCancelar={() => setAnadiendo(false)}
          />
        ) : (
          <button type="button" className="boton-secundario ancho equipo-anadir" onClick={() => setAnadiendo(true)}>
            ＋ Añadir canción
          </button>
        ))}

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
              <span className="nube-datos">
                {m.rol === "dueno" ? "Creó el equipo" : `Desde el ${fecha(m.desde)}`}
                {p.obra && m.rol !== "dueno" && (m.donacion?.version === VERSION_DONACION ? " · aceptó la donación" : " · falta que acepte la donación")}
                {conectado.has(m.uid) && <span className="equipo-conectado"> · conectado ahora</span>}
              </span>
            </span>
          </li>
        ))}
      </ul>

      {soyDueno && !cerrado && (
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
                Mándale este enlace{nueva.para ? ` a ${nueva.para}` : ""}: con él crea su cuenta y entra en el equipo, con todas sus canciones. Vale
                para una sola persona y caduca en dos semanas.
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

      {soyDueno && !cerrado && (
        <>
          <p className="proyectos-sub">Obra voluntaria</p>
          <label className="aceptar-casilla equipo-obra">
            <input
              type="checkbox"
              checked={obraTocada ?? !!p.obra}
              disabled={cambiandoObra}
              onChange={async (e) => {
                const si = e.target.checked;
                setObraTocada(si);
                setCambiandoObra(true);
                setError(null);
                try {
                  await marcarObra(p.id, si);
                  await cargar();
                } catch (err) {
                  setError((err as Error).message);
                } finally {
                  setObraTocada(null);
                  setCambiandoObra(false);
                }
              }}
            />
            <span>
              Lo que se grabe y se cree en este equipo se dona, sin cobrar, a {DONACION.entidad} ({DONACION.comun}). Cada músico tendrá que aceptarlo para entrar, y los que
              ya están, al volver a abrirlo.
            </span>
          </label>

          <p className="proyectos-sub">Dar por terminado</p>
          {terminando && sinAceptar.length > 0 ? (
            <div className="mis-datos-confirmar equipo-terminar">
              <p className="nube-texto">
                Falta que acepten la donación: {sinAceptar.map((m) => m.nombre || "un músico").join(", ")}. Lo verán al abrir el equipo. Hasta que la acepten o salgan del
                equipo, no se puede dar por terminado: nadie cede lo suyo sin haberlo aceptado.
              </p>
              <button type="button" className="boton-texto suave ancho" onClick={() => setTerminando(false)}>
                Entendido
              </button>
            </div>
          ) : terminando ? (
            <div className="mis-datos-confirmar equipo-terminar">
              <p className="nube-texto">
                Para todos y para siempre: ya no se podrá grabar, editar, añadir ni quitar nada, ni entrará nadie más (las invitaciones sin usar se anulan). Se podrá seguir
                escuchando. {p.obra ? `Lo grabado quedará cedido a ${DONACION.entidad}.` : ""} No se puede deshacer.
              </p>
              <label className="campo">
                <span>Escribe TERMINAR para confirmar</span>
                <input value={palabra} onChange={(e) => setPalabra(e.target.value)} autoComplete="off" autoCapitalize="characters" />
              </label>
              <button
                type="button"
                className="boton-principal ancho mis-datos-peligro"
                disabled={palabra.trim().toUpperCase() !== "TERMINAR"}
                onClick={async () => {
                  setError(null);
                  try {
                    await terminarEquipo(p.id, "TERMINAR");
                    setTerminando(false);
                    setPalabra("");
                    await cargar();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Dar el equipo por terminado
              </button>
              <button
                type="button"
                className="boton-texto suave ancho"
                onClick={() => {
                  setTerminando(false);
                  setPalabra("");
                }}
              >
                No, todavía no
              </button>
            </div>
          ) : (
            <button type="button" className="boton-secundario ancho" onClick={() => setTerminando(true)}>
              Dar el equipo por terminado…
            </button>
          )}
        </>
      )}

      <div className="proyecto-pie">
        {confirmar ? (
          <span className="biblioteca-confirmar">
            <span className="nube-texto">{soyDueno ? "¿Borrar el equipo, con todas sus canciones, para todos?" : "¿Salir del equipo?"}</span>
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
            {soyDueno ? "Borrar el equipo" : "Salir del equipo"}
          </button>
        )}
      </div>
    </>
  );
}

/** El dueño elige otra de sus canciones para el equipo (si no está en su nube, se sube antes) */
function AnadirCancion({ canciones, pid, onHecho, onCancelar }: { canciones: Cancion[]; pid: string; onHecho: () => void; onCancelar: () => void }) {
  const elegibles = canciones.filter((c) => c.id !== ID_EJEMPLO && !c.proyecto);
  const [cancionId, setCancionId] = useState<string | null>(null);
  const [haciendo, setHaciendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="nube-form equipo-anadir-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const c = elegibles.find((x) => x.id === cancionId);
        if (!c) return setError("Elige la canción.");
        setError(null);
        try {
          if (!c.nube) {
            setHaciendo("Subiendo la canción a tu nube… 0 %");
            await subirCancion(c, (f) => setHaciendo(`Subiendo la canción a tu nube… ${Math.round(f * 100)} %`));
          }
          setHaciendo("Añadiéndola al equipo…");
          await anadirCancionAlEquipo(pid, c.id);
          onHecho();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setHaciendo(null);
        }
      }}
    >
      <p className="proyectos-sub">Añadir una canción</p>
      {elegibles.length === 0 ? (
        <p className="nube-texto suave">Primero añade la canción en el Estudio.</p>
      ) : (
        <ul className="proyectos-canciones" role="radiogroup" aria-label="La canción que añades">
          {elegibles.map((c) => (
            <li key={c.id}>
              <label className={`proyecto-cancion${cancionId === c.id ? " elegida" : ""}`}>
                <input type="radio" name="anadir" checked={cancionId === c.id} onChange={() => setCancionId(c.id)} />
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
        {haciendo ?? "Añadir al equipo"}
      </button>
      <button type="button" className="boton-texto suave" onClick={onCancelar} disabled={haciendo !== null}>
        Cancelar
      </button>
      {error && <p className="nube-error">{error}</p>}
    </form>
  );
}
