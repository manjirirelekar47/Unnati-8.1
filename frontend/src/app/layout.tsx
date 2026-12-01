import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { Providers } from "@/components/providers/Providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "UNNATI — SHG Agentic Order Platform",
  description:
    "Human-centered order management, fair costing, work logging, and transparent payouts for Women’s Self-Help Groups.",
  applicationName: "UNNATI",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "UNNATI",
  },
};

export const viewport: Viewport = {
  themeColor: "#b84a27",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-background text-foreground">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
