import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export const metadata: Metadata = {
  title: "Кабинет преподавателя · Основа",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function TeacherLayout({ children }: { children: ReactNode }) {
  return (
    <div className="bg-canvas text-ink min-h-dvh">
      <header className="border-line bg-surface border-b">
        <div className="mx-auto flex h-18 max-w-5xl items-center justify-between px-5">
          <BrandLogo className="h-12" />
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-12">{children}</main>
    </div>
  );
}
