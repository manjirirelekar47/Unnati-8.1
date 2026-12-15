import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Suspense } from "react";
import {
  Lora,
  Noto_Sans_Devanagari,
  Noto_Sans_Kannada,
  Noto_Serif_Devanagari,
  Noto_Serif_Kannada,
  Plus_Jakarta_Sans,
} from "next/font/google";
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

const devanagariSans = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-devanagari-sans",
  display: "swap",
});

const devanagariSerif = Noto_Serif_Devanagari({
  subsets: ["devanagari"],
  weight: ["500", "600", "700"],
  variable: "--font-devanagari-serif",
  display: "swap",
});

const kannadaSans = Noto_Sans_Kannada({
  subsets: ["kannada"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-kannada-sans",
  display: "swap",
});

const kannadaSerif = Noto_Serif_Kannada({
  subsets: ["kannada"],
  weight: ["500", "600", "700"],
  variable: "--font-kannada-serif",
  display: "swap",
});

const LOCALE_INIT_SCRIPT = `(function(){try{var l=window.localStorage.getItem("unnati_locale");if(l==="mr"||l==="hi"||l==="kn"||l==="en"){document.documentElement.lang=l;}}catch(e){}})();`;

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
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${sans.variable} ${serif.variable} ${devanagariSans.variable} ${devanagariSerif.variable} ${kannadaSans.variable} ${kannadaSerif.variable} h-full`}
    >
      <body className="min-h-full bg-canvas-peach text-ink-body">
        <Script id="unnati-locale-init" strategy="beforeInteractive">
          {LOCALE_INIT_SCRIPT}
        </Script>
        <Suspense fallback={null}>
          <Providers>
            <AppShell>{children}</AppShell>
          </Providers>
        </Suspense>
      </body>
    </html>
  );
}
