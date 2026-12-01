import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "UNNATI — SHG Order Platform",
    short_name: "UNNATI",
    description:
      "Agentic order management, fair costing, work logging, and transparent payouts for Women’s Self-Help Groups.",
    start_url: "/",
    display: "standalone",
    background_color: "#fbf7f1",
    theme_color: "#b84a27",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
