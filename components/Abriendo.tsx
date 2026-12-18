"use client";

/** Lo que se ve el momento en que se baja una parte de Galileo que aún no estaba (la Mesa, la vista de pistas…) */
export default function Abriendo() {
  return (
    <div className="abriendo" role="status" aria-live="polite">
      <span className="abriendo-rueda" aria-hidden="true" />
      Abriendo…
    </div>
  );
}

/**
 * Baja en segundo plano, cuando el aparato está libre, partes que seguramente se abrirán luego
 * (así al tocarlas ya están). Devuelve cómo cancelarlo.
 */
export function bajarCuandoPuedas(...partes: (() => Promise<unknown>)[]) {
  if (typeof window === "undefined") return () => {};
  let hecho = false;
  const bajar = () => {
    if (hecho) return;
    hecho = true;
    for (const p of partes) void p().catch(() => {});
  };
  const conIdle = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  if (conIdle.requestIdleCallback) {
    const id = conIdle.requestIdleCallback(bajar, { timeout: 5000 });
    return () => {
      hecho = true;
      conIdle.cancelIdleCallback?.(id);
    };
  }
  const t = setTimeout(bajar, 2500);
  return () => {
    hecho = true;
    clearTimeout(t);
  };
}
