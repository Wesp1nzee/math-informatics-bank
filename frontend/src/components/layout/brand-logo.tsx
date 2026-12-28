import Link from "next/link";
import { cn } from "@/lib/utils/cn";

export function BrandLogo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="mimir — на главную"
      className={cn("mimir-logo", className)}
    >
      <svg viewBox="0 0 44 36" width="42" aria-hidden>
        <path
          d="M5 28 12 9C13.6 4.7 18.2 5.2 18.2 10L18 26C18 30 21.6 30 23 26L30 9C31.5 5 36 5 36.3 10L39 28"
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
        />
      </svg>
      mimir
    </Link>
  );
}
