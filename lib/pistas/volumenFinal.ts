// El volumen final al exportar la mezcla: se mide su sonoridad (LUFS integrados, como manda la norma
// de radiodifusión ITU-R BS.1770: con el filtro K y las puertas de −70 y −10) y su pico real (entre
// muestras, mirando 4 veces más fino), y se deja como suena en la Mesa, a −14 LUFS con el pico en −1 dB
// (lo que piden las plataformas de música) o a −9 LUFS (más fuerte). Todo sube o baja por igual y un
// limitador con anticipación (5 ms) frena los picos para que nunca pase de −1 dB.
// Se elige en la hoja de Exportar de la vista de pistas y junto a «Guardar mi mezcla»; se recuerda en
// este aparato (como el formato: lib/pistas/formato).

import { useSyncExternalStore } from "react";
import { FRECUENCIA } from "./tipos";

export type VolumenFinal = "mesa" | "plataformas" | "fuerte";

/** A cuánto sale cada opción (LUFS) y su techo (dB de pico real) */
export const OBJETIVOS: Record<Exclude<VolumenFinal, "mesa">, { lufs: number; pico: number }> = {
  plataformas: { lufs: -14, pico: -1 },
  fuerte: { lufs: -9, pico: -1 },
};

export const OPCIONES_VOLUMEN: { valor: VolumenFinal; nombre: string; detalle: string; nota: string }[] = [
  { valor: "mesa", nombre: "Como suena en la Mesa", detalle: "sin cambiar nada", nota: "Sale con el volumen que tiene, sin cambiar nada." },
  { valor: "plataformas", nombre: "Para plataformas", detalle: "−14 LUFS, pico −1 dB", nota: "A −14 LUFS y con el pico en −1 dB, como piden las plataformas de música." },
  { valor: "fuerte", nombre: "Más fuerte", detalle: "−9 LUFS, pico −1 dB", nota: "A −9 LUFS: más fuerte, con menos diferencia entre lo flojo y lo fuerte." },
];

// ---------- Lo elegido, recordado en el aparato ----------
const CLAVE = "galileo:exportar:volumen";
const oyentes = new Set<() => void>();
let actual: VolumenFinal | null = null;
const esVolumen = (x: unknown): x is VolumenFinal => x === "mesa" || x === "plataformas" || x === "fuerte";

export function leerVolumenFinal(): VolumenFinal {
  if (actual) return actual;
  try {
    const v = localStorage.getItem(CLAVE);
    actual = esVolumen(v) ? v : "mesa";
  } catch {
    actual = "mesa";
  }
  return actual;
}

export function ponerVolumenFinal(v: VolumenFinal) {
  actual = v;
  try {
    localStorage.setItem(CLAVE, v);
  } catch {
    /* sin almacenamiento: vale para esta vez */
  }
  oyentes.forEach((o) => o());
}

const suscribir = (o: () => void) => {
  oyentes.add(o);
  return () => {
    oyentes.delete(o);
  };
};
export const useVolumenFinal = (): VolumenFinal => useSyncExternalStore(suscribir, leerVolumenFinal, () => "mesa" as const);

// ---------- Medir ----------
export interface Medida {
  /** Sonoridad integrada (LUFS); null si es demasiado corto o es silencio */
  lufs: number | null;
  /** Pico real, entre muestras (dB) */
  pico: number;
}

/** Los coeficientes del filtro K a una frecuencia de muestreo (los dos filtros de la norma) */
function filtroK(fs: number) {
  // 1) Realce de agudos (lo que hace la cabeza al oír)
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const realce = { b0: (Vh + (Vb * K) / Q + K * K) / a0, b1: (2 * (K * K - Vh)) / a0, b2: (Vh - (Vb * K) / Q + K * K) / a0, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  // 2) Paso alto (los graves muy bajos cuentan menos)
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const pasoAlto = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  return { realce, pasoAlto };
}

/** La energía de cada trozo de 100 ms (los dos canales, ya con el filtro K; con la ganancia `k`·`g[i]` si se da) */
function energias(canales: Float32Array[], n: number, fs: number, k = 1, g?: Float32Array): Float64Array {
  const paso = Math.round(fs * 0.1);
  const cuantos = Math.floor(n / paso);
  const e = new Float64Array(cuantos);
  const { realce: r, pasoAlto: p } = filtroK(fs);
  for (const x of canales) {
    // (dos biquads seguidos, en forma directa II traspuesta)
    let r1 = 0,
      r2 = 0,
      p1 = 0,
      p2 = 0;
    let m = 0,
      dentro = 0,
      suma = 0;
    for (let i = 0; i < cuantos * paso; i++) {
      const v = g ? x[i] * k * g[i] : x[i] * k;
      const y1 = r.b0 * v + r1;
      r1 = r.b1 * v - r.a1 * y1 + r2;
      r2 = r.b2 * v - r.a2 * y1;
      const y2 = p.b0 * y1 + p1;
      p1 = p.b1 * y1 - p.a1 * y2 + p2;
      p2 = p.b2 * y1 - p.a2 * y2;
      suma += y2 * y2;
      if (++dentro === paso) {
        e[m++] += suma;
        suma = 0;
        dentro = 0;
      }
    }
  }
  return e;
}

/** Sonoridad integrada (LUFS) de los dos canales: bloques de 400 ms que se pisan un 75 %, con las dos puertas */
export function medirLufs(canales: Float32Array[], n: number, fs = FRECUENCIA, k = 1, g?: Float32Array): number | null {
  const e = energias(canales, n, fs, k, g);
  const paso = Math.round(fs * 0.1);
  const bloques = e.length - 3;
  if (bloques < 1) return null;
  const z = new Float64Array(bloques);
  for (let j = 0; j < bloques; j++) z[j] = (e[j] + e[j + 1] + e[j + 2] + e[j + 3]) / (4 * paso);
  const sonoridad = (x: number) => -0.691 + 10 * Math.log10(x);
  // Puerta absoluta (−70) y luego la relativa (10 por debajo de la media de lo que pasó la primera)
  let suma = 0,
    cuenta = 0;
  for (const x of z) {
    if (x > 0 && sonoridad(x) > -70) {
      suma += x;
      cuenta++;
    }
  }
  if (!cuenta) return null;
  const relativa = sonoridad(suma / cuenta) - 10;
  suma = 0;
  cuenta = 0;
  for (const x of z) {
    if (x > 0 && sonoridad(x) > -70 && sonoridad(x) > relativa) {
      suma += x;
      cuenta++;
    }
  }
  return cuenta ? sonoridad(suma / cuenta) : null;
}

/** El interpolador para mirar entre muestras (3 puntos entre cada dos: 4 veces más fino) */
const MEDIO = 6;
const FASES = [0.25, 0.5, 0.75].map((f) => {
  const h = new Float64Array(2 * MEDIO);
  let s = 0;
  for (let k = 0; k < 2 * MEDIO; k++) {
    const t = f - (k - MEDIO + 1);
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const w = 0.5 + 0.5 * Math.cos((Math.PI * t) / MEDIO);
    h[k] = sinc * w;
    s += h[k];
  }
  for (let k = 0; k < 2 * MEDIO; k++) h[k] /= s;
  return h;
});

/** El pico real (lineal) de un canal (×`k`·`g[i]` si se da). Entre muestras se mira solo donde ya se
 *  está cerca del pico (a menos de 6 dB): ahí es donde puede pasarse. */
function picoReal(x: Float32Array, n: number, g?: Float32Array, k = 1): number {
  const v = (i: number) => (g ? x[i] * g[i] * k : x[i] * k);
  let pico = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(g ? x[i] * g[i] * k : x[i] * k);
    if (a > pico) pico = a;
  }
  if (!pico) return 0;
  const umbral = pico * 0.5;
  let real = pico;
  const ancho = 2 * MEDIO;
  const ventana = new Float64Array(ancho);
  for (let i = MEDIO - 1; i < n - MEDIO; i++) {
    const a0 = Math.abs(v(i));
    const a1 = Math.abs(v(i + 1));
    if (a0 < umbral && a1 < umbral) continue;
    for (let j = 0; j < ancho; j++) ventana[j] = v(i - MEDIO + 1 + j);
    for (const h of FASES) {
      let y = 0;
      for (let j = 0; j < ancho; j++) y += h[j] * ventana[j];
      const a = y < 0 ? -y : y;
      if (a > real) real = a;
    }
  }
  return real;
}

const dB = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);

export function medir(canales: Float32Array[], n: number, fs = FRECUENCIA): Medida {
  return { lufs: medirLufs(canales, n, fs), pico: dB(Math.max(...canales.map((c) => picoReal(c, n)))) };
}

// ---------- Ajustar ----------
/** Anticipación del limitador (5 ms) y lo que tarda en soltar (80 ms) */
const ANTICIPA = Math.round(FRECUENCIA * 0.005);
const SUELTA = 0.08;

/**
 * Las ganancias del limitador para que la señal (×`k`) no pase de `techo` (lineal) en ninguna muestra:
 * baja antes de cada pico (anticipándose) y vuelve poco a poco. Nunca deja pasar de `techo`.
 */
function ganancias(canales: Float32Array[], n: number, k: number, techo: number, fs: number): Float32Array {
  const g = new Float32Array(n);
  // Lo que hace falta en cada muestra, el mínimo de las últimas ANTICIPA+1 (una cola de índices, de
  // menor a mayor valor, sobre un anillo con lo que hacía falta) y la vuelta poco a poco (sin pasar
  // nunca de lo que hace falta)
  const L = ANTICIPA + 1;
  const hace = new Float32Array(L);
  const cola = new Int32Array(L);
  let ini = 0,
    cuantos = 0;
  const alfa = 1 - Math.exp(-1 / (SUELTA * fs));
  let r = 1;
  for (let i = 0; i < n; i++) {
    let a = 0;
    for (const c of canales) {
      const v = Math.abs(c[i] * k);
      if (v > a) a = v;
    }
    const h = a > techo ? techo / a : 1;
    hace[i % L] = h;
    // (fuera lo que ya no está en la ventana, y por detrás lo que no es menor)
    if (cuantos && cola[ini] <= i - L) {
      ini = (ini + 1) % L;
      cuantos--;
    }
    while (cuantos && hace[cola[(ini + cuantos - 1) % L] % L] >= h) cuantos--;
    cola[(ini + cuantos) % L] = i;
    cuantos++;
    r = Math.min(hace[cola[ini] % L], r + (1 - r) * alfa);
    g[i] = r;
  }
  // La media de las siguientes ANTICIPA+1: baja suave antes del pico y llega a tiempo
  let suma = 0;
  for (let j = 0; j < Math.min(L, n); j++) suma += g[j];
  for (let i = 0; i < n; i++) {
    const quedan = Math.min(L, n - i);
    const media = suma / quedan;
    suma -= g[i];
    if (i + L < n) suma += g[i + L];
    g[i] = media;
  }
  return g;
}

/**
 * Deja los canales (en su sitio) a la sonoridad del objetivo, con el pico real por debajo de su techo.
 * Devuelve la medida de antes y la de después (null si no se ha podido medir: demasiado corto o silencio).
 */
export function ajustarVolumen(canales: Float32Array[], n: number, volumen: VolumenFinal, fs = FRECUENCIA): { antes: Medida; despues: Medida } | null {
  if (!n || !canales.length) return null;
  const antes = medir(canales, n, fs);
  if (volumen === "mesa" || antes.lufs === null) return { antes, despues: antes };
  const objetivo = OBJETIVOS[volumen];
  const tope = (x: number) => Math.max(-30, Math.min(24, x));
  // Todo por igual hasta el objetivo; el limitador frena los picos y con eso baja algo la sonoridad: se
  // vuelve a calcular cuánto subir (por la secante: con mucho limitador, subir 1 dB da menos de 1) unas
  // pocas veces. Luego, si entre muestras aún se pasa del techo, techo más bajo y otra vez.
  let techo = Math.pow(10, (objetivo.pico - 0.1) / 20);
  let subir = tope(objetivo.lufs - antes.lufs);
  let k = Math.pow(10, subir / 20);
  let g = ganancias(canales, n, k, techo, fs);
  for (let vuelta = 0; vuelta < 3; vuelta++) {
    let previo: { subir: number; lufs: number } | null = null;
    for (let intento = 0; intento < 6; intento++) {
      const ahora = medirLufs(canales, n, fs, k, g);
      if (ahora === null || Math.abs(ahora - objetivo.lufs) < 0.2) break;
      const pendiente = previo && Math.abs(ahora - previo.lufs) > 0.01 ? (ahora - previo.lufs) / (subir - previo.subir) : 1;
      const paso = Math.max(-12, Math.min(12, (objetivo.lufs - ahora) / Math.max(0.1, pendiente)));
      previo = { subir, lufs: ahora };
      const nuevo = tope(subir + paso);
      if (Math.abs(nuevo - subir) < 0.01) break;
      subir = nuevo;
      k = Math.pow(10, subir / 20);
      g = ganancias(canales, n, k, techo, fs);
    }
    const pasa = dB(Math.max(...canales.map((c) => picoReal(c, n, g, k)))) - objetivo.pico;
    if (pasa <= 0) break;
    techo *= Math.pow(10, -(pasa + 0.05) / 20);
    g = ganancias(canales, n, k, techo, fs);
  }
  for (const c of canales) for (let i = 0; i < n; i++) c[i] *= k * g[i];
  return { antes, despues: medir(canales, n, fs) };
}

// ---------- Decirlo ----------
const numero = (x: number) => (Math.round(x * 10) / 10).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace("-", "−");
const textoDe = (m: Medida) => `${m.lufs === null ? "sin medir" : `${numero(m.lufs)} LUFS`}, pico ${Number.isFinite(m.pico) ? `${numero(m.pico)} dB` : "—"}`;

/** «Sonaba a −18,2 LUFS, pico −0,4 dB; sale a −14,0 LUFS, pico −1,0 dB.» */
export function textoMedida(m: { antes: Medida; despues: Medida }, volumen: VolumenFinal): string {
  if (m.antes.lufs === null) return volumen === "mesa" ? "" : "Es demasiado corto (o callado) para medir su volumen: sale como suena en la Mesa.";
  if (volumen === "mesa") return `Volumen: ${textoDe(m.antes)}.`;
  return `Sonaba a ${textoDe(m.antes)}; sale a ${textoDe(m.despues)}.`;
}
