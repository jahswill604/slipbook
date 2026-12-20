import type { Metadata } from "next";
import { Suspense } from "react";
import { ClerkProvider } from "@clerk/nextjs";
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
      <body className="min-h-full flex flex-col">
        {/* ClerkProvider reads the request, so it sits inside Suspense (Cache Components). */}
        <Suspense fallback={null}>
          <ClerkProvider appearance={{ variables: { colorPrimary: "#2563eb" } }}>
            {children}
          </ClerkProvider>
        </Suspense>
      </body>
    </html>
  );
}
