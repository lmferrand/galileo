// Por dónde se buscan los aparatos de la videollamada (lib/proyectos/llamada): servidores STUN
// públicos y gratis, que bastan casi siempre. Si se configura un TURN de Cloudflare (CF_TURN_KEY_ID y
// CF_TURN_KEY_TOKEN en Vercel), se añade con claves de un día: hace de puente cuando los aparatos no
// se ven directamente (algunas conexiones de datos del móvil).

import { respuesta, usuarioDe } from "@/lib/nube/servidor";

const STUN: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];

export async function POST(req: Request) {
  // (sin cuenta, o sin poder comprobarla: solo los públicos)
  if (!(await usuarioDe(req).catch(() => null))) return respuesta({ iceServers: STUN });
  const id = process.env.CF_TURN_KEY_ID;
  const token = process.env.CF_TURN_KEY_TOKEN;
  if (!id || !token) return respuesta({ iceServers: STUN });
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: 86400 }),
    });
    const d = (await r.json()) as { iceServers?: RTCIceServer | RTCIceServer[] };
    const turn = Array.isArray(d.iceServers) ? d.iceServers : d.iceServers ? [d.iceServers] : [];
    return respuesta({ iceServers: [...STUN, ...turn] });
  } catch {
    return respuesta({ iceServers: STUN });
  }
}
