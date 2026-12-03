// Las partituras, las propuestas y las tomas del proyecto de la canción abierta: se leen al abrirla
// y otra vez cuando alguien de la sesión sube o quita algo (le llega «cambios»: ver lib/proyectos/sala).

import { useCallback, useEffect, useState } from "react";
import { cosasDelProyecto, type CosasProyecto } from "./cliente";

export function useCosasProyecto(pid: string | null) {
  const [estado, setEstado] = useState<{ pid: string; cosas: CosasProyecto | null; error: string | null; cuando: number } | null>(null);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    if (!pid) return;
    let vivo = true;
    cosasDelProyecto(pid)
      .then((cosas) => {
        if (vivo) setEstado({ pid, cosas, error: null, cuando: Date.now() });
      })
      .catch((e) => {
        if (vivo) setEstado((s) => ({ pid, cosas: s?.pid === pid ? s.cosas : null, error: (e as Error).message, cuando: s?.pid === pid ? s.cuando : 0 }));
      });
    return () => {
      vivo = false;
    };
  }, [pid, vuelta]);
  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  // Los enlaces a los archivos valen una hora: se renuevan antes
  useEffect(() => {
    if (!pid) return;
    const t = setInterval(recargar, 45 * 60 * 1000);
    return () => clearInterval(t);
  }, [pid, recargar]);
  const actual = pid && estado?.pid === pid ? estado : null;
  return {
    cosas: actual?.cosas ?? null,
    error: actual?.error ?? null,
    /** Cuándo se leyeron (los enlaces a los archivos valen una hora) */
    cuando: actual?.cuando ?? 0,
    recargar,
  };
}
