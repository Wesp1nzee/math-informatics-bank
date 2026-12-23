"use client";

import { ArrowUpRight, ChevronDown, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { MobileNav } from "@/components/layout/mobile-nav";
import { REQUEST_PATH } from "@/features/tutor-leads/content";
import { mainNav, subjectNav } from "@/lib/constants/navigation";
import { getThemePreference, setThemePreference } from "@/lib/theme";

export function SiteHeader() {
  const menu = useRef<HTMLDetailsElement>(null);
  function close() {
    if (menu.current) menu.current.open = false;
  }
  return (
    <header className="mimir-header">
      <nav className="mimir-width" aria-label="Основная навигация">
        <BrandLogo />
        <div className="mimir-links">
          <details
            ref={menu}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) close();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                close();
                menu.current?.querySelector("summary")?.focus();
              }
            }}
          >
            <summary>
              Предметы <ChevronDown size={16} />
            </summary>
            <div>
              {subjectNav.map((item) => (
                <Link key={item.href} href={item.href} onClick={close}>
                  {item.label}
                </Link>
              ))}
            </div>
          </details>
          {mainNav.map((item) => (
            <Link key={item.href} href={item.href}>
              {item.label}
            </Link>
          ))}
          <Link href="/diagnostika">Диагностика</Link>
        </div>
        <div className="mimir-actions">
          <button
            type="button"
            aria-label="Сменить тему"
            onClick={() =>
              setThemePreference(getThemePreference() === "light" ? "dark" : "light")
            }
          >
            <Moon size={20} />
            <Sun size={20} />
          </button>
          <Link href={REQUEST_PATH}>
            Пробное занятие <ArrowUpRight size={18} />
          </Link>
          <div className="mimir-mobile">
            <MobileNav />
          </div>
        </div>
      </nav>
    </header>
  );
}
