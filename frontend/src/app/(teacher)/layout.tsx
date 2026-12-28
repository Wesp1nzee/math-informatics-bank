import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export const metadata: Metadata = {
  title: "Кабинет преподавателя · mimir",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function TeacherLayout({ children }: { children: ReactNode }) {
  return (
    <div className="bg-canvas text-ink min-h-dvh">
      <header className="border-line border-b">
        <div className="mimir-width flex h-20 items-center justify-between">
          <BrandLogo className="h-12" />
          <ThemeToggle />
        </div>
      </header>
      <main className="mimir-width max-w-5xl py-10 md:py-16">{children}</main>
    </div>
  );
}
