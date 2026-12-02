import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TINDIO — Sell simple. Grow smarter.",
    short_name: "TINDIO",
    description: "TINDIO point of sale for growing businesses.",
    start_url: "/pos",
    display: "standalone",
    background_color: "#FAFAF7",
    theme_color: "#022620",
    icons: [
      { src: "/brand/tindio-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/tindio-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/brand/tindio-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
