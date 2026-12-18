// El permiso del micrófono lo guarda el navegador, no Galileo: lo que sí podemos es decir cómo dejarlo
// dado para siempre, para que no lo vuelva a preguntar cada vez que abres la app.

const CLAVE = "galileo:micro-dado";

/** Ya se dio una vez en este aparato (lo apunta lib/sesionAudio al abrir un micro) */
export function apuntarMicroDado() {
  try {
    localStorage.setItem(CLAVE, "1");
  } catch {
    /* sin almacenamiento */
  }
}

function yaSeDio(): boolean {
  try {
    return localStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}

const esIphone = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Lo que conviene elegir en el aviso del navegador para que no vuelva a preguntar */
export function consejoPermisoMicro(): string {
  if (typeof navigator === "undefined") return "";
  if (esIphone()) {
    return yaSeDio()
      ? "Para que el iPhone no te lo pregunte cada vez: en Ajustes, Safari, Micrófono, elige «Permitir»."
      : "Toca «Permitir» en el aviso del iPhone.";
  }
  return yaSeDio()
    ? "Para que no te lo vuelva a preguntar, elige «Permitir al visitar el sitio» (no «Permitir esta vez»)."
    : "En el aviso del navegador elige «Permitir al visitar el sitio»: así no te lo vuelve a preguntar.";
}
