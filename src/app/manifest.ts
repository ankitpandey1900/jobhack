import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "JobHack",
    short_name: "JobHack",
    description: "Product jobs in India, matched to your resume",
    start_url: "/jobs",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0B0B0F",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
