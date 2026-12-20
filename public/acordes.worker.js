// Galileo: escucha una guitarra o un piano y dice qué notas suenan en cada momento, aunque sean varias a
// la vez, dentro del propio aparato (el sonido no sale de él).
// Modelo: Basic Pitch, de Spotify (licencia Apache 2.0, public/acordes), con el mismo motor que el
// separador (ONNX Runtime, con el procesador).
//
// Entrada del modelo: trozos de unos 2 s en mono a 22,05 kHz, que se solapan un poco. Salida por trozo: 172
// momentos (uno cada 11,6 ms) por las 88 teclas del piano: cuánto suena cada una y si empieza ahí. De cada
// trozo solo valen los momentos del centro (los de los bordes los ve mejor el trozo de al lado).
//
// Mensajes que recibe:  { tipo: 'escuchar', sonido: Float32Array }  (mono, 44,1 kHz)
// Mensajes que envía:   { tipo: 'progreso', p }  (de 0 a 1)
//                       { tipo: 'hecho', suena: Float32Array, empieza: Float32Array, tiempos: Float32Array }
//                       { tipo: 'error', mensaje }

const ORT_URL = "/motor/1.27.0/ort.wasm.min.mjs";
const MODELO = "/acordes/nmp.onnx";
const HZ = 22050;
/** Lo que entra de cada vez (muestras), lo que avanza y cada cuánto hay un momento */
const TROZO = 43844;
const PASO = 256;
const BORDE = 15;
const SALTO = TROZO - 2 * BORDE * PASO;
const MOMENTOS = 172;
const BUENOS = MOMENTOS - 2 * BORDE;
const TECLAS = 88;

let sesion = null;
function preparar() {
  if (!sesion) {
    sesion = import(ORT_URL)
      .then(async (ort) => {
        ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
        const r = await fetch(MODELO);
        if (!r.ok) throw new Error("modelo");
        return { ort, s: await ort.InferenceSession.create(await r.arrayBuffer(), { executionProviders: ["wasm"] }) };
      })
      .catch((e) => {
        sesion = null;
        throw e;
      });
  }
  return sesion;
}

/** De 44,1 a 22,05 kHz: un filtro (quita lo que queda por encima de 11 kHz) y una muestra de cada dos */
function bajar(x) {
  const M = 24;
  const h = new Float32Array(M + 1);
  let suma = 0;
  for (let k = 0; k <= M; k++) {
    const corte = k === 0 ? 0.47 : Math.sin(Math.PI * 0.47 * k) / (Math.PI * k);
    h[k] = corte * (0.54 + 0.46 * Math.cos((Math.PI * k) / M));
    suma += k ? 2 * h[k] : h[k];
  }
  for (let k = 0; k <= M; k++) h[k] /= suma;
  const n = x.length >> 1;
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = 2 * i;
    let s = h[0] * x[c];
    for (let k = 1; k <= M; k++) s += h[k] * ((x[c - k] || 0) + (x[c + k] || 0));
    y[i] = s;
  }
  return y;
}

async function escuchar(sonido) {
  const { ort, s } = await preparar();
  postMessage({ tipo: "progreso", p: 0.02 });
  const x = bajar(sonido);
  // (todo a la misma fuerza: una pista floja se oye igual de bien)
  let tope = 0;
  for (let i = 0; i < x.length; i++) tope = Math.max(tope, Math.abs(x[i]));
  if (tope > 1e-4) for (let i = 0; i < x.length; i++) x[i] *= 0.9 / tope;
  const trozos = Math.max(1, Math.ceil(x.length / SALTO));
  const suena = new Float32Array(trozos * BUENOS * TECLAS);
  const empieza = new Float32Array(trozos * BUENOS * TECLAS);
  const tiempos = new Float32Array(trozos * BUENOS);
  const entrada = new Float32Array(TROZO);
  let ultimo = 0;
  for (let t = 0; t < trozos; t++) {
    const ini = t * SALTO - BORDE * PASO;
    for (let i = 0; i < TROZO; i++) entrada[i] = x[ini + i] || 0;
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", entrada, [1, TROZO, 1]) });
    const notas = r["StatefulPartitionedCall:1"].data;
    const ataques = r["StatefulPartitionedCall:2"].data;
    suena.set(notas.subarray(BORDE * TECLAS, (BORDE + BUENOS) * TECLAS), t * BUENOS * TECLAS);
    empieza.set(ataques.subarray(BORDE * TECLAS, (BORDE + BUENOS) * TECLAS), t * BUENOS * TECLAS);
    for (let k = 0; k < BUENOS; k++) tiempos[t * BUENOS + k] = (t * SALTO + k * PASO) / HZ;
    const ahora = performance.now();
    if (ahora - ultimo > 120) {
      ultimo = ahora;
      postMessage({ tipo: "progreso", p: 0.02 + (0.96 * (t + 1)) / trozos });
    }
  }
  postMessage({ tipo: "hecho", suena, empieza, tiempos }, [suena.buffer, empieza.buffer, tiempos.buffer]);
}

onmessage = (e) => {
  if (e.data?.tipo !== "escuchar") return;
  escuchar(e.data.sonido).catch((err) => postMessage({ tipo: "error", mensaje: String(err?.message || err) }));
};
