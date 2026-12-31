// La partitura en PDF (A4), lista para imprimir o mandar: el título, el tempo y los compases repartidos en
// líneas que llenan el ancho de la hoja. Se dibuja con las mismas piezas que la pantalla (dibujoPartitura), en
// trazos (no es una foto): se ve nítida a cualquier tamaño. El PDF lo escribe Galileo, sin ninguna librería.

import type { Tonalidad } from "./afinarVoz";
import { anchoCabecera, dibujarCabecera, dibujarCompas, LETRA, LINEA, lineas, margenLlave, medirPentagrama, SIGNOS, type MedidasPentagrama, type Pieza } from "./dibujoPartitura";
import type { Mastil } from "./cuerdas";
import { REGISTROS, type Partitura } from "./partitura";
import { AFINACION, conTodas, maquetar, trastes as ponerTrastes, type CompasEscrito } from "./pentagrama";

// ——— La hoja (puntos: 72 por pulgada) ———
const ANCHO = 595.28;
const ALTO = 841.89;
const MARGEN_X = 42;
const ARRIBA = 40;
const ABAJO = 46;
/** Un espacio del pentagrama: el tamaño de las partituras de atril */
const ESP = 4.7;
/** Y en la tablatura sola, algo más: los números, de unos 10 puntos */
const ESP_SOLA = 5;
/** Más aire debajo de cada línea de la tablatura sola (espacios): que el ritmo quede cerca de sus números y no de la de abajo */
const AIRE_SOLA = 2.2;

export interface DatosPdf {
  /** La canción */
  titulo: string;
  /** Qué parte es: «Bajo», «Voz 2»… */
  parte: string;
  partitura: Partitura;
  /** Con la tablatura debajo (si el instrumento la tiene) */
  tablatura: boolean;
  /** Solo la tablatura, sin pentagrama y con el ritmo debajo */
  sola?: boolean;
  /** Las cuerdas con que se toca, y cómo decirlo en la hoja (sin esto, la afinación estándar) */
  cuerdas?: Mastil & { texto: string | null };
}

interface LineaPdf {
  compases: CompasEscrito[];
  medidas: MedidasPentagrama;
}

/** Los compases en líneas: cuántos van en cada una para que todas queden igual de llenas, y estirados hasta el margen */
export function repartirEnLineas(compases: CompasEscrito[], t: Tonalidad, instrumento: Partitura["instrumento"], cuerdas: number, solo = false, ancho = (ANCHO - 2 * MARGEN_X) / (solo ? ESP_SOLA : ESP)): LineaPdf[] {
  const n = compases.length;
  const sitio = (a: number) => ancho - anchoCabecera(instrumento, t, a === 0, solo);
  // El mejor reparto: lo que se estira cada línea, al cuadrado (la última puede quedar corta)
  const coste: number[] = [0];
  const desde: number[] = [0];
  for (let b = 1; b <= n; b++) {
    coste[b] = Infinity;
    let suma = 0;
    for (let a = b - 1; a >= 0; a--) {
      suma += compases[a].ancho;
      const cabe = sitio(a);
      if (suma > cabe && a < b - 1) break;
      const estira = cabe / suma - 1;
      const v = coste[a] + (b === n && estira > 0 ? Math.min(0.02, estira * estira) : estira * estira) + 0.01;
      if (v < coste[b]) {
        coste[b] = v;
        desde[b] = a;
      }
    }
  }
  const cortes: number[] = [];
  for (let b = n; b > 0; b = desde[b]) cortes.unshift(desde[b]);
  return cortes.map((a, i) => {
    const suyos = compases.slice(a, cortes[i + 1] ?? n);
    const cabecera = ancho - sitio(a);
    const natural = suyos.reduce((s, c) => s + c.ancho, 0);
    // (la última, si es corta, no se estira hasta el margen)
    const llena = sitio(a) / natural;
    const k = i === cortes.length - 1 && llena > 1.35 ? 1.15 : llena;
    let x = cabecera;
    const estirados = suyos.map((c) => {
      const x0 = x;
      const eventos = c.eventos.map((e) => ({ ...e, x: x0 + (e.x - c.x) * k }));
      x += c.ancho * k;
      return { ...c, x: x0, ancho: c.ancho * k, eventos };
    });
    const medidas = medirPentagrama(estirados, cuerdas, REGISTROS[instrumento].dosManos, solo);
    return { compases: estirados, medidas: solo ? { ...medidas, alto: medidas.alto + AIRE_SOLA } : medidas };
  });
}

// ——— Las letras ———

/** Anchos de las letras del espacio a la «~», en centésimas del tamaño (Helvetica y Times negrita cursiva) */
const ANCHOS = {
  F1: "28 28 35 55 55 89 66 19 33 33 39 58 28 33 28 28 55 55 55 55 55 55 55 55 55 55 28 28 58 58 58 55 101 66 66 72 72 66 61 78 72 28 50 66 55 83 72 78 66 78 72 66 61 72 66 94 66 66 61 28 28 28 47 55 33 55 55 50 55 55 28 55 55 22 22 50 22 83 55 55 55 55 33 50 28 55 50 72 50 50 50 33 26 33 58",
  F2: "25 39 55 50 50 83 78 28 33 33 50 57 25 33 25 28 50 50 50 50 50 50 50 50 50 50 33 33 57 57 57 50 83 66 66 66 72 66 66 72 78 39 50 66 61 89 72 72 61 72 66 55 61 72 66 89 66 61 61 33 28 33 57 50 33 50 50 44 50 44 33 50 55 28 28 50 28 78 55 50 50 50 39 39 28 55 44 66 50 44 39 35 22 35 57",
};
const TABLAS = Object.fromEntries(Object.entries(ANCHOS).map(([f, s]) => [f, s.split(" ").map((v) => Number(v) / 100)])) as Record<keyof typeof ANCHOS, number[]>;
/** Los signos de la codificación del PDF (WinAnsi) que no están donde en Unicode */
const WINANSI: Record<string, number> = { "€": 128, "‚": 130, "ƒ": 131, "„": 132, "…": 133, "†": 134, "‡": 135, "ˆ": 136, "‰": 137, "Š": 138, "‹": 139, "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "˜": 152, "™": 153, "š": 154, "›": 155, "œ": 156, "ž": 158, "Ÿ": 159 };
const codigo = (c: string): number | null => {
  const u = c.codePointAt(0) ?? 0;
  return (u >= 32 && u < 127) || (u >= 160 && u < 256) ? u : (WINANSI[c] ?? null);
};
const sinTilde = (c: string) => c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Solo lo que la letra del PDF sabe escribir: «ő» pasa a «o»; los emojis y otros alfabetos se quitan */
export function textoPdf(s: string): string {
  return [...s.normalize("NFC").replace(/♯/g, "#").replace(/♭/g, "b").replace(/\s+/g, " ")]
    .map((c) => (codigo(c) !== null ? c : [...sinTilde(c)].filter((x) => codigo(x) !== null).join("")))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}
const hex = (s: string) => `<${[...s].map((c) => (codigo(c) ?? 63).toString(16).padStart(2, "0")).join("")}>`;
function anchoTexto(s: string, f: keyof typeof ANCHOS, tam: number): number {
  return [...s].reduce((a, c) => a + (TABLAS[f][(sinTilde(c).charCodeAt(0) || 0) - 32] ?? (/[…—]/.test(c) ? 1 : c === "·" ? 0.28 : 0.55)), 0) * tam;
}
/** El texto, más corto y con «…» si no cabe */
function recortado(s: string, f: keyof typeof ANCHOS, tam: number, max: number): string {
  if (anchoTexto(s, f, tam) <= max) return s;
  let x = s;
  while (x.length > 1 && anchoTexto(`${x}…`, f, tam) > max) x = x.slice(0, -1);
  return `${x.trimEnd()}…`;
}

// ——— De las piezas a las órdenes del PDF ———

const n3 = (v: number) => String(Math.round(v * 1000) / 1000);

/** Un trazo como los de lib/pistas/glifos (M, L, Q, medias elipses y Z), en órdenes del PDF */
export function trazoPdf(d: string): string {
  const r: string[] = [];
  let x = 0;
  let y = 0;
  for (const [, orden, resto] of d.matchAll(/([MLQAZ])([^MLQAZ]*)/g)) {
    const v = (resto.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    if (orden === "Z") r.push("h");
    else if (orden === "M" || orden === "L") {
      [x, y] = v;
      r.push(`${n3(x)} ${n3(y)} ${orden === "M" ? "m" : "l"}`);
    } else if (orden === "Q") {
      const [cx, cy, fx, fy] = v;
      r.push([x + (2 / 3) * (cx - x), y + (2 / 3) * (cy - y), fx + (2 / 3) * (cx - fx), fy + (2 / 3) * (cy - fy), fx, fy].map(n3).join(" ") + " c");
      [x, y] = [fx, fy];
    } else {
      // Media elipse: el centro es la mitad de los dos puntos; en dos cuartos
      const [rx, ry, giro, , barrido, fx, fy] = v;
      const a = (giro * Math.PI) / 180;
      const [cx, cy] = [(x + fx) / 2, (y + fy) / 2];
      const lado = barrido ? 1 : -1;
      const punto = (u: number, w: number) => `${n3(cx + u * Math.cos(a) - w * Math.sin(a))} ${n3(cy + u * Math.sin(a) + w * Math.cos(a))}`;
      // (por qué extremo del eje mayor empieza)
      const s = (x - cx) * Math.cos(a) + (y - cy) * Math.sin(a) >= 0 ? 1 : -1;
      const K = 0.5523;
      const m = s * lado * ry;
      r.push(`${punto(s * rx, K * m)} ${punto(s * rx * K, m)} ${punto(0, m)} c`, `${punto(-s * rx * K, m)} ${punto(-s * rx, K * m)} ${punto(-s * rx, 0)} c`);
      [x, y] = [fx, fy];
    }
  }
  return r.join("\n");
}

/** El nombre en el PDF de cada signo («a-1» no vale: los nombres, sin guiones) */
const NOMBRE = new Map(Object.keys(SIGNOS).map((k, i) => [k, `S${i}`]));
/** La letra de cada texto: las cifras del compás y el TAB, en Times negrita; los trastes, en Helvetica negrita; el 3 de los tresillos, en Times negrita cursiva */
const FUENTE = { compas: "F3", tab: "F3", traste: "F4", numero: "F4", tresillo: "F2" } as const;
const ANCHO_LETRA: Record<string, number> = { T: 0.667, A: 0.722, B: 0.667, "?": 0.611 };

function ordenes(piezas: Pieza[]): string {
  const r: string[] = [];
  for (const p of piezas) {
    if (p.t === "signo") r.push(`q 1 0 0 ${p.alReves ? -1 : 1} ${n3(p.x)} ${n3(p.y)} cm /${NOMBRE.get(p.s)} Do Q`);
    else if (p.t === "raya") r.push(`${n3(p.x)} ${n3(p.y)} ${n3(p.w)} ${n3(p.h)} re f`);
    else if (p.t === "papel") r.push(`1 g ${n3(p.x)} ${n3(p.y)} ${n3(p.w)} ${n3(p.h)} re f 0 g`);
    else if (p.t === "forma") r.push(`${trazoPdf(p.d)} f`);
    else if (p.t === "punto") r.push(`${trazoPdf(`M${p.x + p.r} ${p.y}A${p.r} ${p.r} 0 1 0 ${p.x - p.r} ${p.y}A${p.r} ${p.r} 0 1 0 ${p.x + p.r} ${p.y}Z`)} f`);
    else {
      const tam = LETRA[p.clase];
      const ancho = [...p.texto].reduce((a, c) => a + (ANCHO_LETRA[c] ?? (FUENTE[p.clase] === "F4" ? 0.556 : 0.5)), 0) * tam;
      r.push(`BT /${FUENTE[p.clase]} ${tam} Tf 1 0 0 -1 ${n3(p.x - ancho / 2)} ${n3(p.y)} Tm ${hex(p.texto)} Tj ET`);
    }
  }
  return r.join("\n");
}

const texto = (s: string, f: keyof typeof ANCHOS, tam: number, x: number, y: number, donde: "izq" | "centro" | "der" = "izq", gris = 0) => {
  const ancho = donde === "izq" ? 0 : anchoTexto(s, f, tam) * (donde === "centro" ? 0.5 : 1);
  return `${gris} g BT /${f} ${tam} Tf ${n3(x - ancho)} ${n3(ALTO - y)} Td ${hex(s)} Tj ET 0 g`;
};

/** El PDF entero, en bytes, y cuántas hojas tiene */
export function hacerPdf({ titulo, parte, partitura: p, tablatura, sola, cuerdas }: DatosPdf): { bytes: Uint8Array<ArrayBuffer>; paginas: number } {
  const t = p.tonalidad;
  const afinacion = tablatura ? (cuerdas?.aire ?? AFINACION[p.instrumento]) : undefined;
  const solo = !!sola && !!afinacion;
  const esp = solo ? ESP_SOLA : ESP;
  const m = maquetar(p.notas, p.compas, p.uno, p.instrumento, t, solo);
  const dedos = afinacion ? ponerTrastes(p.notas, afinacion, cuerdas?.trastes) : null;
  const trastes = solo && dedos ? conTodas(p.notas, dedos, afinacion) : dedos;
  const filas = repartirEnLineas(m.compases, t, p.instrumento, afinacion?.length ?? 0, solo);
  const nombre = textoPdf(titulo) || "Partitura";
  const deQue = textoPdf(parte);
  const ancho = ANCHO - 2 * MARGEN_X;

  // Las líneas, en hojas (en la primera, el título)
  const CABECERA = 74;
  const hojas: LineaPdf[][] = [[]];
  let queda = ALTO - ARRIBA - ABAJO - CABECERA;
  for (const f of filas) {
    const alto = f.medidas.alto * esp;
    if (alto > queda && hojas[hojas.length - 1].length) {
      hojas.push([]);
      queda = ALTO - ARRIBA - ABAJO;
    }
    hojas[hojas.length - 1].push(f);
    queda -= alto;
  }

  const ultimo = m.compases[m.compases.length - 1];
  const contenidos = hojas.map((suyas, h) => {
    const r: string[] = [];
    let y = ARRIBA;
    if (h === 0) {
      let tam = 24;
      while (tam > 14 && anchoTexto(nombre, "F2", tam) > ancho) tam--;
      r.push(texto(recortado(nombre, "F2", tam, ancho), "F2", tam, ANCHO / 2, y + 22, "centro"));
      r.push(texto(recortado(deQue, "F1", 11.5, ancho), "F1", 11.5, ANCHO / 2, y + 41, "centro", 0.25));
      // El tempo: una negra dibujada y sus golpes por minuto
      const e = 3.1;
      r.push(`q ${e} 0 0 ${-e} ${MARGEN_X + 3} ${n3(ALTO - (y + 70))} cm\n${ordenes([{ t: "signo", s: "negra", x: 0, y: 0 }, { t: "raya", x: 0.5, y: -3.4, w: 0.14, h: 3.3 }])}\nQ`);
      r.push(texto(`= ${Math.round(p.bpm)}`, "F1", 10, MARGEN_X + 9.5, y + 71.5));
      // (y con qué cuerdas se toca, si no son las de siempre)
      if (afinacion && cuerdas?.texto) r.push(texto(recortado(textoPdf(cuerdas.texto), "F1", 10, ancho - 60), "F1", 10, ANCHO - MARGEN_X, y + 71.5, "der"));
      y += CABECERA;
    }
    // En las hojas llenas, el sitio que sobra se reparte entre las líneas
    const alto = suyas.reduce((s, f) => s + f.medidas.alto * esp, 0);
    const sobra = ALTO - ABAJO - y - alto;
    const hueco = h < hojas.length - 1 || sobra < 90 ? Math.max(0, Math.min(18, sobra / Math.max(1, suyas.length - 1))) : 4;
    for (const f of suyas) {
      const { medidas, compases } = f;
      const fin = compases[compases.length - 1];
      const primera = f === filas[0];
      const piezas: Pieza[] = [...lineas(medidas, fin.x + fin.ancho - margenLlave(p.instrumento), margenLlave(p.instrumento)), ...dibujarCabecera(p.instrumento, t, primera ? p.compas : null, medidas)];
      // (con tablatura, una raya a la izquierda une las dos cosas)
      const alza = solo ? medidas.tab : medidas.arriba;
      if (medidas.cuerdas) piezas.push({ t: "raya", x: -LINEA / 2, y: alza, w: LINEA * 1.3, h: medidas.tab + (medidas.cuerdas - 1) * medidas.cuerda - alza });
      compases.forEach((c, i) => {
        const d = dibujarCompas(c, compases[i + 1] ?? null, c.c === ultimo.c, medidas, trastes, i === 0);
        for (const e of d.eventos) piezas.push(...e.piezas, ...e.cabezas.flatMap((k) => k.piezas));
        piezas.push(...d.resto);
      });
      r.push(`q ${esp} 0 0 ${-esp} ${MARGEN_X} ${n3(ALTO - y)} cm\n${ordenes(piezas)}\nQ`);
      // El número del primer compás de la línea (en la primera, solo si no es el 1)
      if (compases[0].c > (primera ? 1 : 0)) r.push(texto(String(compases[0].c), "F1", 7.5, MARGEN_X, y + (alza - (solo ? 0.6 : REGISTROS[p.instrumento].clave === "sol" ? 1.9 : 0.8)) * esp, "izq", 0.35));
      y += medidas.alto * esp + hueco;
    }
    const pie = ALTO - 24;
    const derecha = hojas.length > 1 ? `${h + 1} / ${hojas.length}` : "";
    // (leída en la gráfica: el crédito del lector, que su licencia pide)
    r.push(texto(p.lector && h === 0 ? recortado(textoPdf(`Escrita con Galileo. ${p.lector}`), "F1", 7.5, ancho * 0.75) : "Escrita con Galileo", "F1", 7.5, MARGEN_X, pie, "izq", 0.5));
    if (h > 0) r.push(texto(recortado(`${nombre} · ${deQue}`, "F1", 7.5, ancho * 0.6), "F1", 7.5, ANCHO / 2, pie, "centro", 0.5));
    if (derecha) r.push(texto(derecha, "F1", 7.5, ANCHO - MARGEN_X, pie, "der", 0.5));
    return r.join("\n");
  });

  // ——— El archivo: objetos numerados, su índice y el final ———
  const objetos: string[] = [];
  const poner = (s: string) => objetos.push(s); // (devuelve su número)
  const flujo = (dic: string, s: string) => `<<${dic}/Length ${s.length}>>\nstream\n${s}\nendstream`;
  poner("<</Type/Catalog/Pages 2 0 R/Lang(es)>>");
  poner(""); // (las hojas: al final, cuando se sabe cuáles son)
  const fuentes = ["Helvetica", "Times-BoldItalic", "Times-Bold", "Helvetica-Bold"].map((f, i) => `/F${i + 1} ${poner(`<</Type/Font/Subtype/Type1/BaseFont/${f}/Encoding/WinAnsiEncoding>>`)} 0 R`);
  const usados = [...NOMBRE].filter(([, s]) => contenidos.some((c) => c.includes(`/${s} Do`)));
  const signos = usados.map(([k, s]) => `/${s} ${poner(flujo("/Type/XObject/Subtype/Form/BBox[-12 -12 12 12]", `${trazoPdf(SIGNOS[k])}\nf`))} 0 R`);
  const recursos = poner(`<</Font<<${fuentes.join("")}>>/XObject<<${signos.join("")}>>>>`);
  const paginas = contenidos.map((c) => {
    const n = poner(flujo("", c));
    return poner(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${ANCHO} ${ALTO}]/Resources ${recursos} 0 R/Contents ${n} 0 R>>`);
  });
  objetos[1] = `<</Type/Pages/Count ${paginas.length}/Kids[${paginas.map((n) => `${n} 0 R`).join(" ")}]>>`;
  const enUnicode = (s: string) => `<FEFF${[...Array(s.length)].map((_, i) => s.charCodeAt(i).toString(16).padStart(4, "0")).join("")}>`;
  const info = poner(`<</Title${enUnicode(`${titulo} · ${parte}`)}/Creator(Galileo)/Producer(Galileo)>>`);
  let s = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
  const sitios = objetos.map((o, i) => {
    const a = s.length;
    s += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return a;
  });
  const indice = s.length;
  s += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${sitios.map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}`;
  s += `trailer\n<</Size ${objetos.length + 1}/Root 1 0 R/Info ${info} 0 R>>\nstartxref\n${indice}\n%%EOF\n`;
  // (todo el archivo es de un byte por letra)
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return { bytes, paginas: hojas.length };
}

/** «Time Poor - Bajo.pdf» */
export const nombrePdf = (titulo: string, parte: string) => `${`${titulo} - ${parte}`.replace(/[\\/:*?"<>|_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 76)}.pdf`;
