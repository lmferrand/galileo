// Los pianos de cola de Galileo: qué notas están grabadas de cada uno, en cuántas fuerzas y a qué
// volumen. Todos llegan igualados entre sí (medidos con las mismas notas): al cambiar de piano, tocando
// igual, suena igual de fuerte. Cada uno se baja solo si lo eliges y se queda guardado en el aparato.
// De quién son las grabaciones: public/piano/<piano>/CREDITOS.txt.

export type PianoId = "concierto" | "calido" | "redondo" | "intimo";

/** Una fuerza de pulsación grabada */
export interface Capa {
  /** Su número en el nombre del archivo */
  id: number;
  /** Hasta qué fuerza (velocidad MIDI, 1–127) suena */
  hasta: number;
  /** Lo fuerte que está grabada (dB, medido en el centro del teclado) */
  nivel: number;
  /** Las teclas grabadas: las demás suenan con la más cercana, afinada a su nota */
  notas: readonly number[];
}

export interface Piano {
  id: PianoId;
  nombre: string;
  /** Cómo suena, en una frase */
  caracter: string;
  /** Lo que se baja (MB) */
  mb: number;
  /** La caché del aparato donde se guardan sus MP3 (el service worker no borra las que empiezan así) */
  cache: string;
  archivo: (nota: number, capa: number) => string;
  /** De la más suave a la más fuerte */
  capas: readonly Capa[];
  /** En qué orden se cargan: la primera, la más tocada */
  orden: readonly number[];
  credito: string;
}

const deTres = (de: number, a: number) => Array.from({ length: (a - de) / 3 + 1 }, (_, k) => de + k * 3);
const deDos = (de: number, a: number) => Array.from({ length: (a - de) / 2 + 1 }, (_, k) => de + k * 2);

const NOMBRES = ["C", "Cs", "D", "Ds", "E", "F", "Fs", "G", "Gs", "A", "As", "B"];
const enCarpeta = (id: PianoId) => (nota: number, capa: number) => `/piano/${id}/${String(nota).padStart(3, "0")}-${capa}.mp3`;

const TODAS = deTres(21, 108);
const CALIDO = deDos(22, 104);
/** Las del piano redondo: cada tres semitonos en los graves y los agudos, cada dos en el centro */
const REDONDO = [...deTres(24, 45), ...deDos(48, 80)];

export const PIANOS: Record<PianoId, Piano> = {
  concierto: {
    id: "concierto",
    nombre: "Gran cola",
    caracter: "Claro y potente, de concierto",
    mb: 22,
    cache: "clavija-modelo-piano-1",
    archivo: (nota, capa) => `/piano/cola/${NOMBRES[nota % 12]}${Math.floor(nota / 12) - 1}v${capa}.mp3`,
    capas: [
      { id: 4, hasta: 44, nivel: -26, notas: TODAS },
      { id: 8, hasta: 76, nivel: -21.8, notas: TODAS },
      { id: 12, hasta: 108, nivel: -18.4, notas: TODAS },
      { id: 16, hasta: 127, nivel: -13.5, notas: TODAS },
    ],
    orden: [12, 8, 16, 4],
    credito: "«Salamander Grand Piano», de Alexander Holm (licencia CC BY 3.0).",
  },
  calido: {
    id: "calido",
    nombre: "Cálido",
    caracter: "Mediano, con cuerpo y agudos dulces",
    mb: 22,
    cache: "clavija-modelo-piano-calido-1",
    archivo: enCarpeta("calido"),
    capas: [
      { id: 2, hasta: 59, nivel: -28.2, notas: CALIDO },
      { id: 3, hasta: 96, nivel: -24.7, notas: CALIDO },
      { id: 4, hasta: 127, nivel: -19.7, notas: CALIDO },
    ],
    orden: [3, 4, 2],
    credito: "«Versilian Community Sample Library», de Versilian Studios (dominio público, CC0).",
  },
  redondo: {
    id: "redondo",
    nombre: "Redondo",
    caracter: "Oscuro y lleno, para acompañar",
    mb: 17,
    cache: "clavija-modelo-piano-redondo-1",
    archivo: enCarpeta("redondo"),
    capas: [
      { id: 2, hasta: 57, nivel: -30.4, notas: [...REDONDO, 82, 84, 87, 90, 93, 96, 99, 103, 105, 108] },
      { id: 3, hasta: 94, nivel: -25.9, notas: [...REDONDO, 82, 83, 84, 87, 90, 93, 96, 99, 102, 105, 108] },
      { id: 4, hasta: 127, nivel: -21.1, notas: [...REDONDO, 83, 84, 87, 90, 93, 96, 99, 102, 105, 108] },
    ],
    orden: [3, 4, 2],
    credito: "«Versilian Community Sample Library», de Versilian Studios (dominio público, CC0).",
  },
  intimo: {
    id: "intimo",
    nombre: "Íntimo",
    caracter: "De estudio, con los micros muy cerca",
    mb: 26,
    cache: "clavija-modelo-piano-intimo-1",
    archivo: enCarpeta("intimo"),
    capas: [
      { id: 1, hasta: 36, nivel: -33.5, notas: TODAS },
      { id: 2, hasta: 60, nivel: -30.1, notas: TODAS },
      { id: 3, hasta: 84, nivel: -27.8, notas: TODAS },
      { id: 4, hasta: 108, nivel: -25.5, notas: TODAS },
      { id: 5, hasta: 127, nivel: -21.5, notas: TODAS },
    ],
    orden: [4, 3, 5, 2, 1],
    credito: "«Headroom Piano», de Bengt Nilsson, preparado por kinwie (licencia CC BY 4.0; afinado, igualado y comprimido).",
  },
};
export const LISTA_PIANOS: readonly Piano[] = [PIANOS.concierto, PIANOS.calido, PIANOS.redondo, PIANOS.intimo];
export const esPiano = (x: unknown): x is PianoId => typeof x === "string" && Object.hasOwn(PIANOS, x);

/**
 * Lo fuerte que suena cada fuerza (dB), medido en el primer piano: de una fuerza grabada a la siguiente
 * sube sin escalones, y un poco más fuerte nunca suena más flojo.
 */
const CURVA: readonly [number, number][] = [
  [1, -36],
  [28, -26],
  [60, -21.8],
  [92, -18.4],
  [122, -13.5],
  [127, -12.9],
];
function nivelDe(fuerza: number): number {
  let i = 1;
  while (i < CURVA.length - 1 && fuerza > CURVA[i][0]) i++;
  const [a, p] = CURVA[i - 1];
  const [b, q] = CURVA[i];
  return p + ((q - p) * (Math.max(1, Math.min(127, fuerza)) - a)) / (b - a);
}
/** Cuánto hay que subir o bajar (veces) una grabación de esa capa para que suene a esa fuerza */
export const gananciaDe = (fuerza: number, capa: Capa) => 10 ** ((nivelDe(fuerza) - capa.nivel) / 20);

export const capaDe = (p: Piano, fuerza: number): Capa => p.capas.find((c) => fuerza <= c.hasta) ?? p.capas[p.capas.length - 1];
export const capaPorId = (p: Piano, id: number): Capa => p.capas.find((c) => c.id === id) ?? p.capas[0];
/** La tecla grabada más cercana a una nota */
export function muestraDe(capa: Capa, nota: number): number {
  let m = capa.notas[0];
  for (const n of capa.notas) if (Math.abs(n - nota) < Math.abs(m - nota)) m = n;
  return m;
}
