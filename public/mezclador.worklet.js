// Clavija: toca las 6 pistas en tiempo real dentro del hilo de audio.
// Cada pista llega como Int16Array estéreo intercalado (L, R, L, R…) a 44,1 kHz y
// sale por su propia salida (una por pista, ya con su volumen): así cada una pasa
// por su canal de la Mesa (efectos) antes de juntarse (lib/pistas/reproductor).
//
// La salida se construye a trozos con WSOLA (solapar y sumar buscando el punto
// en que la onda encaja): así se puede tocar más lento sin que cambie el tono. El
// encaje se busca con la mezcla de todas y vale para todas: nunca se desfasan.
// A velocidad normal los trozos van seguidos y la reconstrucción es exacta. Los
// saltos (repetir un trozo, mover la barra) se funden solos en el solape.
// El tono: cada trozo se lee r veces más deprisa (r = 2^(semitonos/12)), así sube o
// baja el tono, y los trozos se siguen colocando al ritmo de la velocidad: el tempo
// no cambia.
// Tus tomas añadidas a la canción (lib/pistas/tomas): salen juntas por una salida más, después de
// las pistas. Cada una empieza en su fotograma de la canción y se lee con el mismo encaje que las
// pistas: va clavada con ellas al pausar, saltar, repetir un trozo o tocar más lento.
// El click (para el directo): sale por una salida más, la última. Suena en cada golpe de la lista
// que se sacó de la batería (lib/pistas/pulso), mirando el segundo de la canción que suena en cada
// muestra: así va clavado con cualquier velocidad y sigue al batería si acelera o frena.

const N = 2048; // tamaño de cada trozo (~46 ms)
const HS = N / 2; // salto de salida (solape del 50 %)
const DELTA = 512; // margen de búsqueda del mejor encaje
const DEC = 4; // la búsqueda gruesa se hace con 1 de cada 4 muestras
const FIFO = 8192;
const BORDE = 220; // el fundido de cada borde cortado de un clip (5 ms a 44,1 kHz, como lib/pistas/clips: BORDE_CLIP)

// ---- Fundidos y lo que suena donde dos trozos de una fila se pisan (lo mismo que lib/pistas/fundidos) ----
// Suena el de encima (el que empieza después; a la par, el que va detrás): mientras entra con su fundido, el
// de debajo se va con el contrario; sin fundido, en 5 ms (BORDE). Con «juntos», se suman.
const VACIO = [];
function curvaF(c, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return c === "potencia" ? Math.sin((x * Math.PI) / 2) : x;
}
/** Los fundidos de un trozo, ya limitados (lo que dura cada uno, en fotogramas, y su curva) */
function conFundidos(c, largo) {
  const fe = Math.max(0, Math.min(largo, Math.round(+c.fe || 0)));
  const fs = Math.max(0, Math.min(largo - fe, Math.round(+c.fs || 0)));
  return { fe, fs, ce: c.ce === "potencia" ? "potencia" : "lineal", cs: c.cs === "potencia" ? "potencia" : "lineal" };
}
function propiaF(c, p) {
  let e = 1;
  if (c.fe > 0) {
    const x = (p - c.inicio) / c.fe;
    if (x < 1) e *= curvaF(c.ce, x);
  }
  if (c.fs > 0) {
    const x = (c.inicio + c.largo - p) / c.fs;
    if (x < 1) e *= curvaF(c.cs, x);
  }
  return e;
}
/** Lo que `o` (encima) deja sonar de `c` en el fotograma p de la canción */
function dejaF(c, o, p) {
  const fin = o.inicio + o.largo;
  if (p < o.inicio || p >= fin) return 1;
  const fe = Math.max(o.fe, BORDE);
  const fs = Math.max(o.fs, BORDE);
  let r = 0;
  const xe = (p - o.inicio) / fe;
  if (xe < 1) r = c.fs > 0 && c.inicio + c.largo <= o.inicio + fe + 1 ? 1 : curvaF(o.ce, 1 - xe);
  const xs = (fin - p) / fs;
  if (xs < 1) r = Math.max(r, curvaF(o.cs, 1 - xs));
  return r;
}
/** ¿Tapa `o` entero lo que suena entre los fotogramas a y b? */
function tapaF(o, a, b) {
  return a >= o.inicio + Math.max(o.fe, BORDE) && b < o.inicio + o.largo - Math.max(o.fs, BORDE);
}
/** A cada trozo de la lista, los que van encima de él (`encima`) */
function ponerEncima(lista, juntos) {
  for (let i = 0; i < lista.length; i++) {
    const c = lista[i];
    const e = [];
    if (!juntos)
      for (let j = 0; j < lista.length; j++) {
        if (j === i) continue;
        const o = lista[j];
        if (!(o.inicio > c.inicio || (o.inicio === c.inicio && j > i))) continue;
        if (o.inicio < c.inicio + c.largo && o.inicio + o.largo > c.inicio) e.push(o);
      }
    c.encima = e;
  }
}
// ---- Bucle (lo mismo que lib/pistas/fundidos: leerEnBucle) ----
// Un clip con bucle repite lo que se repite (`semilla` fotogramas desde `lectura`) hasta su largo, empezando
// `desfase` dentro. En cada unión de una vuelta con la siguiente, sus últimos 5 ms se cruzan con el sonido de
// justo antes de lo que se repite (que sigue sin costura en la vuelta nueva); sin sonido antes, se apaga en
// 5 ms y la siguiente entra en otros 5 ms.
const UNION = BORDE;
const LB = { a: 0, wa: 1, b: -1, wb: 0 };
/** Rellena LB con lo que suena en `dentro` (puede tener decimales) de un clip con bucle */
function leerBucle(c, dentro) {
  const S = c.semilla;
  let r = (c.desfase + dentro) % S;
  if (r < 0) r += S;
  LB.a = c.lectura + r;
  LB.wa = 1;
  LB.b = -1;
  LB.wb = 0;
  const falta = S - r;
  if (falta <= UNION && dentro + falta < c.largo) {
    const x = (UNION - falta + 1) / (UNION + 1);
    if (c.lectura >= UNION) {
      LB.b = c.lectura - falta;
      LB.wa = Math.cos((x * Math.PI) / 2);
      LB.wb = Math.sin((x * Math.PI) / 2);
    } else LB.wa = falta / (UNION + 1);
  } else if (r < UNION && dentro > r && c.lectura < UNION) LB.wa = (r + 1) / (UNION + 1);
}
/** Lo que lee primero un clip y si su sonido sigue después de lo último que lee (para los bordes cortados) */
function bordesDe(c, total) {
  const S = c.semilla;
  const primero = S ? c.lectura + c.desfase : c.lectura;
  const ultimo = S ? c.lectura + ((c.desfase + c.largo - 1) % S) : c.lectura + c.largo - 1;
  return { entra: primero > 0 && !c.pi && !c.fe, sale: ultimo + 1 < total && !c.pd && !c.fs };
}
/** El bucle de un clip, en orden (sin bucle: semilla 0) */
// La automatización de volumen de cada fila (lib/pistas/automatizacion): puntos { t, v, c } ordenados; entre
// dos, el volumen pasa de uno a otro con su curva. Va sobre el fader de la fila.
function formaAuto(x, c) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (!c || Math.abs(c) < 0.001) return x;
  const k = 1 + 4 * Math.abs(c);
  return c > 0 ? Math.pow(x, k) : 1 - Math.pow(1 - x, k);
}
function limpiarAuto(ps) {
  if (!Array.isArray(ps) || !ps.length) return null;
  const r = ps
    .filter((p) => p && Number.isFinite(p.t) && Number.isFinite(p.v))
    .map((p) => ({ t: Math.max(0, Math.round(p.t)), v: Math.max(0, Math.min(2, p.v)), c: Number.isFinite(p.c) ? Math.max(-1, Math.min(1, p.c)) : 0 }))
    .sort((a, b) => a.t - b.t);
  return r.length ? r : null;
}

function conBucle(c, largo) {
  const S = Math.round(+c.semilla || 0);
  if (!(S > 0)) return { semilla: 0, desfase: 0 };
  return { semilla: S, desfase: ((Math.round(+c.desfase || 0) % S) + S) % S, largo };
}
const MASCARA = FIFO - 1;

/** Cuántas voces (lib/pistas/tipos, MAX_VOCES): en un equipo, la pista de cada músico */
const VOCES = 16;
const UNA_POR_VOZ = Array.from({ length: VOCES }, (_, i) => i);
/** La voz de una toma (0 a VOCES − 1; sin dato, la 1.ª) */
const voz = (v) => (typeof v === "number" && v >= 0 && v < VOCES ? v | 0 : 0);

const VENTANA = new Float32Array(N);
for (let i = 0; i < N; i++) VENTANA[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);

class MezcladorPistas extends AudioWorkletProcessor {
  constructor(opciones) {
    super();
    // Una salida por pista (y, si se pide, una más para el click)
    const conClick = !!(opciones && opciones.processorOptions && opciones.processorOptions.conClick);
    const conTomas = !!(opciones && opciones.processorOptions && opciones.processorOptions.conTomas);
    const NS = Math.max(1, ((opciones && opciones.numberOfOutputs) || 1) - (conClick ? 1 : 0));
    this.ns = NS;
    this.salidaClick = conClick ? NS : -1;
    // La salida de las tomas: la última antes del click
    this.salidaTomas = conTomas && NS > 1 ? NS - 1 : -1;
    this.tomas = []; // { id, datos, frames, desde, g, gObjetivo, v, inicio, largo, fe, fs, ce, cs, encima }
    this.juntos = false; // donde dos trozos de una fila se pisan: false, suena el de encima; true, se suman
    // Las voces (Voz 1 a 16): cada toma suena con el volumen y el lado de la suya
    this.voces = UNA_POR_VOZ.map(() => ({ l: 1, r: 1, lObjetivo: 1, rObjetivo: 1 }));
    // El canal (la salida de una pista libre) por el que va cada voz, con sus efectos; −1: con las demás tomas
    this.canalVoz = UNA_POR_VOZ.map(() => -1);
    // Las salidas en las que puede sonar algo. En una canción de equipo hay una por cada pista de músico
    // posible: las que no usa nadie no se calculan (ponerVivas)
    this.viva = Array.from({ length: NS }, () => true);
    this.segFifo = new Float32Array(FIFO); // el segundo de la canción de cada muestra que sale
    this.click = { activo: false, golpes: new Float64Array(0), uno: 0, compas: 4 };
    this.golpe = null; // cuántos golpes de la lista han pasado ya
    this.sonando = -1; // muestras desde que empezó el click que suena
    this.acento = false;
    this.segClick = -Infinity; // el segundo de la última muestra del click
    this.espero = null; // el segundo de la canción que toca en el bloque siguiente (null: avisar de cuál es)
    this.vAncla = 1;
    this.previa = null; // la cuenta de entrada: { t, hasta, golpes } en segundos de la canción
    this.segBloque = new Float32Array(4096);
    const varias = (largo) => Array.from({ length: NS }, () => new Float32Array(largo));
    this.pistas = [];
    this.frames = 0;
    // Los clips de cada fila (como en un estudio: un trozo de una pista puesto en una fila); null: cada
    // pista entera en su fila, como siempre. `largo`: hasta dónde llega lo que suena (si un clip o una
    // toma acaba después de la canción)
    this.clips = null;
    this.largo = 0;
    // Los sonidos unidos (al unir clips de pistas distintas): el clip con fuente >= baseUnidas lee de aquí
    this.unidas = [];
    this.baseUnidas = 0;
    this.paso = 1; // frames de la fuente por muestra de salida
    this.tocando = false;
    this.g = new Float32Array(NS);
    this.gObjetivo = new Float32Array(NS);
    this.velocidad = 1;
    this.r = 1; // tono: lo que se lee de la fuente por cada muestra de salida
    this.bucle = null; // { a, b } en muestras de salida
    this.analisis = 0;
    this.previo = -HS;
    this.colaL = varias(HS);
    this.colaR = varias(HS);
    this.fL = varias(FIFO);
    this.fR = varias(FIFO);
    this.fLeer = 0;
    this.fHay = 0;
    this.trozoL = varias(N);
    this.trozoR = varias(N);
    // La automatización de volumen de cada fila (pistas) y de cada voz: null, sin puntos
    this.autoFila = [];
    this.autoVoz = UNA_POR_VOZ.map(() => null);
    this.envFila = new Float32Array(N);
    this.envVoz = UNA_POR_VOZ.map(() => new Float32Array(N));
    this.hayEnvVoz = UNA_POR_VOZ.map(() => false);
    this.ref = new Float32Array(HS);
    this.region = new Float32Array(2 * DELTA + HS + 2 * DEC);
    this.bloques = 0;
    this.port.onmessage = (e) => this.mensaje(e.data);
  }

  /** Qué salidas hay que calcular: las de las pistas, la de las tomas y las de las voces que van por la suya */
  ponerVivas() {
    for (let s = 0; s < this.ns; s++) {
      const si = s < this.pistas.length || s === this.salidaTomas || this.canalVoz.indexOf(s) >= 0;
      // (la que deja de usarse, a cero: si vuelve, no repite lo último que sonó)
      if (!si && this.viva[s]) for (const b of [this.fL[s], this.fR[s], this.colaL[s], this.colaR[s], this.trozoL[s], this.trozoR[s]]) b.fill(0);
      this.viva[s] = si;
    }
  }

  total() {
    return Math.max(0, Math.floor((Math.max(this.frames, this.largo) - 2) / this.paso));
  }

  reiniciar(pos) {
    this.analisis = pos;
    this.previo = pos - Math.round(HS * this.r);
    for (let s = 0; s < this.ns; s++) {
      this.colaL[s].fill(0);
      this.colaR[s].fill(0);
    }
    this.fHay = 0;
    this.fLeer = 0;
    this.golpe = null;
    this.sonando = -1;
    this.previa = null;
  }

  mensaje(m) {
    switch (m.tipo) {
      case "cargar":
        this.tomas = [];
        this.pistas = m.pistas;
        this.frames = m.frames;
        this.clips = null;
        this.largo = 0;
        this.paso = m.frecuencia / sampleRate;
        this.tocando = false;
        this.bucle = null;
        this.ponerVivas();
        this.reiniciar(0);
        this.avisar();
        break;
      case "tomas":
        // Todas de una vez (al abrir la canción)
        this.tomas = (m.lista || []).map((t) => ({ id: t.id, datos: t.datos, frames: t.datos.length >> 1, desde: t.desde, g: t.g, gObjetivo: t.g, v: voz(t.v) }));
        break;
      case "voces":
        // Cuánto suena cada voz (g) y a qué lado (p, de −1 a 1)
        (m.lista || []).slice(0, VOCES).forEach((x, i) => {
          const g = Math.max(0, Number(x.g) || 0);
          const p = Math.max(-1, Math.min(1, Number(x.p) || 0));
          this.voces[i].lObjetivo = g * (p > 0 ? 1 - p : 1);
          this.voces[i].rObjetivo = g * (p < 0 ? 1 + p : 1);
        });
        break;
      case "canales-voces":
        // Cada voz por el canal de una pista libre o, la de un músico de un equipo, por el suyo (−1: junto a las demás tomas)
        for (let v = 0; v < VOCES; v++) {
          const c = (m.lista || [])[v];
          this.canalVoz[v] = typeof c === "number" && c >= 0 && c < this.ns && c !== this.salidaTomas ? c | 0 : -1;
        }
        this.ponerVivas();
        break;
      case "toma": {
        // Una más (o la misma, cambiada)
        const frames = m.datos.length >> 1;
        const nueva = { id: m.id, datos: m.datos, frames, desde: m.desde, g: m.g, gObjetivo: m.g, v: voz(m.v), inicio: m.desde, largo: frames, ...conFundidos(m.f || {}, frames) };
        this.tomas = [...this.tomas.filter((t) => t.id !== m.id), nueva];
        this.encimaTomas();
        break;
      }
      case "toma-g": {
        const t = this.tomas.find((x) => x.id === m.id);
        if (t) t.gObjetivo = m.g;
        break;
      }
      case "toma-desde": {
        // Moverla (suena antes o después)
        const t = this.tomas.find((x) => x.id === m.id);
        if (t) {
          t.desde = m.desde;
          t.inicio = m.desde;
          this.encimaTomas();
        }
        break;
      }
      case "toma-f": {
        // Sus fundidos (entrada y salida)
        const t = this.tomas.find((x) => x.id === m.id);
        if (t) {
          Object.assign(t, conFundidos(m.f || {}, t.largo));
          this.encimaTomas();
        }
        break;
      }
      case "solape":
        // Donde se pisan dos trozos de una fila: suena el de encima (false) o los dos (true)
        this.juntos = !!m.juntos;
        if (this.clips) for (const fila of this.clips) ponerEncima(fila, this.juntos);
        this.encimaTomas();
        break;
      case "toma-fuera":
        this.tomas = this.tomas.filter((t) => t.id !== m.id);
        this.encimaTomas();
        break;
      case "clips":
        // Lo que suena en cada fila: sus clips (de qué pista sale, dónde empieza, desde dónde lee y cuánto dura)
        this.clips = Array.isArray(m.lista)
          ? m.lista.map((fila) => {
              const lista = (fila || []).map((c) => {
                const largo = Math.max(1, Math.round(c.largo));
                return {
                  inicio: Math.round(c.inicio),
                  lectura: Math.max(0, Math.round(c.lectura)),
                  largo,
                  fuente: c.fuente | 0,
                  // (pegado a otro clip que sigue su sonido: ese borde sin fundido, suena seguido)
                  pi: !!c.pi,
                  pd: !!c.pd,
                  // (su ganancia: la del trozo, aparte del volumen de la fila)
                  g: Number.isFinite(c.g) ? Math.max(0, Math.min(8, c.g)) : 1,
                  ...conFundidos(c, largo),
                  ...conBucle(c, largo),
                };
              });
              ponerEncima(lista, this.juntos);
              return lista;
            })
          : null;
        break;
      case "largo":
        this.largo = Math.max(0, Math.round(m.frames) || 0);
        break;
      case "auto":
        // La automatización de volumen: la de cada fila de pistas y la de cada voz
        this.autoFila = Array.isArray(m.filas) ? m.filas.map(limpiarAuto) : [];
        this.autoVoz = UNA_POR_VOZ.map((v) => (Array.isArray(m.voces) ? limpiarAuto(m.voces[v]) : null));
        break;
      case "unidas":
        this.baseUnidas = m.base | 0;
        this.unidas = Array.isArray(m.lista) ? m.lista : [];
        break;
      case "unida":
        // (un sonido unido más, sin volver a mandar los demás)
        this.baseUnidas = m.base | 0;
        this.unidas[m.i | 0] = m.datos || null;
        break;
      case "unir": {
        // Une unos clips de una fila en un sonido nuevo (tal cual suenan, sin el volumen de la pista):
        // de `ini` a `ini + frames`, con sus fundidos de borde y sus huecos
        const n = Math.max(0, m.frames | 0);
        const L = new Float32Array(n);
        const R = new Float32Array(n);
        const ps = this.pistas;
        const lista = (m.clips || []).map((c) => ({ ...c, g: Number.isFinite(c.g) ? Math.max(0, Math.min(8, c.g)) : 1, ...conFundidos(c, c.largo), ...conBucle(c, c.largo) }));
        ponerEncima(lista, this.juntos);
        for (const c of lista) {
          const d = c.fuente < this.baseUnidas || !this.baseUnidas ? ps[c.fuente] : this.unidas[c.fuente - this.baseUnidas];
          if (!d) continue;
          const total = d.length >> 1;
          const { entra, sale } = bordesDe(c, total);
          const desde = Math.max(0, m.ini - c.inicio);
          const hasta = Math.min(c.largo, c.semilla ? Infinity : total - c.lectura, m.ini + n - c.inicio);
          for (let q = desde; q < hasta; q++) {
            let e = c.g / 32768;
            if (entra && q < BORDE) e *= (q + 1) / (BORDE + 1);
            if (sale && c.largo - q <= BORDE) e *= Math.min(1, (c.largo - q) / (BORDE + 1));
            if (c.fe || c.fs) e *= propiaF(c, c.inicio + q);
            for (let j = 0; j < c.encima.length; j++) e *= dejaF(c, c.encima[j], c.inicio + q);
            const o = c.inicio + q - m.ini;
            if (c.semilla) {
              leerBucle(c, q);
              if (LB.a >= total) continue;
              let vl = d[LB.a * 2] * LB.wa;
              let vr = d[LB.a * 2 + 1] * LB.wa;
              if (LB.b >= 0) {
                vl += d[LB.b * 2] * LB.wb;
                vr += d[LB.b * 2 + 1] * LB.wb;
              }
              L[o] += vl * e;
              R[o] += vr * e;
              continue;
            }
            const a = (c.lectura + q) * 2;
            L[o] += d[a] * e;
            R[o] += d[a + 1] * e;
          }
        }
        const datos = new Int16Array(n * 2);
        for (let i = 0; i < n; i++) {
          datos[i * 2] = Math.max(-32768, Math.min(32767, Math.round(L[i] * 32768)));
          datos[i * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round(R[i] * 32768)));
        }
        this.port.postMessage({ tipo: "unido", id: m.id, datos }, [datos.buffer]);
        break;
      }
      case "vaciar":
        this.tomas = [];
        this.pistas = [];
        this.frames = 0;
        this.clips = null;
        this.largo = 0;
        this.tocando = false;
        break;
      case "tocar":
        if (this.analisis >= this.total() - 1) this.reiniciar(this.bucle ? this.bucle.a : 0);
        this.tocando = true;
        this.espero = null;
        // La cuenta de entrada: con el click puesto o, si se fuerza (al grabar en la Mesa), aunque no lo esté
        if (m.cuenta && (this.click.activo || m.forzar) && this.click.golpes.length > 1) this.empezarCuenta(m.segundos || 0);
        // Lo que dura (en segundos de reloj): la Mesa lo necesita para cuadrar la toma
        this.port.postMessage({ tipo: "cuenta", segundos: this.previa ? (this.previa.hasta - this.previa.t) / this.velocidad : 0 });
        this.avisar();
        break;
      case "pausar":
        this.tocando = false;
        this.previa = null;
        this.avisar();
        break;
      case "ir":
        this.reiniciar(Math.max(0, Math.min(this.total() - 1, Math.round(m.frame / this.paso))));
        this.avisar();
        break;
      case "ganancias":
        for (let i = 0; i < m.valores.length && i < this.g.length; i++) {
          this.gObjetivo[i] = m.valores[i];
          if (m.inmediato) this.g[i] = m.valores[i];
        }
        break;
      case "velocidad":
        this.velocidad = Math.max(0.5, Math.min(1.25, m.valor));
        break;
      case "click":
        this.click = {
          activo: !!m.activo && !!m.golpes && m.golpes.length > 1,
          golpes: Float64Array.from(m.golpes || []),
          uno: m.uno || 0,
          compas: Math.max(1, m.compas || 4),
        };
        this.golpe = null;
        break;
      case "tono":
        this.r = Math.pow(2, Math.max(-6, Math.min(6, m.semitonos)) / 12);
        break;
      case "bucle":
        if (!m.a && m.a !== 0) {
          this.bucle = null;
        } else {
          const a = Math.round(m.a / this.paso);
          const b = Math.round(m.b / this.paso);
          this.bucle = { a, b };
          // Si estás fuera del trozo, se salta a su inicio.
          if (this.previo + HS < a || this.previo + HS >= b) this.reiniciar(a);
        }
        break;
    }
  }

  /** Un compás de click antes de que entre la canción, al tempo del golpe siguiente. Con `segundos`,
   *  los golpes que quepan en ese tiempo (al menos 2), en la rejilla de la canción. */
  empezarCuenta(segundos) {
    const g = this.click.golpes;
    const pos = this.analisis / sampleRate;
    const k = contar(g, pos - 0.002);
    if (k >= g.length) return; // ya no quedan golpes
    const spb = k + 1 < g.length ? g[k + 1] - g[k] : g[k] - g[k - 1];
    if (!(spb > 0.15 && spb < 2.5)) return;
    const n = segundos > 0 ? Math.max(2, Math.round((segundos * this.velocidad) / spb)) : this.click.compas;
    const golpes = new Float64Array(n);
    for (let j = 0; j < n; j++) golpes[j] = g[k] - (n - j) * spb;
    // k0: el número que tendría el primero en la lista de la canción (para acentuar sus «1»)
    this.previa = { t: golpes[0], hasta: pos, golpes, k0: k - n };
    this.golpe = 0; // que suene ya el primero
  }

  avisar() {
    const pos = Math.max(0, this.previo + Math.round(HS * this.r)) * this.paso;
    this.port.postMessage({ tipo: "pos", frame: pos, tocando: this.tocando });
  }

  /** Cada pista (con su volumen) en [n0, n0+cuantos) de la señal de salida, en su trozo. */
  /** El volumen de una automatización en cada muestra de este trozo */
  llenarAuto(ps, n0, cuantos, salida) {
    const paso = this.paso;
    const r = this.r;
    const n = ps.length;
    let i = 0;
    for (let k = 0; k < cuantos; k++) {
      const p = (n0 + k * r) * paso;
      if (p <= ps[0].t) {
        salida[k] = ps[0].v;
        continue;
      }
      if (p >= ps[n - 1].t) {
        salida[k] = ps[n - 1].v;
        continue;
      }
      if (ps[i].t > p) i = 0;
      while (i < n - 2 && ps[i + 1].t <= p) i++;
      const a = ps[i];
      const b = ps[i + 1];
      salida[k] = a.v + (b.v - a.v) * formaAuto((p - a.t) / (b.t - a.t), a.c);
    }
  }

  leer(n0, cuantos) {
    const ps = this.pistas;
    const paso = this.paso;
    const r = this.r;
    const F = this.frames;
    // (la automatización de cada voz en este trozo, para sus tomas)
    for (let v = 0; v < VOCES; v++) {
      const a = this.autoVoz[v];
      this.hayEnvVoz[v] = !!a;
      if (a) this.llenarAuto(a, n0, cuantos, this.envVoz[v]);
    }
    for (let s = 0; s < this.ns; s++) {
      if (!this.viva[s]) continue;
      const TL = this.trozoL[s];
      const TR = this.trozoR[s];
      if (s === this.salidaTomas) {
        // Tus tomas (las de las voces sin canal propio): cada una desde su fotograma, sumadas
        TL.fill(0, 0, cuantos);
        TR.fill(0, 0, cuantos);
        this.sumarTomas(TL, TR, n0, cuantos, -1, 1);
        continue;
      }
      const d = ps[s];
      const g = this.g[s];
      // Las voces que van por este canal: con su fader (y su silencio y su «Solo»)
      const conVoces = g >= 0.0001 && this.canalVoz.indexOf(s) >= 0;
      const fila = this.clips ? this.clips[s] || [] : null;
      if ((fila ? !fila.length : !d) || g < 0.0001) {
        TL.fill(0, 0, cuantos);
        TR.fill(0, 0, cuantos);
        if (conVoces) this.sumarTomas(TL, TR, n0, cuantos, s, g);
        continue;
      }
      if (fila) {
        // Con clips: cada uno desde su sitio, leyendo su trozo de su pista
        TL.fill(0, 0, cuantos);
        TR.fill(0, 0, cuantos);
        this.sumarClips(TL, TR, n0, cuantos, fila, g);
        this.conAuto(s, TL, TR, n0, cuantos);
        if (conVoces) this.sumarTomas(TL, TR, n0, cuantos, s, g);
        continue;
      }
      const k = g / 32768;
      for (let i = 0; i < cuantos; i++) {
        const p = (n0 + i * r) * paso;
        if (p >= 0 && p < F - 1) {
          const q = p | 0;
          const f = p - q;
          const a = q * 2;
          if (f === 0) {
            TL[i] = k * d[a];
            TR[i] = k * d[a + 1];
          } else {
            TL[i] = k * (d[a] + (d[a + 2] - d[a]) * f);
            TR[i] = k * (d[a + 1] + (d[a + 3] - d[a + 1]) * f);
          }
        } else {
          TL[i] = 0;
          TR[i] = 0;
        }
      }
      this.conAuto(s, TL, TR, n0, cuantos);
      if (conVoces) this.sumarTomas(TL, TR, n0, cuantos, s, g);
    }
  }

  /** Lo de la fila `s` (sin sus voces), por su automatización de volumen, si tiene */
  conAuto(s, TL, TR, n0, cuantos) {
    const a = this.autoFila[s];
    if (!a) return;
    const env = this.envFila;
    this.llenarAuto(a, n0, cuantos, env);
    for (let i = 0; i < cuantos; i++) {
      TL[i] *= env[i];
      TR[i] *= env[i];
    }
  }

  /**
   * Suma al trozo los clips de una fila, por `g`. Cada borde cortado (que no es el principio o el final
   * de su pista) entra y sale con un fundido de 5 ms, para que no chasquee (el mismo al exportar: lib/pistas/clips).
   */
  sumarClips(TL, TR, n0, cuantos, fila, g) {
    const paso = this.paso;
    const r = this.r;
    const ps = this.pistas;
    const k = g / 32768;
    // (el tramo de la canción que cae en este trozo)
    const pA = n0 * paso;
    const pB = (n0 + (cuantos - 1) * r) * paso;
    for (let j = 0; j < fila.length; j++) {
      const c = fila[j];
      const d = c.fuente < this.baseUnidas || !this.baseUnidas ? ps[c.fuente] : this.unidas[c.fuente - this.baseUnidas];
      if (!d) continue;
      const total = d.length >> 1;
      const fin = c.inicio + c.largo;
      if (fin <= pA || c.inicio > pB) continue;
      const { entra, sale } = bordesDe(c, total);
      // Los que lo pisan aquí (si uno lo tapa entero, no se oye) y si cae en uno de sus fundidos
      const sobre = this.pisan(c, pA, pB);
      if (sobre === null) continue;
      const conF = (c.fe > 0 && pA < c.inicio + c.fe) || (c.fs > 0 && pB >= fin - c.fs);
      // (solo las muestras que caen dentro del clip)
      const i0 = Math.max(0, Math.ceil((c.inicio / paso - n0) / r));
      const i1 = Math.min(cuantos, Math.ceil((fin / paso - n0) / r));
      for (let i = i0; i < i1; i++) {
        const p = (n0 + i * r) * paso;
        const dentro = p - c.inicio;
        if (dentro < 0 || p >= fin) continue;
        let wa = 1;
        let pf = c.lectura + dentro;
        let pb = -1;
        let wb = 0;
        if (c.semilla) {
          // (con bucle: la vuelta en que va y, cerca de una unión, el cruce con lo de antes de lo que se repite)
          leerBucle(c, dentro);
          pf = LB.a;
          wa = LB.wa;
          pb = LB.b;
          wb = LB.wb;
        }
        if (pf >= total - 1) continue;
        const q = pf | 0;
        const f = pf - q;
        const a = q * 2;
        let e = k * c.g;
        if (entra && dentro < BORDE) e *= (dentro + 1) / (BORDE + 1);
        if (sale && fin - p <= BORDE) e *= Math.min(1, (fin - p) / (BORDE + 1));
        if (conF) e *= propiaF(c, p);
        for (let o = 0; o < sobre.length; o++) e *= dejaF(c, sobre[o], p);
        let vl = (d[a] + (d[a + 2] - d[a]) * f) * wa;
        let vr = (d[a + 1] + (d[a + 3] - d[a + 1]) * f) * wa;
        if (pb >= 0) {
          const qb = pb | 0;
          const fb = pb - qb;
          const b = qb * 2;
          vl += (d[b] + (d[b + 2] - d[b]) * fb) * wb;
          vr += (d[b + 1] + (d[b + 3] - d[b + 1]) * fb) * wb;
        }
        TL[i] += e * vl;
        TR[i] += e * vr;
      }
    }
  }

  /** Suma al trozo las tomas de las voces que van por `canal` (−1: las que no tienen canal), por `k`. */
  /** Los que pisan a `c` entre los fotogramas a y b ([] si ninguno; null si uno lo tapa entero) */
  pisan(c, a, b) {
    const en = c.encima;
    if (!en || !en.length) return VACIO;
    let sobre = VACIO;
    for (let q = 0; q < en.length; q++) {
      const o = en[q];
      if (o.inicio > b || o.inicio + o.largo <= a) continue;
      if (tapaF(o, a, b)) return null;
      if (sobre === VACIO) sobre = [];
      sobre.push(o);
    }
    return sobre;
  }

  /** Lo que pisa a cada toma: las de su voz que empiezan después (a la par, por su id) */
  encimaTomas() {
    const porVoz = new Map();
    for (const t of this.tomas) {
      if (!porVoz.has(t.v)) porVoz.set(t.v, []);
      porVoz.get(t.v).push(t);
    }
    for (const lista of porVoz.values()) {
      lista.sort((a, b) => a.inicio - b.inicio || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      ponerEncima(lista, this.juntos);
    }
  }

  sumarTomas(TL, TR, n0, cuantos, canal, k) {
    const paso = this.paso;
    const r = this.r;
    const ts = this.tomas;
    for (let j = 0; j < ts.length; j++) {
      const t = ts[j];
      if (this.canalVoz[t.v] !== canal) continue;
      const vz = this.voces[t.v];
      if (t.g < 0.0001 || (vz.l < 0.0001 && vz.r < 0.0001)) continue;
      const dt = t.datos;
      const Ft = t.frames;
      const d0 = t.desde;
      // ¿Cae algo de ella en este trozo?
      const pA = n0 * paso;
      const pB = (n0 + (cuantos - 1) * r) * paso;
      if (pB - d0 < 0 || pA - d0 >= Ft - 1) continue;
      // (lo que la pisa aquí y si cae en uno de sus fundidos)
      const sobre = this.pisan(t, pA, pB);
      if (sobre === null) continue;
      const conF = (t.fe > 0 && pA < d0 + t.fe) || (t.fs > 0 && pB >= d0 + Ft - t.fs);
      const kl = (k * t.g * vz.l) / 32768;
      const kr = (k * t.g * vz.r) / 32768;
      const env = this.hayEnvVoz[t.v] ? this.envVoz[t.v] : null;
      for (let i = 0; i < cuantos; i++) {
        const p = (n0 + i * r) * paso - d0;
        if (p >= 0 && p < Ft - 1) {
          const q = p | 0;
          const f = p - q;
          const a = q * 2;
          let e = 1;
          if (conF) e *= propiaF(t, p + d0);
          for (let o = 0; o < sobre.length; o++) e *= dejaF(t, sobre[o], p + d0);
          if (env) e *= env[i];
          TL[i] += kl * e * (dt[a] + (dt[a + 2] - dt[a]) * f);
          TR[i] += kr * e * (dt[a + 1] + (dt[a + 3] - dt[a + 1]) * f);
        }
      }
    }
  }

  /** Mezcla en mono, tomando 1 de cada `paso` muestras (para buscar el encaje). */
  mono(n0, cuantos, salto, salida) {
    const ps = this.pistas;
    const np = ps.length;
    const F = this.frames;
    const clips = this.clips;
    for (let j = 0; j < cuantos; j++) {
      const p = Math.round((n0 + j * salto) * this.paso);
      let v = 0;
      if (clips) {
        // (con clips: lo que suena en cada fila en ese fotograma)
        for (let s = 0; s < clips.length; s++) {
          const g = this.g[s];
          if (g < 0.0001) continue;
          const fila = clips[s];
          for (let c = 0; c < fila.length; c++) {
            const x = fila[c];
            if (p < x.inicio || p >= x.inicio + x.largo) continue;
            const d = x.fuente < this.baseUnidas || !this.baseUnidas ? ps[x.fuente] : this.unidas[x.fuente - this.baseUnidas];
            const q = x.lectura + p - x.inicio;
            if (d && q < (d.length >> 1) - 1) v += g * (d[q * 2] + d[q * 2 + 1]);
          }
        }
        salida[j] = v;
        continue;
      }
      if (p >= 0 && p < F - 1) {
        const a = p * 2;
        for (let s = 0; s < np; s++) {
          const g = this.g[s];
          if (g < 0.0001) continue;
          v += g * (ps[s][a] + ps[s][a + 1]);
        }
      }
      salida[j] = v;
    }
  }

  /** Busca, cerca de `nominal`, el trozo que mejor continúa la onda que ya ha sonado. */
  buscar(nominal, natural) {
    // Se compara la onda como va a sonar: cada muestra de salida avanza r en la fuente
    const r = this.r;
    const M = HS / DEC;
    this.mono(natural, M, DEC * r, this.ref);
    const inicio = nominal - DELTA;
    const cuenta = (2 * DELTA + HS) / DEC;
    this.mono(inicio, cuenta, DEC * r, this.region);
    let mejor = -Infinity;
    let mejorJ = DELTA / DEC;
    const candidatos = (2 * DELTA) / DEC;
    for (let j = 0; j <= candidatos; j++) {
      let c = 0;
      let e = 1e-9;
      for (let k = 0; k < M; k++) {
        const v = this.region[j + k];
        c += v * this.ref[k];
        e += v * v;
      }
      const s = c / Math.sqrt(e);
      if (s > mejor) {
        mejor = s;
        mejorJ = j;
      }
    }
    // Afinar muestra a muestra alrededor del mejor candidato.
    const grueso = Math.round(inicio + mejorJ * DEC * r);
    const L = 256;
    this.mono(natural, L, r, this.ref);
    this.mono(grueso - DEC * r, L + 2 * DEC, r, this.region);
    let fino = grueso;
    mejor = -Infinity;
    for (let d = 0; d <= 2 * DEC; d++) {
      let c = 0;
      let e = 1e-9;
      for (let k = 0; k < L; k++) {
        const v = this.region[d + k];
        c += v * this.ref[k];
        e += v * v;
      }
      const s = c / Math.sqrt(e);
      if (s > mejor) {
        mejor = s;
        fino = Math.round(grueso - DEC * r + d * r);
      }
    }
    return fino;
  }

  generar() {
    for (let s = 0; s < this.ns; s++) this.g[s] += (this.gObjetivo[s] - this.g[s]) * 0.6;
    for (let j = 0; j < this.tomas.length; j++) this.tomas[j].g += (this.tomas[j].gObjetivo - this.tomas[j].g) * 0.6;
    for (const vz of this.voces) {
      vz.l += (vz.lObjetivo - vz.l) * 0.6;
      vz.r += (vz.rObjetivo - vz.r) * 0.6;
    }

    const salto = HS * this.velocidad;
    if (this.bucle && this.analisis + 2 * salto > this.bucle.b) {
      // Vuelta al principio del trozo: el solape funde el final con el inicio. Se entra un pelo antes del
      // principio (de 23 a 46 ms), lo mismo que faltaba para acabar. Así cada vuelta dura justo lo que dura
      // el trozo (si no, al grabar en bucle cada toma entraría un poco más tarde que la anterior) y el
      // fundido ya ha acabado cuando llega el golpe del «uno».
      const falta = this.bucle.b - this.analisis;
      this.analisis = this.bucle.a - (falta > 0 ? falta : 0);
      this.previo = Math.round(this.analisis) - Math.round(HS * this.r);
      // Para el entrenador de velocidad (sube un poco en cada vuelta)
      this.port.postMessage({ tipo: "vuelta" });
    }
    if (this.analisis >= this.total()) {
      this.tocando = false;
      this.port.postMessage({ tipo: "fin" });
      return;
    }

    const nominal = Math.round(this.analisis);
    const natural = this.previo + Math.round(HS * this.r);
    const inicio = Math.abs(nominal - natural) <= 1 ? natural : this.buscar(nominal, natural);

    this.leer(inicio, N);
    const w0 = (this.fLeer + this.fHay) & MASCARA;
    // El segundo de la canción de cada muestra de este trozo (para el click)
    for (let i = 0, w = w0; i < HS; i++, w = (w + 1) & MASCARA) this.segFifo[w] = (this.analisis + i * this.velocidad) / sampleRate;
    for (let s = 0; s < this.ns; s++) {
      if (!this.viva[s]) continue;
      const fL = this.fL[s];
      const fR = this.fR[s];
      const cL = this.colaL[s];
      const cR = this.colaR[s];
      const TL = this.trozoL[s];
      const TR = this.trozoR[s];
      let w = w0;
      for (let i = 0; i < HS; i++) {
        const v = VENTANA[i];
        fL[w] = cL[i] + TL[i] * v;
        fR[w] = cR[i] + TR[i] * v;
        w = (w + 1) & MASCARA;
      }
      for (let i = 0; i < HS; i++) {
        const v = VENTANA[HS + i];
        cL[i] = TL[HS + i] * v;
        cR[i] = TR[HS + i] * v;
      }
    }
    this.fHay += HS;
    this.previo = inicio;
    this.analisis += salto;
  }

  process(_entradas, salidas) {
    if (!this.tocando || this.pistas.length === 0) return true;

    const n = salidas[0][0].length;
    if (this.previa) {
      // La cuenta de entrada: solo suena el click; la canción espera
      const p = this.previa;
      const avance = this.velocidad / sampleRate;
      for (let i = 0; i < n; i++) {
        this.segBloque[i] = p.t;
        p.t += avance;
      }
      for (let s = 0; s < this.ns && s < salidas.length; s++) for (const canal of salidas[s]) canal.fill(0);
      if (this.salidaClick >= 0 && salidas[this.salidaClick]) this.escribirClick(salidas[this.salidaClick], n, true);
      if (p.t > p.hasta + 0.003) {
        this.previa = null;
        this.golpe = contar(this.click.golpes, p.hasta - 0.002); // que suene el golpe en que entra
      }
      if (++this.bloques % 6 === 0) this.avisar();
      return true;
    }
    while (this.fHay < n && this.tocando) this.generar();
    const cuantos = Math.min(n, this.fHay);
    // Al entrar, al saltar (bucle, moverse) y al cambiar de velocidad: qué segundo de la canción suena y a
    // qué hora del sonido (con eso la Mesa pone las notas del piano donde las oíste: lib/mesa/reloj)
    if (this.salidaClick >= 0 && cuantos > 0) {
      const s = this.segFifo[this.fLeer];
      if (this.espero === null || Math.abs(s - this.espero) > 0.003 || this.vAncla !== this.velocidad) {
        this.vAncla = this.velocidad;
        this.port.postMessage({ tipo: "ancla", t: currentTime, s, v: this.velocidad });
      }
      this.espero = s + (cuantos * this.velocidad) / sampleRate;
    }
    // Sin recortar: lo que pase de 1 lo frena el limitador del final, ya mezclado
    // (las salidas sin nada llegan ya en silencio)
    for (let s = 0; s < this.ns && s < salidas.length; s++) {
      if (!this.viva[s]) continue;
      const L = salidas[s][0];
      if (!L) continue;
      const R = salidas[s][1] || L;
      const fL = this.fL[s];
      const fR = this.fR[s];
      for (let i = 0; i < cuantos; i++) {
        const k = (this.fLeer + i) & MASCARA;
        L[i] = fL[k];
        R[i] = fR[k];
      }
    }
    if (this.salidaClick >= 0 && salidas[this.salidaClick]) {
      for (let i = 0; i < cuantos; i++) this.segBloque[i] = this.segFifo[(this.fLeer + i) & MASCARA];
      this.escribirClick(salidas[this.salidaClick], cuantos, false);
    }
    this.fLeer = (this.fLeer + cuantos) & MASCARA;
    this.fHay -= cuantos;
    if (++this.bloques % 6 === 0) this.avisar();
    return true;
  }
}

/** Cuántos golpes de la lista (en orden) caen en `seg` o antes. */
function contar(lista, seg) {
  let a = 0;
  let b = lista.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (lista[m] <= seg) a = m + 1;
    else b = m;
  }
  return a;
}

/** El click: un golpe corto en cada pulso (más agudo el primero del compás). */
MezcladorPistas.prototype.escribirClick = function (salida, cuantos, enCuenta) {
  const L = salida[0];
  const R = salida[1] || L;
  const c = this.click;
  const lista = enCuenta ? this.previa.golpes : c.golpes;
  const DURA = Math.round(0.035 * sampleRate);
  for (let i = 0; i < cuantos; i++) {
    let v = 0;
    if (c.activo || enCuenta) {
      const seg = this.segBloque[i];
      const k = this.golpe;
      // (hacia atrás: ha dado la vuelta un bucle)
      const atras = seg < this.segClick - 0.001;
      this.segClick = seg;
      if (k === null || atras || (k > 0 && lista[k - 1] > seg + 0.05)) {
        // Al empezar, tras moverse o al dar la vuelta un bucle: no suena de golpe
        this.golpe = contar(lista, seg);
      } else if (k < lista.length && lista[k] <= seg) {
        let j = k;
        while (j < lista.length && lista[j] <= seg) j++;
        this.golpe = j;
        // Solo si se acaba de pasar un golpe (no al saltar)
        if (j - k === 1 && seg - lista[k] < 0.05) {
          this.sonando = 0;
          const num = enCuenta ? this.previa.k0 + k : k;
          this.acento = (((num - c.uno) % c.compas) + c.compas) % c.compas === 0;
        }
      }
      if (this.sonando >= 0 && this.sonando < DURA) {
        const t = this.sonando / sampleRate;
        const f = this.acento ? 1760 : 1175;
        v = 0.6 * Math.exp(-t * 90) * Math.sin(2 * Math.PI * f * t);
        this.sonando++;
      }
    }
    L[i] = v;
    if (R !== L) R[i] = v;
  }
};

registerProcessor("mezclador-pistas", MezcladorPistas);
