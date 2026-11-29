import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorker } from "@/components/client";
import { cookieLocale } from "@/lib/auth";

export const metadata: Metadata = {
  title: { default: "FerryWaste", template: "%s · FerryWaste" },
  description: "Matsvinn ombord – registrera, följ upp och minska. Food waste tracking for ferry food & beverage operations.",
  manifest: "/manifest.webmanifest",
  robots: { index: false, follow: false },
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "FerryWaste", statusBarStyle: "black-translucent" }
};
export const viewport: Viewport = { themeColor: "#003d6b", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={cookieLocale()}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400..800&display=swap" rel="stylesheet" />
      </head>
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
