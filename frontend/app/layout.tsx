import type { Metadata } from "next";
import { Inter, Archivo } from "next/font/google";
import { SITE_ORIGIN } from "@/lib/constants/site";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  style: ["normal", "italic"],
  weight: "variable",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: "VIP Nails & Spa",
  description: "Premium Nail Salon & Spa",
  icons: {
    icon: [
      { url: "/logo.png", type: "image/png" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    shortcut: "/logo.png",
    apple: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${archivo.variable} h-full antialiased overflow-x-clip`}>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans overflow-x-clip">
        {children}
      </body>
    </html>
  );
}
