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

/**
 * El sonido de «Lo mejor»: cada trozo, de su toma (`fuentes`: su sonido, estéreo intercalado, y dónde
 * empieza en la canción). Entre dos trozos seguidos, un fundido cruzado; en los bordes sueltos, uno muy
 * corto (sin chasquidos). Devuelve el sonido y el fotograma de la canción en que empieza.
 */
export function componer(trozos: Trozo[], fuentes: Map<string, { datos: Int16Array; desde: number }>): { datos: Int16Array; desde: number } {
  if (!trozos.length) return { datos: new Int16Array(0), desde: 0 };
  const ini = Math.min(...trozos.map((t) => t.desde));
  const fin = Math.max(...trozos.map((t) => t.hasta));
  const suma = new Float32Array((fin - ini) * 2);
  for (const t of trozos) {
    const f = fuentes.get(t.toma);
    if (!f) continue;
    const largo = f.datos.length >> 1;
    const izq = trozos.some((o) => o !== t && Math.abs(o.hasta - t.desde) <= 1 && fuentes.has(o.toma));
    const der = trozos.some((o) => o !== t && Math.abs(o.desde - t.hasta) <= 1 && fuentes.has(o.toma));
    const a = Math.max(ini, izq ? t.desde - FUNDIDO : t.desde);
    const b = Math.min(fin, der ? t.hasta + FUNDIDO : t.hasta);
    for (let x = a; x < b; x++) {
      let w = 1;
      w = Math.min(w, izq ? (x - (t.desde - FUNDIDO)) / (2 * FUNDIDO) : (x - t.desde + 1) / BORDE);
      w = Math.min(w, der ? (t.hasta + FUNDIDO - x) / (2 * FUNDIDO) : (t.hasta - x) / BORDE);
      if (w <= 0) continue;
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
