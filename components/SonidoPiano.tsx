"use client";

// El sonido del piano de cola: el piano dibujado (su tapa se abre y se cierra arrastrándola, sus cuerdas
// se encienden con lo que tocas y su pedal baja con el tuyo), los pianos que hay para elegir y sus
// efectos. Lo usan la pantalla del piano de la Mesa (PianoMesa) y la de una toma ya grabada (PianoDeToma).
// Dibujado con estilos, sin fotos ni marcas.

import { useEffect, useState } from "react";
import { accesible, Rueda, useArrastre, type PropsMando } from "./MandosMesa";
import { TIPOS_SALA } from "@/lib/mesa/ajustes";
import { ANCHO_MAX, EQ_MAX, esSonido, PIANO_DE_SERIE, SONIDOS_PIANO, type AjustesPiano } from "@/lib/piano/ajustes";
import { NOTA_MAX, NOTA_MIN, pianoBajado, type CargaPiano } from "@/lib/piano/cola";
import { LISTA_PIANOS, PIANOS, type PianoId } from "@/lib/piano/pianos";

// ---------- El piano dibujado ----------

/** Lo honda que es la tapa a lo largo del piano (0, en el teclado; 1, en la cola): recta, y luego la curva */
function hondura(u: number): number {
  if (u > 0.82) return 0.6 * Math.sqrt(Math.max(0, 1 - ((u - 0.82) / 0.18) ** 2));
  if (u < 0.34) return 1;
  const t = (u - 0.34) / 0.48;
  return 1 - 0.4 * (t * t * (3 - 2 * t));
}
/** Lo más que se abre (radianes) */
const ABIERTA = (46 * Math.PI) / 180;
/** Un punto de la tapa: a lo largo (u) y desde las bisagras hacia el borde (d) */
function punto(u: number, d: number, tapa: number): [number, number] {
  const a = tapa * ABIERTA;
  const suelo = d * Math.cos(a);
  return [230 + (-24 + u * 44) * suelo + u * 376, 166 + 17 * suelo - 186 * d * Math.sin(a)];
}
const PASOS = Array.from({ length: 29 }, (_, k) => k / 28);
const trazo = (l: [number, number][]) => l.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
/** Las cuerdas, reflejadas en la tapa: las graves, largas y junto a las bisagras; las agudas, cortas */
const cuerda = (n: number, tapa: number) => {
  const t = (n - NOTA_MIN) / (NOTA_MAX - NOTA_MIN);
  const d = 0.1 + t * 0.78;
  return trazo([punto(0.05, d, tapa), punto(0.9 - 0.66 * t ** 0.8, d, tapa)]);
};
const CUERDAS = Array.from({ length: 26 }, (_, k) => NOTA_MIN + Math.round((k * (NOTA_MAX - NOTA_MIN)) / 25));

const textoTapa = (v: number) => (v > 0.95 ? "abierta" : v < 0.05 ? "cerrada" : `a medias (${Math.round(v * 100)} %)`);

function Dibujo({ a, onCambio, pulsadas, pedal }: { a: AjustesPiano; onCambio: (a: AjustesPiano) => void; pulsadas?: ReadonlySet<number>; pedal?: boolean }) {
  const { tapa } = a;
  const mando: PropsMando = { nombre: "Tapa del piano", valor: tapa, min: 0, max: 1, paso: 0.01, porDefecto: 1, ver: textoTapa, onCambio: (v) => onCambio({ ...a, tapa: v }) };
  const manejo = useArrastre(mando, (el) => el.getBoundingClientRect().height * 0.9);
  const contorno = `${trazo([punto(0, 0, tapa), ...PASOS.map((u) => punto(u, hondura(u), tapa))])}Z`;
  const borde = trazo([punto(0, 0, tapa), ...PASOS.map((u) => punto(u, hondura(u), tapa))]);
  const apoyo = punto(0.16, 0.84, tapa);
  return (
    <div className={`pc-escena acabado-${a.piano}`}>
      <svg viewBox="0 0 720 322" aria-hidden="true">
        <defs>
          <linearGradient id="pc-laca" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="pc-claro" />
            <stop offset="0.3" className="pc-medio" />
            <stop offset="1" className="pc-oscuro" />
          </linearGradient>
          <linearGradient id="pc-dentro" x1="0" y1="1" x2="0.2" y2="0">
            <stop offset="0" className="pc-claro" />
            <stop offset="0.55" className="pc-medio" />
            <stop offset="1" className="pc-oscuro" />
          </linearGradient>
          <linearGradient id="pc-oro" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f0d28c" />
            <stop offset="1" stopColor="#9a702c" />
          </linearGradient>
        </defs>
        <ellipse className="pc-sombra" cx="384" cy="308" rx="300" ry="11" />
        {/* Las patas, con sus ruedas, y la lira de los pedales */}
        <path className="pc-pata atras" d="M262 222 L286 222 L279 298 L269 298 Z" />
        <path className="pc-pata" d="M150 224 L180 224 L171 300 L159 300 Z" />
        <path className="pc-pata" d="M566 224 L596 224 L587 300 L575 300 Z" />
        <g className="pc-laton">
          <circle cx="165" cy="303" r="5" />
          <circle cx="274" cy="301" r="4" />
          <circle cx="581" cy="303" r="5" />
        </g>
        <path className="pc-pata" d="M208 224 L214 224 L216 284 L210 284 Z M236 224 L242 224 L240 284 L234 284 Z M200 282 L250 282 L250 292 L200 292 Z" />
        <g className="pc-laton">
          <path d="M186 288 L206 286 L206 291 L187 294 Z" />
          <path d="M184 294 L206 291 L206 296 L185 300 Z" />
          <path className={`pc-pisa${pedal ? " abajo" : ""}`} d="M182 300 L206 296 L206 301 L183 306 Z" />
        </g>
        {/* Dentro: el arpa dorada y sus cuerdas (se ven con la tapa abierta) */}
        <path d="M206 183 L230 166 L606 166 L650 183 Z" fill="url(#pc-oro)" />
        <path className="pc-arpa" d="M232 170 L600 170 M226 174 L560 174 M220 178 L470 178" />
        {tapa > 0.12 && <path className="pc-apoyo" d={trazo([punto(0.16, 1, 0), apoyo])} />}
        {/* La tapa, con el reflejo de las cuerdas */}
        <path d={contorno} fill="url(#pc-dentro)" />
        <g className="pc-reflejo" style={{ opacity: Math.min(1, tapa * 1.6) }}>
          {CUERDAS.map((n) => (
            <path key={n} d={cuerda(n, tapa)} />
          ))}
        </g>
        <g className="pc-vibran" style={{ opacity: tapa < 0.12 ? 0 : 1 }}>{pulsadas && [...pulsadas].map((n) => <path key={n} d={cuerda(n, tapa)} />)}</g>
        <path className="pc-canto" d={borde} />
        {/* La caja: el brazo del teclado, el costado y la curva de la cola */}
        <path className="pc-teclas" d="M92 193 L128 193 L128 200 L88 200 Z" />
        <path d="M76 228 L76 210 Q78 199 92 199 L128 199 L128 183 L608 183 Q654 184 654 206 Q654 228 608 228 Z" fill="url(#pc-laca)" />
        <path className="pc-brillo" d="M134 190 L606 190 Q640 190 645 202" />
        <path className="pc-moldura" d="M78 221 L610 221 Q642 220 648 209" />
        {/* El atril */}
        <path className="pc-atril" d="M150 183 L196 139 L203 141 L162 183 Z" />
      </svg>
      <span className="pc-asa" {...accesible(mando)} {...manejo} />
      <p className="pc-tapa-texto">
        Tapa <b>{textoTapa(tapa)}</b>
      </p>
    </div>
  );
}

/** Un piano de cola visto desde arriba, para su ficha */
const Silueta = () => (
  <svg viewBox="0 0 60 44" aria-hidden="true">
    <path className="pc-silueta" d="M4 5 H40 C52 5 57 10 57 16 C57 23 50 24 44 26 C36 29 35 39 24 39 H4 Z" />
    <path className="pc-silueta-cuerdas" d="M13 11 H48 M13 16 H50 M13 21 H42 M13 26 H35 M13 31 H28" />
    <rect className="pc-silueta-teclas" x="4" y="5" width="5.5" height="34" rx="1" />
  </svg>
);

// ---------- Elegir piano y mover sus efectos ----------

const pct = (v: number) => `${Math.round(v * 100)} %`;
const enDb = (v: number) => (v > 0 ? `+${v.toFixed(1).replace(".", ",")} dB` : `${v.toFixed(1).replace(".", ",").replace("-", "−")} dB`);

/** Cuáles están ya en este aparato (null: aún no se sabe; se mira al abrir y cada vez que termina de prepararse uno) */
function useBajados(carga: CargaPiano | null): ReadonlySet<PianoId> | null {
  const [bajados, setBajados] = useState<ReadonlySet<PianoId> | null>(null);
  const listo = !carga || carga.hechas >= carga.total;
  useEffect(() => {
    if (!listo) return;
    let vivo = true;
    void Promise.all(LISTA_PIANOS.map(async (p) => ((await pianoBajado(p.id)) ? p.id : null))).then((l) => {
      if (vivo) setBajados(new Set(l.filter((x) => x !== null)));
    });
    return () => {
      vivo = false;
    };
  }, [listo, carga?.piano]);
  return bajados;
}

export default function SonidoPiano({
  ajustes: a,
  onCambio,
  carga,
  sonando,
  pulsadas,
  pedal,
}: {
  ajustes: AjustesPiano;
  onCambio: (a: AjustesPiano) => void;
  /** Cómo va lo que se está preparando (null: nada cargando) */
  carga: CargaPiano | null;
  /** El que suena ahora (mientras se baja otro, el de antes) */
  sonando: PianoId | null;
  pulsadas?: ReadonlySet<number>;
  pedal?: boolean;
}) {
  const bajados = useBajados(carga);
  const s = PIANO_DE_SERIE;
  const bajando = (id: PianoId) => carga?.piano === id && carga.hechas < carga.total;
  const situacion = (id: PianoId, mb: number) => {
    if (bajando(id) && carga) return `${bajados?.has(id) ? "Preparando" : "Bajando"}: ${Math.round((carga.hechas / carga.total) * 100)} %`;
    if (carga?.error && carga.piano === id && a.piano === id) return "No se ha podido bajar entero";
    if (sonando === id) return "Suena ahora";
    if (!bajados) return "\u00a0";
    return bajados.has(id) ? "Ya está en tu aparato" : `Se baja al elegirlo: ${mb} MB`;
  };
  const rueda = (etiqueta: string, nombre: string, valor: number, pone: (v: number) => AjustesPiano, o: { max?: number; min?: number; paso?: number; de?: number; ver?: (v: number) => string } = {}) => (
    <Rueda
      key={etiqueta}
      etiqueta={etiqueta}
      p={{ nombre, valor, min: o.min ?? 0, max: o.max ?? 1, paso: o.paso ?? 0.01, porDefecto: o.de ?? 0, ver: o.ver ?? pct, onCambio: (v) => onCambio(pone(v)) }}
    />
  );
  const banda = (k: keyof AjustesPiano["eq"], etiqueta: string) =>
    rueda(etiqueta, `${etiqueta} del piano`, a.eq[k], (v) => ({ ...a, eq: { ...a.eq, [k]: v } }), { min: -EQ_MAX, max: EQ_MAX, paso: 0.5, ver: enDb });

  return (
    <div className="pc-sonido">
      <Dibujo a={a} onCambio={onCambio} pulsadas={pulsadas} pedal={pedal} />

      <div className="pc-elegir">
        <div className="pc-pianos" role="radiogroup" aria-label="Qué piano suena">
          {LISTA_PIANOS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={a.piano === p.id}
              className={`pc-piano acabado-${p.id}`}
              // (si falló al bajarse, tocarlo otra vez lo vuelve a intentar)
              onClick={() => onCambio({ ...a, piano: p.id })}
            >
              <Silueta />
              <span className="pc-piano-nombre">{p.nombre}</span>
              <span className="pc-piano-caracter">{p.caracter}</span>
              <span className="pc-piano-estado">{situacion(p.id, p.mb)}</span>
              {bajando(p.id) && carga && <span className="pc-piano-barra" style={{ width: `${(carga.hechas / carga.total) * 100}%` }} />}
            </button>
          ))}
        </div>
        <div className="pc-sonidos" role="group" aria-label="Sonidos preparados">
          {SONIDOS_PIANO.map((x) => (
            <button key={x.nombre} type="button" aria-pressed={esSonido(a, x.efectos)} onClick={() => onCambio({ piano: a.piano, ...structuredClone(x.efectos) })}>
              {x.nombre}
            </button>
          ))}
        </div>
      </div>

      <section className="eq-panel pc-panel" aria-label="Efectos del piano">
        <div className="pc-ruedas">
          {rueda("Resonancia", "Resonancia de las cuerdas con el pedal", a.resonancia, (v) => ({ ...a, resonancia: v }))}
          {rueda("Anchura", "Anchura del piano", a.ancho, (v) => ({ ...a, ancho: v }), { max: ANCHO_MAX, de: s.ancho })}
          {banda("graves", "Graves")}
          {banda("cuerpo", "Cuerpo")}
          {banda("presencia", "Presencia")}
          {banda("aire", "Aire")}
          {rueda("Compresor", "Compresor del piano", a.compresor, (v) => ({ ...a, compresor: v }))}
          {rueda("Sala", "Cantidad de sala", a.sala.mezcla, (v) => ({ ...a, sala: { ...a.sala, mezcla: v } }))}
        </div>
        <div className="pc-salas" role="group" aria-label="Tipo de sala">
          {TIPOS_SALA.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={a.sala.tipo === t.id}
              // (con la rueda a cero no se oiría el cambio: se abre un poco)
              onClick={() => onCambio({ ...a, sala: { tipo: t.id, mezcla: a.sala.mezcla || 0.2 } })}
            >
              {t.nombre}
            </button>
          ))}
        </div>
      </section>

      <p className="piano-credito pc-credito">
        {PIANOS[a.piano].nombre}: {PIANOS[a.piano].credito}
      </p>
    </div>
  );
}
