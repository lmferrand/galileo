// Vuelve a sacar el sonido de una toma de piano a partir de sus notas: con otro piano, con otros efectos
// o tal como se grabó. Suma las grabaciones de cada nota (con su fuerza, su pedal y sus apagadores, como
// lib/piano/cola en directo) y las pasa por los efectos del piano y los mandos del canal de la Mesa con
// que se grabó. Las grabaciones se usan de una en una y se sueltan: cabe también en un móvil.

import { sanearCanal } from "../mesa/compartida";
import { AJUSTES_PISTA, type AjustesCanal } from "../mesa/ajustes";
import { nuevoLimitador } from "../mesa/bloques";
import { Canal } from "../mesa/mesa";
import { sanearPiano, type AjustesPiano } from "./ajustes";
import { apagadoDe, entradaDe, grabacion, SIN_APAGADOR, VOLUMEN } from "./cola";
import { CadenaPiano } from "./efectos";
import { FOTOGRAMAS, hastaElPedal, type NotaPiano, type NotasPiano } from "./notas";
import { capaDe, gananciaDe, muestraDe, PIANOS, type Capa } from "./pianos";

/** Con qué se grabó una toma: el canal de la Mesa, el volumen de las entradas y el piano con sus efectos */
export interface ComoSeGrabo {
  canal: AjustesCanal;
  general: number;
  piano: AjustesPiano;
}
/** Lo que guardan las notas de una toma, revisado (las de antes de poder elegir piano: el primero, tal cual) */
export function comoSeGrabo(x: NotasPiano): ComoSeGrabo {
  const o = (x.canal && typeof x.canal === "object" ? x.canal : {}) as Record<string, unknown>;
  const canal = sanearCanal(o.canal) ?? structuredClone(AJUSTES_PISTA);
  return {
    // (grabada con el canal callado no se oiría nada)
    canal: { ...canal, silencio: false, puerta: { ...canal.puerta, activo: false } },
    general: typeof o.general === "number" && Number.isFinite(o.general) ? Math.max(0, Math.min(4, o.general)) : 1,
    piano: sanearPiano(o.piano),
  };
}

/** Lo que se calcula antes de que empiece la toma (los mandos llegan a su sitio en unas décimas), y luego se quita */
const ANTES = Math.round(FOTOGRAMAS * 0.5);

/**
 * El sonido de una toma entera: `frames` fotogramas (a 44,1 kHz), intercalado. `progreso`, de 0 a 1.
 * Falla si el piano no se puede bajar.
 */
export async function rehacerPiano(x: NotasPiano, frames: number, como: ComoSeGrabo, progreso?: (p: number) => void): Promise<Int16Array> {
  const p = PIANOS[como.piano.piano];
  const total = ANTES + frames;
  const ctx = new OfflineAudioContext(2, total, FOTOGRAMAS);
  const mezcla = ctx.createBuffer(2, total, FOTOGRAMAS);
  const salida = [mezcla.getChannelData(0), mezcla.getChannelData(1)];

  // Cada grabación, con las notas que suenan con ella
  const sueltas = hastaElPedal(x);
  const siguiente = new Map<number, number>();
  const porGrabacion = new Map<string, { m: number; capa: Capa; notas: { n: NotaPiano; otra: number }[] }>();
  for (let i = sueltas.length - 1; i >= 0; i--) {
    const n = sueltas[i];
    const capa = capaDe(p, n.fuerza);
    const m = muestraDe(capa, n.midi);
    const k = `${m}:${capa.id}`;
    const g = porGrabacion.get(k) ?? { m, capa, notas: [] };
    // (la misma tecla otra vez: el martillo corta lo que sonaba)
    g.notas.push({ n, otra: siguiente.get(n.midi) ?? Infinity });
    porGrabacion.set(k, g);
    siguiente.set(n.midi, n.ini);
  }

  const lista = [...porGrabacion.values()];
  let hechas = 0;
  let i = 0;
  const sumar = async () => {
    while (i < lista.length) {
      const { m, capa, notas } = lista[i++];
      const b = await grabacion(p, m, capa);
      const canales = [b.getChannelData(0), b.getChannelData(b.numberOfChannels > 1 ? 1 : 0)];
      const empieza = entradaDe(b) * b.sampleRate;
      for (const { n, otra } of notas) sumarNota(salida, canales, empieza, m, capa, n, otra);
      progreso?.((++hechas / lista.length) * 0.8);
    }
  };
  await Promise.all([sumar(), sumar(), sumar()]);

  // Sus efectos, su canal y el limitador, como al tocar
  const puede = async (modulo: string) => {
    try {
      await ctx.audioWorklet.addModule(modulo);
      return true;
    } catch {
      return false;
    }
  };
  const compresor = await puede("/compresor.worklet.js");
  const limitador = await puede("/limitador.worklet.js");
  const cadena = new CadenaPiano(ctx, compresor);
  cadena.aplicar(como.piano);
  await cadena.preparada;
  for (const q of x.pedal) {
    cadena.pedal(true, (ANTES + q.ini) / FOTOGRAMAS);
    cadena.pedal(false, (ANTES + q.fin) / FOTOGRAMAS);
  }
  const canal = new Canal(ctx, false, false);
  canal.aplicar(como.canal);
  const general = ctx.createGain();
  general.gain.value = como.general;
  const fuente = ctx.createBufferSource();
  fuente.buffer = mezcla;
  fuente.connect(cadena.entrada);
  cadena.salida.connect(canal.entrada);
  canal.salida.connect(general).connect(nuevoLimitador(ctx, limitador)).connect(ctx.destination);
  fuente.start(0);
  const hecho = await ctx.startRendering();
  canal.parar();
  progreso?.(0.97);

  const l = hecho.getChannelData(0);
  const r = hecho.getChannelData(1);
  const datos = new Int16Array(frames * 2);
  const a16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
  for (let k = 0; k < frames; k++) {
    datos[2 * k] = a16(l[ANTES + k]);
    datos[2 * k + 1] = a16(r[ANTES + k]);
  }
  return datos;
}

/** Suma una nota: la grabación a su altura, con su fuerza, hasta que se suelta (o se vuelve a tocar) y se apaga */
function sumarNota(salida: Float32Array[], canales: Float32Array[], empieza: number, m: number, capa: Capa, n: NotaPiano, otra: number) {
  const paso = 2 ** ((n.midi - m) / 12);
  const gana = VOLUMEN * gananciaDe(n.fuerza, capa);
  const desde = ANTES + n.ini;
  const tau = apagadoDe(n.midi) * FOTOGRAMAS;
  const tauCorte = 0.03 * FOTOGRAMAS;
  const suelta = n.midi >= SIN_APAGADOR ? Infinity : n.fin - n.ini;
  const corte = otra - n.ini;
  const largo = Math.floor(Math.min((canales[0].length - 2 - empieza) / paso, salida[0].length - desde, suelta + tau * 8, corte + tauCorte * 8));
  const baja = Math.exp(-1 / tau);
  const bajaCorte = Math.exp(-1 / tauCorte);
  for (let c = 0; c < 2; c++) {
    const d = canales[c];
    const o = salida[c];
    let g = gana;
    for (let i = 0; i < largo; i++) {
      if (i > corte) g *= bajaCorte;
      else if (i > suelta) g *= baja;
      const q = empieza + i * paso;
      const j = Math.floor(q);
      o[desde + i] += g * (d[j] + (d[j + 1] - d[j]) * (q - j));
    }
  }
}
