// «Lo mejor»: una toma hecha con trozos de las tomas de una carpeta (como el «comping» de un estudio).
// Pasas el dedo por un trozo de una toma y ese trozo pasa a sonar de esa toma. Es una toma más de la
// carpeta, con su propio sonido (se compone aquí y se guarda como las demás): así suena igual en
// Pistas, en la Mesa y en la mezcla que guardas. Los trozos van en fotogramas de la canción, donde
// están las tomas de las que salen; en las uniones, un fundido corto para que no se note el corte.

import { FRECUENCIA, type TomaCancion, type Trozo } from "./tipos";

/** El fundido entre dos trozos seguidos (fotogramas a cada lado de la unión) */
const FUNDIDO = Math.round(FRECUENCIA * 0.012);
/** El fundido en un borde suelto (el principio, el final o un hueco) */
const BORDE = Math.round(FRECUENCIA * 0.003);
/** Un trozo más corto que esto no se queda suelto: se lo come el de al lado */
export const TROZO_MINIMO = Math.round(FRECUENCIA * 0.05);

export const NOMBRE_LO_MEJOR = "Lo mejor";

/** Pone `nuevo` encima de los trozos que había: lo que pisa, se recorta; lo que queda de migajas, se lo come el nuevo */
export function ponerTrozo(trozos: Trozo[], nuevo: Trozo): Trozo[] {
  const n = { ...nuevo };
  for (const t of trozos) {
    // (si de un trozo pisado quedaría una migaja a un lado, el nuevo llega hasta su borde)
    if (t.desde < n.desde && t.hasta > n.desde && n.desde - t.desde < TROZO_MINIMO) n.desde = t.desde;
    if (t.hasta > n.hasta && t.desde < n.hasta && t.hasta - n.hasta < TROZO_MINIMO) n.hasta = t.hasta;
  }
  const quedan: Trozo[] = [];
  for (const t of trozos) {
    if (t.hasta <= n.desde || t.desde >= n.hasta) {
      quedan.push({ ...t });
      continue;
    }
    if (t.desde < n.desde) quedan.push({ ...t, hasta: n.desde });
    if (t.hasta > n.hasta) quedan.push({ ...t, desde: n.hasta });
  }
  quedan.push(n);
  quedan.sort((a, b) => a.desde - b.desde);
  // Los seguidos de la misma toma, en uno
  const juntos: Trozo[] = [];
  for (const t of quedan) {
    const u = juntos[juntos.length - 1];
    if (u && u.toma === t.toma && u.hasta >= t.desde) u.hasta = Math.max(u.hasta, t.hasta);
    else if (t.hasta - t.desde > 0) juntos.push(t);
  }
  return juntos;
}

// ---- Igualar el volumen de los trozos (que no se note que uno se cantó más bajito) ----
/** Se mide en bloques de 50 ms, como un medidor de sonoridad */
const BLOQUE = Math.round(FRECUENCIA * 0.05);
/** Por debajo de −50 dBFS no se canta: silencio o ruido de fondo */
const PUERTA = 32768 * 0.00316;
/** Con menos voz que esto (0,3 s), el trozo se mide con su toma entera */
const VOZ_MINIMA = Math.round(FRECUENCIA * 0.3);
/** Lo más que se sube o se baja un trozo (±12 dB): más, el ruido de fondo de una toma floja se notaría */
const GANANCIA_MAX = 4;
/** El pico más alto que puede quedar al subirlo (sin saturar) */
const PICO_MAX = 32000;

type Medida = { nivel: number; voz: number; pico: number };

/**
 * Cuánto suena lo cantado entre esos fotogramas de una toma: la media (RMS) de los bloques con voz, sin
 * los silencios ni las colas flojas (los que quedan 10 dB por debajo de la media). `voz`: fotogramas con voz.
 */
export function nivelDe(datos: Int16Array, de: number, a: number): Medida {
  const largo = datos.length >> 1;
  const ini = Math.max(0, Math.round(de));
  const fin = Math.min(largo, Math.round(a));
  const potencias: number[] = [];
  let pico = 0;
  for (let b = ini; b < fin; b += BLOQUE) {
    const c = Math.min(fin, b + BLOQUE);
    let p = 0;
    for (let x = b; x < c; x++) {
      const l = datos[x * 2];
      const r = datos[x * 2 + 1];
      const m = (l + r) / 2;
      p += m * m;
      const ab = l < 0 ? -l : l;
      const ar = r < 0 ? -r : r;
      if (ab > pico) pico = ab;
      if (ar > pico) pico = ar;
    }
    potencias.push(p / (c - b));
  }
  const conVoz = potencias.filter((p) => p >= PUERTA * PUERTA);
  if (!conVoz.length) return { nivel: 0, voz: 0, pico };
  const media = conVoz.reduce((s, p) => s + p, 0) / conVoz.length;
  const fuertes = conVoz.filter((p) => p >= media * 0.1);
  return { nivel: Math.sqrt(fuertes.reduce((s, p) => s + p, 0) / fuertes.length), voz: fuertes.length * BLOQUE, pico };
}

/**
 * Para que «Lo mejor» suene parejo: por cuánto multiplicar cada trozo para que lo cantado en él quede al
 * nivel de los demás (la mediana de todos, pesando cuánto se canta en cada uno), sin pasar de ±12 dB ni
 * saturar. Un trozo casi sin voz se mide con su toma entera; sin voz ninguna, se queda como está.
 */
export function ganancias(trozos: Trozo[], fuentes: Map<string, { datos: Int16Array; desde: number }>): number[] {
  const enteras = new Map<string, Medida>();
  const medidas = trozos.map((t): Medida | null => {
    const f = fuentes.get(t.toma);
    if (!f) return null;
    const m = nivelDe(f.datos, t.desde - f.desde, t.hasta - f.desde);
    if (m.voz >= VOZ_MINIMA) return m;
    let toda = enteras.get(t.toma);
    if (!toda) {
      toda = nivelDe(f.datos, 0, f.datos.length >> 1);
      enteras.set(t.toma, toda);
    }
    return toda.voz ? { nivel: toda.nivel, voz: Math.max(m.voz, BLOQUE), pico: m.pico } : null;
  });
  const validas = medidas.filter((m): m is Medida => !!m && m.nivel > 0).sort((a, b) => a.nivel - b.nivel);
  if (validas.length < 2) return trozos.map(() => 1);
  const total = validas.reduce((s, m) => s + m.voz, 0);
  let acumulado = 0;
  let objetivo = validas[validas.length - 1].nivel;
  for (const m of validas) {
    acumulado += m.voz;
    if (acumulado >= total / 2) {
      objetivo = m.nivel;
      break;
    }
  }
  return medidas.map((m) => {
    if (!m || m.nivel <= 0) return 1;
    let g = Math.max(1 / GANANCIA_MAX, Math.min(GANANCIA_MAX, objetivo / m.nivel));
    if (m.pico * g > PICO_MAX) g = Math.max(Math.min(1, g), PICO_MAX / Math.max(1, m.pico));
    return g;
  });
}

/**
 * El sonido de «Lo mejor»: cada trozo, de su toma (`fuentes`: su sonido, estéreo intercalado, y dónde
 * empieza en la canción). Entre dos trozos seguidos, un fundido cruzado; en los bordes sueltos, uno muy
 * corto (sin chasquidos). Con `igualar`, cada trozo sube o baja para sonar al nivel de los demás
 * (ganancias). Devuelve el sonido y el fotograma de la canción en que empieza.
 */
export function componer(trozos: Trozo[], fuentes: Map<string, { datos: Int16Array; desde: number }>, igualar = false): { datos: Int16Array; desde: number } {
  if (!trozos.length) return { datos: new Int16Array(0), desde: 0 };
  const ini = Math.min(...trozos.map((t) => t.desde));
  const fin = Math.max(...trozos.map((t) => t.hasta));
  const suma = new Float32Array((fin - ini) * 2);
  const g = igualar ? ganancias(trozos, fuentes) : trozos.map(() => 1);
  for (let i = 0; i < trozos.length; i++) {
    const t = trozos[i];
    const f = fuentes.get(t.toma);
    if (!f) continue;
    const largo = f.datos.length >> 1;
    const izq = trozos.some((o) => o !== t && Math.abs(o.hasta - t.desde) <= 1 && fuentes.has(o.toma));
    const der = trozos.some((o) => o !== t && Math.abs(o.desde - t.hasta) <= 1 && fuentes.has(o.toma));
    const a = Math.max(ini, izq ? t.desde - FUNDIDO : t.desde);
    const b = Math.min(fin, der ? t.hasta + FUNDIDO : t.hasta);
    for (let x = a; x < b; x++) {
      // (el fundido va de 0 a 1; luego, lo que sube o baja este trozo)
      let w = 1;
      w = Math.min(w, izq ? (x - (t.desde - FUNDIDO)) / (2 * FUNDIDO) : (x - t.desde + 1) / BORDE);
      w = Math.min(w, der ? (t.hasta + FUNDIDO - x) / (2 * FUNDIDO) : (t.hasta - x) / BORDE);
      if (w <= 0) continue;
      w *= g[i];
      const s = x - f.desde;
      if (s < 0 || s >= largo) continue;
      const k = (x - ini) * 2;
      suma[k] += w * f.datos[s * 2];
      suma[k + 1] += w * f.datos[s * 2 + 1];
    }
  }
  const datos = new Int16Array(suma.length);
  for (let i = 0; i < suma.length; i++) datos[i] = Math.max(-32768, Math.min(32767, Math.round(suma[i])));
  return { datos, desde: ini };
}

/** La ficha de «Lo mejor» (nueva, o la de antes con su sonido nuevo: guarda su nombre, volumen y silencio) */
export function fichaLoMejor(id: string, grupo: string, desde: number, frames: number, trozos: Trozo[], antes?: TomaCancion): TomaCancion {
  return {
    id,
    nombre: antes?.nombre ?? NOMBRE_LO_MEJOR,
    desde,
    frames,
    volumen: antes?.volumen ?? 1,
    silencio: antes?.silencio ?? false,
    creada: antes?.creada ?? Date.now(),
    grupo,
    trozos,
  };
}

/** Lo que se ha movido «Lo mejor» por su cuenta (con los botones de «a tiempo»), aparte de sus tomas */
export const corridaDe = (t: TomaCancion) => (t.trozos?.length ? t.desde - Math.min(...t.trozos.map((z) => z.desde)) : 0);
