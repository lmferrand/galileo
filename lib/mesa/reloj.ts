// Cuándo se oye de verdad un sonido: la canción y la Mesa suenan por dos motores distintos, cada uno con su
// reloj y su retraso. Pasándolos los dos al reloj del aparato (performance.now) se sabe qué punto de la
// canción se oía a la vez que cada nota del piano: así la toma queda como la oíste al tocarla.

/** El momento (segundos del reloj del aparato) en que se oye lo que ese motor hace sonar en `t` (segundos de su reloj) */
export function oidoEn(ctx: AudioContext, t: number): number {
  const ahora = performance.now() / 1000;
  const salida = (ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0;
  const aOjo = ahora + (t - ctx.currentTime) + ctx.baseLatency + salida;
  try {
    // Lo que está saliendo por el altavoz ahora mismo, y a qué hora (más fino que las latencias que dice)
    const s = ctx.getOutputTimestamp();
    if (!s.contextTime || !s.performanceTime) return aOjo;
    const fino = s.performanceTime / 1000 + (t - s.contextTime);
    return Math.abs(fino - aOjo) > 0.25 ? aOjo : fino;
  } catch {
    return aOjo;
  }
}
