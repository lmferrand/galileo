// Una lección de «Aprender»: los acordes de una canción con su hora, por secciones y compases, los
// diagramas de guitarra y los rasgueos de la guitarra guía. La grabación va aparte y no está en la web
// (son discos comerciales): cada uno la pone en su aparato con «＋ Añadir lección» (lib/aprender/leer).

export interface Leccion {
  id: string;
  titulo: string;
  /** Quién la toca en la grabación */
  credito: string;
  /** «Mi mayor» */
  tono: string;
  bpm: number | null;
  /** Tiempos del compás */
  compas: number;
  /** Lo que dura (s) */
  fin: number;
  /** De la 6.ª cuerda a la 1.ª: «x» no se toca, «0» al aire, o el traste */
  formas: Record<string, string>;
  /** Sus compases, cada uno con los acordes que lleva (índices de `acordes`) */
  secciones: {
    nombre: string;
    t: number;
    compases: number[][];
    /** Dónde empieza cada compás (en las del Estudio: un compás sin acordes sigue con el de antes) */
    horas?: number[];
  }[];
  acordes: { t: number; c: string }[];
  /** La onda de la grabación, para dibujarla (0–100) */
  onda: number[];
  /** Los tonos en los que se puede oír, y cuántos semitonos baja cada uno */
  tonos: { nombre: string; baja: number }[];
  /** Los acordes con rasgueo (en la web, su archivo es su puesto en esta lista) */
  rasgueos: string[];
  /** La hora de cada tiempo del compás (si se sabe); el primero es un 1 */
  pulsos?: number[];
  /** Sacada de una canción del Estudio (su id): los acordes los ha oído Galileo y se pueden corregir */
  estudio?: string;
  /** Sus acordes se escriben con bemoles (Bb), no con sostenidos (A#) */
  bemoles?: boolean;
  /** Las partes que tenía marcadas en el Estudio */
  marcas?: { t: number; nombre: string }[];
}

/** Las que trae Galileo (public/lecciones), sin la grabación */
export const CATALOGO: Pick<Leccion, "id" | "titulo" | "credito" | "tono" | "bpm">[] = [
  { id: "how-deep-is-your-love", titulo: "How Deep Is Your Love", credito: "Tommy Emmanuel & John Knowles", tono: "Mi mayor", bpm: 103 },
  { id: "octopuss-garden", titulo: "Octopus’s Garden", credito: "The Beatles · Remastered 2009", tono: "Mi mayor", bpm: 92 },
];

/** El nombre con el que se guarda (el mismo que pone herramientas/lecciones/sacar.py) */
export const ficha = (titulo: string) =>
  titulo
    .replace(/[’']/g, "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** El último de la lista que ya ha llegado a esa hora (−1: ninguno). La lista, en orden */
export function ultimoEn(horas: readonly { t: number }[], t: number): number {
  let a = 0;
  let b = horas.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (horas[m].t <= t + 0.001) a = m + 1;
    else b = m;
  }
  return a - 1;
}

/** Hasta dónde llega una sección */
export const finDeSeccion = (l: Leccion, i: number) => l.secciones[i + 1]?.t ?? l.fin;

/** «1:05»; con décimas, «1:05,3» */
export function reloj(s: number, decimas = false): string {
  const d = decimas ? Math.round(Math.max(0, s) * 10) : Math.floor(Math.max(0, s)) * 10;
  return `${Math.floor(d / 600)}:${String(Math.floor(d / 10) % 60).padStart(2, "0")}${decimas ? `,${d % 10}` : ""}`;
}

const NOTAS: Record<string, string> = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };

/** La nota del bajo: la que va tras la barra o, si no hay, la del acorde */
export function bajoDe(acorde: string): string {
  const m = /^([A-G])([b#♭♯]?)/.exec(acorde.includes("/") ? acorde.split("/")[1] : acorde);
  if (!m) return acorde;
  return NOTAS[m[1]] + (m[2] === "#" || m[2] === "♯" ? "♯" : m[2] ? "♭" : "");
}

/** Comprueba que lo leído es una lección entera (viene de un archivo): si no, dice qué falla */
export function comprobar(x: unknown): Leccion {
  const mal = (que: string): never => {
    throw new Error(`Ese archivo no es una lección que sepa leer (${que}).`);
  };
  const l = x as Leccion;
  const numero = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (!l || typeof l !== "object") return mal("está vacío");
  if (typeof l.titulo !== "string" || !l.titulo.trim() || !l.id) mal("no tiene título");
  if (!numero(l.fin) || l.fin <= 0 || l.fin > 3600) mal("no dice cuánto dura");
  if (!l.formas || typeof l.formas !== "object" || !Object.values(l.formas).every((f) => typeof f === "string" && /^[x0-9]{6}$/.test(f))) mal("los diagramas");
  if (!Array.isArray(l.acordes) || !l.acordes.length || l.acordes.length > 5000) mal("no tiene acordes");
  if (!l.acordes.every((a, i) => numero(a.t) && typeof a.c === "string" && !!l.formas[a.c] && (!i || a.t >= l.acordes[i - 1].t))) mal("las horas de los acordes");
  if (!Array.isArray(l.secciones) || !l.secciones.length) mal("no tiene secciones");
  if (!l.secciones.every((s) => typeof s.nombre === "string" && numero(s.t) && Array.isArray(s.compases) && s.compases.every((c) => Array.isArray(c) && c.every((i) => Number.isInteger(i) && !!l.acordes[i])))) mal("las secciones");
  if (!Array.isArray(l.onda) || !l.onda.every(numero)) mal("la onda");
  if (!Array.isArray(l.tonos) || !l.tonos.every((t) => typeof t.nombre === "string" && Number.isInteger(t.baja) && t.baja >= 0 && t.baja <= 12)) mal("los tonos");
  if (l.pulsos && !(Array.isArray(l.pulsos) && l.pulsos.every(numero))) mal("los tiempos");
  return l;
}
