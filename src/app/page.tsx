import Link from "next/link";
import { Suspense } from "react";
import { Show, UserButton } from "@clerk/nextjs";
import { getBrand } from "@/config/brand";
import { ROUTES } from "@/config/routes";

const linkClass = "font-semibold text-primary underline";

export default function Home() {
  const brand = getBrand();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-3xl font-bold">{brand.name}</h1>
      <p className="text-base text-slate-500">{brand.tagline}</p>
      <Suspense fallback={null}>
        <Show when="signed-out">
          <nav aria-label="Account" className="mt-2 flex gap-4 text-base">
            <Link href={ROUTES.signIn} className={linkClass}>
              Log in
            </Link>
            <Link href={ROUTES.signUp} className={linkClass}>
              Create account
            </Link>
          </nav>
        </Show>
        <Show when="signed-in">
          <nav aria-label="Account" className="mt-2 flex items-center gap-4 text-base">
            <Link href={ROUTES.dashboard} className={linkClass}>
              Go to dashboard
            </Link>
            <UserButton />
          </nav>
        </Show>
      </Suspense>
    </main>
  );
}
