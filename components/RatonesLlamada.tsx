"use client";

// El ratón (o el dedo) de cada uno de la llamada, con sus iniciales, encima de la Mesa y de la vista de
// pistas. Mi puntero sale por los canales de datos de la llamada, medido sobre lo compartido
// (lib/proyectos/ratones); los de los demás se pintan aquí, cada uno en su sitio de mi pantalla.
//
// Se mueven fuera de React: cada fotograma acerca cada flecha a su último punto (los mensajes llegan
// unas 25 veces por segundo y alguno se pierde).

import { useEffect, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { Ventana, OyenteDatos } from "@/lib/proyectos/llamada";
import { colorDe, iniciales } from "@/lib/proyectos/sala";
import { medirPunto, puntoValido, situarPunto, type Punto } from "@/lib/proyectos/ratones";

/** Cada cuánto sale como mucho mi puntero */
const CADA_MS = 40;
/** Sin moverse tanto rato, la flecha se apaga despacio */
const QUIETO_MS = 5000;
/** Un dedo del que no llega nada en este rato ya no está tocando */
const DEDO_MS = 4000;

/** Lo que viaja: «r» de ratón; `t` ratón o dedo, `s` el orden, `c` un clic, `no` que no está */
interface Mensaje extends Partial<Punto> {
  k: "r";
  s: number;
  t?: "r" | "d";
  c?: 1;
  no?: 1;
}

interface Otro {
  s: number;
  punto: Punto | null;
  dedo: boolean;
  visto: number;
  toca: number;
  /** Dónde se pinta ahora (se acerca al punto poco a poco) */
  x: number | null;
  y: number;
}

let contador = 0;
/** Siempre crece, también si la llamada se cuelga y se vuelve a entrar o la página se recarga */
const orden = () => Date.now() * 1000 + (contador++ % 1000);

export default function RatonesLlamada({ ventanas, mandar, escuchar }: { ventanas: Ventana[]; mandar: (d: Record<string, unknown>) => void; escuchar: (f: OyenteDatos | null) => void }) {
  const otros = useRef(new Map<string, Otro>());
  const pintados = useRef(new Map<string, HTMLDivElement>());
  const conocidos = useRef(new Set<string>());
  const despertar = useRef<() => void>(() => {});

  useEffect(() => {
    conocidos.current = new Set(ventanas.filter((v) => !v.yo).map((v) => v.aparato));
    for (const ap of [...otros.current.keys()]) if (!conocidos.current.has(ap)) otros.current.delete(ap);
  }, [ventanas]);

  // Lo que llega: el último punto de cada uno
  useEffect(() => {
    escuchar((de, d) => {
      if (d.k !== "r" || !conocidos.current.has(de)) return;
      const s = Number(d.s);
      if (!Number.isFinite(s)) return;
      const antes = otros.current.get(de);
      if (antes && s <= antes.s) return;
      const punto = d.no ? null : puntoValido(d);
      const ahora = performance.now();
      otros.current.set(de, {
        s,
        punto,
        dedo: d.t === "d",
        visto: ahora,
        toca: d.c ? ahora : (antes?.toca ?? 0),
        x: punto && antes?.punto ? antes.x : null,
        y: antes?.y ?? 0,
      });
      despertar.current();
    });
    return () => escuchar(null);
  }, [escuchar]);

  // Cada fotograma: cada flecha a su sitio (solo mientras hay alguna que pintar)
  useEffect(() => {
    let raf = 0;
    const paso = () => {
      raf = 0;
      const ahora = performance.now();
      let seguir = false;
      for (const [ap, el] of pintados.current) {
        const o = otros.current.get(ap);
        const dedoViejo = o?.dedo && ahora - o.visto > DEDO_MS;
        const sitio = o?.punto && !dedoViejo ? situarPunto(o.punto) : null;
        if (!o || !sitio) {
          el.classList.remove("ve");
          if (o) o.x = null;
          continue;
        }
        if (o.x === null || Math.hypot(sitio.x - o.x, sitio.y - o.y) > 600) {
          o.x = sitio.x;
          o.y = sitio.y;
        } else {
          o.x += (sitio.x - o.x) * 0.45;
          o.y += (sitio.y - o.y) * 0.45;
        }
        el.style.transform = `translate3d(${o.x.toFixed(1)}px, ${o.y.toFixed(1)}px, 0)`;
        const quieto = !o.dedo && ahora - o.visto > QUIETO_MS;
        el.classList.add("ve");
        el.classList.toggle("dedo", o.dedo);
        el.classList.toggle("quieto", quieto);
        el.classList.toggle("toca", ahora - o.toca < 450);
        el.dataset.fuera = sitio.fuera;
        // (mientras se ve hay que seguirla aunque no llegue nada: la vista o la Mesa de aquí se pueden mover;
        // ya apagada, no: el próximo mensaje la despierta)
        if (!quieto) seguir = true;
      }
      if (seguir) raf = requestAnimationFrame(paso);
    };
    despertar.current = () => {
      if (!raf) raf = requestAnimationFrame(paso);
    };
    despertar.current();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      despertar.current = () => {};
    };
  }, []);

  // Lo mío: dónde está mi puntero, unas 25 veces por segundo como mucho
  useEffect(() => {
    let ultimo: { x: number; y: number; dedo: boolean } | null = null;
    let tocando = false;
    let enviado = 0;
    let espera: ReturnType<typeof setTimeout> | null = null;
    let repetir: ReturnType<typeof setTimeout> | null = null;
    let ultimoMensaje: Mensaje | null = null;
    let callado = true;

    const salir = (m: Mensaje) => {
      ultimoMensaje = m;
      enviado = performance.now();
      mandar(m as unknown as Record<string, unknown>);
      // (el canal no repite lo que se pierde: el último se manda otra vez un poco después)
      if (repetir) clearTimeout(repetir);
      repetir = setTimeout(() => {
        repetir = null;
        if (ultimoMensaje) mandar(ultimoMensaje as unknown as Record<string, unknown>);
      }, 260);
    };
    const nada = () => {
      if (callado) return;
      callado = true;
      salir({ k: "r", s: orden(), no: 1 });
    };
    const mandarAhora = (clic = false) => {
      espera = null;
      if (!ultimo || document.hidden) return nada();
      const p = medirPunto(ultimo.x, ultimo.y);
      if (!p) return nada();
      callado = false;
      salir({ k: "r", s: orden(), ...p, t: ultimo.dedo ? "d" : "r", ...(clic ? { c: 1 as const } : {}) });
    };
    const pronto = () => {
      if (espera) return;
      const falta = CADA_MS - (performance.now() - enviado);
      if (falta <= 0) mandarAhora();
      else espera = setTimeout(() => mandarAhora(), falta);
    };

    const alMover = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      const dedo = e.pointerType !== "mouse";
      if (dedo && !tocando) return;
      ultimo = { x: e.clientX, y: e.clientY, dedo };
      pronto();
    };
    const alPulsar = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      const dedo = e.pointerType !== "mouse";
      tocando = dedo;
      ultimo = { x: e.clientX, y: e.clientY, dedo };
      if (espera) clearTimeout(espera);
      mandarAhora(true);
    };
    const alSoltar = (e: PointerEvent) => {
      if (!e.isPrimary || e.pointerType === "mouse") return;
      tocando = false;
      ultimo = null;
      if (espera) clearTimeout(espera);
      espera = null;
      nada();
    };
    const alSalirVentana = (e: MouseEvent) => {
      if (e.relatedTarget) return;
      ultimo = null;
      nada();
    };
    // (si la vista se desplaza con el ratón quieto, el punto de la canción bajo él cambia)
    const alDesplazar = () => {
      if (ultimo && !ultimo.dedo) pronto();
    };
    const alOcultar = () => {
      if (document.hidden) nada();
    };

    window.addEventListener("pointermove", alMover, { capture: true, passive: true });
    window.addEventListener("pointerdown", alPulsar, { capture: true, passive: true });
    window.addEventListener("pointerup", alSoltar, { capture: true, passive: true });
    window.addEventListener("pointercancel", alSoltar, { capture: true, passive: true });
    document.addEventListener("mouseout", alSalirVentana, { passive: true });
    window.addEventListener("scroll", alDesplazar, { capture: true, passive: true });
    document.addEventListener("visibilitychange", alOcultar);
    return () => {
      window.removeEventListener("pointermove", alMover, { capture: true });
      window.removeEventListener("pointerdown", alPulsar, { capture: true });
      window.removeEventListener("pointerup", alSoltar, { capture: true });
      window.removeEventListener("pointercancel", alSoltar, { capture: true });
      document.removeEventListener("mouseout", alSalirVentana);
      window.removeEventListener("scroll", alDesplazar, { capture: true });
      document.removeEventListener("visibilitychange", alOcultar);
      if (espera) clearTimeout(espera);
      if (repetir) clearTimeout(repetir);
      // (al colgar: que a los demás se les vaya mi flecha)
      if (!callado) mandar({ k: "r", s: orden(), no: 1 });
    };
  }, [mandar]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="ratones" aria-hidden="true">
      {ventanas
        .filter((v) => !v.yo)
        .map((v) => (
          <div
            key={v.aparato}
            className="raton"
            data-fuera=""
            style={{ "--color": colorDe(v.uid || v.aparato) } as CSSProperties}
            ref={(el) => {
              if (el) {
                pintados.current.set(v.aparato, el);
                despertar.current();
              } else pintados.current.delete(v.aparato);
            }}
          >
            <svg className="raton-flecha" viewBox="0 0 20 24" width="20" height="24">
              <path d="M2 1.5 L2 19.5 L6.8 15.2 L10 22.5 L13.4 21 L10.3 13.8 L17 13.6 Z" />
            </svg>
            <span className="raton-dedo" />
            <span className="raton-chapa">{iniciales(v.nombre || "?")}</span>
          </div>
        ))}
    </div>,
    document.body,
  );
}
