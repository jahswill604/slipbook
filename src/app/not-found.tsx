import Link from "next/link";
import { ErrorView } from "@/components/feedback/error-view";
import { ROUTES } from "@/config/routes";

export default function NotFound() {
  return (
    <ErrorView
      title="Page not found"
      description="The page you are looking for does not exist or may have moved."
    >
      <Link
        href={ROUTES.home}
        className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 text-base font-semibold text-white hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        Go to home
      </Link>
    </ErrorView>
  );
}
