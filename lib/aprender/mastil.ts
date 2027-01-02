// Dónde se pone cada acorde en la guitarra. Los de siempre van con la postura que aprende todo el mundo (al
// aire o con cejilla); los demás (con otro bajo, disminuidos…) se buscan por el mástil: que lleven sus notas,
// con el bajo en la cuerda más grave, y que la mano llegue.
// Una postura es un texto de seis, de la 6.ª cuerda a la 1.ª: «x» no se toca, «0» al aire o el traste (1–9).

import { notasDe, type Acorde, type Tipo } from "./acordes";

/** La 6.ª a la 1.ª, al aire */
const CUERDAS = [40, 45, 50, 55, 59, 64];
const TRASTE_MAX = 9;

const AL_AIRE: Record<string, string> = {
  "0": "x32010",
  "0:7": "x32310",
  "0:maj7": "x32000",
  "0:sus4": "x33011",
  "0:m6": "x31213",
  "0:9": "x32330",
  "0:maj9": "x30000",
  "0:add9": "x32030",
  "2": "xx0232",
  "2:m": "xx0231",
  "2:7": "xx0212",
  "2:m7": "xx0211",
  "2:maj7": "xx0222",
  "2:sus4": "xx0233",
  "2:sus2": "xx0230",
  "4": "022100",
  "4:m": "022000",
  "4:7": "020100",
  "4:m7": "020000",
  "4:maj7": "021100",
  "4:sus4": "022200",
  "4:9": "020102",
  "4:m9": "020002",
  "4:maj9": "021102",
  "4:add9": "024100",
  "5:maj7": "xx3210",
  "5:add9": "xx3213",
  "7": "320003",
  "7:7": "320001",
  "7:maj7": "320002",
  "7:sus4": "330013",
  "7:9": "320201",
  "7:maj9": "320202",
  "7:add9": "320203",
  "8:maj9": "435343",
  "8:add9": "xx6546",
  "9": "x02220",
  "9:m": "x02210",
  "9:7": "x02020",
  "9:m7": "x02010",
  "9:maj7": "x02120",
  "9:sus4": "x02230",
  "9:sus2": "x02200",
  "9:m6": "x02212",
  "9:9": "x02423",
  "9:add9": "x02420",
  "11:7": "x21202",
  "11:add9": "xx9879",
};
/** Con cejilla: la forma de Mi (bajo en la 6.ª) y la de La (bajo en la 5.ª), contando desde la cejilla */
const FORMA_MI: Partial<Record<Tipo, string>> = { "": "022100", m: "022000", "7": "020100", m7: "020000", maj7: "0x110x", sus4: "022200", "9": "020102", m9: "020002" };
const FORMA_LA: Partial<Record<Tipo, string>> = { "": "x02220", m: "x02210", "7": "x02020", m7: "x02010", maj7: "x02120", sus4: "x02230", sus2: "x02200" };

/** Las novenas con el bajo en la 5.ª: la mano queda un traste o dos por debajo de él (`menos`) */
const NOVENA_LA: Partial<Record<Tipo, { forma: string; menos: number }>> = { "9": { forma: "x10111", menos: 1 }, m9: { forma: "x20222", menos: 2 }, maj9: { forma: "x1021x", menos: 1 } };

const subir = (forma: string, n: number) => [...forma].map((c) => (c === "x" ? "x" : String(Number(c) + n))).join("");

const vistas = new Map<string, string>();

/** La postura de un acorde: la que se pone primero */
export function posturaDe(a: Acorde): string {
  const clave = `${a.r}:${a.tipo}:${a.bajo ?? ""}`;
  let p = vistas.get(clave);
  if (!p) vistas.set(clave, (p = buscarPostura(a)));
  return p;
}

function buscarPostura(a: Acorde): string {
  if (a.bajo === null || a.bajo === a.r) {
    const suya = AL_AIRE[a.tipo ? `${a.r}:${a.tipo}` : String(a.r)];
    if (suya) return suya;
    const mi = (a.r - 4 + 12) % 12;
    const la = (a.r - 9 + 12) % 12;
    const novena = NOVENA_LA[a.tipo];
    const opciones = [
      FORMA_MI[a.tipo] && mi ? { n: mi, f: FORMA_MI[a.tipo]! } : null,
      FORMA_LA[a.tipo] && la ? { n: la, f: FORMA_LA[a.tipo]! } : null,
      novena && la > novena.menos ? { n: la - novena.menos, f: novena.forma } : null,
    ]
      .filter((x) => !!x)
      .sort((x, y) => x.n - y.n);
    if (opciones[0] && opciones[0].n <= 6) return subir(opciones[0].f, opciones[0].n);
  }
  return posturas(a)[0] ?? "xxxxxx";
}

/** Las posturas de un acorde por todo el mástil, de la más cómoda a la menos */
export function posturas(a: Acorde, tope = 8): string[] {
  const notas = notasDe(a.tipo).map((n) => (a.r + n) % 12);
  const bajo = a.bajo ?? a.r;
  const valen = new Set([...notas, bajo]);
  // (sin la quinta se entiende igual; sin las demás, ya es otro acorde)
  const quinta = (a.r + 7) % 12;
  const hacenFalta = notas.filter((n) => n !== quinta || notas.length === 3);
  const salen = new Map<string, number>();
  const dedos: (number | null)[] = new Array(6).fill(null);
  const mirar = (base: number, c: number, hayBajo: boolean) => {
    if (c === 6) {
      const coste = costeDe(dedos, hacenFalta, quinta, bajo);
      if (coste === null) return;
      const p = dedos.map((d) => (d === null ? "x" : String(d))).join("");
      if (!(salen.get(p)! <= coste)) salen.set(p, coste);
      return;
    }
    dedos[c] = null;
    mirar(base, c + 1, hayBajo);
    for (const t of [0, base, base + 1, base + 2, base + 3]) {
      if (t > TRASTE_MAX) continue;
      const n = (CUERDAS[c] + t) % 12;
      // (lo primero que suena por abajo es el bajo)
      if (hayBajo ? !valen.has(n) : n !== bajo) continue;
      dedos[c] = t;
      mirar(base, c + 1, true);
    }
    dedos[c] = null;
  };
  for (let base = 1; base <= TRASTE_MAX - 2; base++) mirar(base, 0, false);
  return [...salen]
    .sort((x, y) => x[1] - y[1])
    .slice(0, tope)
    .map(([p]) => p);
}

const otras = new Map<string, string[]>();
/** El traste más bajo que se pisa: por dónde anda la mano */
const sitio = (p: string) => Math.min(...[...p].map(Number).filter((n) => n > 0), 12);
/** La mano arriba y cuerdas al aire, una muda en medio (al rasguear molesta) o una más grave que el bajo: suena,
 *  pero nadie la pone así */
const rara = (p: string) => {
  const n = [...p].flatMap((c, i) => (c === "x" ? [] : [CUERDAS[i] + Number(c)]));
  return (sitio(p) > 2 && p.includes("0")) || /[0-9]x+[0-9]/.test(p) || Math.min(...n) < n[0];
};
const distintas = (p: string, q: string) => [...p].filter((c, i) => c !== q[i]).length;

/** Las posturas entre las que se elige: la de siempre y otras por el mástil, cada una en un sitio distinto */
export function posturasDe(a: Acorde, tope = 5): string[] {
  const clave = `${a.r}:${a.tipo}:${a.bajo ?? ""}`;
  let p = otras.get(clave);
  if (p) return p;
  const primera = posturaDe(a);
  const conCejilla: string[] = [];
  if (a.bajo === null || a.bajo === a.r) {
    const la = (a.r - 9 + 12) % 12;
    const novena = NOVENA_LA[a.tipo];
    for (const [f, n] of [[FORMA_MI[a.tipo], (a.r - 4 + 12) % 12], [FORMA_LA[a.tipo], la], [novena?.forma, la - (novena?.menos ?? 0)]] as const) {
      if (f && n > 0 && n + Math.max(...[...f].map((c) => Number(c) || 0)) <= TRASTE_MAX) conCejilla.push(subir(f, n));
    }
  }
  const salen: string[] = [];
  for (const q of [...conCejilla, ...posturas(a, 200)]) {
    if (salen.length >= tope - 1) break;
    if (rara(q)) continue;
    if ([primera, ...salen].every((x) => x !== q && distintas(x, q) > 2 && (conCejilla.includes(q) || Math.abs(sitio(x) - sitio(q)) > 1))) salen.push(q);
  }
  p = [primera, ...salen.sort((x, y) => sitio(x) - sitio(y))];
  otras.set(clave, p);
  return p;
}

/** Lo incómoda (o pobre) que es una postura; null si no vale */
function costeDe(d: (number | null)[], hacenFalta: number[], quinta: number, bajo: number): number | null {
  const suenan = d.flatMap((t, c) => (t === null ? [] : [c]));
  if (suenan.length < 4) return null;
  const notas = new Set(suenan.map((c) => (CUERDAS[c] + d[c]!) % 12));
  if (hacenFalta.some((n) => !notas.has(n))) return null;
  // El bajo distinto, solo abajo: repetido por arriba ensucia
  const pisadas = suenan.filter((c) => d[c]! > 0);
  const primero = suenan[0];
  const ultimo = suenan[suenan.length - 1];
  const minimo = pisadas.length ? Math.min(...pisadas.map((c) => d[c]!)) : 0;
  const maximo = pisadas.length ? Math.max(...pisadas.map((c) => d[c]!)) : 0;
  const enMinimo = pisadas.filter((c) => d[c] === minimo);
  // Una cejilla: dos o más en el traste más bajo, sin cuerdas al aire por en medio
  const cejilla = enMinimo.length > 1 && !suenan.some((c) => c > enMinimo[0] && d[c] === 0);
  const dedosQueHacenFalta = pisadas.length - (cejilla ? enMinimo.length - 1 : 0);
  if (dedosQueHacenFalta > 4) return null;
  let mudasEnMedio = 0;
  for (let c = primero; c <= ultimo; c++) if (d[c] === null) mudasEnMedio++;
  const alAire = suenan.length - pisadas.length;
  let coste = dedosQueHacenFalta + (cejilla ? 0.9 : 0) + minimo * 0.35 + (maximo - minimo) * 0.45 + mudasEnMedio * 2.2 + (5 - ultimo) * 1.1 + (6 - suenan.length) * 0.85 - alAire * 0.35;
  if (!notas.has(quinta)) coste += 0.7;
  if (alAire && minimo > 4) coste += 2;
  coste += suenan.slice(1).filter((c) => (CUERDAS[c] + d[c]!) % 12 === bajo && !hacenFalta.includes(bajo) && bajo !== quinta).length * 0.6;
  return coste;
}
