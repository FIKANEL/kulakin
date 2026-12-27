import type { Metadata, Viewport } from "next";
import { Work_Sans } from "next/font/google";
import "./globals.css";

// Work Sans: plain zeros and equal-width digits, so prices line up in the order form.
const body = Work_Sans({ variable: "--font-body", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Kulakin: asisten kulakan toko kelontong", template: "%s | Kulakin" },
  description: "Agen AI yang menyusun belanja stok sesuai budget. Pesanan baru dikirim setelah pemilik toko menyetujui.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${body.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
