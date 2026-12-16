// Las notas de una toma de voz, para el afinador de la vista de pistas (como los editores de tono de los
// estudios): la voz se parte en notas (lo que cantas seguido en una misma altura), cada nota se puede
// subir o bajar arrastrándola, poco a poco (en céntimos) o de semitono en semitono, y la «Corrección»
// lleva cada nota al centro de la nota buena de la tonalidad. Se vuelve a pegar con el mismo PSOLA que
// «Afinar la voz» (lib/pistas/afinarVoz): tu voz tal cual, solo que en otra nota. El vibrato y las subidas
// de cada nota se quedan.

import { marcasDeVoz, notaCercana, pegarVoz, PASO_ANALISIS, respirar, type Analisis, type Tonalidad } from "./afinarVoz";
import type { NotaMovida } from "./tipos";

/** Una nota cantada: de qué punto a qué punto (cada punto, 10 ms) y su altura (MIDI con decimales) */
export interface NotaVoz {
  ini: number;
  fin: number;
  centro: number;
}

/** Lo que dura un punto del análisis (s) */
export const SEG_PUNTO = 0.01;
/** Una nota dura al menos esto (puntos): lo más corto se queda como está */
const MIN_NOTA = 6;
/** Cuánto (semitonos) y cuánto rato (puntos) tiene que cambiar la altura para que sea otra nota */
const SALTO = 0.75;
const SALTO_PUNTOS = 5;

/** La altura de cada punto en notas MIDI (NaN donde no hay nota) */
export function alturas(f0: Float32Array, la4 = 440): Float32Array {
  const m = new Float32Array(f0.length);
  for (let k = 0; k < f0.length; k++) m[k] = f0[k] > 0 ? 69 + 12 * Math.log2(f0[k] / la4) : NaN;
  return m;
}

function mediana(v: number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const h = o.length >> 1;
  return o.length % 2 ? o[h] : (o[h - 1] + o[h]) / 2;
}

/** Parte la voz en notas: cada tramo con nota, y dentro, donde la altura se queda en otro semitono un rato */
export function notasDeVoz({ f0 }: Analisis, la4 = 440): NotaVoz[] {
  const m = alturas(f0, la4);
  // (suavizada con la mediana de 5 puntos: un punto suelto no parte la nota)
  const s = new Float32Array(m.length).fill(NaN);
  for (let k = 0; k < m.length; k++) {
    if (Number.isNaN(m[k])) continue;
    const v: number[] = [];
    for (let j = Math.max(0, k - 2); j <= Math.min(m.length - 1, k + 2); j++) if (!Number.isNaN(m[j])) v.push(m[j]);
    s[k] = mediana(v);
  }
  const notas: NotaVoz[] = [];
  const cerrar = (ini: number, fin: number) => {
    if (fin - ini < MIN_NOTA) return;
    const v: number[] = [];
    for (let k = ini; k < fin; k++) if (!Number.isNaN(m[k])) v.push(m[k]);
    if (v.length) notas.push({ ini, fin, centro: mediana(v) });
  };
  let k = 0;
  while (k < s.length) {
    if (Number.isNaN(s[k])) {
      k++;
      continue;
    }
    // Un tramo con nota: se parte donde la altura se va a otro semitono y se queda allí
    let ini = k;
    let ref = Math.round(s[k]);
    let fuera = 0;
    let j = k;
    while (j < s.length && !Number.isNaN(s[j])) {
      if (Math.abs(s[j] - ref) > SALTO) {
        fuera++;
        if (fuera >= SALTO_PUNTOS) {
          const corte = j - fuera + 1;
          cerrar(ini, corte);
          ini = corte;
          ref = Math.round(s[j]);
          fuera = 0;
        }
      } else fuera = 0;
      j++;
    }
    cerrar(ini, j);
    k = j;
  }
  return notas;
}

/**
 * Cuánto se sube o baja la voz cada 10 ms (veces: 1 = igual). `destinos[i]`: la nota (MIDI entero) a la
 * que llevas la nota i arrastrándola, o null; `correccion` (0 a 1): cuánto se lleva cada nota sin mover
 * al centro de la nota buena de la tonalidad. Entre notas, el cambio se hace en 30 ms (sin saltos).
 */
export function vecesDeNotas(analisis: Analisis, notas: NotaVoz[], destinos: (number | null)[], correccion: number, tonalidad: Tonalidad): Float32Array {
  const n = analisis.f0.length;
  const sube = new Float32Array(n);
  notas.forEach((nota, i) => {
    const d = destinos[i];
    const c = Math.max(0, Math.min(1, correccion));
    const semitonos = d !== null && d !== undefined ? d - nota.centro : c * (notaCercana(nota.centro, tonalidad) - nota.centro);
    const x = Math.max(-12, Math.min(12, semitonos));
    for (let k = nota.ini; k < nota.fin && k < n; k++) sube[k] = x;
    // (lo de alrededor de la nota sin nota propia: lo mismo, para que la entrada y la salida vayan con ella)
    for (let k = nota.ini - 1; k >= Math.max(0, nota.ini - 4) && !notas.some((o) => k >= o.ini && k < o.fin); k--) sube[k] = x;
    for (let k = nota.fin; k < Math.min(n, nota.fin + 4) && !notas.some((o) => k >= o.ini && k < o.fin); k++) sube[k] = x;
  });
  // Suave: media de 3 puntos (30 ms) hacia los dos lados
  const suave = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let t = 0;
    let c = 0;
    for (let j = Math.max(0, k - 1); j <= Math.min(n - 1, k + 1); j++) {
      t += sube[j];
      c++;
    }
    suave[k] = t / c;
  }
  const veces = new Float32Array(n);
  for (let k = 0; k < n; k++) veces[k] = Math.pow(2, suave[k] / 12);
  return veces;
}

/** Si hay algo que cambiar (alguna nota movida o con corrección) */
export const hayCambios = (destinos: (number | null)[], correccion: number) => correccion > 0.001 || destinos.some((d) => d !== null);

/** La toma con las notas cambiadas (mismo largo, las dos orejas). `progreso`: de 0 a 1 */
export async function cambiarNotas(
  datos: Int16Array,
  analisis: Analisis,
  notas: NotaVoz[],
  destinos: (number | null)[],
  correccion: number,
  tonalidad: Tonalidad,
  progreso?: (p: number) => void,
): Promise<Int16Array> {
  const n = datos.length >> 1;
  const veces = vecesDeNotas(analisis, notas, destinos, correccion, tonalidad);
  const marcas = marcasDeVoz(datos, analisis.f0);
  progreso?.(0.2);
  await respirar();
  return pegarVoz(datos, analisis.f0, marcas, n, (t) => t, veces, progreso, 0.2);
}

/** La tonalidad de una escala del afinador: «sola» (la que se oye, `sola`), «cromatica» o «tónica:modo» */
export function tonalidadDeEscala(escala: string, sola: Tonalidad): Tonalidad {
  if (escala === "sola") return sola;
  if (escala === "cromatica") return { tonica: 0, modo: "cromatica" };
  const [t, m] = escala.split(":");
  const tonica = Number(t);
  return Number.isFinite(tonica) && (m === "mayor" || m === "menor") ? { tonica: ((tonica % 12) + 12) % 12, modo: m } : sola;
}

/**
 * Las notas movidas guardadas (centro en puntos desde el principio del archivo), en las notas de esta voz:
 * cada nota coge la movida cuyo centro cae dentro de ella (la más cercana a su centro). `desde`: el
 * fotograma del archivo en que empieza la voz analizada.
 */
export function destinosDeMovidas(notas: NotaVoz[], movidas: NotaMovida[], desde: number): (number | null)[] {
  const p0 = desde / PASO_ANALISIS;
  return notas.map((n) => {
    const c = p0 + (n.ini + n.fin) / 2;
    let mejor: NotaMovida | null = null;
    for (const m of movidas) if (m.t >= p0 + n.ini && m.t < p0 + n.fin && (!mejor || Math.abs(m.t - c) < Math.abs(mejor.t - c))) mejor = m;
    return mejor && Number.isFinite(mejor.a) ? mejor.a : null;
  });
}

/** Al revés: las notas movidas de esta voz, para guardarlas (centro en puntos desde el principio del archivo) */
export function movidasDeDestinos(notas: NotaVoz[], destinos: (number | null)[], desde: number): NotaMovida[] {
  const p0 = desde / PASO_ANALISIS;
  const r: NotaMovida[] = [];
  notas.forEach((n, i) => {
    const d = destinos[i];
    if (d !== null && d !== undefined && Number.isFinite(d)) r.push({ t: Math.round((p0 + (n.ini + n.fin) / 2) * 100) / 100, a: Math.round(d * 1000) / 1000 });
  });
  return r;
}
