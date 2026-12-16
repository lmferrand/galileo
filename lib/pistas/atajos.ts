// Los atajos de teclado de la vista de pistas: una lista única de órdenes (con su nombre, su grupo y sus
// teclas) que usan el teclado, el menú del botón derecho y la ayuda. Cada uno puede cambiar las teclas de
// cada orden; se guardan en este aparato. Pensado para Windows y teclado español: Ctrl, Alt y Mayús; con
// AltGr (Ctrl + Alt a la vez) no se hace nada, para poder escribir @, #, €…

/** Una orden de la vista: lo que hace y sus teclas de fábrica (puede no tener) */
export interface Orden {
  id: IdOrden;
  nombre: string;
  grupo: "Herramientas" | "Tocar" | "Editar" | "Ver";
  teclas: string[];
  /** No se puede cambiar (Esc) */
  fija?: boolean;
}

export type IdOrden =
  | "herrMover"
  | "herrCortar"
  | "herrRango"
  | "herrFundido"
  | "herrBucle"
  | "herrEstirar"
  | "herrMenu"
  | "tocar"
  | "principio"
  | "tocarMarcado"
  | "ciclo"
  | "partir"
  | "partirRango"
  | "duplicar"
  | "unir"
  | "borrar"
  | "quitarCerrando"
  | "cortarCopia"
  | "copiar"
  | "pegar"
  | "elegirTodo"
  | "deshacer"
  | "rehacer"
  | "renombrar"
  | "empujarIzq"
  | "empujarDer"
  | "finoIzq"
  | "finoDer"
  | "guardar"
  | "iman"
  | "encuadrar"
  | "automatizacion"
  | "editorNotas"
  | "exportar"
  | "ayuda"
  | "cancelar";

export const ORDENES: Orden[] = [
  { id: "herrMover", grupo: "Herramientas", nombre: "Mano (mover, elegir, recortar)", teclas: ["1"] },
  { id: "herrCortar", grupo: "Herramientas", nombre: "Tijeras", teclas: ["2"] },
  { id: "herrRango", grupo: "Herramientas", nombre: "Rango", teclas: ["3"] },
  { id: "herrFundido", grupo: "Herramientas", nombre: "Fundido", teclas: ["4"] },
  { id: "herrBucle", grupo: "Herramientas", nombre: "Bucle", teclas: ["5"] },
  { id: "herrEstirar", grupo: "Herramientas", nombre: "Estirar", teclas: ["6"] },
  { id: "herrMenu", grupo: "Herramientas", nombre: "Menú de herramientas (y luego su letra)", teclas: ["T"] },
  { id: "tocar", grupo: "Tocar", nombre: "Tocar / parar", teclas: ["Espacio"] },
  { id: "principio", grupo: "Tocar", nombre: "Ir al principio", teclas: ["Inicio", "Intro"] },
  { id: "tocarMarcado", grupo: "Tocar", nombre: "Tocar solo lo marcado", teclas: ["Mayús+Espacio"] },
  { id: "ciclo", grupo: "Tocar", nombre: "Ciclo (repetir el trozo de la regla)", teclas: ["C"] },
  { id: "partir", grupo: "Editar", nombre: "Cortar lo elegido en la línea", teclas: ["S"] },
  { id: "partirRango", grupo: "Editar", nombre: "Cortar en los bordes del rango", teclas: ["Mayús+S"] },
  { id: "duplicar", grupo: "Editar", nombre: "Duplicar detrás", teclas: ["D"] },
  { id: "unir", grupo: "Editar", nombre: "Unir lo elegido", teclas: ["J"] },
  { id: "borrar", grupo: "Editar", nombre: "Borrar (queda el hueco)", teclas: ["Supr", "Retroceso"] },
  { id: "quitarCerrando", grupo: "Editar", nombre: "Quitar el rango y cerrar el hueco", teclas: ["Mayús+Supr", "Mayús+Retroceso"] },
  { id: "cortarCopia", grupo: "Editar", nombre: "Cortar (para pegarlo en otro sitio)", teclas: ["Ctrl+X"] },
  { id: "copiar", grupo: "Editar", nombre: "Copiar", teclas: ["Ctrl+C"] },
  { id: "pegar", grupo: "Editar", nombre: "Pegar en la línea", teclas: ["Ctrl+V"] },
  { id: "elegirTodo", grupo: "Editar", nombre: "Elegirlo todo", teclas: ["Ctrl+A"] },
  { id: "deshacer", grupo: "Editar", nombre: "Deshacer", teclas: ["Ctrl+Z"] },
  { id: "rehacer", grupo: "Editar", nombre: "Rehacer", teclas: ["Ctrl+Mayús+Z", "Ctrl+Y"] },
  { id: "renombrar", grupo: "Editar", nombre: "Cambiar el nombre", teclas: ["F2"] },
  { id: "empujarIzq", grupo: "Editar", nombre: "Mover lo elegido 10 ms a la izquierda", teclas: ["←"] },
  { id: "empujarDer", grupo: "Editar", nombre: "Mover lo elegido 10 ms a la derecha", teclas: ["→"] },
  { id: "finoIzq", grupo: "Editar", nombre: "Mover lo elegido 1 ms a la izquierda", teclas: ["Mayús+←"] },
  { id: "finoDer", grupo: "Editar", nombre: "Mover lo elegido 1 ms a la derecha", teclas: ["Mayús+→"] },
  { id: "guardar", grupo: "Editar", nombre: "Guardar (se guarda solo)", teclas: ["Ctrl+S"] },
  { id: "iman", grupo: "Ver", nombre: "Imán sí / no", teclas: ["G"] },
  { id: "encuadrar", grupo: "Ver", nombre: "Encuadrar lo elegido (otra vez: como estaba)", teclas: ["Z"] },
  { id: "automatizacion", grupo: "Ver", nombre: "Línea de volumen (automatización)", teclas: ["A"] },
  { id: "editorNotas", grupo: "Ver", nombre: "Editor de notas de la toma", teclas: ["E"] },
  { id: "exportar", grupo: "Ver", nombre: "Exportar", teclas: ["Mayús+E"] },
  { id: "ayuda", grupo: "Ver", nombre: "Ayuda de ratón y teclado", teclas: ["H"] },
  { id: "cancelar", grupo: "Ver", nombre: "Cancelar / dejar de elegir", teclas: ["Esc"], fija: true },
];

/** Las letras del menú de herramientas (T y luego una de estas) */
export const MENU_HERRAMIENTAS: { letra: string; id: IdOrden | "herrMejor"; nombre: string }[] = [
  { letra: "T", id: "herrMover", nombre: "Mano" },
  { letra: "I", id: "herrCortar", nombre: "Tijeras" },
  { letra: "R", id: "herrRango", nombre: "Rango" },
  { letra: "A", id: "herrFundido", nombre: "Fundido" },
  { letra: "B", id: "herrBucle", nombre: "Bucle" },
  { letra: "E", id: "herrEstirar", nombre: "Estirar" },
  { letra: "L", id: "herrMejor", nombre: "Lo mejor" },
];

export type MapaAtajos = Record<IdOrden, string[]>;

/**
 * Teclas que el navegador o Windows no dejan usar (cierran o abren pestañas o ventanas, van a la barra de
 * direcciones o mueven el foco por la página): no se pueden poner a una orden.
 */
export const RESERVADAS = new Set([
  "Ctrl+W",
  "Ctrl+T",
  "Ctrl+N",
  "Ctrl+Mayús+N",
  "Ctrl+Mayús+T",
  "Ctrl+Mayús+W",
  "Ctrl+Tab",
  "Ctrl+Mayús+Tab",
  "Ctrl+L",
  "Ctrl+Q",
  "Alt+F4",
  "Alt+D",
  "Alt+E",
  "Alt+F",
  "Alt+Inicio",
  "Alt+←",
  "Alt+→",
  "Tab",
  "Mayús+Tab",
  "F5",
  "Ctrl+R",
  "F11",
  "F12",
  "Esc",
]);

const CLAVE = "galileo:vista:atajos";
const NOMBRES: Record<string, string> = {
  Space: "Espacio",
  Delete: "Supr",
  Backspace: "Retroceso",
  Home: "Inicio",
  End: "Fin",
  Enter: "Intro",
  Escape: "Esc",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Tab: "Tab",
  PageUp: "RePág",
  PageDown: "AvPág",
  Insert: "Insert",
};

/**
 * Las teclas pulsadas como texto («Ctrl+Mayús+Z», «Espacio», «F2», «A»…), o null si no valen para un
 * atajo (solo un modificador, AltGr, una tecla muerta, o una letra con Alt o Mayús sola, que escribe).
 */
export function teclasDe(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): string | null {
  const ctrl = e.ctrlKey || e.metaKey;
  // (AltGr llega como Ctrl + Alt: es para escribir)
  if (ctrl && e.altKey) return null;
  if (["Control", "Shift", "Alt", "Meta", "AltGraph", "Dead", "Unidentified", "CapsLock", "OS"].includes(e.key)) return null;
  let base: string | null = null;
  if (/^Digit\d$/.test(e.code)) base = e.code.slice(5);
  else if (/^Numpad\d$/.test(e.code)) base = e.code.slice(6);
  else if (/^F\d{1,2}$/.test(e.key)) base = e.key;
  else if (NOMBRES[e.code]) base = NOMBRES[e.code];
  else if (NOMBRES[e.key]) base = NOMBRES[e.key];
  else if (e.key.length === 1) base = e.key === " " ? "Espacio" : e.key.toUpperCase();
  if (!base) return null;
  return `${ctrl ? "Ctrl+" : ""}${e.altKey ? "Alt+" : ""}${e.shiftKey ? "Mayús+" : ""}${base}`;
}

export function atajosDeFabrica(): MapaAtajos {
  return Object.fromEntries(ORDENES.map((o) => [o.id, [...o.teclas]])) as MapaAtajos;
}

/** Los de este aparato (los de fábrica para lo que no se haya cambiado) */
export function leerAtajos(): MapaAtajos {
  const m = atajosDeFabrica();
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) || "null") as Partial<Record<string, unknown>> | null;
    if (g && typeof g === "object")
      for (const o of ORDENES) {
        const v = g[o.id];
        if (!o.fija && Array.isArray(v)) m[o.id] = v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length < 40).slice(0, 4);
      }
  } catch {
    /* (sin guardar: los de fábrica) */
  }
  return m;
}

export function guardarAtajos(m: MapaAtajos) {
  try {
    const fabrica = atajosDeFabrica();
    // (solo lo cambiado: si mañana cambian los de fábrica, lo demás sigue al día)
    const cambiados = Object.fromEntries(ORDENES.filter((o) => !o.fija && m[o.id].join("|") !== fabrica[o.id].join("|")).map((o) => [o.id, m[o.id]]));
    if (Object.keys(cambiados).length) localStorage.setItem(CLAVE, JSON.stringify(cambiados));
    else localStorage.removeItem(CLAVE);
  } catch {
    /* (sin sitio: siguen hasta cerrar) */
  }
}

/** Las teclas que usan dos órdenes o más: teclas → órdenes */
export function choques(m: MapaAtajos): Map<string, IdOrden[]> {
  const usos = new Map<string, IdOrden[]>();
  for (const o of ORDENES) for (const t of m[o.id]) usos.set(t, [...(usos.get(t) ?? []), o.id]);
  return new Map([...usos].filter(([, ids]) => ids.length > 1));
}

/** La orden de esas teclas (la primera de la lista, si chocan) */
export function ordenDe(m: MapaAtajos, teclas: string): IdOrden | null {
  for (const o of ORDENES) if (m[o.id].includes(teclas)) return o.id;
  return null;
}

/** Las teclas de una orden para enseñarlas («Ctrl+Mayús+Z o Ctrl+Y»), o "" si no tiene */
export function textoTeclas(m: MapaAtajos, id: IdOrden): string {
  return (m[id] ?? []).join(" o ");
}
