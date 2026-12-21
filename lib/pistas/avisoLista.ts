// Una canción ya separada mientras miras otra pestaña u otra app: la pestaña lo dice («✓ Lista: …»)
// y suena un «din» suave. Al volver, el título vuelve a ser el de siempre.

let tituloAntes: string | null = null;

function din() {
  try {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    const ctx = new C();
    const t = ctx.currentTime + 0.03;
    [880, 1318.5].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const a = t + i * 0.14;
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, a);
      g.gain.linearRampToValueAtTime(0.08, a + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, a + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(a);
      o.stop(a + 0.55);
    });
    setTimeout(() => void ctx.close().catch(() => undefined), 1200);
  } catch {
    // (sin sonido: queda el título de la pestaña)
  }
}

/** Avisar de que «nombre» ya está lista, solo si no estás mirando Galileo */
export function avisarSiNoMiras(nombre: string) {
  if (typeof document === "undefined" || document.visibilityState !== "hidden") return;
  if (tituloAntes === null) {
    tituloAntes = document.title;
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", alVolver);
      if (tituloAntes !== null) document.title = tituloAntes;
      tituloAntes = null;
    };
    document.addEventListener("visibilitychange", alVolver);
  }
  document.title = `✓ Lista: ${nombre}`;
  din();
}
