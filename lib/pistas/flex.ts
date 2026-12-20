// Mover un trozo de voz sin dejar huecos ni pisar lo de al lado (como el «flex» de los estudios): el
// trozo va entero y tal cual, y lo de antes y lo de después se estiran o se encogen un poco para cerrar
// el hueco, sin cambiar la nota (PSOLA, como el afinador: se recolocan los periodos de la voz).
//
// Cada lado se estira como mucho hasta el corte de al lado (los cortes no se mueven: son anclas) y, como
// mucho, unos 250–600 ms. Un lado solo se estira si en esa unión hay voz: si allí hay silencio, el hueco
// (o lo que se pisa) no se oye y lo de al lado se queda donde estaba. Si un lado no da para tanto (un
// trozo vecino muy corto), se hace a la antigua: pisa o deja un hueco, con un fundido de 10 ms.

import { analizarVoz, marcasDeVoz, PASO_ANALISIS } from "./afinarVoz";

const SR = 44100;
/** Lo que se procesa de más a cada lado de una zona (tal cual), para unir sin costuras */
const PAD = Math.round(SR * 0.03);
/** Los fundidos de las uniones */
const F = Math.round(SR * 0.01);
/** Lo más corta que puede quedar una zona estirada */
const MIN_ZONA = Math.round(SR * 0.04);
/** Lo que se estira o encoge como mucho una zona */
const RATIO_MIN = 0.6;
const RATIO_MAX = 1 / RATIO_MIN;
/** En los últimos 150 ms de una zona se va encajando la voz para que acabe justo donde empieza el trozo */
const AJUSTE = Math.round(SR * 0.15);

type Lector = (pos: number) => [number, number];

/** Lo fuerte de la toma: el percentil 90 de su volumen, en trozos de 20 ms */
function fuerzaDe(datos: Int16Array): number {
  const n = datos.length >> 1;
  const B = Math.round(SR * 0.02);
  const v: number[] = [];
  for (let b = 0; b + B <= n; b += B) {
    let e = 0;
    for (let i = b; i < b + B; i++) e += ((datos[2 * i] + datos[2 * i + 1]) / 2) ** 2;
    v.push(Math.sqrt(e / B));
  }
  v.sort((x, y) => x - y);
  return v.length ? v[Math.floor(v.length * 0.9)] : 0;
}

/**
 * La zona [s0, s1) de la voz estirada a `largo` muestras, sin cambiar la nota, con PAD de más a cada
 * lado (tal cual). Devuelve (largo + 2·PAD) muestras estéreo: la 0 es la posición s0 − PAD.
 * `x`: la voz (estéreo); `f0` y `marcas` de esa misma voz.
 */
function estirarZona(x: Int16Array, f0: Float32Array, marcas: number[], s0: number, s1: number, largo: number): Float32Array {
  const n = x.length >> 1;
  const total = largo + 2 * PAD;
  const salida = new Float32Array(total * 2);
  const peso = new Float32Array(total);
  const ratio = (s1 - s0) / largo;
  const mapa = (t: number) => {
    const q = t - PAD;
    if (q <= 0) return s0 + q;
    if (q >= largo) return s1 + (q - largo);
    return s0 + q * ratio;
  };
  const inversa = (s: number) => (s <= s0 ? PAD + (s - s0) : s >= s1 ? PAD + largo + (s - s1) : PAD + (s - s0) / ratio);
  const conNota = (s: number) => f0[Math.min(f0.length - 1, Math.max(0, Math.round(s / PASO_ANALISIS)))] > 0;
  const M = marcas.length;
  if (!M) return salida;
  // Empezar en la primera marca de la zona con su borde: ahí lo que sale es la voz tal cual
  let j = 0;
  while (j + 1 < M && marcas[j] < s0 - PAD) j++;
  let ts = inversa(marcas[j]);
  while (ts < total) {
    const u = mapa(ts);
    while (j + 1 < M && Math.abs(marcas[j + 1] - u) <= Math.abs(marcas[j] - u)) j++;
    while (j > 0 && Math.abs(marcas[j - 1] - u) < Math.abs(marcas[j] - u)) j--;
    const a = marcas[j];
    const izq = j > 0 ? a - marcas[j - 1] : j + 1 < M ? marcas[j + 1] - a : 220;
    const der = j + 1 < M ? marcas[j + 1] - a : izq;
    const centro = Math.round(ts);
    for (let d = -izq; d < der; d++) {
      const o = a + d;
      const destino = centro + d;
      if (o < 0 || o >= n || destino < 0 || destino >= total) continue;
      const w = d < 0 ? 0.5 * (1 + Math.cos((Math.PI * d) / izq)) : 0.5 * (1 + Math.cos((Math.PI * d) / der));
      salida[2 * destino] += w * x[2 * o];
      salida[2 * destino + 1] += w * x[2 * o + 1];
      peso[destino] += w;
    }
    // Con nota: al periodo siguiente (la nota no cambia; lo que se estira es saltarse o repetir periodos).
    // Sin nota: a lo que toque de la marca siguiente
    let paso: number;
    if (conNota(a)) paso = der;
    else {
      const sig = j + 1 < M ? marcas[j + 1] : a + 220;
      const pendiente = Math.max(0.2, (mapa(ts + 64) - mapa(ts)) / 64);
      paso = Math.min(2 * der, Math.max(16, (sig - u) / pendiente));
    }
    // Al final de la zona, encajar poco a poco: que cada periodo caiga justo donde va (para unir con el trozo)
    if (ts - PAD > largo - AJUSTE) paso -= 0.12 * (ts - inversa(a));
    ts += Math.max(16, paso);
  }
  for (let i = 0; i < total; i++) {
    const p = peso[i] > 1e-4 ? peso[i] : 1;
    salida[2 * i] /= p;
    salida[2 * i + 1] /= p;
  }
  return salida;
}

/**
 * Mueve el trozo [ini, fin) `paso` fotogramas sin dejar huecos: lo de antes y lo de después se estiran
 * o encogen (sin cambiar la nota) hasta los cortes de al lado. `cortes`: los de la toma. Si se sale por
 * delante, la toma empieza antes: `empieza` (0 o negativo). `flex`: si se ha podido estirar algún lado.
 * `entero`: sin estirar lo de al lado (un piano, con varias notas a la vez, no se puede estirar así).
 */
export async function moverTrozoFlex(datos: Int16Array, cortes: number[], ini: number, fin: number, paso: number, entero = false): Promise<{ datos: Int16Array; empieza: number; flex: boolean }> {
  const frames = datos.length >> 1;
  const a = Math.max(0, Math.min(ini, frames));
  const b = Math.max(a, Math.min(fin, frames));
  const d = Math.round(paso);
  const L = Math.min(Math.round(SR * 0.6), Math.max(Math.round(SR * 0.25), 8 * Math.abs(d)));
  const antes = cortes.filter((c) => c < a - 1).reduce((m, c) => Math.max(m, c), 0);
  const despues = cortes.filter((c) => c > b + 1).reduce((m, c) => Math.min(m, c), frames);
  const cabe = (viejo: number, nuevo: number) => viejo >= MIN_ZONA && nuevo >= MIN_ZONA && nuevo / viejo >= RATIO_MIN && nuevo / viejo <= RATIO_MAX;
  // ¿Hay voz en [p0, p1)? (más de la décima parte de lo fuerte de la toma)
  const fuerte = fuerzaDe(datos);
  const conVoz = (p0: number, p1: number) => {
    const i0 = Math.max(0, Math.round(p0));
    const i1 = Math.min(frames, Math.round(p1));
    if (i1 <= i0) return false;
    let e = 0;
    for (let i = i0; i < i1; i++) e += ((datos[2 * i] + datos[2 * i + 1]) / 2) ** 2;
    return Math.sqrt(e / (i1 - i0)) > fuerte * 0.1;
  };
  const V = Math.round(SR * 0.02);
  // Lado de antes: [z0, a) → [z0, a + d). Hace falta si se pisa voz (d < 0) o si se corta voz (d > 0)
  const z0 = Math.max(antes, a - L);
  const vozAntes = d < 0 ? conVoz(a + d, a) : conVoz(a - V, a);
  const flexAntes = !entero && a > 0 && vozAntes && cabe(a - z0, a + d - z0);
  // Lado de después: [b, z1) → [b + d, z1)
  const z1 = Math.min(despues, b + L);
  const vozDespues = d > 0 ? conVoz(b, b + d) : conVoz(b - V, b) || conVoz(b, b + V);
  const flexDespues = !entero && b < frames && vozDespues && cabe(z1 - b, z1 - (b + d));

  // La voz de las zonas (y algo más) para saber sus periodos
  let zonaAntes: Float32Array | null = null;
  let zonaDespues: Float32Array | null = null;
  if (flexAntes || flexDespues) {
    const r0 = Math.max(0, (flexAntes ? z0 : b) - PAD - 2048);
    const r1 = Math.min(frames, (flexDespues ? z1 : a) + PAD + 2048);
    const sub = datos.subarray(r0 * 2, r1 * 2);
    const { f0 } = await analizarVoz(sub);
    const marcas = marcasDeVoz(sub, f0);
    if (flexAntes) zonaAntes = estirarZona(sub, f0, marcas, z0 - r0, a - r0, a + d - z0);
    if (flexDespues) zonaDespues = estirarZona(sub, f0, marcas, b - r0, z1 - r0, z1 - (b + d));
  }

  const original: Lector = (p) => (p >= 0 && p < frames ? [datos[2 * p], datos[2 * p + 1]] : [0, 0]);
  const silencio: Lector = () => [0, 0];
  const trozo: Lector = (p) => original(p - d);
  const deZona =
    (z: Float32Array, desde: number): Lector =>
    (p) => {
      const i = p - desde;
      return i >= 0 && i < z.length >> 1 ? [z[2 * i], z[2 * i + 1]] : [0, 0];
    };

  // Los tramos de lo que sale, en orden, y si cada unión junta lo mismo (fundido lineal) o cosas
  // distintas (fundido de igual potencia)
  // (las uniones con una zona estirada van en sus bordes, que son la voz tal cual: sin costuras; un
  // hueco más corto que un fundido no se deja: se funde directamente)
  const tramos: { desde: number; lee: Lector; igual: boolean }[] = [];
  const m = PAD >> 1;
  if (a > 0 && flexAntes && zonaAntes) {
    tramos.push({ desde: -Infinity, lee: original, igual: true });
    tramos.push({ desde: z0 - m, lee: deZona(zonaAntes, z0 - PAD), igual: true });
    tramos.push({ desde: a + d + m, lee: trozo, igual: true });
  } else {
    if (a > 0) tramos.push({ desde: -Infinity, lee: original, igual: false });
    if (d >= F) tramos.push({ desde: a > 0 ? a : -Infinity, lee: silencio, igual: false });
    // (si salta por encima de lo que venía detrás, eso se queda donde estaba)
    if (b < frames && a + d - b >= F) tramos.push({ desde: b, lee: original, igual: false });
    tramos.push({ desde: tramos.length ? a + d : -Infinity, lee: trozo, igual: false });
  }
  if (b < frames && flexDespues && zonaDespues) {
    tramos.push({ desde: b + d - m, lee: deZona(zonaDespues, b + d - PAD), igual: true });
    tramos.push({ desde: z1 + m, lee: original, igual: true });
  } else if (a - (b + d) >= F) {
    // (igual hacia atrás: lo de en medio se queda donde estaba, y el hueco es el suyo)
    tramos.push({ desde: b + d, lee: original, igual: false });
    tramos.push({ desde: a, lee: silencio, igual: false });
    if (b < frames) tramos.push({ desde: b, lee: original, igual: false });
  } else if (b < frames) {
    if (-d >= F) {
      tramos.push({ desde: b + d, lee: silencio, igual: false });
      tramos.push({ desde: b, lee: original, igual: false });
    } else tramos.push({ desde: b + d, lee: original, igual: false });
  }

  const empieza = Math.min(0, a + d);
  const finSalida = Math.max(frames, b + d);
  const total = finSalida - empieza;
  const out = new Int16Array(total * 2);
  const h = F >> 1;
  let k = 0;
  for (let p = empieza; p < finSalida; p++) {
    while (k + 1 < tramos.length && p >= tramos[k + 1].desde + h) k++;
    let l: number;
    let r: number;
    const sig = tramos[k + 1];
    if (sig && p >= sig.desde - h) {
      // fundido entre el tramo k y el siguiente
      const t = (p - (sig.desde - h) + 0.5) / F;
      const [ga, gb] = sig.igual ? [1 - t, t] : [Math.cos((t * Math.PI) / 2), Math.sin((t * Math.PI) / 2)];
      const [l1, r1] = tramos[k].lee(p);
      const [l2, r2] = sig.lee(p);
      l = l1 * ga + l2 * gb;
      r = r1 * ga + r2 * gb;
    } else [l, r] = tramos[k].lee(p);
    const o = (p - empieza) * 2;
    out[o] = Math.max(-32768, Math.min(32767, Math.round(l)));
    out[o + 1] = Math.max(-32768, Math.min(32767, Math.round(r)));
  }
  return { datos: out, empieza, flex: flexAntes || flexDespues };
}
