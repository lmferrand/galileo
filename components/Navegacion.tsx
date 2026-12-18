"use client";

import Link from "next/link";

/**
 * Logo y pestañas «Afinar» / «Estudio» / «Aprender» de la cabecera. La Mesa está dentro del Estudio:
 * en ella (y en la vista de pistas) la pestaña marcada es «Estudio».
 */
export default function Navegacion({ actual }: { actual: "afinar" | "estudio" | "pistas" | "aprender" | "mesa"; sobreOscuro?: boolean }) {
  const enEstudio = actual === "estudio" || actual === "pistas" || actual === "mesa";
  return (
    <div className="navegacion">
      <Link href="/" className="marca" aria-label="Galileo, inicio">
        {/* El logo del disco con alas (20-nov-2026): letras crema con borde dorado, se lee sobre la madera */}
        {/* eslint-disable-next-line @next/next/no-img-element -- logo pequeño, ya optimizado */}
        <img src="/logo-galileo-disco.webp" alt="Galileo" width={380} height={128} className="marca-logo" draggable={false} />
      </Link>
      <nav className="pestanas" aria-label="Secciones">
        <Link href="/" aria-current={actual === "afinar" ? "page" : undefined}>
          Afinar
        </Link>
        <Link href="/estudio" aria-current={enEstudio ? "page" : undefined}>
          Estudio
        </Link>
        <Link href="/aprender" aria-current={actual === "aprender" ? "page" : undefined}>
          Aprender
        </Link>
      </nav>
    </div>
  );
}
