// Una lección de «Aprender» sacada de una canción del Estudio: se escuchan sus pistas (sin la voz ni la
// batería, que no dan el acorde), se reconocen los acordes en cada tiempo del compás y se monta la lección con
// las partes que tenga marcadas. La grabación es la canción entera, en un MP3 que se queda en el aparato.
// Nada de esto sale de él.

import { leerAjustesCancion, pulsoAnticuado, type ClickCancion } from "@/lib/pistas/ajustesCancion";
import { escucharAcordes } from "@/lib/pistas/acordes";
import { leerAudios } from "@/lib/pistas/almacen";
import { pulsoDeCancion } from "@/lib/pistas/cargar";
import { aMp3 } from "@/lib/pistas/exportar";
import { ondaDe } from "@/lib/pistas/onda";
import { VERSION_PULSO } from "@/lib/pistas/pulso";
import { FRECUENCIA, MOTOR_PROPIAS, PISTAS, pistaVacia, type Cancion, type Pista } from "@/lib/pistas/tipos";
import { crearWav, leerWav } from "@/lib/pistas/wav";
import { conBemoles, nombreAcorde, nombreTono } from "./acordes";
import { conAcordes, idDelEstudio } from "./corregir";
import { comprobar, type Leccion } from "./leccion";
import type { LeccionLeida } from "./leer";
import { reconocer, type Tiempo } from "./oirAcordes";

/** Por dónde va: qué está haciendo y cuánto lleva (0–1) */
export type AlMontar = (que: string, hecho: number) => void;

/** Puntos de la onda de la lección */
const PUNTOS = 600;
/** Lo que dura cada «tiempo» si la canción no tiene un pulso claro (s) */
const SIN_PULSO = 0.5;

/** Sale: se ha cancelado */
export class Cancelado extends Error {}

/** Suma una pista a la mezcla, a la mitad (o menos) para que no se sature */
function sumar(mezcla: Int16Array, datos: Int16Array, g: number) {
  const n = Math.min(mezcla.length, datos.length);
  for (let i = 0; i < n; i++) mezcla[i] = Math.max(-32768, Math.min(32767, mezcla[i] + datos[i] * g));
}
/** La deja a su volumen de siempre, o a lo que quepa. Devuelve si sonaba algo */
function levantar(mezcla: Int16Array, g: number): boolean {
  let pico = 0;
  for (let i = 0; i < mezcla.length; i++) pico = Math.max(pico, Math.abs(mezcla[i]));
  const sube = Math.min(1 / g, 32000 / Math.max(1, pico));
  if (Math.abs(sube - 1) > 0.01) for (let i = 0; i < mezcla.length; i++) mezcla[i] = mezcla[i] * sube;
  return pico * sube > 250;
}

/** ¿Se le puede quitar la guitarra? Tiene que tenerla aparte y que quede algo más (en las pistas propias, lo dice su nombre) */
export function tieneGuitarra(c: Cancion): boolean {
  const suenan = PISTAS.map((p) => p.id).filter((p) => !pistaVacia(c, p) && !c.quitadas?.includes(p));
  return suenan.includes("guitarra") && suenan.length > 1 && (c.motor !== MOTOR_PROPIAS || /guit|gtr/i.test(c.nombres?.guitarra ?? ""));
}

/** La misma grabación de la lección, sin la guitarra: al mismo volumen y cuadrada con ella */
export async function sinSuGuitarra(c: Cancion, avance: (hecho: number) => void): Promise<ArrayBuffer> {
  const ids = PISTAS.map((p) => p.id).filter((p) => !pistaVacia(c, p) && !c.quitadas?.includes(p));
  const propias = c.motor === MOTOR_PROPIAS;
  const todas = PISTAS.filter((p) => !pistaVacia(c, p.id)).length;
  const g = propias && todas > 2 ? 1 / todas : 0.5;
  const audios = await leerAudios(c.id, ids);
  const mezcla = new Int16Array(c.frames * 2);
  let hechas = 0;
  for (const p of ids) {
    if (p === "guitarra") continue;
    sumar(mezcla, await leerWav(audios[p], c.frames), g);
    avance((0.3 * ++hechas) / ids.length);
  }
  // (el volumen lo manda la canción entera: si no, al quitar la guitarra lo demás subiría)
  const suya = await leerWav(audios.guitarra, c.frames);
  let pico = 1;
  for (let i = 0; i < mezcla.length; i++) pico = Math.max(pico, Math.abs(mezcla[i] + (suya[i] ?? 0) * g));
  const sube = Math.min(1 / g, 32000 / pico);
  for (let i = 0; i < mezcla.length; i++) mezcla[i] = Math.max(-32768, Math.min(32767, mezcla[i] * sube));
  avance(0.3);
  const { retrasoMp3 } = await import("@/lib/proyectos/tomas");
  const retraso = await retrasoMp3().catch(() => 0);
  const b = await aMp3(mezcla.slice(retraso * 2), (x) => avance(0.3 + 0.7 * x)).catch(() => crearWav(mezcla, FRECUENCIA));
  return b.arrayBuffer();
}

/** Los golpes de toda la canción: el pulso sale de la batería, que a veces entra tarde o acaba antes */
function golpesEnteros(click: ClickCancion, dura: number): { golpes: number[]; uno: number } {
  const g = [...click.golpes];
  const tipico = (x: number[]) => Math.max(0.15, x.slice(1).map((v, i) => v - x[i]).sort((a, b) => a - b)[(x.length - 1) >> 1]);
  const entrada = tipico(g.slice(0, 9));
  const salida = tipico(g.slice(-9));
  let uno = click.uno;
  while (g[0] - entrada > 0) {
    g.unshift(g[0] - entrada);
    uno++;
  }
  while (g[g.length - 1] + salida < dura - 0.1) g.push(g[g.length - 1] + salida);
  return { golpes: g.map((x) => Math.round(x * 1000) / 1000), uno: uno % click.compas };
}

export async function leccionDeCancion(cancion: Cancion, avance: AlMontar, vivo: () => boolean): Promise<LeccionLeida> {
  const seguir = () => {
    if (!vivo()) throw new Cancelado();
  };
  const ids = PISTAS.map((p) => p.id).filter((p) => !pistaVacia(cancion, p));
  // Con tus pistas o una base tal cual no se sabe qué lleva cada una: se escuchan todas
  const propias = cancion.motor === MOTOR_PROPIAS;
  const dan = (p: Pista) => propias || (p !== "voz" && p !== "bateria");
  const suena = (p: Pista) => !cancion.quitadas?.includes(p);
  const g = propias && ids.length > 2 ? 1 / ids.length : 0.5;

  avance("Abriendo la canción…", 0.02);
  const audios = await leerAudios(cancion.id, ids);
  const mezcla = new Int16Array(cancion.frames * 2);
  const escucha = new Int16Array(cancion.frames * 2);
  // (de una en una: en un móvil, todas abiertas a la vez no caben)
  for (const [i, p] of ids.entries()) {
    seguir();
    const datos = await leerWav(audios[p], cancion.frames);
    if (suena(p)) sumar(mezcla, datos, g);
    if (dan(p)) sumar(escucha, datos, g);
    avance("Abriendo la canción…", 0.02 + (0.18 * (i + 1)) / ids.length);
  }
  seguir();
  levantar(mezcla, g);
  if (!levantar(escucha, g)) throw new Error("En esa canción no se oyen acordes: solo voz o batería.");
  const onda = Array.from(ondaDe([mezcla], cancion.frames, PUNTOS), (v) => Math.round(v * 100));

  // El pulso: el que tenga la canción (con tus retoques); si no, se busca
  avance("Buscando el compás…", 0.2);
  const ajustes = leerAjustesCancion(cancion.id, PISTAS.length);
  const suyo = ajustes.click && !pulsoAnticuado(ajustes.click, VERSION_PULSO) ? ajustes.click : null;
  const click = suyo ?? (await pulsoDeCancion(cancion).catch(() => null)) ?? ajustes.click;
  seguir();

  // Escuchar y guardar la grabación, a la vez (cada cosa en su hilo)
  let [oye, graba] = [0, 0];
  const contar = () => avance("Escuchando los acordes…", 0.24 + 0.52 * oye + 0.22 * graba);
  contar();
  const { retrasoMp3 } = await import("@/lib/proyectos/tomas");
  const retraso = await retrasoMp3().catch(() => 0);
  const [oida, grabacion] = await Promise.all([
    escucharAcordes(escucha, (p) => {
      oye = p;
      contar();
    }),
    // (el MP3 mete un poco de silencio delante: se le quita justo eso, para que los acordes caigan en su sitio)
    aMp3(mezcla.slice(retraso * 2), (p) => {
      graba = p;
      contar();
    })
      .catch(() => crearWav(mezcla, FRECUENCIA))
      .then((b) => b.arrayBuffer()),
  ]);
  seguir();
  avance("Montando la lección…", 0.98);

  const dura = cancion.frames / FRECUENCIA;
  const pulso = click && click.golpes.length > 8 ? golpesEnteros(click, dura) : null;
  const compas = pulso ? click!.compas : 4;
  const golpes = pulso?.golpes ?? Array.from({ length: Math.ceil(dura / SIN_PULSO) }, (_, i) => i * SIN_PULSO);
  const uno = pulso?.uno ?? 0;
  const tiempos: Tiempo[] = golpes.map((s, i) => ({ s, d: (golpes[i + 1] ?? dura) - s, puesto: (((i - uno) % compas) + compas) % compas }));
  const r = reconocer(oida, tiempos);
  const bemoles = conBemoles(r.mayor);
  const acordes: Leccion["acordes"] = [];
  r.porTiempo.forEach((a, i) => {
    if (!a) return;
    const c = nombreAcorde(a, bemoles);
    if (acordes[acordes.length - 1]?.c !== c) acordes.push({ t: tiempos[i].s, c });
  });
  if (!acordes.length) throw new Error("En esa canción no se oyen acordes.");

  const base: Leccion = {
    id: idDelEstudio(cancion.id),
    titulo: cancion.nombre,
    credito: cancion.credito ?? "De tu Estudio",
    tono: nombreTono(r.menor ? (r.mayor + 9) % 12 : r.mayor, r.menor, bemoles),
    bpm: click ? Math.round(click.bpm) : null,
    compas,
    fin: Math.round(dura * 100) / 100,
    formas: {},
    secciones: [],
    acordes,
    onda,
    tonos: [{ nombre: "Original", baja: 0 }],
    rasgueos: [],
    ...(pulso ? { pulsos: golpes.slice(uno) } : {}),
    estudio: cancion.id,
    bemoles,
    marcas: ajustes.marcas.map((m) => ({ t: m.segundo, nombre: m.nombre })),
  };
  return { leccion: comprobar(conAcordes(base, acordes)), grabaciones: [grabacion], rasgueos: {}, caratula: cancion.caratula };
}
