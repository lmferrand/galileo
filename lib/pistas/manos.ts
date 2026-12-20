// Qué mano toca cada nota de un piano: la izquierda se escribe en el pentagrama de abajo (clave de fa) y la
// derecha en el de arriba (clave de sol). De cada golpe, las de abajo son de la izquierda y las de arriba de la
// derecha; por dónde se parte se elige mirando la canción entera: que cada mano alcance lo suyo, esté por su
// lado del teclado y se mueva lo menos posible.

import type { NotaEscrita } from "./partitura";

/** El Do central: por debajo, la izquierda; por encima, la derecha */
const CENTRO = 60;
/** Dónde están las manos al empezar */
const AL_EMPEZAR = { izq: 48, der: 69 };

/** Lo que cuesta que una mano toque esas notas (en orden, de grave a aguda) */
function postura(midis: number[], izq: boolean): number {
  if (!midis.length) return 0;
  const abre = midis[midis.length - 1] - midis[0];
  let v = Math.max(0, abre - 12) * 1.5 + Math.max(0, midis.length - 5) * 4;
  // (cuanto más se mete en el lado de la otra, más raro)
  for (const m of midis) v += Math.max(0, izq ? m - CENTRO : CENTRO - m) * 0.14;
  return v;
}

/**
 * De cada golpe, cuántas notas (empezando por la más grave) toca la izquierda. `midis`: en orden, de grave a aguda.
 */
export function repartirManos(golpes: { q: number; midis: number[] }[]): number[] {
  interface Modo {
    coste: number;
    de: number;
    izq: number;
    der: number;
  }
  const pasos: Modo[][] = [];
  let antes: Modo[] = [{ coste: 0, de: 0, ...AL_EMPEZAR }];
  for (const { midis } of golpes) {
    const modos: Modo[] = [];
    for (let k = 0; k <= midis.length; k++) {
      const suyas = midis.slice(0, k);
      const otras = midis.slice(k);
      const fijo = postura(suyas, true) + postura(otras, false) - (k > 0 && otras.length ? Math.min(12, otras[0] - suyas[k - 1]) * 0.06 : 0);
      const ci = k ? (suyas[0] + suyas[k - 1]) / 2 : null;
      const cd = otras.length ? (otras[0] + otras[otras.length - 1]) / 2 : null;
      let mejor: Modo | null = null;
      antes.forEach((a, de) => {
        const coste =
          a.coste +
          fijo +
          (ci === null ? 0 : Math.max(0, Math.abs(ci - a.izq) - 3) * 0.08) +
          (cd === null ? 0 : Math.max(0, Math.abs(cd - a.der) - 3) * 0.08) +
          // (las manos no se cruzan con la que se queda quieta)
          (ci !== null && cd === null ? Math.max(0, ci - a.der + 3) * 0.2 : 0) +
          (cd !== null && ci === null ? Math.max(0, a.izq + 3 - cd) * 0.2 : 0);
        if (!mejor || coste < mejor.coste) mejor = { coste, de, izq: ci ?? a.izq, der: cd ?? a.der };
      });
      modos.push(mejor as unknown as Modo);
    }
    pasos.push(modos);
    antes = modos;
  }
  const elegidos: number[] = [];
  let k = antes.reduce((a, m, i) => (m.coste < antes[a].coste ? i : a), 0);
  for (let i = pasos.length - 1; i >= 0; i--) {
    elegidos.push(k);
    k = pasos[i][k].de;
  }
  return elegidos.reverse();
}

/** Las notas ya escritas, cada una con su mano (para las partituras de piano de antes, que no la tenían) */
export function ponerManos(notas: NotaEscrita[]): NotaEscrita[] {
  const por = new Map<number, NotaEscrita[]>();
  for (const n of notas) por.set(n.q, [...(por.get(n.q) ?? []), n]);
  const golpes = [...por.entries()].sort((a, b) => a[0] - b[0]).map(([q, suyas]) => ({ q, suyas: suyas.sort((a, b) => a.midi - b.midi) }));
  const cuantas = repartirManos(golpes.map((g) => ({ q: g.q, midis: g.suyas.map((n) => n.midi) })));
  return golpes.flatMap((g, i) => g.suyas.map((n, j) => (j < cuantas[i] ? { ...n, izq: true } : { midi: n.midi, q: n.q, d: n.d })));
}
