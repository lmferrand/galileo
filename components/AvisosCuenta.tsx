"use client";

// Lo que se pregunta a la cuenta, en cualquier pantalla de Galileo:
// - aceptar las condiciones y la privacidad de ahora, una vez (si no, se sale de la cuenta);
// - cada permiso la primera vez que hace falta (lib/cuenta/cliente: asegurarPermiso), diciendo qué sale
//   del aparato y quién lo verá;
// - la donación de un equipo de obra voluntaria, al abrirlo sin haberla aceptado (lib/proyectos/cliente).
// En /condiciones, /privacidad y /invitacion no se pregunta nada (ahí se leen o se aceptan).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { nube, salir, sesionActual } from "@/lib/nube/cliente";
import { aceptarCondiciones, haAceptado, registrarPedidor } from "@/lib/cuenta/cliente";
import { DONACION, TEXTO_DONACION, type Permiso } from "@/lib/legal";
import { registrarPedidorDonacion, type Proyecto } from "@/lib/proyectos/cliente";

const TEXTO: Record<Permiso, { titulo: string; cuerpo: string[]; casilla?: string; si: string }> = {
  nube: {
    titulo: "Subir tus canciones a tu nube",
    cuerpo: [
      "Para tenerlas también en tus otros aparatos, Galileo guarda tus canciones y sus pistas en tu nube.",
      "Ahí solo las ves tú. Puedes borrarlas, o borrar tu cuenta con todo, cuando quieras.",
    ],
    casilla: "Las canciones que subo son mías o tengo permiso para usarlas.",
    si: "Sí, súbelas",
  },
  equipo: {
    titulo: "Trabajar en equipo",
    cuerpo: [
      "En un equipo, lo que grabas, subes o escribes (tomas, partituras, comentarios, mensajes del chat, la mezcla y la edición) lo ven y lo oyen sus músicos. Ellos ven también cuándo estás conectado y en qué canción.",
      "Nadie de fuera del equipo puede verlo.",
    ],
    casilla: "Lo que suba es mío o tengo permiso para usarlo, y lo que vea u oiga del equipo no saldrá de él.",
    si: "De acuerdo",
  },
  camara: {
    titulo: "Tu cámara y tu micro en la llamada",
    cuerpo: [
      "Tu imagen y tu voz llegarán en directo a los músicos del equipo que estén conectados.",
      "No se graban ni se guardan en ningún sitio, y puedes apagarlas cuando quieras.",
    ],
    si: "De acuerdo",
  },
};

/** Sitios donde no se pregunta nada */
const LIBRE = /^\/(condiciones|privacidad|invitacion)(\/|$)/;

export default function AvisosCuenta() {
  const ruta = usePathname() ?? "/";
  const [usuario, setUsuario] = useState<User | null>(null);
  const [pregunta, setPregunta] = useState<{ permiso: Permiso; responder: (si: boolean) => void } | null>(null);
  const [donacion, setDonacion] = useState<{ equipo: Proyecto; responder: (si: boolean) => void } | null>(null);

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

  useEffect(() => {
    registrarPedidor((permiso) => new Promise<boolean>((responder) => setPregunta({ permiso, responder })));
    registrarPedidorDonacion((equipo) => new Promise<boolean>((responder) => setDonacion({ equipo, responder })));
    return () => {
      registrarPedidor(null);
      registrarPedidorDonacion(null);
    };
  }, []);

  if (LIBRE.test(ruta)) return null;
  if (usuario && !haAceptado(usuario)) return <Aceptar />;
  if (pregunta)
    return (
      <PedirPermiso
        key={pregunta.permiso}
        permiso={pregunta.permiso}
        responder={(si) => {
          pregunta.responder(si);
          setPregunta(null);
        }}
      />
    );
  if (donacion)
    return (
      <PedirDonacion
        key={donacion.equipo.id}
        equipo={donacion.equipo}
        responder={(si) => {
          donacion.responder(si);
          setDonacion(null);
        }}
      />
    );
  return null;
}

function Ventana({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div className="hoja-fondo aviso-cuenta-fondo">
      <div ref={ref} className="hoja aviso-cuenta" role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1}>
        <h2>{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

function Aceptar() {
  const [casilla, setCasilla] = useState(false);
  const [haciendo, setHaciendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Ventana titulo="Condiciones y privacidad">
      <p>Antes de seguir, lee cómo trata Galileo lo tuyo y acéptalo. En corto:</p>
      <ul>
        <li>Lo que subes y grabas es tuyo. Lo ves tú y, si lo haces en un equipo, sus músicos. Nadie más.</li>
        <li>Lo de un equipo es confidencial: no sale de él.</li>
        <li>En un equipo de obra voluntaria, lo que grabes se dona a {DONACION.entidad}. Se te pregunta antes de entrar.</li>
        <li>Antes de subir a tu nube, entrar en un equipo o encender la cámara, se te pide permiso.</li>
        <li>No hay publicidad y no se vende nada tuyo.</li>
        <li>Puedes descargar tus datos o borrar tu cuenta cuando quieras, en Ajustes.</li>
      </ul>
      <p className="aviso-cuenta-enlaces">
        Léelo entero: <Link href="/condiciones">Condiciones de uso</Link> y <Link href="/privacidad">Privacidad</Link>.
      </p>
      <label className="aceptar-casilla">
        <input type="checkbox" checked={casilla} onChange={(e) => setCasilla(e.target.checked)} />
        <span>He leído y acepto las condiciones de uso y la privacidad.</span>
      </label>
      <button
        type="button"
        className="boton-principal ancho"
        disabled={!casilla || haciendo}
        onClick={async () => {
          setHaciendo(true);
          setError(null);
          try {
            await aceptarCondiciones();
          } catch (e) {
            setError((e as Error).message);
            setHaciendo(false);
          }
        }}
      >
        {haciendo ? "Guardando…" : "Aceptar y seguir"}
      </button>
      <button type="button" className="boton-texto suave ancho" disabled={haciendo} onClick={() => void salir()}>
        No acepto: salir de mi cuenta
      </button>
      {error && <p className="nube-error">{error}</p>}
    </Ventana>
  );
}

function PedirPermiso({ permiso, responder }: { permiso: Permiso; responder: (si: boolean) => void }) {
  const t = TEXTO[permiso];
  const [casilla, setCasilla] = useState(!t.casilla);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") responder(false);
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [responder]);
  return (
    <Ventana titulo={t.titulo}>
      {t.cuerpo.map((p) => (
        <p key={p}>{p}</p>
      ))}
      {t.casilla && (
        <label className="aceptar-casilla">
          <input type="checkbox" checked={casilla} onChange={(e) => setCasilla(e.target.checked)} />
          <span>{t.casilla}</span>
        </label>
      )}
      <p className="aviso-cuenta-enlaces">
        Solo se pregunta esta vez; lo puedes retirar en Ajustes → «Tu cuenta y tus datos». Más en{" "}
        <a href="/privacidad" target="_blank" rel="noopener">
          Privacidad
        </a>
        .
      </p>
      <button type="button" className="boton-principal ancho" disabled={!casilla} onClick={() => responder(true)}>
        {t.si}
      </button>
      <button type="button" className="boton-texto suave ancho" onClick={() => responder(false)}>
        Ahora no
      </button>
    </Ventana>
  );
}

/** La donación de un equipo de obra voluntaria: sin aceptarla no se entra */
function PedirDonacion({ equipo, responder }: { equipo: Proyecto; responder: (si: boolean) => void }) {
  const [casilla, setCasilla] = useState(false);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") responder(false);
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [responder]);
  return (
    <Ventana titulo="Obra voluntaria">
      <p>
        «{equipo.nombre}» es una obra voluntaria: todo lo que se graba y se crea en este equipo se dona, sin cobrar, a {DONACION.entidad} ({DONACION.comun}), para que lo use sin ánimo de lucro.
      </p>
      <p>Cuando quien creó el equipo lo dé por terminado, lo grabado quedará cedido y ya no se podrá cambiar.</p>
      <label className="aceptar-casilla">
        <input type="checkbox" checked={casilla} onChange={(e) => setCasilla(e.target.checked)} />
        <span>{TEXTO_DONACION}</span>
      </label>
      <p className="aviso-cuenta-enlaces">
        Todo el detalle en{" "}
        <a href="/condiciones#obra-voluntaria" target="_blank" rel="noopener">
          Condiciones de uso
        </a>
        .
      </p>
      <button type="button" className="boton-principal ancho" disabled={!casilla} onClick={() => responder(true)}>
        Acepto y entro
      </button>
      <button type="button" className="boton-texto suave ancho" onClick={() => responder(false)}>
        Ahora no
      </button>
    </Ventana>
  );
}
