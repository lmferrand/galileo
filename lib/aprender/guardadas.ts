// Las lecciones que cada uno añade, guardadas solo en su aparato, con su grabación y sus rasgueos. En la web
// no hay ninguna grabación: de una lección de Galileo (lib/aprender/leccion: CATALOGO) solo se bajan los
// acordes y los rasgueos, y si has añadido tu archivo, se usa el tuyo.

import type { Leccion } from "./leccion";
import type { LeccionLeida } from "./leer";

const BD = "galileo-lecciones";

export interface LeccionGuardada {
  id: string;
  leccion: Leccion;
  /** Cuántos tonos de la grabación hay guardados (0: ninguno) */
  grabaciones: number;
  bytes: number;
  creada: number;
  /** La carátula de la canción del Estudio (JPEG pequeño en un data URL) */
  caratula?: string;
  /** Ya está también la canción sin su guitarra */
  sinGuitarra?: boolean;
}

let abierta: Promise<IDBDatabase> | null = null;

function abrir(): Promise<IDBDatabase> {
  abierta ??= new Promise((ok, mal) => {
    const pet = indexedDB.open(BD, 1);
    pet.onupgradeneeded = () => {
      pet.result.createObjectStore("lecciones", { keyPath: "id" });
      pet.result.createObjectStore("sonidos");
    };
    pet.onsuccess = () => {
      // (si otra pestaña la quiere cambiar o el sistema la cierra, a la próxima se vuelve a abrir)
      pet.result.onclose = () => (abierta = null);
      pet.result.onversionchange = () => {
        pet.result.close();
        abierta = null;
      };
      ok(pet.result);
    };
    pet.onerror = () => {
      abierta = null;
      mal(pet.error ?? new Error("No se puede abrir el almacén del aparato."));
    };
  });
  return abierta;
}

const pedir = <T,>(p: IDBRequest<T>): Promise<T> =>
  new Promise((ok, mal) => {
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
const terminar = (tx: IDBTransaction): Promise<void> =>
  new Promise((ok, mal) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => mal(tx.error);
    tx.onabort = () => mal(tx.error ?? new Error("No se ha podido guardar: puede que el aparato esté lleno."));
  });
/** Todo lo de una lección en «sonidos» */
const suyos = (id: string) => IDBKeyRange.bound(`${id}|`, `${id}|\uffff`);

export async function guardadas(): Promise<LeccionGuardada[]> {
  const bd = await abrir();
  const l = (await pedir(bd.transaction("lecciones").objectStore("lecciones").getAll())) as LeccionGuardada[];
  return l.sort((a, b) => a.creada - b.creada);
}

export async function guardarLeccion({ leccion, grabaciones, rasgueos, caratula }: LeccionLeida): Promise<LeccionGuardada> {
  const bd = await abrir();
  const todos = [...grabaciones, ...Object.values(rasgueos)];
  const ficha: LeccionGuardada = { id: leccion.id, leccion, grabaciones: grabaciones.length, bytes: todos.reduce((n, b) => n + b.byteLength, 0), creada: Date.now(), ...(caratula ? { caratula } : {}) };
  const tx = bd.transaction(["lecciones", "sonidos"], "readwrite");
  const sonidos = tx.objectStore("sonidos");
  sonidos.delete(suyos(leccion.id));
  grabaciones.forEach((b, i) => sonidos.put(b, `${leccion.id}|g${i}`));
  for (const [acorde, b] of Object.entries(rasgueos)) sonidos.put(b, `${leccion.id}|r${acorde}`);
  tx.objectStore("lecciones").put(ficha);
  await terminar(tx);
  // (que el navegador no la borre si va justo de sitio; si dice que no, no pasa nada)
  void navigator.storage?.persist?.().catch(() => undefined);
  return ficha;
}

/** Los acordes corregidos: el sonido no se toca */
export async function corregirLeccion(leccion: Leccion): Promise<void> {
  const bd = await abrir();
  const tx = bd.transaction("lecciones", "readwrite");
  const almacen = tx.objectStore("lecciones");
  const pet = almacen.get(leccion.id);
  pet.onsuccess = () => {
    const antes = pet.result as LeccionGuardada | undefined;
    if (antes) almacen.put({ ...antes, leccion });
  };
  await terminar(tx);
}

/** La canción sin su guitarra, junto a lo demás de la lección (si se ha quitado mientras se hacía, nada) */
export async function guardarSinGuitarra(id: string, audio: ArrayBuffer): Promise<void> {
  const bd = await abrir();
  const tx = bd.transaction(["lecciones", "sonidos"], "readwrite");
  const almacen = tx.objectStore("lecciones");
  const pet = almacen.get(id);
  pet.onsuccess = () => {
    const antes = pet.result as LeccionGuardada | undefined;
    if (!antes) return;
    tx.objectStore("sonidos").put(audio, `${id}|sin`);
    almacen.put({ ...antes, sinGuitarra: true, bytes: antes.bytes + audio.byteLength });
  };
  await terminar(tx);
}

export async function quitarLeccion(id: string): Promise<void> {
  const bd = await abrir();
  const tx = bd.transaction(["lecciones", "sonidos"], "readwrite");
  tx.objectStore("sonidos").delete(suyos(id));
  tx.objectStore("lecciones").delete(id);
  await terminar(tx);
}

async function sonido(clave: string): Promise<ArrayBuffer | null> {
  const bd = await abrir();
  return ((await pedir(bd.transaction("sonidos").objectStore("sonidos").get(clave))) as ArrayBuffer | undefined) ?? null;
}
export const grabacionDe = (id: string, n: number) => sonido(`${id}|g${n}`);
export const sinGuitarraDe = (id: string) => sonido(`${id}|sin`);
export const rasgueoGuardado = (id: string, acorde: string) => sonido(`${id}|r${acorde}`);
