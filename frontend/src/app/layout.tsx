import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "@fontsource-variable/onest";
import "@fontsource-variable/source-serif-4/wght-italic.css";
import "@fontsource/jetbrains-mono/500.css";
import Script from "next/script";
import type { ReactNode } from "react";

import { siteConfig } from "@/lib/constants/site";
import { themeInitScript } from "@/lib/theme";
import { YandexMetrika } from "@/lib/analytics/yandex-metrika";
import { JsonLd } from "@/components/seo/json-ld";
import { organizationJsonLd, webSiteJsonLd } from "@/lib/seo/json-ld";
import "./globals.css";
import "./brand.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: "Математика и информатика — задачи, разборы и занятия",
  description: siteConfig.description,
  applicationName: siteConfig.name,
  formatDetection: { telephone: false, address: false, email: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col" suppressHydrationWarning>
        <JsonLd data={[organizationJsonLd(), webSiteJsonLd()]} />
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
        {children}
        <YandexMetrika />
      </body>
    </html>
  );
}
