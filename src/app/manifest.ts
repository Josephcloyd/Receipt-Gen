import type { MetadataRoute } from "next";

/** Lets phones install the app to the home screen; it then opens like an app, offline too. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Receipt Generator",
    short_name: "Receipts",
    description: "Make branded receipts with your signature. Works offline; nothing you type leaves your phone.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f1efe8",
    theme_color: "#f1efe8",
    categories: ["business", "finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
