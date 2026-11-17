import type { MetadataRoute } from "next";

// Lets phones install the panel ("Add to Home Screen"). iPhones only allow notifications for installed web apps.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "7deuce",
    short_name: "7deuce",
    description: "7deuce club: payments, chat, credits and settlements.",
    start_url: "/",
    display: "standalone",
    background_color: "#06110d",
    theme_color: "#06110d",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
