// Estirar un sonido de verdad (cambia lo que suena, no solo su dibujo), como la herramienta Estirar de un estudio:
//
// - Conservando el tono (WSOLA): el sonido se trocea en ventanas de 46 ms que se vuelven a solapar más juntas
//   (más corto) o más separadas (más largo). Cada ventana se busca, a ±12 ms de donde le toca, en el sitio
//   donde mejor sigue a la anterior, para que no haya golpes ni eco. Lo que dura cambia; la nota, no.
// - Cambiando la velocidad y el tono (como una cinta o un disco): se vuelve a muestrear con un filtro (sinc
//   con ventana de Blackman) que, al acelerar, quita lo agudo que sonaría metálico.
//
// Va a trozos, dejando respirar a la pantalla, y dice por dónde va.

/** Lo que se puede estirar o encoger como mucho (la mitad o el doble de largo): más allá se oyen ecos y golpes */
export const ESTIRAR_MIN = 0.5;
export const ESTIRAR_MAX = 2;

/** Lo que conviene darle de más al final (sonido de después de lo que se estira, si lo hay) para que acabe limpio */
export const MARGEN_ESTIRAR = 4096;

const N = 2048; // cada ventana (46 ms)
const H = N / 2; // lo que avanza la salida de ventana en ventana (solape del 50 %)
const DELTA = 512; // lo que se busca a cada lado (±12 ms)
const DEC = 4; // la búsqueda gruesa, con 1 de cada 4 muestras
const CORR = 512; // lo que se compara para ver dónde encaja mejor (12 ms)

const respirar = () => new Promise<void>((ok) => setTimeout(ok, 0));

/**
 * El sonido `datos` (Int16 estéreo intercalado) estirado a `salida` fotogramas, unos `factor` veces lo que dura
 * (`datos` puede traer sonido de más al final, que solo sirve para acabar limpio). `conservaTono`: con WSOLA;
 * si no, cambia la velocidad y el tono.
 */
export async function estirarSonido(datos: Int16Array, factor: number, conservaTono: boolean, salida: number, alProgreso?: (hecho: number) => void): Promise<Int16Array> {
  const f = Math.max(ESTIRAR_MIN * 0.999, Math.min(ESTIRAR_MAX * 1.001, factor));
  const n = datos.length >> 1;
  const m = Math.max(1, Math.round(salida));
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    L[i] = datos[2 * i] / 32768;
    R[i] = datos[2 * i + 1] / 32768;
  }
  const [oL, oR] = conservaTono ? await wsola(L, R, f, m, alProgreso) : await remuestrear(L, R, f, m, alProgreso);
  const r = new Int16Array(m * 2);
  for (let i = 0; i < m; i++) {
    r[2 * i] = Math.max(-32768, Math.min(32767, Math.round(oL[i] * 32768)));
    r[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(oR[i] * 32768)));
  }
  alProgreso?.(1);
  return r;
}

/** Conservando el tono: ventanas que se solapan más juntas o más separadas, cada una donde mejor encaja */
async function wsola(L: Float32Array, R: Float32Array, f: number, m: number, alProgreso?: (hecho: number) => void): Promise<[Float32Array, Float32Array]> {
  const n = L.length;
  const oL = new Float32Array(m + N);
  const oR = new Float32Array(m + N);
  // (la ventana de Hann: con solape del 50 % suman 1)
  const w = new Float32Array(N);
  for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  // La mezcla de los dos lados, en grueso (1 de cada DEC) y con lo que pesa acumulado, para buscar deprisa
  const nd = Math.floor(n / DEC);
  const xd = new Float32Array(nd);
  for (let j = 0; j < nd; j++) xd[j] = (L[j * DEC] + R[j * DEC]) * 0.5;
  const E = new Float64Array(nd + 1);
  for (let j = 0; j < nd; j++) E[j + 1] = E[j] + xd[j] * xd[j];
  const mezcla = (i: number) => (i >= 0 && i < n ? (L[i] + R[i]) * 0.5 : 0);
  const md = CORR / DEC;
  const ha = H / f;
  const ventanas = Math.ceil(m / H);
  let antes = 0;
  for (let k = 0; k < ventanas; k++) {
    let p = 0;
    if (k > 0) {
      const toca = Math.round(k * ha);
      const sigue = antes + H; // (lo que seguiría a la ventana anterior, sin saltos)
      p = Math.max(0, Math.min(n - 1, toca));
      if (sigue + CORR < n && toca - DELTA < n) {
        // Grueso: el sitio (de DEC en DEC) donde mejor sigue a lo anterior
        const t0 = Math.round(sigue / DEC);
        const c0 = Math.max(0, Math.ceil((toca - DELTA) / DEC));
        const c1 = Math.min(nd - md - 1, Math.floor((toca + DELTA) / DEC));
        let mejor = -Infinity;
        let cd = Math.round(toca / DEC);
        if (t0 + md <= nd) {
          for (let c = c0; c <= c1; c++) {
            let s = 0;
            for (let j = 0; j < md; j++) s += xd[t0 + j] * xd[c + j];
            const v = s / Math.sqrt(E[c + md] - E[c] + 1e-9);
            if (v > mejor) {
              mejor = v;
              cd = c;
            }
          }
        }
        // Fino: muestra a muestra alrededor
        let fino = -Infinity;
        p = Math.max(0, Math.min(n - 1, cd * DEC));
        for (let c = cd * DEC - DEC + 1; c <= cd * DEC + DEC - 1; c++) {
          if (c < 0 || c + CORR >= n) continue;
          let s = 0;
          let e = 1e-9;
          for (let j = 0; j < CORR; j++) {
            const x = mezcla(c + j);
            s += mezcla(sigue + j) * x;
            e += x * x;
          }
          const v = s / Math.sqrt(e);
          if (v > fino) {
            fino = v;
            p = c;
          }
        }
      }
    }
    // La ventana, en su sitio de la salida (la primera, sin entrar con fundido: el principio queda clavado)
    const o = k * H;
    for (let i = 0; i < N; i++) {
      const q = p + i;
      if (q >= n) break;
      const g = k === 0 && i < H ? 1 : w[i];
      oL[o + i] += L[q] * g;
      oR[o + i] += R[q] * g;
    }
    antes = p;
    if ((k & 255) === 255) {
      alProgreso?.(k / ventanas);
      await respirar();
    }
  }
  return [oL.subarray(0, m), oR.subarray(0, m)];
}

/** Cambiando velocidad y tono: otra vez muestreado, con un filtro sinc con ventana de Blackman (8 pasos por lado) */
async function remuestrear(L: Float32Array, R: Float32Array, f: number, m: number, alProgreso?: (hecho: number) => void): Promise<[Float32Array, Float32Array]> {
  const n = L.length;
  const Z = 8;
  const RES = 512;
  // (al acelerar, lo agudo se corta antes, para que no se doble y suene metálico)
  const fc = Math.min(1, f);
  const tabla = new Float32Array(Z * RES + 2);
  for (let j = 0; j < tabla.length; j++) {
    const u = j / RES;
    if (u >= Z) continue;
    const sinc = u === 0 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u);
    const x = u / Z;
    tabla[j] = sinc * (0.42 + 0.5 * Math.cos(Math.PI * x) + 0.08 * Math.cos(2 * Math.PI * x));
  }
  const ancho = Z / fc;
  const oL = new Float32Array(m);
  const oR = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const t = i / f;
    const j0 = Math.ceil(t - ancho);
    const j1 = Math.floor(t + ancho);
    let sw = 0;
    let sl = 0;
    let sr = 0;
    for (let j = j0; j <= j1; j++) {
      const u = Math.abs(t - j) * fc * RES;
      const k = u | 0;
      if (k >= Z * RES) continue;
      const g = tabla[k] + (tabla[k + 1] - tabla[k]) * (u - k);
      sw += g;
      if (j < 0 || j >= n) continue;
      sl += L[j] * g;
      sr += R[j] * g;
    }
    if (sw > 1e-9) {
      oL[i] = sl / sw;
      oR[i] = sr / sw;
    }
    if ((i & 65535) === 65535) {
      alProgreso?.(i / m);
      await respirar();
    }
  }
  return [oL, oR];
}
