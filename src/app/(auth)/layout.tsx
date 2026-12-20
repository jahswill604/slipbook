import type { ReactNode } from "react";
import { getBrand } from "@/config/brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
  const brand = getBrand();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <p className="text-2xl font-bold text-foreground">{brand.name}</p>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
