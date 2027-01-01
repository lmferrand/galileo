// Que el sonido siga al altavoz: al conectar o quitar unos cascos o un altavoz Bluetooth con Galileo ya
// abierto, lo que estaba sonando pasa al nuevo, también dentro de la Mesa. El navegador suele hacerlo solo,
// pero no siempre, y entonces había que cerrar Galileo y volver a abrirlo.
//
// Cada sitio que abre sonido lo apunta aquí (seguirAltavoz). Cuando el sistema avisa de que han cambiado los
// aparatos, se mira si la salida es otra y, si lo es, lo que suena se vuelve a enganchar a ella. Solo donde el
// navegador deja elegir la salida (Chrome y Edge): en el iPhone y el iPad la lleva el sistema y no se toca.

type Salida = string | { type: "none" };
type ConSalida = AudioContext & { setSinkId?: (s: Salida) => Promise<void>; sinkId?: string | { type: string } };

const vivos = new Set<ConSalida>();
/** La última salida que se vio («»: el navegador no lo dice hasta que se da permiso al micro) */
let ultima = "";
let escuchando = false;
let avisos = 0;

/** La salida que usa ahora el sistema; «» si no se puede saber */
async function salidaDeAhora(): Promise<string> {
  try {
    const salidas = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput");
    const d = salidas.find((x) => x.deviceId === "default") ?? salidas[0];
    return d && (d.groupId || d.label) ? `${d.groupId}|${d.label}` : "";
  } catch {
    return "";
  }
}

/** ¿Debería sonar y su reloj no anda? (se ha quedado colgado de un altavoz que ya no está) */
async function colgado(ctx: ConSalida): Promise<boolean> {
  const t = ctx.currentTime;
  if (ctx.state !== "running") return false;
  await new Promise((ok) => setTimeout(ok, 250));
  return ctx.state === "running" && ctx.currentTime === t;
}

const enElloYa = new Set<ConSalida>();

/** Suelta la salida de ese sonido y coge la de ahora. Es un corte de unas centésimas */
async function reenganchar(ctx: ConSalida) {
  if (ctx.state !== "running" || !ctx.setSinkId || enElloYa.has(ctx)) return;
  enElloYa.add(ctx);
  await cambiarDeSalida(ctx).finally(() => enElloYa.delete(ctx));
}

async function cambiarDeSalida(ctx: ConSalida) {
  if (!ctx.setSinkId) return;
  try {
    await ctx.setSinkId({ type: "none" });
  } catch {
    return; // no la ha soltado: sigue sonando por donde iba
  }
  // (el altavoz nuevo puede tardar en estar listo: nunca se queda sin salida a la primera)
  for (const espera of [0, 150, 600, 1500]) {
    if (espera) await new Promise((ok) => setTimeout(ok, espera));
    if ((ctx.state as string) === "closed") return;
    try {
      await ctx.setSinkId("");
      // (al cambiar de salida, Chrome lo deja parado: sonaba, así que sigue)
      await ctx.resume();
      return;
    } catch {
      /* otra vez */
    }
  }
}

async function mirar(aviso: number, sinSaberlo: boolean) {
  const ahora = await salidaDeAhora();
  if (aviso !== avisos) return;
  const otra = ahora && ultima ? ahora !== ultima : sinSaberlo;
  if (ahora) ultima = ahora;
  await Promise.all([...vivos].map(async (c) => (otra || (await colgado(c))) && reenganchar(c)));
}

function alCambiar() {
  const aviso = ++avisos;
  // Un Bluetooth se anuncia antes de estar listo: se mira varias veces. Si no se puede saber cuál es la
  // salida, se vuelve a enganchar una sola vez, cuando ya ha dado tiempo
  for (const ms of [300, 1500, 4000]) setTimeout(() => aviso === avisos && void mirar(aviso, ms === 1500), ms);
}

/** Apunta un sonido recién abierto para que siga al altavoz. Devuelve el mismo */
export function seguirAltavoz<T extends AudioContext>(ctx: T): T {
  if (!("setSinkId" in ctx) || !navigator.mediaDevices?.addEventListener) return ctx;
  vivos.add(ctx as ConSalida);
  ctx.addEventListener("statechange", () => ctx.state === "closed" && vivos.delete(ctx as ConSalida));
  if (!escuchando) {
    escuchando = true;
    navigator.mediaDevices.addEventListener("devicechange", alCambiar);
  }
  // (con el permiso del micro recién dado ya se sabe cuál es: se apunta para comparar)
  void salidaDeAhora().then((s) => (ultima ||= s));
  return ctx;
}
