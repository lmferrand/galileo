import type { Metadata } from "next";
import Invitacion from "@/components/Invitacion";

export const metadata: Metadata = {
  title: "Te invitan a un proyecto · Galileo",
  description: "Entra en un proyecto de Galileo: una canción base sobre la que cada músico graba su parte.",
  robots: { index: false },
};

export default function PaginaInvitacion() {
  return <Invitacion />;
}
