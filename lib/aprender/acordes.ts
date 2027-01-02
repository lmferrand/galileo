// Los acordes por su nombre: qué notas lleva cada clase, cómo se escriben (C♯m7, B♭/D…) y cómo se leen.

export type Tipo = "" | "m" | "7" | "m7" | "maj7" | "sus4" | "sus2" | "6" | "m6" | "dim" | "m7b5" | "9" | "m9" | "maj9" | "add9";

export interface Acorde {
  /** 0 = Do … 11 = Si */
  r: number;
  tipo: Tipo;
  /** La nota del bajo si no es la del acorde (A/B) */
  bajo: number | null;
}

/** Las clases de acorde, en el orden en que se eligen al corregir, con sus notas (semitonos desde la primera) */
export const TIPOS: { tipo: Tipo; nombre: string; notas: number[] }[] = [
  { tipo: "", nombre: "Mayor", notas: [0, 4, 7] },
  { tipo: "m", nombre: "Menor", notas: [0, 3, 7] },
  { tipo: "7", nombre: "7", notas: [0, 4, 7, 10] },
  { tipo: "m7", nombre: "m7", notas: [0, 3, 7, 10] },
  { tipo: "maj7", nombre: "maj7", notas: [0, 4, 7, 11] },
  { tipo: "sus4", nombre: "sus4", notas: [0, 5, 7] },
  { tipo: "sus2", nombre: "sus2", notas: [0, 2, 7] },
  { tipo: "6", nombre: "6", notas: [0, 4, 7, 9] },
  { tipo: "m6", nombre: "m6", notas: [0, 3, 7, 9] },
  { tipo: "dim", nombre: "dim", notas: [0, 3, 6] },
  { tipo: "m7b5", nombre: "m7b5", notas: [0, 3, 6, 10] },
  { tipo: "9", nombre: "9", notas: [0, 4, 7, 10, 2] },
  { tipo: "m9", nombre: "m9", notas: [0, 3, 7, 10, 2] },
  { tipo: "maj9", nombre: "maj9", notas: [0, 4, 7, 11, 2] },
  { tipo: "add9", nombre: "add9", notas: [0, 4, 7, 2] },
];
const NOTAS_DE = Object.fromEntries(TIPOS.map((t) => [t.tipo, t.notas])) as Record<Tipo, number[]>;
export const notasDe = (t: Tipo) => NOTAS_DE[t];

const SOSTENIDOS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const BEMOLES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
/** El nombre de una nota, con sostenidos o con bemoles según la tonalidad */
export const nombreNota = (r: number, bemoles: boolean) => (bemoles ? BEMOLES : SOSTENIDOS)[((r % 12) + 12) % 12];

export const nombreAcorde = (a: Acorde, bemoles: boolean) => nombreNota(a.r, bemoles) + a.tipo + (a.bajo === null || a.bajo === a.r ? "" : `/${nombreNota(a.bajo, bemoles)}`);

const PUESTO: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const puesto = (letra: string, alteracion: string) => (PUESTO[letra] + (alteracion === "#" ? 1 : alteracion === "b" ? 11 : 0)) % 12;

/** De «C#m7/G#» a sus notas; null si no es de las clases de aquí (un «C#7(b9)») */
export function leerAcorde(nombre: string): Acorde | null {
  const m = /^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/.exec(nombre);
  if (!m || !(m[3] in NOTAS_DE)) return null;
  return { r: puesto(m[1], m[2]), tipo: m[3] as Tipo, bajo: m[4] ? puesto(m[4], m[5]) : null };
}

const EN_ESPANOL = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];
const EN_ESPANOL_BEMOLES = ["Do", "Re♭", "Re", "Mi♭", "Mi", "Fa", "Sol♭", "Sol", "La♭", "La", "Si♭", "Si"];
/** Una tonalidad para leerla: «Mi mayor», «Si♭ mayor», «Do♯ menor» */
export const nombreTono = (tonica: number, menor: boolean, bemoles: boolean) => `${(bemoles ? EN_ESPANOL_BEMOLES : EN_ESPANOL)[tonica]} ${menor ? "menor" : "mayor"}`;
/** ¿Se escribe con bemoles? `mayor`: la tonalidad mayor con esas mismas notas (La menor → Do) */
export const conBemoles = (mayor: number) => [5, 10, 3, 8, 1].includes(mayor);
