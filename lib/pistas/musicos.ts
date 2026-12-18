// Las pistas de cada músico en una canción de equipo: cada uno graba en SU pista («Marta · Bajo»), con
// su nombre y su instrumento, y lo suyo nunca se mezcla con lo de los demás. Son voces de la canción
// (Voz 1 a 8, con sus tomas, sus carpetas y su «Lo mejor») con dueño: `musico` en la voz y en cada toma.
//
// Cada toma sabe de quién es; la pista en que va (su número de voz) sale de ahí. Si dos músicos crean
// su pista a la vez, la lista compartida se queda con la de uno: repartirPistas() lo arregla (vuelve a
// poner la que falte y lleva cada toma a la suya). Hace lo mismo en todos los aparatos, así que todos
// acaban igual.

import { MAX_VOCES, vozDe, type MusicoToma, type InstrumentoPista, type TomaCancion } from "./tipos";
import type { VozCancion } from "./ajustesCancion";
import type { MiInstrumento } from "@/lib/miInstrumento";

export const INSTRUMENTOS_PISTA: { id: InstrumentoPista; nombre: string; corto: string }[] = [
  { id: "voz", nombre: "Voz", corto: "VOZ" },
  { id: "acustica", nombre: "Acústica", corto: "AC" },
  { id: "electrica", nombre: "Eléctrica", corto: "EL" },
  { id: "bajo", nombre: "Bajo", corto: "BAJO" },
  { id: "piano", nombre: "Piano", corto: "PNO" },
  { id: "bateria", nombre: "Batería", corto: "BAT" },
];
const IDS = new Set<string>([...INSTRUMENTOS_PISTA.map((i) => i.id), "otro"]);
export const instrumentoValido = (x: unknown): x is InstrumentoPista => typeof x === "string" && IDS.has(x);
export const datosInstrumento = (i: InstrumentoPista) => INSTRUMENTOS_PISTA.find((x) => x.id === i) ?? { id: "otro" as const, nombre: "", corto: "REC" };

/** El instrumento que eligió al entrar en Galileo, como pista */
export function deMiInstrumento(mi: MiInstrumento | null): InstrumentoPista {
  if (mi === "microfono" || !mi) return "voz";
  return instrumentoValido(mi) ? mi : "voz";
}

export const claveMusico = (m: Pick<MusicoToma, "uid" | "instrumento" | "n">) => `${m.uid}:${m.instrumento}:${m.n ?? 1}`;

/** «Marta · Bajo» (el nombre de pila); sin instrumento sabido, solo el nombre */
export function nombrePistaMusico(m: MusicoToma): string {
  const pila = m.nombre.trim().split(/\s+/)[0] || "Músico";
  const i = datosInstrumento(m.instrumento).nombre;
  const n = (m.n ?? 1) > 1 ? ` ${m.n}` : "";
  return (i ? `${pila} · ${i}${n}` : `${pila}${n}`).slice(0, 30);
}

export const vozDeMusico = (m: MusicoToma): VozCancion => ({ nombre: nombrePistaMusico(m), volumen: 1, pan: 0, silencio: false, musico: { ...m } });

/** La pista de ese músico con ese instrumento (la `n`-ésima: su número de voz), o −1 */
export const pistaDe = (voces: VozCancion[], uid: string, instrumento: InstrumentoPista, n = 1) =>
  voces.findIndex((v) => v.musico && v.musico.uid === uid && v.musico.instrumento === instrumento && (v.musico.n ?? 1) === n);

/** Las pistas de un músico (su número de voz y de quién es cada una), por orden */
export const pistasDe = (voces: VozCancion[], uid: string) =>
  voces.flatMap((v, i) => (v.musico && v.musico.uid === uid ? [{ voz: i, musico: v.musico }] : []));

/** El número de su siguiente pista con ese instrumento (1 si aún no tiene ninguna) */
export const siguienteNumero = (voces: VozCancion[], uid: string, instrumento: InstrumentoPista) =>
  1 + voces.reduce((m, v) => (v.musico && v.musico.uid === uid && v.musico.instrumento === instrumento ? Math.max(m, v.musico.n ?? 1) : m), 0);

/**
 * Pone cada toma de un músico en su pista: añade las pistas que falten (si dos se crearon a la vez y
 * se perdió una), quita las repetidas y lleva cada toma a la suya. Las tomas compartidas a mano (con
 * autor, de antes) pasan a la pista de su autor. Las demás se quedan en su voz. `voces`: todas las de la
 * canción (también las que solo salen en sus tomas). Devuelve null si ya está todo en su sitio.
 */
export function repartirPistas(voces: VozCancion[], tomas: TomaCancion[]): { voces: VozCancion[]; tomas: TomaCancion[] } | null {
  // De quién es cada toma (las compartidas a mano: de su autor)
  const conDueno = tomas.map((t) =>
    t.musico || !t.proyecto ? t : { ...t, musico: { uid: t.proyecto.autor, nombre: t.proyecto.autorNombre, instrumento: "otro" as InstrumentoPista } },
  );
  // Las pistas que se quedan: todas menos las repetidas de un mismo músico e instrumento
  const vistas = new Set<string>();
  const nuevoIndice: number[] = [];
  const lista: VozCancion[] = [];
  voces.forEach((v, i) => {
    if (v.musico) {
      const k = claveMusico(v.musico);
      if (vistas.has(k)) {
        nuevoIndice[i] = -1;
        return;
      }
      vistas.add(k);
    }
    nuevoIndice[i] = lista.length;
    lista.push(v);
  });
  // Las que faltan, por orden: la que antes se grabó primero
  const faltan = new Map<string, { m: MusicoToma; desde: number }>();
  for (const t of conDueno) {
    if (!t.musico) continue;
    const k = claveMusico(t.musico);
    if (vistas.has(k)) continue;
    const ya = faltan.get(k);
    if (!ya || t.creada < ya.desde) faltan.set(k, { m: t.musico, desde: t.creada });
  }
  [...faltan.entries()]
    .sort((a, b) => a[1].desde - b[1].desde || (a[0] < b[0] ? -1 : 1))
    .forEach(([k, { m }]) => {
      if (lista.length >= MAX_VOCES) return;
      vistas.add(k);
      lista.push(vozDeMusico(m));
    });
  const indice = new Map<string, number>();
  lista.forEach((v, i) => {
    if (v.musico) indice.set(claveMusico(v.musico), i);
  });
  // Cada toma a su pista (las de un músico, a la suya; las demás, a donde haya ido su voz)
  let cambiaTomas = false;
  const nuevas = conDueno.map((t, j) => {
    const antes = vozDe(t);
    const v = t.musico ? (indice.get(claveMusico(t.musico)) ?? antes) : nuevoIndice[antes] >= 0 ? (nuevoIndice[antes] ?? antes) : 0;
    if (v === antes && t === tomas[j]) return t;
    cambiaTomas = true;
    const nueva: TomaCancion = { ...t, voz: v };
    if (v === 0) delete nueva.voz;
    return nueva;
  });
  const cambiaVoces = lista.length !== voces.length || lista.some((v, i) => v !== voces[i]);
  if (!cambiaTomas && !cambiaVoces) return null;
  return { voces: cambiaVoces ? lista : voces, tomas: cambiaTomas ? nuevas : tomas };
}
