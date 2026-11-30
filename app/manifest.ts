import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Galileo · Afinador de guitarra y bajo",
    short_name: "Galileo",
    description: "Afinador de guitarra y bajo con el micrófono del móvil.",
    lang: "es",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#1d100c",
    theme_color: "#1d100c",
    icons: [
      // La G en el disco (Android y el resto); el iPhone usa app/apple-icon.png (el cuadrado con «GALILEO»)
      { src: "/icono4-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icono4-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icono4-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icono4-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
