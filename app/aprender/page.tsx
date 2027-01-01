import type { Metadata } from "next";
import Aprender from "@/components/Aprender";

export const metadata: Metadata = {
  title: "Aprender · Galileo",
  description: "Lecciones de canciones para guitarra: cada acorde en su momento, con su dibujo en el mástil, más despacio si quieres y repitiendo lo que se resiste.",
};

export default function PaginaAprender() {
  return <Aprender />;
}
