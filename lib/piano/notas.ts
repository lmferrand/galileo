// Las notas de una toma de piano: lo que tocaste (qué tecla, cuándo, cuánto y con qué fuerza) y cuándo
// pisaste el pedal. Van junto al sonido de la toma (lib/pistas/almacen), con la misma clave, y contadas en
// fotogramas (a 44,1 kHz) desde el principio de su archivo: así, cortar, recortar, copiar o mover la toma no
// las toca (la toma es una ventana sobre su archivo). Lo que hace un archivo nuevo («Lo mejor», unir,
// estirar, callar o mover un trozo) hace también sus notas, con las funciones de aquí.
//
// En un equipo viajan dentro del MP3 de la toma, en su etiqueta (ID3): suben y bajan con él.
// Aquí no hay nada del navegador.

/** Una nota: de `ini` a `fin` (se suelta la tecla), su altura (MIDI, 21 a 108) y su fuerza (1 a 127) */
export interface NotaPiano {
  ini: number;
  fin: number;
  midi: number;
  fuerza: number;
}
/** El pedal derecho, pisado de `ini` a `fin` */
export interface PedalPiano {
  ini: number;
  fin: number;
}
export interface NotasPiano {
  /** Por orden: la que empieza antes, primero (a la vez, la más grave) */
  notas: NotaPiano[];
  pedal: PedalPiano[];
  /** Con qué piano, qué efectos y qué mandos de su canal se grabó (lib/piano/rehacer), para volver a sacar su sonido o cambiarlo */
  canal?: unknown;
}

export const FOTOGRAMAS = 44100;
/** Más que esto no es una toma tocada a mano */
const MAX_NOTAS = 40000;
const MAX_FRAMES = FOTOGRAMAS * 60 * 60 * 3;
/** Una nota que empieza un pelo antes del corte es del corte (los dedos se adelantan) */
const ADELANTO = Math.round(FOTOGRAMAS * 0.06);

const ordenadas = (n: NotaPiano[]) => n.sort((a, b) => a.ini - b.ini || a.midi - b.midi);

// ---------- De lo que tocas a las notas ----------

/** Lo que pasa en el piano: una tecla que baja o sube, o el pedal. `t`: cuándo suena (reloj del sonido, s); `hora`: cuándo la tocaste (reloj del aparato, s) */
export interface EventoPiano {
  que: "baja" | "sube" | "pisa" | "levanta";
  midi: number;
  fuerza: number;
  t: number;
  hora: number;
}

/**
 * Entre que tocas una tecla y suena pasa un momento, que baila unos milisegundos según lo ocupado que esté
 * el aparato. Ese baile se quita: cada cosa va a su hora de verdad más lo que tarda normalmente (la mediana
 * de las de alrededor).
 */
const VECINAS = 20;
export function sinBaile(eventos: EventoPiano[]): EventoPiano[] {
  const tarda = eventos.map((e) => e.t - e.hora);
  return eventos.map((e, i) => {
    const cerca = tarda.slice(Math.max(0, i - VECINAS), i + VECINAS + 1).sort((a, b) => a - b);
    const normal = cerca[cerca.length >> 1];
    // (más de 80 ms de diferencia no es baile: se deja como sonó)
    return Math.abs(tarda[i] - normal) > 0.08 ? e : { ...e, t: e.hora + normal };
  });
}

/**
 * Las notas de lo tocado entre `inicio` y `final` (reloj del sonido, segundos). Lo que se queda pulsado al
 * parar acaba ahí; una tecla que ya estaba abajo al empezar no cuenta (no se oye empezar).
 */
export function notasDeEventos(eventos: EventoPiano[], inicio: number, final: number, pedalAlEmpezar = false): NotasPiano {
  const en = (t: number) => Math.round((t - inicio) * FOTOGRAMAS);
  const total = Math.max(0, en(final));
  const notas: NotaPiano[] = [];
  const pedal: PedalPiano[] = [];
  const abajo = new Map<number, NotaPiano>();
  let pisado: number | null = pedalAlEmpezar ? 0 : null;
  const soltar = (midi: number, t: number) => {
    const n = abajo.get(midi);
    if (!n) return;
    n.fin = Math.max(n.ini + 1, Math.min(total, t));
    abajo.delete(midi);
  };
  for (const e of sinBaile(eventos).sort((a, b) => a.t - b.t)) {
    const t = en(e.t);
    if (e.que === "baja") {
      // (la misma tecla otra vez sin haberla soltado: la de antes acaba aquí)
      soltar(e.midi, t);
      if (t >= total) continue;
      const n: NotaPiano = { ini: Math.max(0, t), fin: total, midi: e.midi, fuerza: Math.max(1, Math.min(127, Math.round(e.fuerza))) };
      notas.push(n);
      abajo.set(e.midi, n);
    } else if (e.que === "sube") soltar(e.midi, t);
    else if (e.que === "pisa") pisado ??= Math.max(0, t);
    else if (pisado !== null) {
      if (t > pisado) pedal.push({ ini: pisado, fin: Math.min(total, t) });
      pisado = null;
    }
  }
  if (pisado !== null && total > pisado) pedal.push({ ini: pisado, fin: total });
  return { notas: ordenadas(notas), pedal };
}

// ---------- Lo que se hace con ellas ----------

const correr = <T extends { ini: number; fin: number }>(x: T, d: number): T => ({ ...x, ini: x.ini + d, fin: x.fin + d });

/**
 * Las notas que empiezan entre `a` y `b`, contadas desde `a`. Las que ya sonaban antes se quedan fuera (no
 * se las oye empezar), salvo las que se adelantan un pelo; las que siguen después, acaban en `b`.
 */
export function ventanaNotas(x: NotasPiano, a: number, b: number): NotasPiano {
  const notas = x.notas
    .filter((n) => n.ini >= a - ADELANTO && n.ini < b && n.fin > a)
    // (lo que se adelanta más de 60 ms al corte de al lado ya es de antes)
    .map((n) => ({ ...n, ini: Math.max(0, n.ini - a), fin: Math.min(b, n.fin) - a }));
  const pedal = x.pedal.filter((p) => p.fin > a && p.ini < b).map((p) => ({ ini: Math.max(a, p.ini) - a, fin: Math.min(b, p.fin) - a }));
  return { ...x, notas, pedal };
}

/** Las mismas, `d` fotogramas más tarde */
export const correrNotas = (x: NotasPiano, d: number): NotasPiano => ({ ...x, notas: x.notas.map((n) => correr(n, d)), pedal: x.pedal.map((p) => correr(p, d)) });

/** Varias en una (cada una ya en su sitio) */
export function juntarNotas(partes: NotasPiano[]): NotasPiano {
  const canal = partes.find((p) => p.canal)?.canal;
  const pedal: PedalPiano[] = [];
  for (const p of partes.flatMap((x) => x.pedal).sort((a, b) => a.ini - b.ini)) {
    const u = pedal[pedal.length - 1];
    if (u && p.ini <= u.fin) u.fin = Math.max(u.fin, p.fin);
    else pedal.push({ ...p });
  }
  // La misma tecla dos veces en un suspiro (a los dos lados de una unión) es una sola nota
  const notas: NotaPiano[] = [];
  for (const n of ordenadas(partes.flatMap((x) => x.notas))) {
    const igual = notas.findLast((m) => m.midi === n.midi);
    if (igual && n.ini - igual.ini <= ADELANTO) igual.fin = Math.max(igual.fin, n.fin);
    else {
      // (y si la de antes aún sonaba, acaba donde empieza esta)
      if (igual && igual.fin > n.ini) igual.fin = n.ini;
      notas.push({ ...n });
    }
  }
  return { notas, pedal, ...(canal ? { canal } : {}) };
}

/** Estiradas (o encogidas) `k` veces, como su sonido. Sin conservar el tono (como una cinta), a la tecla que más se acerca a lo que suena. */
export function estirarNotas(x: NotasPiano, k: number, tono = true): NotasPiano {
  const r = (v: number) => Math.round(v * k);
  const sube = tono ? 0 : Math.round(-12 * Math.log2(k));
  const tecla = (m: number) => Math.max(21, Math.min(108, m + sube));
  return { ...x, notas: x.notas.map((n) => ({ ...n, midi: tecla(n.midi), ini: r(n.ini), fin: Math.max(r(n.ini) + 1, r(n.fin)) })), pedal: x.pedal.map((p) => ({ ini: r(p.ini), fin: r(p.fin) })) };
}

/** Con un trozo en silencio: lo que empieza ahí, fuera; lo que llega sonando, acaba ahí */
export function callarNotas(x: NotasPiano, a: number, b: number): NotasPiano {
  const notas = x.notas.filter((n) => n.ini < a || n.ini >= b).map((n) => (n.ini < a && n.fin > a ? { ...n, fin: a } : n));
  const pedal = x.pedal.flatMap((p) => [
    ...(p.ini < a ? [{ ini: p.ini, fin: Math.min(p.fin, a) }] : []),
    ...(p.fin > b ? [{ ini: Math.max(p.ini, b), fin: p.fin }] : []),
  ]);
  return { ...x, notas, pedal };
}

/** Con el trozo [ini, fin) movido `d`: él va entero a su sitio nuevo y lo que pisa, calla. `empieza`: si se sale por delante, dónde empieza ahora (0 o negativo) */
export function moverNotas(x: NotasPiano, ini: number, fin: number, d: number, empieza: number): NotasPiano {
  const trozo = correrNotas(ventanaNotas(x, ini, fin), ini + d);
  const resto = callarNotas(callarNotas(x, ini, fin), ini + d, fin + d);
  return correrNotas(juntarNotas([resto, trozo]), -empieza);
}

/** Cada trozo de «Lo mejor», con las notas de su toma (todo en fotogramas de la canción). Si alguna toma no es de piano, null */
export function componerNotas(trozos: { toma: string; desde: number; hasta: number }[], fuentes: Map<string, { notas: NotasPiano | null; desde: number }>): NotasPiano | null {
  if (!trozos.length) return null;
  const inicio = Math.min(...trozos.map((z) => z.desde));
  const partes: NotasPiano[] = [];
  for (const z of trozos) {
    const f = fuentes.get(z.toma);
    if (!f?.notas) return null;
    partes.push(correrNotas(ventanaNotas(f.notas, z.desde - f.desde, z.hasta - f.desde), z.desde - inicio));
  }
  return juntarNotas(partes);
}

/** Hasta cuándo suena cada nota: la tecla o, si se suelta con el pedal pisado, hasta que se levanta */
export function hastaElPedal(x: NotasPiano): NotaPiano[] {
  return x.notas.map((n) => {
    const p = x.pedal.find((q) => q.ini <= n.fin && q.fin > n.fin);
    return p ? { ...n, fin: p.fin } : n;
  });
}

// ---------- Dibujarlas ----------

/** La más grave y la más aguda para dibujarlas (con una octava por lo menos: una sola nota no llena la fila) */
export function alturaDeNotas(x: NotasPiano): { min: number; max: number } {
  let min = 127;
  let max = 0;
  for (const n of x.notas) {
    if (n.midi < min) min = n.midi;
    if (n.midi > max) max = n.midi;
  }
  if (max < min) return { min: 54, max: 66 };
  const falta = Math.max(0, 12 - (max - min));
  return { min: min - Math.floor(falta / 2), max: max + Math.ceil(falta / 2) };
}

/** Lo fuerte que se ve cada una, de 0 (muy suave) a 2 */
export const FUERZAS = 3;
export const grupoDeFuerza = (fuerza: number) => (fuerza < 50 ? 0 : fuerza < 88 ? 1 : 2);

// ---------- Guardarlas y mandarlas ----------

/** En un texto corto: cada nota, cuatro números (lo que pasa desde la de antes, lo que dura, la tecla y la fuerza) */
export function escribirNotas(x: NotasPiano): string {
  const n: number[] = [];
  let antes = 0;
  for (const u of x.notas) {
    n.push(u.ini - antes, u.fin - u.ini, u.midi, u.fuerza);
    antes = u.ini;
  }
  return JSON.stringify({ v: 1, n, p: x.pedal.flatMap((p) => [p.ini, p.fin]), ...(x.canal ? { c: x.canal } : {}) });
}

/** Las notas de un texto (null si no lo es): se revisa número a número, que puede venir de otro aparato */
export function leerNotas(texto: string): NotasPiano | null {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object" || o.v !== 1 || !Array.isArray(o.n)) return null;
  const n = o.n as unknown[];
  const num = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.max(min, Math.min(max, v))) : null);
  const notas: NotaPiano[] = [];
  let ini = 0;
  for (let i = 0; i + 3 < n.length && notas.length < MAX_NOTAS; i += 4) {
    const paso = num(n[i], 0, MAX_FRAMES);
    const dura = num(n[i + 1], 1, MAX_FRAMES);
    const midi = num(n[i + 2], 0, 127);
    const fuerza = num(n[i + 3], 1, 127);
    if (paso === null || dura === null || midi === null || fuerza === null) return null;
    ini += paso;
    if (ini > MAX_FRAMES) return null;
    notas.push({ ini, fin: ini + dura, midi, fuerza });
  }
  const p = Array.isArray(o.p) ? (o.p as unknown[]) : [];
  const pedal: PedalPiano[] = [];
  for (let i = 0; i + 1 < p.length && pedal.length < MAX_NOTAS; i += 2) {
    const a = num(p[i], 0, MAX_FRAMES);
    const b = num(p[i + 1], 0, MAX_FRAMES);
    if (a !== null && b !== null && b > a) pedal.push({ ini: a, fin: b });
  }
  return { notas, pedal, ...(o.c && typeof o.c === "object" && !Array.isArray(o.c) && JSON.stringify(o.c).length < 6000 ? { canal: o.c } : {}) };
}

// ---- Dentro del MP3: una etiqueta ID3v2.3 con un marco propio (PRIV) ----
const DUENO = "galileo-notas";
const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

/** La etiqueta que va delante del MP3 (los reproductores se la saltan) */
export function etiquetaDeNotas(x: NotasPiano): Uint8Array<ArrayBuffer> {
  const datos = new TextEncoder().encode(escribirNotas(x));
  const dueno = latin(DUENO);
  const cuerpo = dueno.length + 1 + datos.length;
  const total = 10 + cuerpo;
  const t = new Uint8Array(10 + total);
  t.set(latin("ID3"), 0);
  t[3] = 3;
  // (el largo de la etiqueta va en 7 bits por byte; el del marco, en 8)
  for (let i = 0; i < 4; i++) t[6 + i] = (total >>> (7 * (3 - i))) & 0x7f;
  t.set(latin("PRIV"), 10);
  for (let i = 0; i < 4; i++) t[14 + i] = (cuerpo >>> (8 * (3 - i))) & 0xff;
  t.set(dueno, 20);
  t.set(datos, 20 + dueno.length + 1);
  return t;
}

/** Las notas que trae un MP3 en su etiqueta (null si no trae) y lo que ocupa ella (0 si no hay) */
export function leerEtiqueta(mp3: Uint8Array): { notas: NotasPiano | null; largo: number } {
  if (mp3.length < 20 || String.fromCharCode(mp3[0], mp3[1], mp3[2]) !== "ID3") return { notas: null, largo: 0 };
  const largo = Math.min(mp3.length, 10 + (((mp3[6] & 0x7f) << 21) | ((mp3[7] & 0x7f) << 14) | ((mp3[8] & 0x7f) << 7) | (mp3[9] & 0x7f)));
  return { notas: mp3[3] === 3 ? notasDeMarcos(mp3, largo) : null, largo };
}

function notasDeMarcos(mp3: Uint8Array, fin: number): NotasPiano | null {
  for (let i = 10; i + 10 <= fin; ) {
    const id = String.fromCharCode(mp3[i], mp3[i + 1], mp3[i + 2], mp3[i + 3]);
    const largo = mp3[i + 4] * 2 ** 24 + (mp3[i + 5] << 16) + (mp3[i + 6] << 8) + mp3[i + 7];
    if (!/^[A-Z0-9]{4}$/.test(id) || largo <= 0 || i + 10 + largo > fin) return null;
    const cuerpo = mp3.subarray(i + 10, i + 10 + largo);
    const corte = cuerpo.indexOf(0);
    if (id === "PRIV" && corte > 0 && String.fromCharCode(...cuerpo.subarray(0, Math.min(corte, 40))) === DUENO) return leerNotas(new TextDecoder().decode(cuerpo.subarray(corte + 1)));
    i += 10 + largo;
  }
  return null;
}
