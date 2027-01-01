// Un rasgueo de guitarra acústica hecho por el propio aparato, para los acordes que no traen su grabación (los
// de tus canciones). Cada cuerda es una cuerda pulsada de verdad en números (Karplus-Strong): un golpe de púa
// que da vueltas por un trozo de cuerda tan largo como su nota y se va apagando, antes los agudos. Las seis,
// una detrás de otra como al bajar la mano, pasan por la caja de la guitarra.

import { crearWav } from "@/lib/pistas/wav";

const HZ = 44100;
const DURA = 4.2;
/** La 6.ª a la 1.ª, al aire */
const CUERDAS = [40, 45, 50, 55, 59, 64];
/** Lo que tarda la mano de una cuerda a la siguiente (s) */
const ENTRE_CUERDAS = 0.0115;
/** Lo que resuena la caja: Hz, lo estrecho y cuánto */
const CAJA: [number, number, number][] = [
  [104, 7, 0.5],
  [206, 9, 0.42],
  [395, 7, 0.24],
  [1900, 1.4, 0.2],
];

function azar(semilla: number) {
  let s = semilla >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}

/** Suma una cuerda a `sale`, desde la muestra `desde` */
function cuerda(sale: Float32Array, desde: number, midi: number, fuerza: number, semilla: number) {
  const f = 440 * 2 ** ((midi - 69) / 12);
  const grave = Math.max(0, Math.min(1, (64 - midi) / 24));
  // Lo que se apaga en cada vuelta: todo un poco, y los agudos más
  const apaga = 0.1 - 0.05 * grave;
  const dura = 7.5 + 4 * grave;
  const queda = 10 ** (-3 / (f * dura));
  const vuelta = HZ / f - apaga;
  const n = Math.floor(vuelta - 0.25);
  const resto = vuelta - n;
  const c = (1 - resto) / (1 + resto);
  // El golpe: ruido sin su punta más aguda, y sin los armónicos que no salen donde da la púa
  const ruido = azar(semilla);
  const golpe = new Float32Array(n);
  let suave = 0;
  let mas = 0;
  for (let i = 0; i < n; i++) {
    suave += (ruido() - suave) * 0.06;
    golpe[i] = mas += (suave - mas) * (0.05 + 0.03 * fuerza);
  }
  const pua = Math.max(1, Math.round(n * 0.17));
  const linea = new Float32Array(n);
  let energia = 0;
  for (let i = 0; i < n; i++) {
    linea[i] = golpe[i] - 0.85 * golpe[(i - pua + n) % n];
    energia += linea[i] ** 2;
  }
  const g = (fuerza * 0.34) / Math.sqrt(energia / n || 1);
  for (let i = 0; i < n; i++) linea[i] *= g;
  let [p, antes, x1, y1] = [0, 0, 0, 0];
  for (let i = desde; i < sale.length; i++) {
    const v = linea[p];
    sale[i] += v;
    const filtrada = queda * ((1 - apaga) * v + apaga * antes);
    antes = v;
    // (la parte de la vuelta que no es una muestra entera: sin esto, la cuerda desafina)
    const y = c * filtrada + x1 - c * y1;
    x1 = filtrada;
    y1 = y;
    linea[p] = y;
    p = p + 1 === n ? 0 : p + 1;
  }
}

/** Lo que resuena una parte de la caja */
function resuena(x: Float32Array, sale: Float32Array, hz: number, q: number, cuanto: number) {
  const w = (2 * Math.PI * hz) / HZ;
  const alfa = Math.sin(w) / (2 * q);
  const a0 = 1 + alfa;
  const b = alfa / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alfa) / a0;
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const y = b * (x[i] - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = y;
    sale[i] += y * cuanto;
  }
}

/** El rasgueo de una postura («x02210»), en estéreo intercalado */
export function rasgueoDe(postura: string): Int16Array {
  const cuerdas = new Float32Array(Math.round(HZ * DURA));
  let orden = 0;
  [...postura].forEach((t, i) => {
    if (t === "x") return;
    const midi = CUERDAS[i] + Number(t);
    // (la mano baja: las graves primero y un poco más fuertes)
    cuerda(cuerdas, Math.round(orden * ENTRE_CUERDAS * HZ), midi, 1 - orden * 0.045, 7919 * (i + 1) + midi);
    orden++;
  });
  const caja = cuerdas.map((v) => v * 0.72);
  for (const [hz, q, cuanto] of CAJA) resuena(cuerdas, caja, hz, q, cuanto);
  // Un poco de sitio alrededor, distinto a cada lado
  const ecos = [
    [0.0113, 0.13, 0.0197, 0.09, 0.0311, 0.06],
    [0.0137, 0.13, 0.0229, 0.09, 0.0347, 0.06],
  ].map((e) => [Math.round(e[0] * HZ), e[1], Math.round(e[2] * HZ), e[3], Math.round(e[4] * HZ), e[5]]);
  const n = caja.length;
  const mezcla = new Float32Array(n * 2);
  let pico = 1e-6;
  let energia = 0;
  for (let i = 0; i < n; i++) {
    const fin = Math.min(1, (n - i) / (HZ * 0.5));
    for (let l = 0; l < 2; l++) {
      const e = ecos[l];
      const v = (caja[i] + (i >= e[0] ? caja[i - e[0]] * e[1] : 0) + (i >= e[2] ? caja[i - e[2]] * e[3] : 0) + (i >= e[4] ? caja[i - e[4]] * e[5] : 0)) * fin;
      mezcla[2 * i + l] = v;
      pico = Math.max(pico, Math.abs(v));
      if (i < HZ / 4) energia += v * v;
    }
  }
  // (igual de fuerte que los rasgueos grabados de las lecciones de Galileo)
  const sube = Math.min(0.145 / Math.sqrt(energia / (HZ / 2) || 1), 0.9 / pico);
  const s = new Int16Array(n * 2);
  for (let i = 0; i < s.length; i++) s[i] = mezcla[i] * sube * 32767;
  return s;
}

export const archivoDeRasgueo = (postura: string): Promise<ArrayBuffer> => crearWav(rasgueoDe(postura), HZ).arrayBuffer();
