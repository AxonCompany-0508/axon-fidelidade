import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/axon-client",
    name: "Axon Client",
    short_name: "Axon Client",
    description: "Seu espaço exclusivo com a Axon.",
    start_url: "/axon-client",
    scope: "/axon-client",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: "#100C09",
    theme_color: "#100C09",
    lang: "pt-BR",
    icons: [
      {
        src: "/axon-client-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/axon-client-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/axon-client-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable"
      },
      {
        src: "/axon-client-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any"
      }
    ]
  };
}
