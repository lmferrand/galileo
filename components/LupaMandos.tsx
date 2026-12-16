"use client";

// La lupa de los mandos, en pantallas táctiles (lib/lupa). Al poner el dedo en una rueda o un fader
// sale encima, en grande, con su nombre y su valor. Mientras el dedo arrastra el mando, solo lo enseña.
// Con un toque se queda abierta y se maneja en ella: la rueda se gira en círculo con el dedo, como una
// de verdad, y el fader tiene un recorrido largo. − y + mueven un paso, dos toques lo dejan en su
// valor de serie. Se cierra tocando fuera, con ✕ o con Esc.
// También las barras deslizantes de siempre (volumen de cada pista, Corrección, voces…): con el dedo
// van igual que los mandos (no saltan, el doble de finas) y con un toque se quedan como un fader tumbado.

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { abrirLupa, cerrarLupa, fijarLupa, lupaAbierta, lupaActiva, ponerLupaActiva, refrescarLupa, suscribir, useLupaActiva, type Lupa } from "@/lib/lupa";
import { ajustarMando, DOS_TOQUES_MS, type PropsMando } from "./MandosMesa";

const nada = () => null;

const MEDIDAS = { rueda: { w: 224, h: 312 }, fader: { w: 200, h: 384 }, "fader-x": { w: 360, h: 194 } } as const;
const MARGEN = 10;
const SEPARA = 16;
/** La tapa de la rueda en grande (la de la Mesa, con su falda) */
const TAPA = 104;
/** Lo que mide la tapa del fader a lo largo de su recorrido */
const TAPA_FADER = 44;

/** Encima del mando (que el dedo no la tape); si no cabe, a un lado */
function lugar(l: Lupa): CSSProperties {
  const { w, h } = MEDIDAS[l.forma];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const c = l.caja;
  let left = c.x + c.w / 2 - w / 2;
  let top = c.y - h - SEPARA;
  if (top < MARGEN) {
    left = vw - (c.x + c.w) >= c.x ? c.x + c.w + SEPARA : c.x - w - SEPARA;
    top = c.y + c.h / 2 - h / 2;
  }
  return {
    left: Math.max(MARGEN, Math.min(vw - w - MARGEN, left)),
    top: Math.max(MARGEN, Math.min(vh - h - MARGEN, top)),
    width: w,
    height: h,
  };
}

const cambiar = (p: PropsMando, v: number) => {
  const a = ajustarMando(p, v);
  if (a !== p.valor) p.onCambio(a);
};

function teclas(e: KeyboardEvent<HTMLElement>, p: PropsMando) {
  const pasos: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };
  if (e.key in pasos) cambiar(p, p.valor + pasos[e.key] * p.paso);
  else if (e.key === "Home") cambiar(p, p.min);
  else if (e.key === "End") cambiar(p, p.max);
  else return;
  e.preventDefault();
}

const deslizador = (p: PropsMando, fija: boolean) => ({
  role: "slider" as const,
  tabIndex: fija ? 0 : -1,
  "aria-label": p.nombre,
  "aria-valuemin": p.min,
  "aria-valuemax": p.max,
  "aria-valuenow": p.valor,
  "aria-valuetext": p.ver(p.valor),
});

const fraccion = (p: PropsMando) => Math.max(0, Math.min(1, (p.valor - p.min) / (p.max - p.min || 1)));

/** Dos toques seguidos sin mover: su valor de serie */
function useDosToques(p: PropsMando) {
  const ultimo = useRef(0);
  return (movido: boolean) => {
    if (movido) {
      ultimo.current = 0;
      return;
    }
    const ahora = performance.now();
    if (ahora - ultimo.current < DOS_TOQUES_MS) {
      ultimo.current = 0;
      p.onCambio(p.porDefecto);
    } else ultimo.current = ahora;
  };
}

export default function LupaMandos() {
  const l = useSyncExternalStore(suscribir, lupaAbierta, nada);
  useEffect(() => vigilarDeslizadores(), []);
  return l ? <Ventana key={l.id} l={l} /> : null;
}

/** Las barras deslizantes (input range) que no quieren lupa llevan data-sin-lupa */
const esDeslizador = (t: EventTarget | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.type === "range" && !t.disabled && !t.closest("[data-sin-lupa], .lupa");

const ids = new WeakMap<HTMLInputElement, string>();
let siguiente = 0;
const idDe = (el: HTMLInputElement) => {
  let id = ids.get(el);
  if (!id) ids.set(el, (id = `barra-${++siguiente}`));
  return id;
};

/** Su nombre: aria-label o el texto de su etiqueta */
function nombreDe(el: HTMLInputElement) {
  // (en una etiqueta con nombre largo y corto, el largo: el primero)
  let span = el.closest("label")?.querySelector("span");
  while (span?.firstElementChild instanceof HTMLSpanElement) span = span.firstElementChild;
  const etiqueta = el.getAttribute("aria-label") ?? span?.textContent ?? el.labels?.[0]?.textContent;
  return etiqueta?.trim() || "Mando";
}

/** Lo que enseña: su aria-valuetext, su <output> o el número (de 0 a 1, en %) */
function textoDe(el: HTMLInputElement, v: number) {
  const texto = el.getAttribute("aria-valuetext") ?? el.closest("label")?.querySelector("output")?.textContent;
  if (texto) return texto;
  if (Number(el.min || 0) === 0 && Number(el.max || 100) <= 2) return `${Math.round(v * 100)} %`;
  const decimales = Math.min(3, (el.step.split(".")[1] ?? "").length);
  return v.toFixed(decimales).replace(".", ",");
}

/** Mueve la barra como si la moviera el dedo: React se entera por su evento «input» */
function ponerValor(el: HTMLInputElement, v: number) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, String(v));
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function mandoDe(el: HTMLInputElement, inicial: number): PropsMando {
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const paso = el.step === "any" || !el.step ? (max - min) / 100 : Number(el.step);
  const valor = Number(el.value);
  return {
    nombre: nombreDe(el),
    valor,
    min,
    max,
    paso,
    // Dos toques: como estaba al abrir la lupa
    porDefecto: inicial,
    ver: () => textoDe(el, valor),
    onCambio: (v) => {
      if (!el.isConnected || el.disabled) {
        cerrarLupa(idDe(el));
        return;
      }
      ponerValor(el, v);
      refrescar(el, inicial);
    },
  };
}

/** Tras el cambio (cuando ya se ha pintado su texto nuevo), la lupa lo enseña */
const refrescar = (el: HTMLInputElement, inicial: number) => setTimeout(() => refrescarLupa(idDe(el), mandoDe(el, inicial)), 0);

/** Con el dedo en una barra deslizante, como en los mandos: no salta a donde se toca, arrastrando va
 * el doble de fino (desde donde estaba) y con un toque la lupa se queda */
function vigilarDeslizadores() {
  let toque: { el: HTMLInputElement; x: number; y: number; id: number; inicial: number; ancho: number; movido: boolean } | null = null;
  // Que la barra no se mueva sola con el dedo (en Chrome salta a donde se toca): la mueve esto
  const alTocar = (e: TouchEvent) => {
    if (esDeslizador(e.target) && lupaActiva()) e.preventDefault();
  };
  const alPoner = (e: globalThis.PointerEvent) => {
    if (e.pointerType === "mouse" || !esDeslizador(e.target) || !lupaActiva()) return;
    const el = e.target;
    const r = el.getBoundingClientRect();
    const inicial = Number(el.value);
    toque = { el, x: e.clientX, y: e.clientY, id: e.pointerId, inicial, ancho: Math.max(40, r.width), movido: false };
    // Centrada donde está el dedo (las barras son largas)
    abrirLupa({ id: idDe(el), p: mandoDe(el, inicial), forma: "fader-x", color: "plata", caja: { x: e.clientX - 20, y: r.top, w: 40, h: r.height }, fija: false });
  };
  const alMover = (e: globalThis.PointerEvent) => {
    const t = toque;
    if (!t || e.pointerId !== t.id) return;
    const dx = e.clientX - t.x;
    if (!t.movido && Math.abs(dx) < 4) return;
    t.movido = true;
    const p = mandoDe(t.el, t.inicial);
    const v = ajustarMando(p, t.inicial + (dx / t.ancho) * (p.max - p.min) * 0.5);
    if (v !== p.valor) ponerValor(t.el, v);
    refrescar(t.el, t.inicial);
  };
  const alLevantar = (e: globalThis.PointerEvent) => {
    const t = toque;
    if (!t || e.pointerId !== t.id) return;
    toque = null;
    if (e.type === "pointerup" && !t.movido) fijarLupa(idDe(t.el));
    else cerrarLupa(idDe(t.el));
  };
  document.addEventListener("touchstart", alTocar, { capture: true, passive: false });
  // (sin captura: después de que la lupa que hubiera abierta se cierre por tocar fuera)
  document.addEventListener("pointerdown", alPoner);
  document.addEventListener("pointermove", alMover, true);
  document.addEventListener("pointerup", alLevantar, true);
  document.addEventListener("pointercancel", alLevantar, true);
  return () => {
    document.removeEventListener("touchstart", alTocar, { capture: true });
    document.removeEventListener("pointerdown", alPoner);
    document.removeEventListener("pointermove", alMover, true);
    document.removeEventListener("pointerup", alLevantar, true);
    document.removeEventListener("pointercancel", alLevantar, true);
  };
}

function Ventana({ l }: { l: Lupa }) {
  const caja = useRef<HTMLDivElement>(null);
  // Donde salió se queda (aunque el mando cambie): que no baile bajo el dedo
  const [sitio] = useState(() => lugar(l));
  const p = l.p;

  useEffect(() => {
    if (!l.fija) return;
    const cerrar = () => cerrarLupa();
    const fuera = (e: Event) => {
      if (!caja.current?.contains(e.target as Node)) cerrarLupa(l.id);
    };
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") cerrarLupa();
    };
    document.addEventListener("pointerdown", fuera, true);
    window.addEventListener("keydown", tecla);
    window.addEventListener("resize", cerrar);
    return () => {
      document.removeEventListener("pointerdown", fuera, true);
      window.removeEventListener("keydown", tecla);
      window.removeEventListener("resize", cerrar);
    };
  }, [l.fija, l.id]);

  return (
    <div ref={caja} className={`lupa lupa-de-${l.forma}${l.fija ? " fija" : ""}`} style={sitio} role="group" aria-label={`${p.nombre}, en grande`}>
      <div className="lupa-cabeza">
        <span className="lupa-nombre">{p.nombre}</span>
        {l.fija && (
          <button type="button" className="lupa-cerrar" aria-label="Cerrar la lupa" onClick={() => cerrarLupa()}>
            ✕
          </button>
        )}
      </div>
      {l.forma === "rueda" ? <RuedaLupa l={l} /> : <FaderLupa l={l} />}
      <div className="lupa-pie">
        {l.fija && (
          <button type="button" className="lupa-paso" aria-label={`${p.nombre}: un paso menos`} onClick={() => cambiar(p, p.valor - p.paso)}>
            −
          </button>
        )}
        <output className="lupa-valor">{p.ver(p.valor)}</output>
        {l.fija && (
          <button type="button" className="lupa-paso" aria-label={`${p.nombre}: un paso más`} onClick={() => cambiar(p, p.valor + p.paso)}>
            +
          </button>
        )}
      </div>
    </div>
  );
}

const punto = (grados: number, r: number) => {
  const a = (grados * Math.PI) / 180;
  return `${(50 + r * Math.sin(a)).toFixed(2)} ${(50 - r * Math.cos(a)).toFixed(2)}`;
};
const arco = (de: number, a: number, r = 47.5) => (a - de < 0.5 ? "" : `M${punto(de, r)}A${r} ${r} 0 ${a - de > 180 ? 1 : 0} 1 ${punto(a, r)}`);
/** 11 rayitas de −135° a +135°, como las de la Mesa */
const RAYAS = Array.from({ length: 11 }, (_, k) => `M${punto(-135 + 27 * k, 41)}L${punto(-135 + 27 * k, 44)}`).join("");

/** La rueda en grande: se gira en círculo con el dedo (lo que gira el dedo, gira la rueda) */
function RuedaLupa({ l }: { l: Lupa }) {
  const p = l.p;
  const frac = fraccion(p);
  // En los que tienen centro (PAN, graves…), el arco sale del centro; en los demás, del principio
  const cero = p.min < 0 && p.max > 0 ? -p.min / (p.max - p.min) : 0;
  const giro = useRef<{ a: number; v: number; acum: number; movido: boolean } | null>(null);
  const toques = useDosToques(p);
  const angulo = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    // 0° arriba, a la derecha suben; en el mismo centro el ángulo baila: no cuenta
    return { a: (Math.atan2(dx, -dy) * 180) / Math.PI, lejos: Math.hypot(dx, dy) > 18 };
  };
  return (
    <div
      className="lupa-rueda"
      {...deslizador(p, l.fija)}
      onPointerDown={(e) => {
        if (!l.fija) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        giro.current = { a: angulo(e).a, v: p.valor, acum: 0, movido: false };
      }}
      onPointerMove={(e) => {
        const g = giro.current;
        if (!g) return;
        const { a, lejos } = angulo(e);
        let d = a - g.a;
        if (d > 180) d -= 360;
        else if (d < -180) d += 360;
        g.a = a;
        if (!lejos) return;
        const rango = p.max - p.min;
        // Como una de verdad: en los topes se para, y al volver responde al momento
        g.acum = Math.max(((p.min - g.v) / rango) * 270, Math.min(((p.max - g.v) / rango) * 270, g.acum + d));
        if (Math.abs(g.acum) > 3) g.movido = true;
        cambiar(p, g.v + (g.acum / 270) * rango);
      }}
      onPointerUp={() => {
        const g = giro.current;
        giro.current = null;
        if (g) toques(g.movido);
      }}
      onPointerCancel={() => {
        giro.current = null;
      }}
      onKeyDown={(e) => teclas(e, p)}
    >
      <svg viewBox="0 0 100 100" className="lupa-marcas" aria-hidden="true">
        <path className="lupa-surco" d={arco(-135, 135)} />
        <path className="lupa-arco" d={arco(-135 + 270 * Math.min(cero, frac), -135 + 270 * Math.max(cero, frac))} />
        <path className="lupa-rayas" d={RAYAS} />
      </svg>
      <span className={`mf-rueda mf-${l.color}`} style={{ left: "50%", top: "47%", "--d": `${TAPA}px`, "--giro": `${-135 + 270 * frac}deg` } as CSSProperties} aria-hidden="true">
        <span className="mf-falda" />
        <span className="mf-tapa">
          <span className="mf-raya" />
        </span>
      </span>
    </div>
  );
}

/** El fader en grande: la tapa va con el dedo, desde donde se toque (nunca salta) */
function FaderLupa({ l }: { l: Lupa }) {
  const p = l.p;
  const tumbado = l.forma === "fader-x";
  const frac = fraccion(p);
  const arrastre = useRef<{ d: number; v: number; movido: boolean } | null>(null);
  const toques = useDosToques(p);
  const donde = (e: PointerEvent<HTMLElement>) => (tumbado ? e.clientX : -e.clientY);
  const a = `calc(${frac} * (100% - ${TAPA_FADER}px))`;
  return (
    <div
      className="lupa-pista"
      {...deslizador(p, l.fija)}
      onPointerDown={(e) => {
        if (!l.fija) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        arrastre.current = { d: donde(e), v: p.valor, movido: false };
      }}
      onPointerMove={(e) => {
        const r = arrastre.current;
        if (!r) return;
        const delta = donde(e) - r.d;
        if (!r.movido && Math.abs(delta) < 4) return;
        r.movido = true;
        const largo = Math.max(60, (tumbado ? e.currentTarget.clientWidth : e.currentTarget.clientHeight) - TAPA_FADER);
        cambiar(p, r.v + (delta / largo) * (p.max - p.min));
      }}
      onPointerUp={() => {
        const r = arrastre.current;
        arrastre.current = null;
        if (r) toques(r.movido);
      }}
      onPointerCancel={() => {
        arrastre.current = null;
      }}
      onKeyDown={(e) => teclas(e, p)}
    >
      <span className="lupa-ranura" aria-hidden="true" />
      <span className="lupa-lleno" style={tumbado ? { width: a } : { height: a }} aria-hidden="true" />
      <span className="lupa-tapa-fader" style={tumbado ? { left: a } : { bottom: a }} aria-hidden="true" />
    </div>
  );
}

/** «Lupa en los mandos»: sí o no, en este aparato (en los Ajustes y en la ayuda de la Mesa) */
export function InterruptorLupa() {
  const si = useLupaActiva();
  return (
    <div className="segmentado" role="group" aria-label="Lupa en los mandos">
      <button type="button" aria-pressed={si} onClick={() => ponerLupaActiva(true)}>
        Con lupa
      </button>
      <button type="button" aria-pressed={!si} onClick={() => ponerLupaActiva(false)}>
        Sin lupa
      </button>
    </div>
  );
}
