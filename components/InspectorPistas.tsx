"use client";

// El inspector de la vista de pistas (la columna de la izquierda de los estudios): la tira de canal de
// la pista elegida —la curva del ecualizador, las ranuras de sus efectos con su luz, el PAN, el fader
// con su vúmetro, M y S— y la de la Salida general. Cada efecto se abre en su ventana, con cara de
// aparato antiguo. Son los mismos efectos que los de la Mesa (lib/mesa/ajustes): lo que se cambia
// aquí se oye también allí.

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as EventoTecla, type PointerEvent as EventoPuntero } from "react";
import { TIPOS_SALA, type AjustesCanal, type Efecto } from "@/lib/mesa/ajustes";
import { dbDePos, MARCAS, POS_CERO, posDeDb } from "@/lib/mesa/curva";
import { usePasoAtras } from "@/lib/atras";
import { EFECTOS } from "./EfectosMesa";
import { useLupaMando } from "./MandosMesa";

export interface CanalInspector {
  nombre: string;
  color: string;
  /** Los efectos del canal; null si no tiene canal propio (una voz que va con las demás tomas) */
  ajustes: AjustesCanal | null;
  onAjustes: (f: (a: AjustesCanal) => AjustesCanal) => void;
  /** Multiplicador (1 = 0 dB) */
  volumen: number;
  onVolumen: (v: number) => void;
  silencio: boolean;
  onSilencio: () => void;
  solo: boolean;
  onSolo: () => void;
  /** Pico de lo que suena por el canal (0 a 1) */
  nivel: () => number;
  /** Lo que baja ahora su compresor (dB, 0 o negativo) */
  reduccion: () => number;
  espectro: () => AnalyserNode | null;
  /** Por qué no tiene tira (si no tiene canal propio) */
  sinCanal?: string;
}

const CORTO: Record<Efecto, string> = {
  puerta: "Puerta",
  compresor: "Compresor",
  distorsion: "Distorsión",
  ecualizador: "Ecualizador",
  chorus: "Chorus",
  delay: "Delay",
  reverb: "Reverb",
};
/** Cómo se llama cada aparato en su placa */
const PLACA: Record<Efecto, string> = {
  puerta: "Puerta de ruido",
  compresor: "Compresor de válvulas",
  distorsion: "Saturador de válvula",
  ecualizador: "Ecualizador de canal",
  chorus: "Chorus de cinta",
  delay: "Eco de cinta",
  reverb: "Reverb de placa y sala",
};

const db = (v: number) => (v > 1e-6 ? 20 * Math.log10(v) : -Infinity);
const textoDb = (d: number) => (Number.isFinite(d) ? `${d > 0 ? "+" : ""}${d.toFixed(1)}` : "−∞");
/** Un pico (0–1) en la altura del vúmetro: con la misma escala que el fader, para que casen */
const alturaVu = (p: number) => posDeDb(20 * Math.log10(Math.max(p, 1e-7)));

// ——— La curva del ecualizador: la de verdad, con los mismos filtros que el canal (lib/mesa/mesa) ———

const FS = 44100;
type Biquad = [number, number, number, number, number, number];
function estante(f0: number, g: number, alto: boolean): Biquad {
  const A = Math.pow(10, g / 40);
  const w0 = (2 * Math.PI * f0) / FS;
  const c = Math.cos(w0);
  const al = (Math.sin(w0) / 2) * Math.SQRT2;
  const r = 2 * Math.sqrt(A) * al;
  return alto
    ? [A * (A + 1 + (A - 1) * c + r), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - r), A + 1 - (A - 1) * c + r, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - r]
    : [A * (A + 1 - (A - 1) * c + r), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - r), A + 1 + (A - 1) * c + r, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - r];
}
function campana(f0: number, g: number, q: number): Biquad {
  const A = Math.pow(10, g / 40);
  const w0 = (2 * Math.PI * f0) / FS;
  const al = Math.sin(w0) / (2 * q);
  const c = Math.cos(w0);
  return [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A];
}
function dbDe([b0, b1, b2, a0, a1, a2]: Biquad, f: number): number {
  const w = (2 * Math.PI * f) / FS;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);
  const nr = b0 + b1 * c1 + b2 * c2;
  const ni = b1 * s1 + b2 * s2;
  const dr = a0 + a1 * c1 + a2 * c2;
  const di = a1 * s1 + a2 * s2;
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
}
/** Las tres bandas del canal: graves (estante, 120 Hz), medios (campana, 800 Hz) y agudos (estante, 3,5 kHz) */
const BANDAS = [
  { k: "graves", nombre: "Graves", f: 120 },
  { k: "medios", nombre: "Medios", f: 800 },
  { k: "agudos", nombre: "Agudos", f: 3500 },
] as const;
function respuesta(eq: AjustesCanal["ecualizador"], f: number): number {
  return dbDe(estante(120, eq.graves, false), f) + dbDe(campana(800, eq.medios, 0.9), f) + dbDe(estante(3500, eq.agudos, true), f);
}
const F_MIN = 20;
const F_MAX = 20000;
const xDeF = (f: number, w: number) => (w * Math.log10(f / F_MIN)) / Math.log10(F_MAX / F_MIN);
const fDeX = (x: number, w: number) => F_MIN * Math.pow(F_MAX / F_MIN, x / w);

function caminoEq(eq: AjustesCanal["ecualizador"], w: number, h: number, rango: number): string {
  const puntos: string[] = [];
  for (let x = 0; x <= w; x += 2) {
    const d = eq.activo ? respuesta(eq, fDeX(x, w)) : 0;
    puntos.push(`${x === 0 ? "M" : "L"}${x} ${(h / 2 - (d / rango) * (h / 2)).toFixed(1)}`);
  }
  return puntos.join("");
}

/** La curva pequeña de la tira (se toca para abrir el ecualizador) */
function CurvaMini({ eq }: { eq: AjustesCanal["ecualizador"] }) {
  const W = 96;
  const H = 34;
  const c = caminoEq(eq, W, H, 15);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="rejilla" d={`M0 ${H / 2}H${W}M${xDeF(100, W)} 0V${H}M${xDeF(1000, W)} 0V${H}M${xDeF(10000, W)} 0V${H}`} />
      <path className="relleno" d={`${c}L${W} ${H / 2}L0 ${H / 2}Z`} />
      <path className="curva" d={c} />
    </svg>
  );
}

// ——— Mandos: perilla, fader y vúmetro ———

/** Una perilla de baquelita: se gira arrastrando arriba o abajo (con Mayúsculas, fino) o con las flechas */
function Perilla({
  nombre,
  valor,
  min,
  max,
  paso,
  ver,
  onCambio,
  grande = false,
  inicial,
}: {
  nombre: string;
  valor: number;
  min: number;
  max: number;
  paso: number;
  ver: (v: number) => string;
  onCambio: (v: number) => void;
  grande?: boolean;
  /** Doble toque: vuelve a este valor */
  inicial?: number;
}) {
  const arrastre = useRef<{ y: number; v: number; movido: boolean; lupa: boolean } | null>(null);
  const ajustar = (v: number) => onCambio(Math.max(min, Math.min(max, Math.round(v / paso) * paso)));
  // Con el dedo, la lupa (LupaMandos)
  const lente = useLupaMando({ nombre, valor, min, max, paso, porDefecto: inicial ?? valor, ver, onCambio: ajustar }, "rueda");
  const giro = -135 + ((Math.max(min, Math.min(max, valor)) - min) / (max - min)) * 270;
  return (
    <div className={`vp-perilla${grande ? " grande" : ""}`}>
      <div
        className="vp-perilla-cuerpo"
        role="slider"
        tabIndex={0}
        aria-label={nombre}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={valor}
        aria-valuetext={ver(valor)}
        style={{ "--giro": `${giro}deg` } as CSSProperties}
        onPointerDown={(e: EventoPuntero<HTMLDivElement>) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          arrastre.current = { y: e.clientY, v: valor, movido: false, lupa: lente.abrir(e) };
        }}
        onPointerMove={(e) => {
          const a = arrastre.current;
          if (!a) return;
          // (con el dedo: sin contar un temblor al tocar, y el doble de fino)
          if (a.lupa && !a.movido && Math.abs(a.y - e.clientY) < 4) return;
          a.movido = true;
          ajustar(a.v + ((a.y - e.clientY) / (e.shiftKey ? 600 : 150)) * (a.lupa ? 0.5 : 1) * (max - min));
        }}
        onPointerUp={() => {
          const a = arrastre.current;
          arrastre.current = null;
          if (a?.lupa) lente.soltar(a.movido);
        }}
        onPointerCancel={() => {
          if (arrastre.current?.lupa) lente.soltar(true);
          arrastre.current = null;
        }}
        onDoubleClick={() => inicial !== undefined && ajustar(inicial)}
        onKeyDown={(e: EventoTecla) => {
          const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          ajustar(valor + d * (e.shiftKey ? paso : Math.max(paso, (max - min) / 50)));
        }}
      >
        <i aria-hidden="true" />
      </div>
      <span className="vp-perilla-nombre">{nombre}</span>
      <output className="vp-perilla-valor">{ver(valor)}</output>
    </div>
  );
}

/** Un fader de mesa (escala de lib/mesa/curva): se arrastra (sin saltar), con las flechas, y doble toque a 0 dB */
function Fader({ pos, onPos, nombre, texto }: { pos: number; onPos: (p: number) => void; nombre: string; texto: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ y: number; p: number; movido: boolean; lupa: boolean } | null>(null);
  const poner = (p: number) => onPos(Math.max(0, Math.min(1, p)));
  const lente = useLupaMando({ nombre, valor: pos, min: 0, max: 1, paso: 0.005, porDefecto: POS_CERO, ver: () => `${texto} dB`, onCambio: poner }, "fader");
  return (
    <div
      ref={caja}
      className="vp-fader"
      role="slider"
      tabIndex={0}
      aria-label={nombre}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Math.round(pos * 100) / 100}
      aria-valuetext={`${texto} dB`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        arrastre.current = { y: e.clientY, p: pos, movido: false, lupa: lente.abrir(e) };
      }}
      onPointerMove={(e) => {
        const a = arrastre.current;
        const el = caja.current;
        if (!a || !el) return;
        if (a.lupa && !a.movido && Math.abs(a.y - e.clientY) < 4) return;
        a.movido = true;
        poner(a.p + ((a.y - e.clientY) / Math.max(40, el.clientHeight - 24)) * (e.shiftKey ? 0.25 : 1) * (a.lupa ? 0.5 : 1));
      }}
      onPointerUp={() => {
        const a = arrastre.current;
        arrastre.current = null;
        if (a?.lupa) lente.soltar(a.movido);
      }}
      onPointerCancel={() => {
        if (arrastre.current?.lupa) lente.soltar(true);
        arrastre.current = null;
      }}
      onDoubleClick={() => poner(POS_CERO)}
      onKeyDown={(e) => {
        const d = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        poner(pos + d * (e.shiftKey ? 0.005 : 0.02));
      }}
    >
      <span className="vp-fader-ranura" aria-hidden="true" />
      {MARCAS.map((m) => (
        <span key={m.texto} className={`vp-fader-marca${m.db === 0 ? " cero" : ""}`} style={{ bottom: `calc(${posDeDb(m.db)} * (100% - 24px) + 12px)` }} aria-hidden="true">
          {m.texto}
        </span>
      ))}
      <span className="vp-fader-tapa" style={{ bottom: `calc(${pos} * (100% - 24px))` }} aria-hidden="true" />
    </div>
  );
}

/** La ranura de un efecto en la tira: su luz (encendido) y su nombre (abre su ventana) */
function Ranura({ id, activo, onLuz, onAbrir, nombre }: { id: Efecto; activo: boolean; onLuz: () => void; onAbrir: () => void; nombre: string }) {
  return (
    <div className={`vp-ranura${activo ? " on" : ""}`}>
      <button type="button" className="vp-ranura-luz" aria-pressed={activo} onClick={onLuz} aria-label={`${activo ? "Apagar" : "Encender"} ${CORTO[id].toLowerCase()} de ${nombre}`} />
      <button type="button" className="vp-ranura-nombre" onClick={onAbrir} aria-label={`Abrir ${CORTO[id].toLowerCase()} de ${nombre}`}>
        {CORTO[id]}
      </button>
    </div>
  );
}

interface Props {
  canal: CanalInspector;
  /** El volumen general (multiplicador) */
  general: number;
  onGeneral: (v: number) => void;
  /** Picos de la salida, izquierda y derecha (0 a 1) */
  nivelSalida: () => { izq: number; der: number };
  tocando: boolean;
  /** En el móvil va por encima de las pistas y se cierra */
  onCerrar: () => void;
}

export default function InspectorPistas({ canal, general, onGeneral, nivelSalida, tocando, onCerrar }: Props) {
  const [abierto, setAbierto] = useState<Efecto | null>(null);
  const a = canal.ajustes;

  // Los vúmetros: fuera de React, a cada fotograma (suben al momento y bajan despacio)
  const vu = useRef<HTMLSpanElement>(null);
  const vuIzq = useRef<HTMLSpanElement>(null);
  const vuDer = useRef<HTMLSpanElement>(null);
  const lectores = useRef({ nivel: canal.nivel, salida: nivelSalida });
  useEffect(() => {
    lectores.current = { nivel: canal.nivel, salida: nivelSalida };
  });
  useEffect(() => {
    let id = 0;
    let c = 0;
    let l = 0;
    let r = 0;
    const paso = () => {
      const s = lectores.current.salida();
      c = Math.max(alturaVu(lectores.current.nivel()), c - 0.015);
      l = Math.max(alturaVu(s.izq), l - 0.015);
      r = Math.max(alturaVu(s.der), r - 0.015);
      if (vu.current) vu.current.style.height = `${(1 - c) * 100}%`;
      if (vuIzq.current) vuIzq.current.style.height = `${(1 - l) * 100}%`;
      if (vuDer.current) vuDer.current.style.height = `${(1 - r) * 100}%`;
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, []);

  const dbCanal = db(canal.volumen);
  const dbGeneral = db(general);
  const efecto = abierto && a ? EFECTOS.find((e) => e.id === abierto) : undefined;

  return (
    <aside className="vp-inspector" aria-label={`Inspector de ${canal.nombre}`}>
      <div className="vp-insp-cabeza">
        <span>
          Pista: <b>{canal.nombre}</b>
        </span>
        <button type="button" className="vp-insp-cerrar" onClick={onCerrar} aria-label="Cerrar el inspector">
          ✕
        </button>
      </div>
      <div className="vp-tiras">
        <section className="vp-tira" style={{ "--color": canal.color } as CSSProperties} aria-label={`Canal de ${canal.nombre}`}>
          {a ? (
            <>
              <button type="button" className={`vp-tira-eq${a.ecualizador.activo ? "" : " apagado"}`} onClick={() => setAbierto("ecualizador")} aria-label={`Abrir el ecualizador de ${canal.nombre}`}>
                <CurvaMini eq={a.ecualizador} />
              </button>
              <div className="vp-ranuras">
                {EFECTOS.map((e) => (
                  <Ranura
                    key={e.id}
                    id={e.id}
                    nombre={canal.nombre}
                    activo={a[e.id].activo}
                    onLuz={() => canal.onAjustes((x) => ({ ...x, [e.id]: { ...x[e.id], activo: !x[e.id].activo } }))}
                    onAbrir={() => setAbierto(e.id)}
                  />
                ))}
              </div>
              <Perilla
                nombre="PAN"
                valor={a.panorama}
                min={-1}
                max={1}
                paso={0.02}
                inicial={0}
                ver={(v) => (Math.abs(v) < 0.02 ? "C" : `${v < 0 ? "I" : "D"} ${Math.round(Math.abs(v) * 100)}`)}
                onCambio={(v) => canal.onAjustes((x) => ({ ...x, panorama: v }))}
              />
            </>
          ) : (
            <p className="vp-tira-sin">{canal.sinCanal}</p>
          )}
          <div className="vp-tira-fader">
            <Fader pos={posDeDb(dbCanal)} onPos={(p) => canal.onVolumen(Math.pow(10, dbDePos(p) / 20))} nombre={`Volumen de ${canal.nombre}`} texto={textoDb(dbCanal)} />
            <span className="vp-vu" aria-hidden="true">
              <span ref={vu} className="vp-vu-tapa" />
            </span>
          </div>
          <output className="vp-tira-db">{textoDb(dbCanal)}</output>
          <div className="vp-tira-ms">
            <button type="button" className="vp-ms m" aria-pressed={canal.silencio} onClick={canal.onSilencio} aria-label={canal.silencio ? `Volver a oír ${canal.nombre}` : `Callar ${canal.nombre}`}>
              M
            </button>
            <button type="button" className="vp-ms s" aria-pressed={canal.solo} onClick={canal.onSolo} aria-label={canal.solo ? `Quitar el solo de ${canal.nombre}` : `Solo ${canal.nombre}`}>
              S
            </button>
          </div>
          <div className="vp-tira-nombre">{canal.nombre}</div>
        </section>

        <section className="vp-tira vp-tira-salida" aria-label="Salida general">
          <div className="vp-tira-eq vacia" aria-hidden="true">
            <span>Estéreo</span>
          </div>
          <div className="vp-ranuras">
            <div className="vp-ranura on fija" title="Siempre puesto: que nada se pase de rojo">
              <span className="vp-ranura-luz" aria-hidden="true" />
              <span className="vp-ranura-nombre">Limitador</span>
            </div>
          </div>
          <div className="vp-perilla-hueco" aria-hidden="true" />
          <div className="vp-tira-fader">
            <Fader pos={posDeDb(dbGeneral)} onPos={(p) => onGeneral(Math.pow(10, dbDePos(p) / 20))} nombre="Volumen general" texto={textoDb(dbGeneral)} />
            <span className="vp-vu doble" aria-hidden="true">
              <span className="vp-vu-lado">
                <span ref={vuIzq} className="vp-vu-tapa" />
              </span>
              <span className="vp-vu-lado">
                <span ref={vuDer} className="vp-vu-tapa" />
              </span>
            </span>
          </div>
          <output className="vp-tira-db">{textoDb(dbGeneral)}</output>
          <div className="vp-tira-ms" aria-hidden="true" />
          <div className="vp-tira-nombre">Salida</div>
        </section>
      </div>

      {efecto && a && <VentanaEfecto id={efecto.id} canal={canal} ajustes={a} tocando={tocando} onCerrar={() => setAbierto(null)} />}
    </aside>
  );
}

// ——— La ventana de un efecto: su cara de aparato antiguo, su dibujo y sus perillas ———

export function VentanaEfecto({ id, canal, ajustes, tocando, onCerrar }: { id: Efecto; canal: CanalInspector; ajustes: AjustesCanal; tocando: boolean; onCerrar: () => void }) {
  usePasoAtras(true, 8, onCerrar);
  const e = EFECTOS.find((x) => x.id === id)!;
  const valores = ajustes[id] as unknown as Record<string, number> & { activo: boolean };
  const poner = (cambio: Record<string, number | string | boolean>) => canal.onAjustes((x) => ({ ...x, [id]: { ...x[id], ...cambio } }));
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onCerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar]);
  return (
    <div className="vp-plugin-fondo" onPointerDown={(ev) => ev.target === ev.currentTarget && onCerrar()}>
      <div className={`vp-plugin vp-plugin-${id}${valores.activo ? "" : " apagado"}`} role="dialog" aria-modal="true" aria-label={`${PLACA[id]} de ${canal.nombre}`}>
        <header className="vp-plugin-barra">
          <button
            type="button"
            className="vp-plugin-luz"
            aria-pressed={valores.activo}
            onClick={() => poner({ activo: !valores.activo })}
            aria-label={valores.activo ? "Apagar" : "Encender"}
            title={valores.activo ? "Apagar" : "Encender"}
          />
          <span className="vp-plugin-titulo">
            <b>{PLACA[id]}</b>
            <span>{canal.nombre}</span>
          </span>
          <button type="button" className="vp-plugin-cerrar" onClick={onCerrar} aria-label="Cerrar">
            ✕
          </button>
        </header>
        <div className="vp-plugin-cara">
          {id === "ecualizador" && <GraficaEq eq={ajustes.ecualizador} espectro={canal.espectro} onBanda={(k, v) => poner({ [k]: v })} />}
          {id === "compresor" && <AgujaCompresor leer={canal.reduccion} activo={valores.activo} />}
          {id === "reverb" && (
            <>
              <ColaReverb tiempo={ajustes.reverb.tiempo} predelay={ajustes.reverb.predelay} brillo={ajustes.reverb.brillo} />
              <div className="vp-plugin-tipos" role="radiogroup" aria-label="Tipo de reverb">
                {TIPOS_SALA.map((t) => (
                  <button key={t.id} type="button" role="radio" aria-checked={ajustes.reverb.tipo === t.id} onClick={() => poner({ tipo: t.id })}>
                    {t.nombre}
                  </button>
                ))}
              </div>
            </>
          )}
          {id === "delay" && <Bobinas gira={tocando && valores.activo} tiempo={ajustes.delay.tiempo} />}
          {id === "chorus" && <OndaChorus velocidad={ajustes.chorus.velocidad} profundidad={ajustes.chorus.profundidad} />}
          {id === "distorsion" && <Valvula brillo={valores.activo ? ajustes.distorsion.drive : 0} />}
          {id === "puerta" && <LuzPuerta leer={canal.nivel} umbral={ajustes.puerta.umbral} activo={valores.activo} />}
          <div className="vp-plugin-perillas">
            {e.mandos.map((m, i) => (
              <Perilla
                key={m.k}
                nombre={m.nombre}
                valor={Math.max(m.min, Math.min(m.max, valores[m.k]))}
                min={m.min}
                max={m.max}
                paso={m.paso}
                ver={m.ver}
                grande={id === "compresor" && i === 0}
                inicial={id === "ecualizador" ? 0 : undefined}
                onCambio={(v) => poner(m.aplicar ? m.aplicar(v) : { [m.k]: v })}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** La gráfica grande del ecualizador: la curva, sus tres puntos (se arrastran arriba y abajo) y el espectro de lo que suena */
function GraficaEq({ eq, espectro, onBanda }: { eq: AjustesCanal["ecualizador"]; espectro: () => AnalyserNode | null; onBanda: (k: string, v: number) => void }) {
  const W = 520;
  const H = 200;
  const RANGO = 18;
  const lienzo = useRef<HTMLCanvasElement>(null);
  const caja = useRef<SVGSVGElement>(null);
  const leer = useRef(espectro);
  useEffect(() => {
    leer.current = espectro;
  });
  // El espectro de lo que suena por el canal, detrás de la curva
  useEffect(() => {
    let id = 0;
    let datos: Float32Array<ArrayBuffer> | null = null;
    const pintar = () => {
      const cv = lienzo.current;
      const an = leer.current();
      if (cv && an) {
        const ctx = cv.getContext("2d");
        if (!datos || datos.length !== an.frequencyBinCount) datos = new Float32Array(an.frequencyBinCount);
        an.getFloatFrequencyData(datos);
        if (ctx) {
          ctx.clearRect(0, 0, cv.width, cv.height);
          ctx.beginPath();
          ctx.moveTo(0, cv.height);
          const n = datos.length;
          const ny = an.context.sampleRate / 2;
          for (let x = 0; x <= cv.width; x += 3) {
            const f = fDeX(x, cv.width);
            const k = Math.min(n - 1, Math.round((f / ny) * n));
            const d = Math.max(-100, Math.min(-10, datos[k]));
            ctx.lineTo(x, cv.height * (1 - (d + 100) / 90));
          }
          ctx.lineTo(cv.width, cv.height);
          ctx.closePath();
          ctx.fillStyle = "rgba(255, 196, 120, 0.16)";
          ctx.fill();
        }
      }
      id = requestAnimationFrame(pintar);
    };
    id = requestAnimationFrame(pintar);
    return () => cancelAnimationFrame(id);
  }, []);
  const arrastre = useRef<{ k: string; y: number; v: number } | null>(null);
  const yDeDb = (d: number) => H / 2 - (d / RANGO) * (H / 2);
  const c = caminoEq(eq, W, H, RANGO);
  return (
    <div className="vp-eq-grande">
      <canvas ref={lienzo} width={W} height={H} aria-hidden="true" />
      <svg ref={caja} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {[50, 100, 200, 500, 1000, 2000, 5000, 10000].map((f) => (
          <g key={f} className="rejilla">
            <path d={`M${xDeF(f, W)} 0V${H}`} />
            <text x={xDeF(f, W) + 3} y={H - 5}>
              {f >= 1000 ? `${f / 1000}k` : f}
            </text>
          </g>
        ))}
        {[-12, -6, 0, 6, 12].map((d) => (
          <g key={d} className={`rejilla${d === 0 ? " cero" : ""}`}>
            <path d={`M0 ${yDeDb(d)}H${W}`} />
            <text x={4} y={yDeDb(d) - 3}>
              {d > 0 ? `+${d}` : d}
            </text>
          </g>
        ))}
        <path className="relleno" d={`${c}L${W} ${H / 2}L0 ${H / 2}Z`} />
        <path className="curva" d={c} />
        {BANDAS.map((b) => {
          const v = eq[b.k];
          return (
            <circle
              key={b.k}
              className={`punto ${b.k}`}
              cx={xDeF(b.f, W)}
              cy={yDeDb(v)}
              r={9}
              role="slider"
              tabIndex={0}
              aria-label={`${b.nombre} (${b.f >= 1000 ? `${b.f / 1000} kHz` : `${b.f} Hz`})`}
              aria-valuemin={-12}
              aria-valuemax={12}
              aria-valuenow={v}
              aria-valuetext={`${v > 0 ? "+" : ""}${v} dB`}
              onPointerDown={(ev) => {
                ev.currentTarget.setPointerCapture(ev.pointerId);
                arrastre.current = { k: b.k, y: ev.clientY, v };
              }}
              onPointerMove={(ev) => {
                const a = arrastre.current;
                const el = caja.current;
                if (!a || a.k !== b.k || !el) return;
                const escala = H / el.getBoundingClientRect().height;
                const nuevo = a.v + ((a.y - ev.clientY) * escala * RANGO) / (H / 2);
                onBanda(b.k, Math.max(-12, Math.min(12, Math.round(nuevo))));
              }}
              onPointerUp={() => {
                arrastre.current = null;
              }}
              onKeyDown={(ev) => {
                const d = ev.key === "ArrowUp" ? 1 : ev.key === "ArrowDown" ? -1 : 0;
                if (!d) return;
                ev.preventDefault();
                onBanda(b.k, Math.max(-12, Math.min(12, v + d)));
              }}
            />
          );
        })}
      </svg>
    </div>
  );
}

/** El vúmetro de aguja del compresor: cuánto está apretando (de 0 a −20 dB), con la inercia de una aguja */
const AG_X = 120;
const AG_Y = 126;
/** Ángulo de la aguja (desde la vertical): 0 dB a la derecha (+45°), −20 dB a la izquierda (−45°) */
const anguloAguja = (d: number) => 45 + (Math.max(-20, Math.min(0, d)) / 20) * 90;
const puntoAguja = (ang: number, r: number) => {
  const a = (ang * Math.PI) / 180;
  return [AG_X + Math.sin(a) * r, AG_Y - Math.cos(a) * r] as const;
};
function AgujaCompresor({ leer, activo }: { leer: () => number; activo: boolean }) {
  const aguja = useRef<SVGGElement>(null);
  const ultima = useRef(leer);
  useEffect(() => {
    ultima.current = leer;
  });
  useEffect(() => {
    let id = 0;
    let visto = 0;
    const paso = () => {
      const r = Math.max(-20, Math.min(0, ultima.current()));
      visto += (r - visto) * (r < visto ? 0.35 : 0.08);
      if (aguja.current) aguja.current.style.transform = `rotate(${anguloAguja(visto)}deg)`;
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, []);
  const marcas = [0, -3, -6, -10, -15, -20];
  const [x0, y0] = puntoAguja(-45, 92);
  const [x1, y1] = puntoAguja(45, 92);
  return (
    <div className={`vp-vu-aguja${activo ? "" : " apagado"}`}>
      <svg viewBox="0 0 240 134" aria-hidden="true">
        <path className="arco" d={`M${x0.toFixed(1)} ${y0.toFixed(1)}A92 92 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`} />
        {marcas.map((m) => {
          const ang = anguloAguja(m);
          const [ax, ay] = puntoAguja(ang, 92);
          const [bx, by] = puntoAguja(ang, 101);
          const [tx, ty] = puntoAguja(ang, 112);
          return (
            <g key={m} className={m <= -10 ? "rojo" : ""}>
              <path d={`M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`} />
              <text x={tx.toFixed(1)} y={(ty + 4).toFixed(1)}>
                {-m}
              </text>
            </g>
          );
        })}
        <text className="leyenda" x={AG_X} y="86">
          reducción · dB
        </text>
        <g ref={aguja} className="aguja">
          <path d={`M${AG_X} ${AG_Y}V24`} />
        </g>
        <circle className="eje" cx={AG_X} cy={AG_Y} r="7" />
      </svg>
    </div>
  );
}

/** La cola de la reverb: el silencio del pre-delay y cómo se apaga (más larga cuanto más tiempo) */
function ColaReverb({ tiempo, predelay, brillo }: { tiempo: number; predelay: number; brillo: number }) {
  const W = 300;
  const H = 90;
  const total = 6.2;
  const x0 = (predelay / 1000 / total) * W;
  const puntos: string[] = [`M0 ${H}`, `L${x0.toFixed(1)} ${H}`, `L${x0.toFixed(1)} 10`];
  for (let x = x0; x <= W; x += 4) {
    const t = ((x - x0) / W) * total;
    const amp = Math.exp((-6.9 * t) / Math.max(0.2, tiempo));
    puntos.push(`L${x.toFixed(1)} ${(H - amp * (H - 10)).toFixed(1)}`);
  }
  puntos.push(`L${W} ${H}Z`);
  return (
    <svg className="vp-cola" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" style={{ "--brillo": brillo } as CSSProperties}>
      <path d={puntos.join("")} />
    </svg>
  );
}

/** Las dos bobinas del eco de cinta: giran mientras suena (más deprisa cuanto más corto el eco) */
function Bobinas({ gira, tiempo }: { gira: boolean; tiempo: number }) {
  const bobina = (cx: number) => (
    <g className="bobina" style={{ transformOrigin: `${cx}px 52px` }}>
      <circle cx={cx} cy="52" r="38" className="disco" />
      <circle cx={cx} cy="52" r="24" className="cinta" />
      {[0, 120, 240].map((g) => (
        <path key={g} d={`M${cx} 52L${cx + 30 * Math.cos((g * Math.PI) / 180)} ${52 + 30 * Math.sin((g * Math.PI) / 180)}`} className="radio" />
      ))}
      <circle cx={cx} cy="52" r="6" className="eje" />
    </g>
  );
  return (
    <svg className={`vp-bobinas${gira ? " gira" : ""}`} viewBox="0 0 260 104" aria-hidden="true" style={{ "--vuelta": `${Math.max(0.8, tiempo / 260)}s` } as CSSProperties}>
      <path className="cinta-tensa" d="M52 90L130 98L208 90" />
      {bobina(52)}
      {bobina(208)}
      <rect x="118" y="88" width="24" height="14" rx="3" className="cabeza" />
    </svg>
  );
}

/** La onda lenta que mueve el chorus */
function OndaChorus({ velocidad, profundidad }: { velocidad: number; profundidad: number }) {
  const W = 300;
  const H = 70;
  const vueltas = 1 + velocidad * 5;
  const amp = 4 + profundidad * 26;
  let d = "";
  for (let x = 0; x <= W; x += 3) d += `${x === 0 ? "M" : "L"}${x} ${(H / 2 - Math.sin((x / W) * vueltas * 2 * Math.PI) * amp).toFixed(1)}`;
  return (
    <svg className="vp-onda-chorus" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Una válvula que brilla más cuanto más se satura */
function Valvula({ brillo }: { brillo: number }) {
  return (
    <svg className="vp-valvula" viewBox="0 0 120 150" aria-hidden="true" style={{ "--brillo": brillo } as CSSProperties}>
      <defs>
        <radialGradient id="vp-brasa" cx="50%" cy="55%" r="50%">
          <stop offset="0%" stopColor="#ffd08a" />
          <stop offset="45%" stopColor="#ff8a2a" />
          <stop offset="100%" stopColor="#ff6a00" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse className="resplandor" cx="60" cy="72" rx="44" ry="56" fill="url(#vp-brasa)" />
      <path className="vidrio" d="M30 128V48a30 30 0 0 1 60 0v80z" />
      <path className="placa" d="M44 112V56h32v56z" />
      <path className="filamento" d="M54 100V66l6 8 6-8v34" />
      <rect className="zocalo" x="26" y="126" width="68" height="18" rx="3" />
    </svg>
  );
}

/** La luz de la puerta: encendida cuando deja pasar el sonido (lo que suena está por encima del umbral) */
function LuzPuerta({ leer, umbral, activo }: { leer: () => number; umbral: number; activo: boolean }) {
  const luz = useRef<HTMLSpanElement>(null);
  const datos = useRef({ leer, umbral, activo });
  useEffect(() => {
    datos.current = { leer, umbral, activo };
  });
  useEffect(() => {
    let id = 0;
    const paso = () => {
      const d = datos.current;
      const abierta = !d.activo || 20 * Math.log10(Math.max(1e-7, d.leer())) > d.umbral;
      luz.current?.classList.toggle("on", abierta);
      id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div className="vp-puerta">
      <span ref={luz} className="vp-puerta-luz" aria-hidden="true" />
      <span>Pasa el sonido</span>
    </div>
  );
}
