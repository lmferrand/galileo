// Qué hay que pintar de la partitura (la cabecera y cada compás), en piezas sueltas: signos, rayas, puntos,
// formas y letras, en «espacios» del pentagrama y con la y hacia abajo. Lo usan igual la pantalla
// (components/Pentagrama) y el PDF (lib/pistas/partituraPdf): así lo que se imprime es lo que se ve.

import type { Tonalidad } from "./afinarVoz";
import { ALTERACIONES, CABEZA, CABEZA_CRUZ, CABEZA_HUECA, CABEZA_REDONDA, CLAVE_FA, CLAVE_PERCUSION, CLAVE_SOL, CORCHETE, SILENCIOS } from "./glifos";
import { REGISTROS, type InstrumentoPartitura } from "./partitura";
import { APARTE, claveDe, COLUMNA, signosArmadura, type CompasEscrito, type Evento, type Numero } from "./pentagrama";

/** Los signos con nombre (en el PDF, cada uno se guarda una sola vez) */
export const SIGNOS: Record<string, string> = {
  sol: CLAVE_SOL,
  fa: CLAVE_FA,
  negra: CABEZA,
  cruz: CABEZA_CRUZ,
  percusion: CLAVE_PERCUSION,
  blanca: CABEZA_HUECA,
  redonda: CABEZA_REDONDA,
  corchete: CORCHETE,
  ...Object.fromEntries(Object.entries(SILENCIOS).map(([k, d]) => [`s${k}`, d])),
  ...Object.fromEntries(Object.entries(ALTERACIONES).map(([k, d]) => [`a${k}`, d])),
};

export type Pieza =
  /** Un signo en su sitio (`alReves`: boca abajo, para los corchetes de las plicas que bajan) */
  | { t: "signo"; s: string; x: number; y: number; alReves?: boolean }
  | { t: "raya"; x: number; y: number; w: number; h: number; ayuda?: boolean }
  | { t: "punto"; x: number; y: number; r: number }
  | { t: "forma"; d: string }
  /** El hueco de papel detrás del número de un traste */
  | { t: "papel"; x: number; y: number; w: number; h: number }
  | { t: "texto"; clase: "compas" | "tab" | "traste" | "numero" | "tresillo"; x: number; y: number; texto: string };

/** El tamaño de cada letra (espacios); `numero`: los trastes de la tablatura sola */
export const LETRA = { compas: 3.02, tab: 1.7, traste: 1.45, numero: 2, tresillo: 1.75 };

/** Entre las líneas de la tablatura (espacios) */
const CUERDA = 1.35;
/** Y en la tablatura sola, con los números más grandes */
const CUERDA_SOLA = 1.85;
/** Del pentagrama a la tablatura, cuando la hay */
const HUECO_TAB = 1;
export const LINEA = 0.1;
const PLICA = 0.12;
/** Lo que ocupa, a la izquierda, la llave que une los dos pentagramas del piano */
export const LLAVE = 1.5;
/** Como poco, entre los dos pentagramas del piano */
const HUECO_MANOS = 6.5;
/** Lo que ocupa el 3 de un tresillo con su corchete, más allá de las plicas */
const ALTO_TRES = 2;

export interface MedidasPentagrama {
  /** Sitio encima de la línea de arriba, para las notas más agudas */
  arriba: number;
  /** En el piano, dónde empieza el pentagrama de abajo, el de la mano izquierda (0: no hay) */
  izq: number;
  /** Dónde empieza la tablatura (0: no hay) */
  tab: number;
  cuerdas: number;
  /** Lo que hay entre una cuerda y la siguiente */
  cuerda: number;
  /** La tablatura sola: sin pentagrama, con el ritmo debajo (sus figuras van en la línea de en medio de donde iría) */
  solo: boolean;
  alto: number;
}

/** Los pasos a los que llega un pentagrama: sus notas más alta y más baja, y lo mismo contando las plicas */
function extremos(compases: CompasEscrito[], izq: boolean) {
  // (y hasta dónde llegan los treses, si los hay)
  const r = { alto: 8, bajo: 0, techo: 8, suelo: 0, tresAlto: -Infinity, tresBajo: Infinity };
  for (const c of compases)
    for (const e of c.eventos) {
      if (e.izq !== izq || !e.cabezas.length) continue;
      const a = e.cabezas[e.cabezas.length - 1].paso;
      const b = e.cabezas[0].paso;
      // (las unidas por una barra inclinada llegan un poco más lejos)
      const plica = e.fig === 16 ? 0 : e.fig <= 2 ? 9 : 7;
      r.alto = Math.max(r.alto, a);
      r.bajo = Math.min(r.bajo, b);
      // (por el lado sin plica, la cabeza y, si la hay, su ligadura)
      const otro = e.ligada || e.viene ? 4 : 1;
      r.techo = Math.max(r.techo, a + (e.sube ? plica : otro));
      r.suelo = Math.min(r.suelo, b - (e.sube ? otro : plica));
      if (!e.tres) continue;
      if (e.sube) r.tresAlto = Math.max(r.tresAlto, 8 + 2 * ALTO_TRES, a + plica + 2 * ALTO_TRES);
      else r.tresBajo = Math.min(r.tresBajo, -2 * ALTO_TRES, b - plica - 2 * ALTO_TRES);
    }
  r.techo = Math.max(r.techo, r.tresAlto);
  r.suelo = Math.min(r.suelo, r.tresBajo);
  return r;
}

/** Lo que ocupan de alto esos compases, según lo agudas y lo graves que sean sus notas, los pentagramas y las cuerdas de la tablatura */
export function medirPentagrama(compases: CompasEscrito[], cuerdas: number, dosManos = false, solo = false): MedidasPentagrama {
  if (solo) {
    const tab = 1.7;
    // (debajo de la última cuerda: medio número, el 3 de los tresillos si hay, la plica y la cabeza)
    const ritmo = tab + (cuerdas - 1) * CUERDA_SOLA + 1.3 + (compases.some((c) => c.tresillos.length) ? ALTO_TRES - 0.2 : 0) + 3.5;
    return { arriba: ritmo - 2, izq: 0, tab, cuerdas, cuerda: CUERDA_SOLA, solo, alto: ritmo + 2.1 };
  }
  const m = extremos(compases, false);
  const arriba = Math.max(4.5, (m.alto - 8) / 2 + 4.2, (m.tresAlto - 8) / 2 + 0.2);
  if (dosManos) {
    const i = extremos(compases, true);
    const izq = arriba + 4 + Math.max(HUECO_MANOS, -m.suelo / 2 + (i.techo - 8) / 2 + 0.6);
    return { arriba, izq, tab: 0, cuerdas: 0, cuerda: CUERDA, solo, alto: izq + 4 + Math.max(4, -i.bajo / 2 + 4.2, -i.tresBajo / 2 + 0.2) };
  }
  const abajo = Math.max(4, -m.bajo / 2 + 4.2, -m.tresBajo / 2 + 0.2);
  const tab = cuerdas ? arriba + 4 + abajo + HUECO_TAB : 0;
  return { arriba, izq: 0, tab, cuerdas, cuerda: CUERDA, solo, alto: cuerdas ? tab + (cuerdas - 1) * CUERDA + 2 : arriba + 4 + abajo };
}

/** Dónde empieza el pentagrama de una mano */
export const techoDe = (medidas: MedidasPentagrama, izq: boolean) => (izq ? medidas.izq : medidas.arriba);

/** La y de un paso (línea o espacio) */
export const yDe = (arriba: number, paso: number) => arriba + 4 - paso / 2;

/** Las cinco líneas (en el piano, dos veces) y, si hay, las cuerdas */
export const lineas = (medidas: MedidasPentagrama, ancho: number, x = 0): Pieza[] => [
  ...(medidas.solo ? [] : medidas.izq ? [medidas.arriba, medidas.izq] : [medidas.arriba]).flatMap((y) => [0, 1, 2, 3, 4].map((i): Pieza => ({ t: "raya", x, y: y + i - LINEA / 2, w: ancho, h: LINEA }))),
  ...Array.from({ length: medidas.cuerdas }, (_, i): Pieza => ({ t: "raya", x, y: medidas.tab + i * medidas.cuerda - LINEA / 2, w: ancho, h: LINEA })),
];

/** Lo que ocupa el «TAB» de la tablatura sola */
const ANCHO_TAB = 3.3;
/** Lo que ocupa la clave, la armadura (en la tablatura sola, solo el «TAB») y (si va) el compás (espacios) */
export const anchoCabecera = (i: InstrumentoPartitura, t: Tonalidad, conCompas = true, solo = false) => margenLlave(i) + (solo ? ANCHO_TAB : 4 + signosArmadura(t, "sol").length * 0.95) + (conCompas ? 2.8 : 0.6);
/** Dónde empiezan las líneas: en el piano, después de la llave */
export const margenLlave = (i: InstrumentoPartitura) => (REGISTROS[i].dosManos ? LLAVE : 0);

/** La llave que une los dos pentagramas del piano: de `y1` a `y2`, con la punta hacia la izquierda */
function llave(x: number, y1: number, y2: number): Pieza[] {
  const h = y2 - y1;
  const m = (y1 + y2) / 2;
  const w = LLAVE - 0.35;
  const px = (v: number) => x + v * w;
  // Media llave (la otra, en espejo): por fuera de la punta de arriba a la del medio, y de vuelta por dentro
  const media = (de: number, s: number) => {
    const py = (v: number) => de + s * v * h;
    return `M${px(1)} ${py(0)}Q${px(0.05)} ${py(0.06)} ${px(0.4)} ${py(0.24)}Q${px(0.72)} ${py(0.42)} ${px(0)} ${m}Q${px(1.12)} ${py(0.42)} ${px(0.76)} ${py(0.22)}Q${px(0.46)} ${py(0.07)} ${px(1)} ${py(0)}Z`;
  };
  return [
    { t: "forma", d: media(y1, 1) },
    { t: "forma", d: media(y2, -1) },
  ];
}

/** La clave, la armadura, el compás (null: sin él, en las líneas que siguen) y el «TAB» */
export function dibujarCabecera(instrumento: InstrumentoPartitura, tonalidad: Tonalidad, compas: number | null, medidas: MedidasPentagrama): Pieza[] {
  const x0 = margenLlave(instrumento);
  const piezas: Pieza[] = [];
  /** Las dos cifras del compás, una a cada lado de esa altura */
  const cifras = (x: number, y: number) => {
    if (compas !== null) piezas.push({ t: "texto", clase: "compas", x, y: y - 0.04, texto: String(compas) }, { t: "texto", clase: "compas", x, y: y + 1.96, texto: "4" });
  };
  const medioTab = medidas.tab + ((medidas.cuerdas - 1) * medidas.cuerda) / 2;
  if (medidas.solo) cifras(ANCHO_TAB + 1.1, medioTab);
  for (const izq of medidas.solo ? [] : medidas.izq ? [false, true] : [false]) {
    const clave = claveDe(instrumento, izq);
    const signos = signosArmadura(tonalidad, clave);
    const y = (paso: number) => yDe(techoDe(medidas, izq), paso);
    // (la batería, con la clave de percusión)
    if (instrumento === "bateria") piezas.push({ t: "signo", s: "percusion", x: x0 + 1, y: y(4) });
    else piezas.push({ t: "signo", s: clave, x: x0 + 0.7, y: y(clave === "sol" ? 2 : 6) });
    signos.forEach((s, i) => piezas.push({ t: "signo", s: `a${s.alt}`, x: x0 + 4.2 + i * 0.95, y: y(s.paso) }));
    cifras(x0 + 4 + signos.length * 0.95 + 1.1, y(4));
  }
  if (medidas.izq) piezas.push(...llave(0, medidas.arriba, medidas.izq + 4), { t: "raya", x: x0 - LINEA / 2, y: medidas.arriba, w: LINEA * 1.3, h: medidas.izq + 4 - medidas.arriba });
  if (medidas.cuerdas > 0)
    ["T", "A", "B"].forEach((l, i) => piezas.push({ t: "texto", clase: "tab", x: 1.7, y: medioTab + (i - 1) * 1.55 + 0.55, texto: l }));
  return piezas;
}

/** Las líneas de más, por encima o por debajo del pentagrama */
export function ayudas(x: number, paso: number, arriba: number, ancho = 1.1): Pieza[] {
  const piezas: Pieza[] = [];
  const raya = (p: number) => piezas.push({ t: "raya", x: x - ancho, y: yDe(arriba, p) - 0.07, w: ancho * 2, h: 0.14, ayuda: true });
  for (let p = 10; p <= paso; p += 2) raya(p);
  for (let p = -2; p >= paso; p -= 2) raya(p);
  return piezas;
}

/** Una ligadura: una media luna entre dos notas (lado 1: por debajo) */
function ligadura(x1: number, x2: number, y: number, lado: number): Pieza {
  const b = Math.max(x2, x1 + 0.6);
  const h = Math.min(1.3, 0.45 + (b - x1) * 0.09) * lado;
  const m = (x1 + b) / 2;
  return { t: "forma", d: `M${x1} ${y}Q${m} ${y + h * 1.25} ${b} ${y}Q${m} ${y + h * 0.75} ${x1} ${y}Z` };
}

export interface DibujoCompas {
  /** Cada figura (en el orden de los eventos del compás): lo de cada nota (la cabeza y lo suyo) y lo de todas (la plica) o el silencio */
  eventos: { cabezas: { nota: number; x: number; y: number; piezas: Pieza[] }[]; piezas: Pieza[] }[];
  /** Las barras que unen las figuras y las del final del compás */
  resto: Pieza[];
}

/**
 * Un compás: sus notas con plicas, corchetes o barras, alteraciones, puntillos y ligaduras; los silencios; y la
 * tablatura. `sig`: el compás que va a su lado (null: aquí acaba la línea, y la ligadura que siga se corta ahí);
 * `abre`: empieza una línea (la ligadura que venga de la de antes se ve entrar). En la tablatura sola, el ritmo va
 * debajo de los números, una figura para todas las notas que suenan a la vez.
 */
export function dibujarCompas(
  c: CompasEscrito,
  sig: CompasEscrito | null,
  final: boolean,
  medidas: MedidasPentagrama,
  trastes: (Numero | null)[] | null,
  abre = false,
): DibujoCompas {
  const { arriba, tab, cuerdas, cuerda, solo } = medidas;
  const resto: Pieza[] = [];
  // Dónde acaba la plica de las unidas: en su barra
  const plica = new Map<number, number>();
  /** La cabeza más cerca de la punta de la plica (de ahí salen las medidas) y la que está en el otro extremo */
  const punta = (e: Evento) => yDe(techoDe(medidas, e.izq), e.cabezas[e.sube ? e.cabezas.length - 1 : 0].paso);
  const raiz = (e: Evento) => yDe(techoDe(medidas, e.izq), e.cabezas[e.sube ? 0 : e.cabezas.length - 1].paso);
  /** La línea de en medio de su pentagrama */
  const medio = (e: Evento) => yDe(techoDe(medidas, e.izq), 4);
  const barra = (x1: number, y1: number, x2: number, y2: number, sube: boolean) => {
    const g = sube ? 0.5 : -0.5;
    const [a, b] = [x1 - PLICA / 2, x2 + PLICA / 2];
    resto.push({ t: "forma", d: `M${a} ${y1}L${b} ${y2}L${b} ${y2 + g}L${a} ${y1 + g}Z` });
  };
  for (const g of c.grupos) {
    const es = g.map((j) => c.eventos[j]);
    const { sube } = es[0];
    const xs = es.map((e) => e.x + (sube ? 0.58 : -0.58));
    const ys = es.map(punta);
    const largo = es.some((e) => e.fig === 1) ? 3.2 : 2.9;
    const lado = sube ? -1 : 1;
    const n = es.length - 1;
    // Inclinada un poco, como va la melodía, y sin que ninguna plica quede corta
    const dy = Math.max(-1, Math.min(1, (ys[n] - ys[0]) * 0.5));
    const pend = dy / Math.max(0.1, xs[n] - xs[0]);
    let base = ys[0] + lado * 3.4;
    const en = (x: number) => base + (x - xs[0]) * pend;
    es.forEach((_, i) => {
      // (y las de muy abajo o muy arriba, hasta la línea de en medio)
      const minima = lado * Math.max(lado * (ys[i] + lado * largo), lado * medio(es[0]));
      const falta = lado * (minima - en(xs[i]));
      if (falta > 0) base += lado * falta;
    });
    es.forEach((_, i) => plica.set(g[i], en(xs[i])));
    barra(xs[0], en(xs[0]), xs[n], en(xs[n]), sube);
    // La segunda barra, en las semicorcheas (una sola: un trozo corto hacia su vecina)
    const dos = es.map((e) => e.fig === 1);
    const otra = (a: number, b: number) => barra(a, en(a) - lado * 0.78, b, en(b) - lado * 0.78, sube);
    dos.forEach((d, i) => {
      if (!d) return;
      if (dos[i + 1]) otra(xs[i], xs[i + 1]);
      else if (!dos[i - 1]) otra(i < n ? xs[i] : xs[i] - 0.9, i < n ? xs[i] + 0.9 : xs[i]);
    });
  }
  const suelta = (e: Evento) => (e.sube ? Math.min(punta(e) - 3.5, medio(e)) : Math.max(punta(e) + 3.5, medio(e)));

  // Los tresillos: un 3 fuera del pentagrama, del lado de las plicas; si no van todas unidas por su barra, con un corchete que las abarca
  for (const g of c.tresillos) {
    const es = g.map((j) => c.eventos[j]);
    const { sube, izq } = es[0];
    const lado = sube ? -1 : 1;
    const borde = yDe(techoDe(medidas, izq), sube ? 8 : 0);
    const n = es.length - 1;
    const unidas = c.grupos.some((k) => k.length === g.length && k.every((j, i) => j === g[i]));
    const fines = es.flatMap((e, i) => (e.cabezas.length ? [plica.get(g[i]) ?? suelta(e)] : []));
    const lejos = sube ? Math.min(borde, ...fines) : Math.max(borde, ...fines);
    // (el alto de la cifra: dos tercios de su letra)
    const cifra = LETRA.tresillo * 0.66;
    if (unidas) {
      const xm = (es[0].x + es[n].x) / 2 + (sube ? 0.58 : -0.58);
      resto.push({ t: "texto", clase: "tresillo", x: xm, y: lejos + lado * 0.45 + (sube ? 0 : cifra), texto: "3" });
      continue;
    }
    const y = lejos + lado * (0.55 + cifra / 2);
    const [x1, x2] = [es[0].x - 0.75, es[n].x + 0.95];
    const xm = (x1 + x2) / 2;
    const hueco = 0.62;
    const pata = (x: number): Pieza => ({ t: "raya", x: x - LINEA / 2, y: sube ? y - LINEA / 2 : y + LINEA / 2 - 0.6, w: LINEA, h: 0.6 });
    resto.push(
      { t: "raya", x: x1, y: y - LINEA / 2, w: xm - hueco - x1, h: LINEA },
      { t: "raya", x: xm + hueco, y: y - LINEA / 2, w: x2 - xm - hueco, h: LINEA },
      pata(x1),
      pata(x2),
      { t: "texto", clase: "tresillo", x: xm, y: y + cifra / 2, texto: "3" },
    );
  }

  /** El primero de una mano en un compás */
  const primero = (k: CompasEscrito | null, izq: boolean) => k?.eventos.find((e) => e.izq === izq);
  const eventos = c.eventos.map((e, j): DibujoCompas["eventos"][number] => {
    const techo = techoDe(medidas, e.izq);
    const y = (paso: number) => yDe(techo, paso);
    if (!e.cabezas.length) {
      const fig = e.entero ? 16 : e.fig;
      // (sin pentagrama, el de redonda y el de blanca llevan su línea: si no, no se distinguen)
      const raya: Pieza[] = solo && fig >= 8 ? [{ t: "raya", x: e.x - 1.1, y: y(fig === 16 ? 6 : 4) - LINEA / 2, w: 2.2, h: LINEA }] : [];
      return { cabezas: [], piezas: [{ t: "signo", s: `s${fig}`, x: e.x, y: y(4) }, ...raya] };
    }
    const unida = plica.has(j);
    const fin = plica.get(j) ?? suelta(e);
    const { sube } = e;
    const redonda = e.fig === 16;
    const xp = e.x + (sube ? 0.58 : -0.58);
    /** Dónde va cada cabeza: las apartadas, al otro lado de la plica */
    const xDe = (aparte: boolean) => e.x + (aparte ? (sube ? APARTE : -APARTE) : 0);
    const izquierda = !sube && e.cabezas.some((k) => k.aparte) ? APARTE : 0;
    const derecha = sube && e.cabezas.some((k) => k.aparte) ? APARTE : 0;

    // Lo de todas: la plica y sus corchetes
    const piezas: Pieza[] = [];
    if (!redonda) {
      const yr = raiz(e);
      piezas.push({ t: "raya", x: xp - PLICA / 2, y: Math.min(fin, yr) + (sube ? 0 : 0.12), w: PLICA, h: Math.abs(fin - yr) - 0.12 });
    }
    if (!unida && e.fig <= 2) piezas.push({ t: "signo", s: "corchete", x: xp - 0.04, y: fin, alReves: !sube });
    if (!unida && e.fig === 1) piezas.push({ t: "signo", s: "corchete", x: xp - 0.04, y: fin + (sube ? 0.85 : -0.85), alReves: !sube });

    const sigue = c.eventos[j + 1];
    const s = e.ligada ? (sigue && sigue.izq === e.izq ? sigue : primero(sig, e.izq)) : null;
    const puntillos = new Set<number>();
    const cabezas = e.cabezas.map((k, n) => {
      const x = xDe(k.aparte);
      const yn = y(k.paso);
      const suyas: Pieza[] = [];
      // (en la tablatura sola, la figura es de todas: va una vez, con su plica; de cada nota, solo su número)
      const una = solo || e.cabezas.length === 1;
      const dibujo = !solo ? suyas : n ? [] : piezas;
      dibujo.push(...ayudas(x, k.paso, techo, redonda ? 1.3 : 1.1));
      if (k.alt !== null) dibujo.push({ t: "signo", s: `a${k.alt}`, x: e.x - izquierda - (redonda ? 1.65 : 1.4) - k.columna * COLUMNA, y: yn });
      dibujo.push({ t: "signo", s: k.cruz ? "cruz" : redonda ? "redonda" : e.fig === 8 ? "blanca" : "negra", x, y: yn });
      if (e.puntillo) {
        // (en un espacio: el de encima si la nota está en una línea, o el de debajo si ese ya está cogido)
        let p = k.paso % 2 === 0 ? k.paso + 1 : k.paso;
        if (puntillos.has(p)) p -= 2;
        puntillos.add(p);
        dibujo.push({ t: "punto", x: e.x + derecha + (redonda ? 1.3 : !unida && e.fig <= 2 && sube ? 1.65 : 1.1), y: y(p), r: 0.2 });
      }
      // Las ligaduras: la de una nota sola, al lado contrario de la plica; en un acorde, las de abajo por debajo y las de arriba por encima
      const lado = una ? (sube ? 1 : -1) : n < e.cabezas.length / 2 ? 1 : -1;
      const yl = yn + lado * (una ? 0.75 : 0.55);
      if (e.ligada) dibujo.push(ligadura(e.x + derecha + 0.5, s ? s.x - 0.5 - (!s.sube && s.cabezas.some((z) => z.aparte) ? APARTE : 0) : c.x + c.ancho - 0.2, yl, lado));
      if (abre && e === primero(c, e.izq) && e.viene) dibujo.push(ligadura(e.x - izquierda - 2, e.x - izquierda - 0.5, yl, lado));
      const t = trastes?.[k.nota];
      if (!t || e.viene) return { nota: k.nota, x, y: yn, piezas: suyas };
      const yt = tab + t.cuerda * cuerda;
      const clase = solo ? "numero" : "traste";
      const g = LETRA[clase] / LETRA.traste;
      const w = ((t.traste ?? 0) > 9 ? 1.7 : 1) * g;
      suyas.push({ t: "papel", x: e.x - w / 2, y: yt - 0.6 * g, w, h: 1.2 * g }, { t: "texto", clase, x: e.x, y: yt + 0.5 * g, texto: String(t.traste ?? "?") });
      return { nota: k.nota, x, y: solo ? yt : yn, piezas: suyas };
    });
    return { cabezas, piezas };
  });

  // La barra del final del compás (la última, doble)
  const xf = c.x + c.ancho;
  const altoTab = (cuerdas - 1) * cuerda;
  const y = solo ? tab : arriba;
  const h = solo ? altoTab : (medidas.izq || arriba) + 4 - arriba;
  resto.push({ t: "raya", x: xf - (final ? 0.4 : LINEA / 2), y, w: final ? 0.4 : LINEA * 1.3, h });
  if (final) resto.push({ t: "raya", x: xf - 0.8, y, w: LINEA * 1.3, h });
  if (cuerdas > 0 && !solo) resto.push({ t: "raya", x: xf - LINEA / 2, y: tab, w: LINEA * 1.3, h: altoTab });
  return { eventos, resto };
}
