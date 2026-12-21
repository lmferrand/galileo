// La barra espaciadora toca y para la canción (como en Logic o Pro Tools), en Pistas, en la Mesa y en
// la vista de pistas. No cuenta si escribes (un nombre, un texto) ni donde el espacio ya hace otra cosa
// (la placa de canciones de la Mesa, que lo usa para poner la del centro: llama a preventDefault).
// La tecla ⏯ de un teclado o de un pedal Bluetooth hace lo mismo, también mientras escribes.

/** ¿Este espacio es para tocar o parar? (sin teclas de control, sin escribir y sin que otro lo haya usado) */
export function esEspacioParaTocar(e: KeyboardEvent): boolean {
  if (e.key === "MediaPlayPause") return !e.defaultPrevented;
  if (e.code !== "Space" && e.key !== " ") return false;
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
  const el = e.target instanceof HTMLElement ? e.target : null;
  if (!el) return true;
  if (el.isContentEditable) return false;
  // (en una casilla de texto se escribe el espacio; en un deslizador o una casilla de marcar, el espacio es para tocar)
  const campo = el.closest("input, textarea, select");
  if (campo instanceof HTMLInputElement) return ["range", "checkbox", "radio", "button", "submit", "reset", "color", "file"].includes(campo.type);
  return !campo;
}
