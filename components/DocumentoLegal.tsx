// El marco de /condiciones y /privacidad: volver a Galileo, el título, la versión y el texto. Sin nada
// del navegador (se pinta en el servidor y sirve también sin conexión, desde la precarga).

import Link from "next/link";
import type { ReactNode } from "react";
import { FECHA_CONDICIONES, RESPONSABLE } from "@/lib/legal";

export function Contacto() {
  return RESPONSABLE.correo ? (
    <>
      escribiendo a <a href={`mailto:${RESPONSABLE.correo}`}>{RESPONSABLE.correo}</a>
    </>
  ) : (
    <>desde Ajustes → «Tu cuenta y tus datos»</>
  );
}

export default function DocumentoLegal({ titulo, entradilla, otra, children }: { titulo: string; entradilla: ReactNode; otra: { href: string; texto: string }; children: ReactNode }) {
  return (
    <main className="legal">
      <nav className="legal-arriba" aria-label="Volver">
        <Link href="/" className="legal-volver">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Galileo
        </Link>
        <Link href={otra.href} className="legal-otra">
          {otra.texto}
        </Link>
      </nav>
      <article className="legal-texto">
        <h1>{titulo}</h1>
        <p className="legal-version">Versión del {FECHA_CONDICIONES}</p>
        <div className="legal-entradilla">{entradilla}</div>
        {children}
        <footer className="legal-pie">
          <p>
            Responsable: {RESPONSABLE.nombre} ({RESPONSABLE.documento}). Para cualquier duda puedes contactar con él <Contacto />.
          </p>
        </footer>
      </article>
    </main>
  );
}
