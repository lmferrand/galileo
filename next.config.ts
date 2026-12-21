import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// El número de versión de la app es el de la copia que guarda el aparato (public/sw.js, «clavija-app-vNN»):
// se enseña al pie de la ayuda de la Mesa. Un solo sitio donde cambiarlo.
function versionDeLaApp(): string {
  try {
    return /clavija-app-v(\d+)/.exec(readFileSync(join(process.cwd(), "public", "sw.js"), "utf8"))?.[1] ?? "";
  } catch {
    return "";
  }
}

// Seguridad (cabeceras de todas las respuestas). La app solo carga y habla con:
//  - ella misma, y Supabase (cuentas, nube, sesión en directo de los proyectos);
//  - Hugging Face (los modelos para separar pistas y las canciones de ejemplo) y jsDelivr (el motor
//    de la IA del separador, public/separador.worker.js).
// Cualquier otro sitio lo bloquea el navegador: si algún día se mete un script malo, no puede mandar
// datos fuera ni cargar nada de otro sitio. Los scripts en línea siguen permitidos (los pone Next.js).
// Si se añade un servicio nuevo que el navegador tenga que llamar, va en ESTA lista.
const SUPABASE = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host;
  } catch {
    return "";
  }
})();
// (*.hf.space: el separador de la nube, el Space GalileoMusic/separador)
const HF = "https://huggingface.co https://*.huggingface.co https://*.hf.co https://*.hf.space";
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `connect-src 'self' blob: data: ${SUPABASE ? `https://${SUPABASE} wss://${SUPABASE}` : ""} ${HF}`,
  `img-src 'self' data: blob: ${SUPABASE ? `https://${SUPABASE}` : ""}`,
  `media-src 'self' data: blob: ${SUPABASE ? `https://${SUPABASE}` : ""} ${HF}`,
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  // (solo la propia app: la Mesa tumbada a mano va en un marco de /mesa/tumbada)
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : []),
]
  .map((d) => d.replace(/\s+/g, " ").trim())
  .join("; ");
const SEGURIDAD = [
  { key: "Content-Security-Policy", value: CSP },
  // (nadie puede meter Galileo dentro de otra web para engañar con clics)
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // (al ir a otro sitio no se le dice qué página de Galileo tenías abierta: ni ids de proyectos ni enlaces de invitación)
  { key: "Referrer-Policy", value: "no-referrer" },
  // Lo que puede pedir la app: micro y cámara (Mesa, videollamada), pantalla completa (la Mesa tumbada)
  // y que la pantalla no se apague. Nada más: ni ubicación, ni pagos, ni USB…
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), microphone=(self), fullscreen=(self), screen-wake-lock=(self), autoplay=(self), clipboard-write=(self), web-share=(self), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=(), display-capture=(), browsing-topics=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_VERSION: versionDeLaApp() },
  // Las pestañas (Afinar, Pistas, Aprender) no se desmontan al cambiar de una a otra: se quedan
  // ocultas (Activity de React) y volver a una es inmediato, sin montarla otra vez (eso daba tirones).
  // Al ocultarse se apagan sus efectos (micro, sonido…); lo que debe empezar de cero al volver lo
  // deja así cada pantalla al ocultarse (busca «al ocultarse» en Afinador, Pistas y Aprender).
  cacheComponents: true,
  // Aislamiento entre orígenes: sin él el navegador no deja usar varios
  // núcleos del procesador (SharedArrayBuffer) para separar las pistas.
  // «Pistas» pasó a llamarse «Estudio» (18-dic-2026): los enlaces viejos (/pistas?proyecto=…) siguen valiendo
  async redirects() {
    return [{ source: "/pistas", destination: "/estudio", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Cross-Origin-Opener-Policy", value: "same-origin" }, { key: "Cross-Origin-Embedder-Policy", value: "require-corp" }, ...SEGURIDAD],
      },
    ];
  },
};

export default nextConfig;
