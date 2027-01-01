// Lee un archivo de lección (un HTML como «How_Deep_Is_Your_Love.html»): dentro lleva los acordes, los
// rasgueos y la grabación en sus tonos. Solo se leen sus datos: nada de lo que trae se ejecuta ni se pinta.

import { comprobar, ficha, type Leccion } from "./leccion";

export interface LeccionLeida {
  leccion: Leccion;
  /** La grabación en cada tono: [original, medio tono abajo, un tono abajo…] */
  grabaciones: ArrayBuffer[];
  rasgueos: Record<string, ArrayBuffer>;
  caratula?: string;
}

const TOPE = 120 * 1024 * 1024;
const texto = (n: Element | null | undefined) => (n?.textContent ?? "").replace(/\s+/g, " ").trim();

async function bytes(base64: unknown): Promise<ArrayBuffer | null> {
  if (typeof base64 !== "string" || base64.length < 200) return null;
  const s = base64.slice(base64.indexOf(",") + 1);
  const crudo = atob(s);
  const r = new Uint8Array(crudo.length);
  for (let i = 0; i < crudo.length; i++) r[i] = crudo.charCodeAt(i);
  // (que la pantalla respire entre uno y otro)
  await new Promise((ok) => setTimeout(ok, 0));
  return r.buffer;
}

export async function leerLeccion(archivo: File): Promise<LeccionLeida> {
  if (archivo.size > TOPE) throw new Error("Ese archivo es demasiado grande para una lección.");
  const html = await archivo.text();
  // (un documento suelto: sus guiones no corren)
  const d = new DOMParser().parseFromString(html, "text/html");
  const dato = (id: string): Record<string, unknown> | null => {
    try {
      return JSON.parse(d.getElementById(id)?.textContent ?? "null") as Record<string, unknown> | null;
    } catch {
      return null;
    }
  };
  const p = dato("pack");
  const titulo = texto(d.querySelector("h1"));
  if (!p || !titulo) throw new Error("Ese archivo no es una lección de canción: elige el HTML de la lección.");

  const credito = d.querySelector(".credit");
  const detalle = texto(credito);
  const detalles = credito?.querySelector(".detail");
  detalles?.remove();
  const secciones = (Array.isArray(p.sections) ? p.sections : []) as { name?: string; time?: number; rows?: number[][][] }[];
  const tonos = [...d.querySelectorAll<HTMLOptionElement>("#keySelect option")].map((o) => ({ nombre: texto(o), baja: Number(o.value) }));
  const strums = (p.strums ?? {}) as Record<string, unknown>;
  const leccion = comprobar({
    id: ficha(titulo),
    titulo,
    credito: texto(credito),
    tono: /(?:Audio en )?((?:Do|Re|Mi|Fa|Sol|La|Si)(?: (?:bemol|sostenido)|[♭♯#b])? (?:mayor|menor))/.exec(detalle)?.[1] ?? "",
    bpm: Number(/(\d+)\s*bpm/.exec(detalle)?.[1]) || null,
    compas: Number(/(\d)\/\d/.exec(detalle)?.[1]) || 4,
    fin: Number(d.getElementById("seek")?.getAttribute("max")),
    formas: p.shapes,
    secciones: secciones.map((s) => ({ nombre: s.name, t: s.time, compases: (s.rows ?? []).flat() })),
    acordes: ((Array.isArray(p.events) ? p.events : []) as { t: number; c: string }[]).map((e) => ({ t: e.t, c: e.c })),
    onda: p.wave,
    tonos: tonos.length ? tonos : [{ nombre: "Original", baja: 0 }],
    rasgueos: Object.keys(strums).sort(),
    ...(p.pulse ? { pulsos: p.pulse } : {}),
  });

  const rasgueos: Record<string, ArrayBuffer> = {};
  for (const [acorde, b] of Object.entries(strums)) {
    const r = await bytes(b);
    if (r) rasgueos[acorde] = r;
  }
  const grabaciones: ArrayBuffer[] = [];
  for (const b of [p.audio, dato("keyOne")?.audio, dato("keyTwo")?.audio]) {
    const r = await bytes(b);
    if (!r) break;
    grabaciones.push(r);
  }
  return { leccion, grabaciones, rasgueos };
}
