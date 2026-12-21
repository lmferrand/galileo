// Dónde dejaste cada canción (en este aparato), para seguir ahí al volver a abrirla. Una sola
// lista con las últimas 60; cerca del principio o del final no se guarda nada (empieza desde 0).

const CLAVE = "galileo-posicion";
const MAX = 60;

type Mapa = Record<string, { s: number; t: number }>;

function leer(): Mapa {
  try {
    const m = JSON.parse(localStorage.getItem(CLAVE) ?? "{}");
    return m && typeof m === "object" && !Array.isArray(m) ? (m as Mapa) : {};
  } catch {
    return {};
  }
}

/** Dónde se quedó, o null si no hay nada guardado */
export function leerPosicion(id: string): number | null {
  const v = leer()[id];
  return v && typeof v.s === "number" && Number.isFinite(v.s) ? v.s : null;
}

/** Guardar dónde va; en los primeros 5 s o en los 10 últimos, se olvida */
export function guardarPosicion(id: string, segundo: number, duracion: number) {
  try {
    const m = leer();
    if (!Number.isFinite(segundo) || segundo <= 5 || segundo >= duracion - 10) delete m[id];
    else m[id] = { s: Math.round(segundo * 10) / 10, t: Date.now() };
    const ids = Object.keys(m)
      .sort((a, b) => (m[b]?.t ?? 0) - (m[a]?.t ?? 0))
      .slice(0, MAX);
    const fuera: Mapa = {};
    for (const k of ids) fuera[k] = m[k];
    localStorage.setItem(CLAVE, JSON.stringify(fuera));
  } catch {
    // (sin sitio o en privado: la próxima vez empieza desde el principio)
  }
}
