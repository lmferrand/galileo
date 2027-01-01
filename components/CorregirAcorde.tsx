"use client";

// Corregir un acorde de una lección sacada del Estudio: qué nota y qué clase es (suena al elegirlo), si
// empieza antes o después, partirlo en dos o quitarlo. Ocupa el sitio del acorde de la lección.

import DiagramaAcorde from "./DiagramaAcorde";
import { leerAcorde, nombreAcorde, nombreNota, TIPOS, type Acorde } from "@/lib/aprender/acordes";
import { aDondeMover, cambiar, cambiarTodos, mover, partir, quitar, sePuedePartir } from "@/lib/aprender/corregir";
import { reloj, type Leccion } from "@/lib/aprender/leccion";

interface Props {
  leccion: Leccion;
  /** El acorde elegido */
  k: number;
  /** Cómo se llamaba antes de cambiarlo, si hay más con ese nombre */
  antes: string | null;
  /** Suena su trozo de la canción, repitiéndose */
  sonando: boolean;
  onCambio: (l: Leccion, k: number, antes?: string) => void;
  onOirCancion: (() => void) | null;
  onOirAcorde: () => void;
}

const NOTAS = Array.from({ length: 12 }, (_, r) => r);

export default function CorregirAcorde({ leccion: l, k, antes, sonando, onCambio, onOirCancion, onOirAcorde }: Props) {
  const suyo = l.acordes[k];
  const a: Acorde = leerAcorde(suyo.c) ?? { r: 0, tipo: "", bajo: null };
  const bemoles = !!l.bemoles;
  const poner = (x: Partial<Acorde>) => {
    const n = { ...a, ...x };
    // (con otra nota, el bajo de antes ya no dice nada)
    if (x.r !== undefined || n.bajo === n.r) n.bajo = null;
    const c = nombreAcorde(n, bemoles);
    if (c !== suyo.c) onCambio(cambiar(l, k, c), k, suyo.c);
    else onOirAcorde();
  };
  const iguales = antes && antes !== suyo.c ? l.acordes.filter((x) => x.c === antes).length : 0;
  return (
    <section className="lc-acorde lc-corregir" aria-label="Corregir el acorde">
      <div className="co-cab">
        <div>
          <h2 className={suyo.c.length > 5 ? "largo" : undefined}>{suyo.c}</h2>
          <span>En {reloj(suyo.t)}</span>
        </div>
        <button type="button" className="lc-oir" onClick={onOirAcorde} aria-label="Oír acorde">
          ♪ Acorde
        </button>
        {onOirCancion && (
          <button type="button" className={`lc-oir${sonando ? " activo" : ""}`} aria-label={sonando ? "Parar la canción" : "Oír canción"} aria-pressed={sonando} onClick={onOirCancion} title="Repite este trozo de la canción: cambia el acorde hasta que cuadre">
            {sonando ? "■ Parar" : "▶ Canción"}
          </button>
        )}
      </div>
      <div className="co-notas" role="group" aria-label="La nota">
        {NOTAS.map((r) => (
          <button key={r} type="button" aria-pressed={a.r === r} className={a.r === r ? "activo" : undefined} onClick={() => poner({ r })}>
            {nombreNota(r, bemoles)}
          </button>
        ))}
      </div>
      <div className="co-tipos" role="group" aria-label="La clase de acorde">
        {TIPOS.map((t) => (
          <button key={t.tipo} type="button" aria-pressed={a.tipo === t.tipo} className={a.tipo === t.tipo ? "activo" : undefined} onClick={() => poner({ tipo: t.tipo })}>
            {t.nombre}
          </button>
        ))}
        <label className={a.bajo !== null ? "activo" : undefined}>
          <span>Bajo</span>
          <select value={a.bajo ?? a.r} onChange={(e) => poner({ bajo: Number(e.target.value) })} aria-label="La nota del bajo">
            {NOTAS.map((r) => (
              <option key={r} value={r}>
                {nombreNota(r, bemoles)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="co-mas">
        <button type="button" disabled={aDondeMover(l, k, -1) === null} onClick={() => onCambio(mover(l, k, -1), k)} title="Empieza un tiempo antes">
          ◀ Antes
        </button>
        <button type="button" disabled={aDondeMover(l, k, 1) === null} onClick={() => onCambio(mover(l, k, 1), k)} title="Empieza un tiempo después">
          Después ▶
        </button>
        <button type="button" disabled={!sePuedePartir(l, k)} onClick={() => onCambio(partir(l, k), k + 1)} title="Hay otro acorde en medio: lo parte en dos">
          Partir
        </button>
        <button type="button" disabled={l.acordes.length < 2} onClick={() => onCambio(quitar(l, k), Math.max(0, k - 1))} title="Aquí no cambia: sigue el de antes">
          Quitar
        </button>
      </div>
      {iguales > 0 && antes && (
        <button type="button" className="co-todos" onClick={() => onCambio(cambiarTodos(l, antes, suyo.c), k)}>
          Cambiar también {iguales === 1 ? "el otro" : `los otros ${iguales}`} «{antes}»
        </button>
      )}
      <DiagramaAcorde nombre={suyo.c} forma={l.formas[suyo.c]} />
    </section>
  );
}
