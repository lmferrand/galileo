// La onda de la canción para la pantalla de la Mesa: la fuerza de la mezcla en `puntos` trozos.
// Se calcula al abrir la canción (antes de que las pistas pasen al hilo de audio) mirando unas
// pocas muestras de cada trozo: es para dibujar, no hace falta más y es instantáneo.

import type { NotasPiano } from "../piano/notas";

const MUESTRAS_POR_PUNTO = 96;

export function ondaDe(pistas: Int16Array[], frames: number, puntos = 480): Float32Array {
  const onda = new Float32Array(puntos);
  if (frames <= 0 || pistas.length === 0) return onda;
  const porPunto = frames / puntos;
  const paso = Math.max(1, Math.floor(porPunto / MUESTRAS_POR_PUNTO));
  let maximo = 1e-9;
  for (let k = 0; k < puntos; k++) {
    const ini = Math.floor(k * porPunto);
    const fin = Math.min(frames - 1, Math.floor((k + 1) * porPunto));
    let suma = 0;
    let n = 0;
    for (let f = ini; f < fin; f += paso) {
      let l = 0;
      let r = 0;
      for (const p of pistas) {
        if (2 * f + 1 >= p.length) continue;
        l += p[2 * f];
        r += p[2 * f + 1];
      }
      suma += (l * l + r * r) / 2;
      n++;
    }
    const v = n ? Math.sqrt(suma / n) : 0;
    onda[k] = v;
    if (v > maximo) maximo = v;
  }
  for (let k = 0; k < puntos; k++) onda[k] = Math.min(1, onda[k] / maximo);
  return onda;
}

/** Puntos por segundo de las ondas de la vista de pistas (uno cada 40 ms) */
export const ONDA_POR_SEGUNDO = 25;
/** Y de su onda al detalle, para cuando se acerca mucho (uno cada 5 ms: se ve dónde empieza cada golpe) */
export const ONDA_DETALLE_POR_SEGUNDO = 200;

/** Las dos ondas de una pista o toma: la de lejos y la de cerca. Las de una toma de piano, con sus notas */
export interface Ondas {
  gruesa: Float32Array;
  fina: Float32Array;
  notas?: NotasPiano;
}

/**
 * La onda de una sola pista o toma para la vista de pistas: su fuerza cada 40 ms, de 0 a 1 en
 * decibelios (de −54 dB a 0), igual para todas: una pista suave se ve suave. `frames`: hasta dónde
 * (las pistas pueden traer silencio de más al final).
 */
export function ondaFina(datos: Int16Array, frames = datos.length >> 1, frecuencia = 44100, porSegundo = ONDA_POR_SEGUNDO): Float32Array {
  const porPunto = frecuencia / porSegundo;
  const puntos = Math.max(1, Math.ceil(frames / porPunto));
  const onda = new Float32Array(puntos);
  // (al detalle, menos muestras por punto: hay muchos más puntos y basta para ver la fuerza)
  const paso = Math.max(1, Math.floor(porPunto / (porSegundo > ONDA_POR_SEGUNDO ? 32 : MUESTRAS_POR_PUNTO)));
  for (let k = 0; k < puntos; k++) {
    const ini = Math.floor(k * porPunto);
    const fin = Math.min(frames, Math.floor((k + 1) * porPunto), datos.length >> 1);
    let suma = 0;
    let n = 0;
    for (let f = ini; f < fin; f += paso) {
      const l = datos[2 * f];
      const r = datos[2 * f + 1];
      suma += (l * l + r * r) / 2;
      n++;
    }
    const rms = n ? Math.sqrt(suma / n) / 32768 : 0;
    onda[k] = rms > 0 ? Math.max(0, Math.min(1, (20 * Math.log10(rms) + 54) / 54)) : 0;
  }
  return onda;
}

/** Las dos ondas (de lejos y al detalle) de una pista o toma */
export function ondasDe(datos: Int16Array, frames = datos.length >> 1): Ondas {
  return { gruesa: ondaFina(datos, frames), fina: ondaFina(datos, frames, 44100, ONDA_DETALLE_POR_SEGUNDO) };
}
