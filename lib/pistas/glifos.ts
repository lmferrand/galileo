// Los signos de la partitura (claves, cabezas, corchetes, silencios y alteraciones), dibujados por Galileo como
// con plumilla: cada trazo es una línea de puntos con su grosor (fino al empezar, gordo en la curva). Las
// medidas van en «espacios» del pentagrama y la y, hacia abajo, como en la pantalla. Así no hace falta
// ninguna tipografía de música (cada aparato trae la suya, o ninguna) y en el PDF sale igual.

type Punto = [x: number, y: number, grosor: number];

const r = (v: number) => Math.round(v * 1000) / 1000;

/** Una curva suave que pasa por todos los puntos (Catmull-Rom), con el grosor de cada uno, como una forma cerrada */
function trazo(puntos: Punto[], cortes = 10): string {
  const c: Punto[] = [];
  for (let i = 0; i + 1 < puntos.length; i++) {
    const [p0, p1, p2, p3] = [puntos[Math.max(0, i - 1)], puntos[i], puntos[i + 1], puntos[Math.min(puntos.length - 1, i + 2)]];
    for (let k = 0; k < cortes; k++) {
      const t = k / cortes;
      const f = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
      c.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]), p1[2] + (p2[2] - p1[2]) * t]);
    }
  }
  c.push(puntos[puntos.length - 1]);
  const izq: string[] = [];
  const der: string[] = [];
  c.forEach(([x, y, g], i) => {
    const a = c[Math.max(0, i - 1)];
    const b = c[Math.min(c.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * (g / 2);
    const ny = (dx / l) * (g / 2);
    izq.push(`${r(x + nx)} ${r(y + ny)}`);
    der.unshift(`${r(x - nx)} ${r(y - ny)}`);
  });
  return `M${izq.join("L")}L${der.join("L")}Z`;
}

/** Una elipse girada (grados); `hueco`: al revés, para quitarla de la de fuera */
function elipse(cx: number, cy: number, rx: number, ry: number, giro = 0, hueco = false): string {
  const a = (giro * Math.PI) / 180;
  const dx = rx * Math.cos(a);
  const dy = rx * Math.sin(a);
  return `M${r(cx + dx)} ${r(cy + dy)}A${rx} ${ry} ${giro} 1 ${hueco ? 1 : 0} ${r(cx - dx)} ${r(cy - dy)}A${rx} ${ry} ${giro} 1 ${hueco ? 1 : 0} ${r(cx + dx)} ${r(cy + dy)}Z`;
}
// (todas las formas giran hacia el mismo lado, como los trazos: así, donde se montan, no queda un hueco)
const poligono = (...p: [number, number][]) => {
  const area = p.reduce((s, [x, y], i) => s + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0);
  return `M${(area > 0 ? [...p].reverse() : p).map(([x, y]) => `${r(x)} ${r(y)}`).join("L")}Z`;
};

/** La clave de sol (la y 0 es la línea de Sol, la segunda por abajo) */
export const CLAVE_SOL =
  trazo([
    [1.28, 0.55, 0.06],
    [0.98, 0.3, 0.13],
    [0.95, -0.22, 0.2],
    [1.4, -0.66, 0.26],
    [2.02, -0.4, 0.38],
    [2.2, 0.2, 0.42],
    [1.85, 0.82, 0.3],
    [1.2, 1.02, 0.18],
    [0.48, 0.72, 0.3],
    [0.14, -0.05, 0.42],
    [0.35, -0.95, 0.44],
    [0.95, -1.75, 0.38],
    [1.55, -2.5, 0.36],
    [1.82, -3.3, 0.26],
    [1.62, -4.1, 0.16],
    [1.36, -4.32, 0.1],
    [1.08, -3.95, 0.2],
    [0.98, -3.2, 0.2],
    [1.1, -2.1, 0.15],
    [1.32, -0.6, 0.13],
    [1.55, 0.9, 0.13],
    [1.66, 1.75, 0.15],
    [1.5, 2.4, 0.17],
    [1.0, 2.62, 0.13],
    [0.66, 2.36, 0.1],
  ]) + elipse(0.82, 2.08, 0.34, 0.33);

/** La clave de fa (la y 0 es la línea de Fa, la segunda por arriba) */
export const CLAVE_FA =
  trazo([
    [0.2, 0.1, 0.08],
    [0.22, -0.5, 0.16],
    [0.75, -0.94, 0.16],
    [1.4, -0.82, 0.32],
    [1.82, -0.2, 0.46],
    [1.78, 0.6, 0.44],
    [1.3, 1.45, 0.3],
    [0.6, 2.1, 0.16],
    [0.02, 2.46, 0.04],
  ]) +
  elipse(0.48, 0.02, 0.38, 0.37) +
  elipse(2.45, -0.5, 0.2, 0.2) +
  elipse(2.45, 0.5, 0.2, 0.2);

/** Cabeza llena (negra, corchea…), hueca (blanca) y redonda, centradas en la nota */
export const CABEZA = elipse(0, 0, 0.66, 0.44, -22);
export const CABEZA_HUECA = `${elipse(0, 0, 0.66, 0.46, -22)}${elipse(0, 0, 0.56, 0.2, -34, true)}`;
export const CABEZA_REDONDA = `${elipse(0, 0, 0.86, 0.5)}${elipse(0, 0, 0.42, 0.29, 60, true)}`;

/** Una raya gruesa de (x1, y1) a (x2, y2) */
const raya = (x1: number, y1: number, x2: number, y2: number, grueso: number) => {
  const l = Math.hypot(x2 - x1, y2 - y1);
  const nx = (-(y2 - y1) / l) * (grueso / 2);
  const ny = ((x2 - x1) / l) * (grueso / 2);
  return poligono([x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]);
};
/** La cabeza de x de los platos y el charles (del ancho de una negra) */
export const CABEZA_CRUZ = `${raya(-0.55, -0.42, 0.55, 0.42, 0.17)}${raya(-0.55, 0.42, 0.55, -0.42, 0.17)}`;
/** La clave de percusión: dos barras gruesas, centradas en la línea de en medio (y 0) */
export const CLAVE_PERCUSION = `${poligono([0, -1], [0.38, -1], [0.38, 1], [0, 1])}${poligono([0.78, -1], [1.16, -1], [1.16, 1], [0.78, 1])}`;

/** El corchete de la corchea, desde la punta de la plica hacia abajo (plica arriba) */
export const CORCHETE = trazo(
  [
    [0, 0.12, 0.28],
    [0.22, 0.72, 0.36],
    [0.78, 1.35, 0.24],
    [0.98, 2.1, 0.16],
    [0.72, 3.0, 0.03],
  ],
  8,
);

/** Silencios, centrados en la x y en la línea de en medio (y 0) */
export const SILENCIOS: Record<number, string> = {
  16: poligono([-0.62, -1], [0.62, -1], [0.62, -0.48], [-0.62, -0.48]),
  8: poligono([-0.62, -0.5], [0.62, -0.5], [0.62, 0], [-0.62, 0]),
  4:
    trazo([
      [-0.32, -1.5, 0.08],
      [0.02, -1.08, 0.3],
      [0.2, -0.72, 0.36],
      [-0.12, -0.28, 0.46],
      [-0.08, 0.02, 0.3],
      [0.42, 0.66, 0.1],
    ]) +
    trazo([
      [0.42, 0.66, 0.06],
      [0.02, 0.46, 0.24],
      [-0.32, 0.72, 0.28],
      [-0.2, 1.1, 0.16],
      [0.06, 1.42, 0.04],
    ]),
  2:
    elipse(-0.26, -0.52, 0.24, 0.23) +
    trazo([
      [-0.3, -0.36, 0.1],
      [0.06, -0.3, 0.14],
      [0.34, -0.52, 0.08],
      [0.42, -0.72, 0.05],
    ]) +
    trazo([
      [0.42, -0.72, 0.13],
      [0.16, 0.14, 0.13],
      [-0.1, 1.02, 0.14],
    ]),
  1:
    elipse(-0.14, -0.52, 0.24, 0.23) +
    trazo([
      [-0.18, -0.36, 0.1],
      [0.18, -0.3, 0.14],
      [0.46, -0.52, 0.08],
      [0.54, -0.72, 0.05],
    ]) +
    elipse(-0.42, 0.48, 0.24, 0.23) +
    trazo([
      [-0.46, 0.64, 0.1],
      [-0.1, 0.7, 0.14],
      [0.14, 0.52, 0.08],
      [0.24, 0.3, 0.05],
    ]) +
    trazo([
      [0.54, -0.72, 0.13],
      [0.16, 0.6, 0.13],
      [-0.24, 2.02, 0.14],
    ]),
};

/** Alteraciones, centradas a la izquierda de la nota (doble bemol −2, bemol −1, becuadro 0, sostenido 1, doble 2) */
const BEMOL = (x: number) =>
  `${poligono([x - 0.4, -1.75], [x - 0.29, -1.75], [x - 0.29, 0.68], [x - 0.4, 0.75])}` +
  trazo(
    [
      [x - 0.34, -0.14, 0.1],
      [x, -0.42, 0.22],
      [x + 0.24, -0.18, 0.28],
      [x + 0.04, 0.3, 0.16],
      [x - 0.34, 0.7, 0.07],
    ],
    6,
  );
export const ALTERACIONES: Record<number, string> = {
  [-2]: BEMOL(-0.55) + BEMOL(0.08),
  [-1]: BEMOL(0),
  0:
    poligono([-0.34, -1.4], [-0.23, -1.4], [-0.23, 0.72], [-0.34, 0.76]) +
    poligono([0.23, -0.76], [0.34, -0.72], [0.34, 1.4], [0.23, 1.4]) +
    poligono([-0.34, -0.36], [0.34, -0.62], [0.34, -0.3], [-0.34, -0.04]) +
    poligono([-0.34, 0.34], [0.34, 0.08], [0.34, 0.4], [-0.34, 0.66]),
  1:
    poligono([-0.27, -1.28], [-0.16, -1.28], [-0.16, 1.42], [-0.27, 1.42]) +
    poligono([0.16, -1.42], [0.27, -1.42], [0.27, 1.28], [0.16, 1.28]) +
    poligono([-0.5, -0.32], [0.5, -0.64], [0.5, -0.3], [-0.5, 0.02]) +
    poligono([-0.5, 0.36], [0.5, 0.04], [0.5, 0.38], [-0.5, 0.7]),
  2: poligono([-0.4, -0.4], [-0.16, -0.4], [0, -0.12], [0.16, -0.4], [0.4, -0.4], [0.4, -0.16], [0.12, 0], [0.4, 0.16], [0.4, 0.4], [0.16, 0.4], [0, 0.12], [-0.16, 0.4], [-0.4, 0.4], [-0.4, 0.16], [-0.12, 0], [-0.4, -0.16]),
};
