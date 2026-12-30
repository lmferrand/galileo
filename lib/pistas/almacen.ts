// Biblioteca de canciones en el propio aparato (IndexedDB). Nada sale a internet.
// Dos almacenes: «canciones» (datos ligeros para la lista) y «audios» (un WAV
// por pista, con clave "<id>:<pista>"). Tus tomas añadidas a una canción (lib/pistas/tomas) van
// igual: su audio en «audios» con clave "<id>:toma:<fuente>" y su ficha en la de la canción. El audio de
// una toma no se reescribe nunca (lib/pistas/clips): un cambio de sonido se guarda con una fuente nueva, y
// lo que ya no usa ninguna toma se borra al volver a abrir la canción (limpiarAudiosSueltos), así deshacer
// siempre encuentra lo de antes.
// Si la toma es de piano, sus notas (lib/piano/notas) van al lado de su audio, con la clave
// "<id>:notas:<fuente>": son del archivo, como él, y se borran con él.

import { fuenteDeToma, MAX_TOMAS_GUARDADAS, PISTAS, type Cancion, type Pista, type TomaCancion } from "./tipos";
import { olvidarVersiones } from "@/lib/mesa/versiones";
import { olvidarCuerdas } from "./cuerdas";
import { olvidarPartituras } from "./partiturasGuardadas";
import { escribirNotas, leerNotas, type NotasPiano } from "../piano/notas";

const BD = "clavija-pistas";
const VERSION = 1;

let abierta: Promise<IDBDatabase> | null = null;

function abrir(): Promise<IDBDatabase> {
  if (!abierta) {
    abierta = new Promise((ok, mal) => {
      const pet = indexedDB.open(BD, VERSION);
      pet.onupgradeneeded = () => {
        const db = pet.result;
        if (!db.objectStoreNames.contains("canciones")) db.createObjectStore("canciones", { keyPath: "id" });
        if (!db.objectStoreNames.contains("audios")) db.createObjectStore("audios");
      };
      pet.onsuccess = () => ok(pet.result);
      pet.onerror = () => {
        abierta = null;
        mal(pet.error ?? new Error("No se puede abrir el almacén del aparato."));
      };
    });
  }
  return abierta;
}

function hecho(tx: IDBTransaction): Promise<void> {
  return new Promise((ok, mal) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => mal(tx.error);
    tx.onabort = () => mal(tx.error ?? new Error("No se ha podido guardar: puede que el aparato esté lleno."));
  });
}

export async function listarCanciones(): Promise<Cancion[]> {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const pet = db.transaction("canciones").objectStore("canciones").getAll();
    pet.onsuccess = () => ok((pet.result as Cancion[]).sort((a, b) => b.creada - a.creada));
    pet.onerror = () => mal(pet.error);
  });
}

export async function guardarCancion(cancion: Cancion, audios: Record<Pista, Blob>) {
  const db = await abrir();
  const tx = db.transaction(["canciones", "audios"], "readwrite");
  const audiosStore = tx.objectStore("audios");
  for (const [pista, blob] of Object.entries(audios)) audiosStore.put(blob, `${cancion.id}:${pista}`);
  tx.objectStore("canciones").put(cancion);
  await hecho(tx);
}

/** Guarda una pista suelta (al separar se van guardando de una en una). */
export async function guardarAudio(id: string, pista: Pista, blob: Blob) {
  const db = await abrir();
  const tx = db.transaction("audios", "readwrite");
  tx.objectStore("audios").put(blob, `${id}:${pista}`);
  await hecho(tx);
}

export async function leerAudios(id: string, pistas: Pista[]): Promise<Record<Pista, Blob>> {
  const db = await abrir();
  const tx = db.transaction("audios");
  const store = tx.objectStore("audios");
  const resultado = {} as Record<Pista, Blob>;
  await Promise.all(
    pistas.map(
      (p) =>
        new Promise<void>((ok, mal) => {
          const pet = store.get(`${id}:${p}`);
          pet.onsuccess = () => {
            if (!pet.result) mal(new Error("Faltan pistas de esta canción en el aparato."));
            else {
              resultado[p] = pet.result as Blob;
              ok();
            }
          };
          pet.onerror = () => mal(pet.error);
        }),
    ),
  );
  return resultado;
}

/** La ficha de una canción tal como está ahora en el aparato. */
export async function leerCancion(id: string): Promise<Cancion | null> {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const pet = db.transaction("canciones").objectStore("canciones").get(id);
    pet.onsuccess = () => ok((pet.result as Cancion | undefined) ?? null);
    pet.onerror = () => mal(pet.error);
  });
}

const claveToma = (id: string, toma: string) => `${id}:toma:${toma}`;
const claveNotas = (id: string, toma: string) => `${id}:notas:${toma}`;
const claveClip = (id: string, clave: string) => `${id}:clip:${clave}`;
const claveCaratula = (id: string) => `${id}:caratula`;

/**
 * La carátula de la canción (lib/pistas/caratula): la hecha y su ajuste en la ficha, la foto de la que sale
 * en «audios». Con `null`, se quita todo.
 */
export async function guardarCaratula(id: string, c: { caratula: string; ajuste: Cancion["ajusteCaratula"]; foto?: Blob } | null) {
  const db = await abrir();
  const tx = db.transaction(["canciones", "audios"], "readwrite");
  const store = tx.objectStore("canciones");
  const pet = store.get(id);
  pet.onsuccess = () => {
    const cancion = pet.result as Cancion | undefined;
    if (!cancion) return tx.abort();
    const { caratula: _c, ajusteCaratula: _a, ...resto } = cancion;
    void _c;
    void _a;
    store.put(c ? { ...resto, caratula: c.caratula, ajusteCaratula: c.ajuste, id } : { ...resto, id });
    if (!c) tx.objectStore("audios").delete(claveCaratula(id));
    else if (c.foto) tx.objectStore("audios").put(c.foto, claveCaratula(id));
  };
  await hecho(tx);
}

/** La foto de la que sale la carátula (null: no está en este aparato) */
export async function leerFotoCaratula(id: string): Promise<Blob | null> {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const pet = db.transaction("audios").objectStore("audios").get(claveCaratula(id));
    pet.onsuccess = () => ok((pet.result as Blob | undefined) ?? null);
    pet.onerror = () => mal(pet.error);
  });
}

/**
 * Un sonido unido de las pistas (al unir clips de pistas distintas): su audio y su sitio en la lista de la
 * canción (Cancion.fuentesClips), de una vez. Devuelve su número de fuente (PISTAS.length + su sitio).
 */
export async function guardarSonidoUnido(id: string, clave: string, audio: Blob): Promise<number> {
  const db = await abrir();
  const tx = db.transaction(["canciones", "audios"], "readwrite");
  const store = tx.objectStore("canciones");
  const pet = store.get(id);
  let fuente = -1;
  pet.onsuccess = () => {
    const cancion = pet.result as Cancion | undefined;
    if (!cancion) return tx.abort();
    const lista = [...(cancion.fuentesClips ?? []), clave];
    fuente = PISTAS.length + lista.length - 1;
    tx.objectStore("audios").put(audio, claveClip(id, clave));
    store.put({ ...cancion, fuentesClips: lista, id });
  };
  await hecho(tx);
  return fuente;
}

/** El audio de un sonido unido de las pistas */
export async function leerSonidoUnido(id: string, clave: string): Promise<Blob | null> {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const pet = db.transaction("audios").objectStore("audios").get(claveClip(id, clave));
    pet.onsuccess = () => ok((pet.result as Blob | undefined) ?? null);
    pet.onerror = () => mal(pet.error);
  });
}

/** Añade una toma a la canción: su audio y su ficha, de una vez. Con `tope`, falla si ya hay tantas. */
/**
 * Guarda una toma con la canción. `tope`: cuántas pueden sonar (las «aparte» no cuentan); `ajustar`:
 * cambia las que ya había en la misma escritura (al llegar «la buena» de un grupo, la anterior se aparta).
 * `notas`: las suyas, si es de piano.
 */
export async function guardarTomaCancion(id: string, toma: TomaCancion, audio: Blob, tope = Infinity, ajustar?: (antes: TomaCancion[]) => TomaCancion[], notas?: NotasPiano | null) {
  const db = await abrir();
  const tx = db.transaction(["canciones", "audios"], "readwrite");
  const store = tx.objectStore("canciones");
  const pet = store.get(id);
  let fallo: Error | null = null;
  pet.onsuccess = () => {
    const cancion = pet.result as Cancion | undefined;
    let antes = (cancion?.tomas ?? []).filter((t) => t.id !== toma.id);
    if (ajustar) antes = ajustar(antes);
    const suenan = antes.filter((t) => !t.aparte).length + (toma.aparte ? 0 : 1);
    if (!cancion) fallo = new Error("Esta canción ya no está en el aparato.");
    else if (suenan > tope) fallo = new Error(`Ya suenan ${tope} tomas en esta canción: borra o aparta alguna para añadir otra.`);
    else if (antes.length >= MAX_TOMAS_GUARDADAS) fallo = new Error(`Ya hay ${MAX_TOMAS_GUARDADAS} tomas guardadas en esta canción: borra alguna para grabar otra.`);
    if (fallo) return tx.abort();
    tx.objectStore("audios").put(audio, claveToma(id, fuenteDeToma(toma)));
    if (notas) tx.objectStore("audios").put(escribirNotas(notas), claveNotas(id, fuenteDeToma(toma)));
    store.put({ ...cancion, tomas: [...antes, toma], id });
  };
  try {
    await hecho(tx);
  } catch (e) {
    throw fallo ?? e;
  }
}

/** Guarda solo el audio de una toma o de un sonido unido (el que llega de un proyecto: su ficha va aparte) */
export async function guardarAudioSuelto(id: string, tipo: "toma" | "unido", clave: string, audio: Blob, notas?: NotasPiano | null) {
  const db = await abrir();
  const tx = db.transaction("audios", "readwrite");
  tx.objectStore("audios").put(audio, tipo === "toma" ? claveToma(id, clave) : claveClip(id, clave));
  if (notas && tipo === "toma") tx.objectStore("audios").put(escribirNotas(notas), claveNotas(id, clave));
  await hecho(tx);
}

/** Las notas de una toma de piano: las de su fuente (null: no es de piano) */
export async function leerNotasToma(id: string, fuente: string): Promise<NotasPiano | null> {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const pet = db.transaction("audios").objectStore("audios").get(claveNotas(id, fuente));
    pet.onsuccess = () => ok(typeof pet.result === "string" ? leerNotas(pet.result) : null);
    pet.onerror = () => mal(pet.error);
  });
}

/** Qué sonidos de las tomas de la canción son de piano (tienen sus notas), sin leerlas */
export async function fuentesConNotas(id: string): Promise<string[]> {
  const db = await abrir();
  const antes = claveNotas(id, "");
  return new Promise((ok, mal) => {
    const pet = db.transaction("audios").objectStore("audios").getAllKeys(IDBKeyRange.bound(antes, `${antes}\uffff`));
    pet.onsuccess = () => ok(pet.result.map((k) => String(k).slice(antes.length)));
    pet.onerror = () => mal(pet.error);
  });
}

/** ¿Está en el aparato el audio de esa toma o de ese sonido unido? (sin leerlo) */
export async function hayAudioSuelto(id: string, tipo: "toma" | "unido", clave: string): Promise<boolean> {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const pet = db
      .transaction("audios")
      .objectStore("audios")
      .count(tipo === "toma" ? claveToma(id, clave) : claveClip(id, clave));
    pet.onsuccess = () => ok(pet.result > 0);
    pet.onerror = () => mal(pet.error);
  });
}

/** El audio de una toma: el de su fuente (`fuenteDeToma`) */
export async function leerAudioToma(id: string, fuente: string): Promise<Blob | null> {
  const db = await abrir();
  return new Promise((ok, mal) => {
    const pet = db.transaction("audios").objectStore("audios").get(claveToma(id, fuente));
    pet.onsuccess = () => ok((pet.result as Blob | undefined) ?? null);
    pet.onerror = () => mal(pet.error);
  });
}

/**
 * Quita la ficha de una toma de la canción. Su audio se queda (puede usarlo una copia, o hacer falta para
 * deshacer) hasta que, al volver a abrir la canción, ninguna toma lo use (limpiarAudiosSueltos).
 */
export async function borrarTomaCancion(id: string, toma: string) {
  const db = await abrir();
  const tx = db.transaction("canciones", "readwrite");
  const store = tx.objectStore("canciones");
  const pet = store.get(id);
  pet.onsuccess = () => {
    const cancion = pet.result as Cancion | undefined;
    if (cancion?.tomas) store.put({ ...cancion, tomas: cancion.tomas.filter((t) => t.id !== toma), id });
  };
  await hecho(tx);
}

/** Borra el audio de una toma (uno que ya no usa ninguna ficha: el de un paso del afinador que se ha quedado atrás) */
export async function borrarAudioToma(id: string, fuente: string) {
  const db = await abrir();
  const tx = db.transaction("audios", "readwrite");
  tx.objectStore("audios").delete(claveToma(id, fuente));
  tx.objectStore("audios").delete(claveNotas(id, fuente));
  await hecho(tx);
}

/** Al abrir una canción: borra el audio de tomas que ya no usa ninguna ficha (borradas, o versiones de antes de un cambio) */
export async function limpiarAudiosSueltos(id: string): Promise<number> {
  const db = await abrir();
  const tx = db.transaction(["canciones", "audios"], "readwrite");
  let borrados = 0;
  const pet = tx.objectStore("canciones").get(id);
  pet.onsuccess = () => {
    const cancion = pet.result as Cancion | undefined;
    if (!cancion) return;
    // (también la voz sin afinar de las afinadas: «Como estaba» la necesita)
    const usados = new Set((cancion.tomas ?? []).flatMap((t) => [claveToma(id, fuenteDeToma(t)), ...(t.afinado ? [claveToma(id, t.afinado.fuente)] : [])]));
    const claves = tx.objectStore("audios").getAllKeys(IDBKeyRange.bound(`${id}:toma:`, `${id}:toma:\uffff`));
    claves.onsuccess = () => {
      for (const k of claves.result) {
        if (typeof k === "string" && !usados.has(k)) {
          tx.objectStore("audios").delete(k);
          tx.objectStore("audios").delete(claveNotas(id, k.slice(claveToma(id, "").length)));
          borrados++;
        }
      }
    };
    // Los sonidos unidos que ya no usa ningún clip: fuera (su sitio en la lista queda vacío, para que los
    // números de los demás no cambien)
    const lista = cancion.fuentesClips ?? [];
    if (lista.some(Boolean)) {
      // (también el sonido de antes de un clip estirado: con él se quita el estirado o se vuelve a estirar)
      const enUso = new Set(
        (cancion.clipsPistas ?? [])
          .flatMap((c) => [c.fuente, c.estiro?.fuente ?? -1])
          .map((f) => f - PISTAS.length)
          .filter((i) => i >= 0),
      );
      const nueva = lista.map((clave, i) => (clave && !enUso.has(i) ? null : clave));
      nueva.forEach((clave, i) => {
        if (!clave && lista[i]) {
          tx.objectStore("audios").delete(claveClip(id, lista[i]!));
          borrados++;
        }
      });
      if (nueva.some((c, i) => c !== lista[i])) tx.objectStore("canciones").put({ ...cancion, fuentesClips: nueva, id });
    }
  };
  await hecho(tx);
  return borrados;
}

export async function actualizarCancion(id: string, cambios: Partial<Cancion>) {
  const db = await abrir();
  const tx = db.transaction("canciones", "readwrite");
  const store = tx.objectStore("canciones");
  const pet = store.get(id);
  pet.onsuccess = () => {
    if (pet.result) store.put({ ...(pet.result as Cancion), ...cambios, id });
  };
  await hecho(tx);
}

export async function renombrarCancion(id: string, nombre: string) {
  await actualizarCancion(id, { nombre });
}

/** El grupo de la canción en el selector de pistas (null: el automático). */
export async function cambiarGrupo(id: string, grupo: string | null) {
  await actualizarCancion(id, { grupo: grupo ?? undefined });
}

export async function borrarCancion(id: string, pistas: Pista[]) {
  const db = await abrir();
  const tx = db.transaction(["canciones", "audios"], "readwrite");
  tx.objectStore("canciones").delete(id);
  for (const p of pistas) tx.objectStore("audios").delete(`${id}:${p}`);
  // Y sus tomas añadidas y la foto de su carátula
  tx.objectStore("audios").delete(IDBKeyRange.bound(`${id}:toma:`, `${id}:toma:\uffff`));
  tx.objectStore("audios").delete(IDBKeyRange.bound(`${id}:notas:`, `${id}:notas:\uffff`));
  tx.objectStore("audios").delete(claveCaratula(id));
  await hecho(tx);
  // (y sus versiones de la mezcla guardadas en este aparato)
  olvidarVersiones(id);
  // (y sus partituras corregidas)
  olvidarPartituras(id);
  olvidarCuerdas(id);
}

/** Pide al navegador que no borre la biblioteca cuando ande justo de espacio. */
export async function pedirPersistencia() {
  try {
    if (navigator.storage?.persisted && !(await navigator.storage.persisted())) await navigator.storage.persist?.();
  } catch {
    /* no pasa nada */
  }
}

export async function espacio(): Promise<{ usado: number; disponible: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    if (!e || e.quota === undefined || e.usage === undefined) return null;
    return { usado: e.usage, disponible: e.quota };
  } catch {
    return null;
  }
}
