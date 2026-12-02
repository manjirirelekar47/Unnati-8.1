import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "UNNATI — Universal SHG Order Platform",
    short_name: "UNNATI",
    description:
      "Bulk order management, fair costing, work tracking, and group-approved payouts for Women’s Self-Help Groups.",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFBF8",
    theme_color: "#C9736D",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
