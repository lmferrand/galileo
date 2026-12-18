// Dónde apunta el ratón (o el dedo) de cada uno, medido de forma que en otra pantalla caiga en el mismo
// sitio aunque sea de otro tamaño: en la Mesa, sobre la propia consola (la foto de la grabadora y la
// mesa, que se acerca y se aleja entera) y no sobre la pantalla; en la vista de pistas, en segundos de
// la canción y en su fila (aunque cada uno tenga su zoom y su desplazamiento).
//
// Va por los canales de datos de la llamada (lib/proyectos/llamada): se pinta en RatonesLlamada.

/** La pantalla en que se está: consola, foto del estudio (apaisada o de pie) o vista de pistas */
export type Pantalla = "consola" | "estudio-h" | "estudio-v" | "pistas";

/** Un punto que viaja: `x`, `y` en fracciones de la consola o la foto; en la vista, `x` en segundos */
export interface Punto {
  p: Pantalla;
  x: number;
  y: number;
  /** En la vista de pistas: la fila (data-fila: «p:3», «v:1») y cuál de las de esa clave (0, 1…) */
  f?: string;
  n?: number;
}

const visible = (el: Element | null | undefined): el is HTMLElement => !!el && el.getClientRects().length > 0;

function lienzoVista(): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(".vp-lienzo")) if (visible(el)) return el;
  return null;
}

function mesaVisible(): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(".estudio-mesa")) if (visible(el)) return el;
  return null;
}

/** La consola, si se ve entera (con un canal abierto en grande no: lo de debajo no es lo que miras) */
function piezaConsola(mesa: HTMLElement): HTMLElement | null {
  const pieza = mesa.querySelector<HTMLElement>(".consola-foto:not(.vista-canal) .cf-pieza");
  return visible(pieza) ? pieza : null;
}

/** En qué pantalla se está ahora (la vista de pistas va encima de la Mesa) */
export function pantallaAhora(): Pantalla | null {
  if (lienzoVista()) return "pistas";
  const mesa = mesaVisible();
  if (!mesa) return null;
  if (mesa.querySelector(".estudio-consola")) return piezaConsola(mesa) ? "consola" : null;
  return mesa.querySelector(".estudio-marco") ? (mesa.classList.contains("foto-vertical") ? "estudio-v" : "estudio-h") : null;
}

const redondo = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

/** El punto de la pantalla (x, y del puntero) en la medida que viaja; null si no cae en nada compartido */
export function medirPunto(x: number, y: number): Punto | null {
  const lienzo = lienzoVista();
  if (lienzo) {
    const caja = (lienzo.parentElement ?? lienzo).getBoundingClientRect();
    if (x < caja.left || x > caja.right || y < caja.top || y > caja.bottom) return null;
    const pxs = Number(lienzo.dataset.pxs);
    if (!(pxs > 0)) return null;
    const r = lienzo.getBoundingClientRect();
    const s = redondo((x - r.left) / pxs, 3);
    const filas = [...lienzo.querySelectorAll<HTMLElement>("[data-fila]")];
    const fila = filas.find((el) => {
      const b = el.getBoundingClientRect();
      return y >= b.top && y < b.bottom;
    });
    if (!fila) return { p: "pistas", x: s, y: Math.round(y - r.top) };
    const b = fila.getBoundingClientRect();
    const f = fila.dataset.fila ?? "";
    const n = filas.filter((el) => el.dataset.fila === f).indexOf(fila);
    return { p: "pistas", x: s, y: redondo((y - b.top) / Math.max(1, b.height), 3), f, n };
  }
  const mesa = mesaVisible();
  if (!mesa) return null;
  const pantalla = pantallaAhora();
  const ref = pantalla === "consola" ? piezaConsola(mesa) : pantalla === "estudio-h" || pantalla === "estudio-v" ? mesa.querySelector<HTMLElement>(".estudio-marco") : null;
  if (!pantalla || !ref) return null;
  const r = ref.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return null;
  return { p: pantalla, x: redondo((x - r.left) / r.width), y: redondo((y - r.top) / r.height) };
}

/**
 * Dónde cae aquí un punto que llega: en píxeles de esta pantalla, y por dónde se sale si queda fuera de
 * lo que se ve (para pintarlo en el borde con una flecha). null si aquí se está en otra pantalla.
 */
export function situarPunto(pt: Punto): { x: number; y: number; fuera: "" | "izq" | "der" | "arriba" | "abajo" } | null {
  if (pantallaAhora() !== pt.p) return null;
  let x: number;
  let y: number;
  let caja: DOMRect;
  if (pt.p === "pistas") {
    const lienzo = lienzoVista();
    const pxs = Number(lienzo?.dataset.pxs);
    if (!lienzo || !(pxs > 0)) return null;
    const r = lienzo.getBoundingClientRect();
    caja = (lienzo.parentElement ?? lienzo).getBoundingClientRect();
    x = r.left + pt.x * pxs;
    if (pt.f) {
      const filas = [...lienzo.querySelectorAll<HTMLElement>("[data-fila]")].filter((el) => el.dataset.fila === pt.f);
      const fila = filas[pt.n ?? 0] ?? filas[0];
      if (!fila) return null;
      const b = fila.getBoundingClientRect();
      y = b.top + pt.y * b.height;
    } else y = r.top + pt.y;
  } else {
    const mesa = mesaVisible();
    const ref = !mesa ? null : pt.p === "consola" ? piezaConsola(mesa) : mesa.querySelector<HTMLElement>(".estudio-marco");
    if (!ref) return null;
    const r = ref.getBoundingClientRect();
    x = r.left + pt.x * r.width;
    y = r.top + pt.y * r.height;
    caja = new DOMRect(0, 0, window.innerWidth, window.innerHeight);
  }
  const m = 8;
  const fuera = x < caja.left ? "izq" : x > caja.right ? "der" : y < caja.top ? "arriba" : y > caja.bottom ? "abajo" : "";
  return {
    x: Math.min(caja.right - m, Math.max(caja.left + m, x)),
    y: Math.min(caja.bottom - m, Math.max(caja.top + m, y)),
    fuera,
  };
}

/** Lo que viaja tiene esta forma (si no, se ignora) */
export function puntoValido(d: Record<string, unknown>): Punto | null {
  const p = d.p;
  if (p !== "consola" && p !== "estudio-h" && p !== "estudio-v" && p !== "pistas") return null;
  const x = Number(d.x);
  const y = Number(d.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e5 || Math.abs(y) > 1e5) return null;
  const f = typeof d.f === "string" && /^[pv]:\d{1,2}$/.test(d.f) ? d.f : undefined;
  const n = Number.isInteger(d.n) && (d.n as number) >= 0 && (d.n as number) < 100 ? (d.n as number) : undefined;
  return { p, x, y, ...(f ? { f, n } : {}) };
}
