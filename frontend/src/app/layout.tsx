import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Lora, Plus_Jakarta_Sans } from "next/font/google";
import { AppShell } from "@/components/layout/AppShell";
import { Providers } from "@/components/providers/Providers";
import "./globals.css";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const serif = Lora({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-lora",
  display: "swap",
});

export const metadata: Metadata = {
  title: "UNNATI — Universal SHG Order Platform",
  description:
    "Organised bulk orders, fair costing, simple work tracking, and transparent group-approved payouts for Women’s Self-Help Groups.",
  applicationName: "UNNATI",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "UNNATI",
  },
};

export const viewport: Viewport = {
  themeColor: "#C9736D",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} h-full`}>
      <body className="min-h-full bg-canvas-peach text-ink-body">
        <Providers>
          <Suspense fallback={null}>
            <AppShell>{children}</AppShell>
          </Suspense>
        </Providers>
      </body>
    </html>
  );
}
