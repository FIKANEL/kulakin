import type { Metadata, Viewport } from "next";
import { Figtree, Sansita } from "next/font/google";
import "./globals.css";

// Figtree for reading: plain zeros and equal-width digits, so prices line up in the order form.
// Sansita for titles and big amounts: the lettering of shop signs and packaging. Both are SIL OFL.
const body = Figtree({ variable: "--font-body", subsets: ["latin"] });
const title = Sansita({ variable: "--font-title", subsets: ["latin"], weight: "800" });

export const metadata: Metadata = {
  title: { default: "Kulakin: asisten kulakan toko kelontong", template: "%s | Kulakin" },
  description: "Agen AI yang menyusun belanja stok sesuai budget. Pesanan baru dikirim setelah pemilik toko menyetujui.",
};

// resizes-content: the on-screen keyboard makes the page shorter instead of covering the approve bar (Android).
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${body.variable} ${title.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
