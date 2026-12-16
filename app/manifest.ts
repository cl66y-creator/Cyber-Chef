import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cyber Chef",
    short_name: "CyberChef",
    description: "A browser-based cybersecurity workbench with an integrated AI assistant.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#d8efd7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
