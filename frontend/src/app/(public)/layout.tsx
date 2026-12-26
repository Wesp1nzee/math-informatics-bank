import { EntryTracker } from "@/features/tutor-leads/entry-tracker";
import type { ReactNode } from "react";

import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { ScrollReveal } from "@/components/ui/scroll-reveal";

// SEO publications are read from FastAPI at request time, including on landing pages.
export const dynamic = "force-dynamic";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="focus:border-line focus:bg-surface sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-60 focus:rounded-md focus:border focus:px-4 focus:py-2 focus:shadow-lg"
      >
        Перейти к содержимому
      </a>
      <EntryTracker />
      <SiteHeader />
      <main id="main" className="relative z-[1] flex-1">
        {children}
      </main>
      <div className="relative z-[1]">
        <SiteFooter />
      </div>
      <ScrollReveal />
    </>
  );
}
