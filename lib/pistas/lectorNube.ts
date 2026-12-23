// La partitura leída en la gráfica gratis (el lector MuScriptor de lib/estudio/nube): el bajo, donde
// acierta más que el oído del aparato (84 % frente a 73 % de las notas, medido con las pistas
// separadas), y la batería, que el aparato no sabe oír. Lo leído se guarda en el aparato: volver a
// abrir la partitura no gasta usos.

import { leerNotasEnLaNube, nubeDisponible, type FaseLector, type NotaNube } from "@/lib/estudio/nube";
import { tonalidadDe } from "./afinarVoz";
import type { ClickCancion } from "./ajustesCancion";
import { escribir, REGISTROS, type InstrumentoPartitura, type NotaOida, type Partitura } from "./partitura";
import { FRECUENCIA } from "./tipos";

/** Lo que MuScriptor puede escribir de cada instrumento de la partitura (los que se leen en la nube) */
const GRUPOS: Partial<Record<InstrumentoPartitura, string>> = {
  bajo: "acoustic_bass,electric_bass",
  // (la batería, solo aquí: el aparato no sabe oírla; acierta el 98 % de los golpes que escribe)
  bateria: "drums",
};

const SR = 16000;
const GUARDADO = "galileo-notas-nube:";
/** Lo que se guarda de cada lectura: pocas, las últimas */
const MAX_GUARDADAS = 40;

/** ¿Este instrumento se lee en la nube (si hay conexión y quedan minutos)? */
export const seLeeEnLaNube = (i: InstrumentoPartitura) => !!GRUPOS[i] && typeof navigator !== "undefined" && navigator.onLine !== false && nubeDisponible();

/**
 * El sonido (estéreo a 44,1 kHz) en un wav mono a 16 kHz, sin el silencio de delante y de detrás
 * (la gráfica se paga por segundo). `desde`: dónde empieza lo que se manda (s).
 */
export function wavParaLeer(datos: Int16Array): { wav: Blob; desde: number; segundos: number } | null {
  const n = datos.length >> 1;
  const umbral = 300;
  let a = 0;
  while (a < n && Math.abs(datos[2 * a]) + Math.abs(datos[2 * a + 1]) < umbral) a++;
  let b = n - 1;
  while (b > a && Math.abs(datos[2 * b]) + Math.abs(datos[2 * b + 1]) < umbral) b--;
  // (un poco de margen a cada lado: el ataque de la primera nota y la cola de la última)
  a = Math.max(0, a - Math.round(0.2 * FRECUENCIA));
  b = Math.min(n - 1, b + Math.round(0.5 * FRECUENCIA));
  if (b - a < FRECUENCIA) return null;
  const paso = FRECUENCIA / SR;
  const m = Math.floor((b - a) / paso);
  const buf = new ArrayBuffer(44 + m * 2);
  const v = new DataView(buf);
  const texto = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  texto(0, "RIFF");
  v.setUint32(4, 36 + m * 2, true);
  texto(8, "WAVE");
  texto(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, SR, true);
  v.setUint32(28, SR * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  texto(36, "data");
  v.setUint32(40, m * 2, true);
  // (cada muestra nueva, la media de las de 44,1 kHz que le tocan: quita lo agudo que no cabe a 16 kHz)
  for (let i = 0; i < m; i++) {
    const ini = a + Math.floor(i * paso);
    const fin = Math.min(n, a + Math.floor((i + 1) * paso));
    let s = 0;
    for (let k = ini; k < fin; k++) s += datos[2 * k] + datos[2 * k + 1];
    const x = s / (2 * Math.max(1, fin - ini));
    v.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(x))), true);
  }
  return { wav: new Blob([buf], { type: "audio/wav" }), desde: a / FRECUENCIA, segundos: (b - a) / FRECUENCIA };
}

interface Guardada {
  notas: [number, number, number][];
  credito: string;
  cuando: number;
}

function leerGuardada(clave: string): Guardada | null {
  try {
    const g = JSON.parse(localStorage.getItem(GUARDADO + clave) ?? "null") as Guardada | null;
    return g && Array.isArray(g.notas) ? g : null;
  } catch {
    return null;
  }
}

function guardar(clave: string, g: Guardada) {
  try {
    // (las más viejas fuera, para que no se llene el aparato)
    const mias = Object.keys(localStorage).filter((k) => k.startsWith(GUARDADO));
    if (mias.length >= MAX_GUARDADAS) {
      const viejas = mias.map((k) => ({ k, cuando: (JSON.parse(localStorage.getItem(k) ?? "{}") as Partial<Guardada>).cuando ?? 0 })).sort((x, y) => x.cuando - y.cuando);
      for (const { k } of viejas.slice(0, mias.length - MAX_GUARDADAS + 1)) localStorage.removeItem(k);
    }
    localStorage.setItem(GUARDADO + clave, JSON.stringify(g));
  } catch {
    /* sin sitio: se volverá a leer */
  }
}

const TEXTO_FASE: Record<FaseLector, string> = {
  despertando: "Despertando la gráfica (hasta 2 minutos)…",
  subiendo: "Subiendo la pista a la gráfica…",
  leyendo: "Leyendo las notas en la gráfica…",
};

/**
 * Las notas de un sonido leídas en la nube, en segundos desde el principio del sonido (las guardadas,
 * si ya se leyó: `clave` dice qué sonido es). Lanza el error de la nube si no se puede.
 */
export async function notasDeLaNube(
  clave: string,
  datos: Int16Array,
  instrumento: InstrumentoPartitura,
  progreso: (p: number, texto?: string) => void,
  deNuevo = false,
): Promise<{ notas: NotaOida[]; credito: string }> {
  const ya = deNuevo ? null : leerGuardada(clave);
  if (ya) return { notas: ya.notas.map(([ini, fin, midi]) => ({ ini, fin, midi })), credito: ya.credito };
  const grupo = GRUPOS[instrumento];
  if (!grupo) throw new Error("Ese instrumento no se lee en la gráfica.");
  const audio = wavParaLeer(datos);
  if (!audio) return { notas: [], credito: "" };
  // (la gráfica no dice cuánto le falta: una cuenta aproximada, que nunca llega sola al final)
  const empezo = Date.now();
  const espera = 12 + audio.segundos * 0.2;
  let texto = TEXTO_FASE.despertando;
  const reloj = setInterval(() => progreso(Math.min(0.92, (Date.now() - empezo) / 1000 / espera), texto), 400);
  try {
    const r = await leerNotasEnLaNube(audio.wav, grupo, (f) => {
      texto = TEXTO_FASE[f];
      progreso(Math.min(0.92, (Date.now() - empezo) / 1000 / espera), texto);
    });
    const notas: [number, number, number][] = r.notas.map(([ini, fin, midi]: NotaNube) => [
      Math.round((ini + audio.desde) * 1000) / 1000,
      Math.round((fin + audio.desde) * 1000) / 1000,
      midi,
    ]);
    guardar(clave, { notas, credito: r.credito, cuando: Date.now() });
    return { notas: notas.map(([ini, fin, midi]) => ({ ini, fin, midi })), credito: r.credito };
  } finally {
    clearInterval(reloj);
  }
}

/** Las notas leídas (en segundos desde el principio del sonido), escritas en los compases de la canción */
export function partituraDeNotasNube(notas: NotaOida[], instrumento: InstrumentoPartitura, empieza: number, pulso: ClickCancion, credito: string): Partitura {
  const oidas = notas.map((n) => ({ ini: n.ini + empieza, fin: n.fin + empieza, midi: n.midi })).sort((x, y) => x.ini - y.ini || x.midi - y.midi);
  const f0: number[] = [];
  for (const n of oidas) for (let k = 0; k < (n.fin - n.ini) * 100; k++) f0.push(440 * 2 ** ((n.midi - 69) / 12));
  return {
    instrumento,
    notas: escribir(oidas, pulso.golpes, REGISTROS[instrumento].pulsada),
    compas: Math.max(1, Math.round(pulso.compas)),
    uno: pulso.uno,
    golpes: pulso.golpes,
    bpm: pulso.bpm,
    tonalidad: tonalidadDe({ f0: Float32Array.from(f0) }),
    lector: credito,
  };
}
