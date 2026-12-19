import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import { getBrand } from "@/config/brand";

const brand = getBrand();

export const metadata: Metadata = {
  title: brand.name,
  description: brand.tagline,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
