import Link from "next/link";
import { getBrand } from "@/config/brand";
import { ROUTES } from "@/config/routes";

export default function Home() {
  const brand = getBrand();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-3xl font-bold">{brand.name}</h1>
      <p className="text-base text-slate-500">{brand.tagline}</p>
      <nav aria-label="Account" className="mt-2 flex gap-4 text-base">
        <Link href={ROUTES.login} className="font-semibold text-primary underline">
          Log in
        </Link>
        <Link href={ROUTES.register} className="font-semibold text-primary underline">
          Create account
        </Link>
      </nav>
    </main>
  );
}
