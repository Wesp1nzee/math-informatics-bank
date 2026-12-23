import type { NextConfig } from "next";

type StorageRemotePattern = {
  protocol: "http" | "https";
  hostname: string;
  port: string;
  pathname: string;
  search: string;
};

function parseUrl(value: string | undefined): URL | null {
  if (!value?.trim()) return null;
  try {
    return new URL(value.trim());
  } catch {
    return null;
  }
}

function apiOrigin(): string | null {
  return parseUrl(process.env.NEXT_PUBLIC_API_BASE_URL)?.origin ?? null;
}

function storageOrigin(): string | null {
  return parseUrl(process.env.NEXT_PUBLIC_STORAGE_URL)?.origin ?? null;
}

function storageRemotePattern(): StorageRemotePattern | null {
  const url = parseUrl(process.env.NEXT_PUBLIC_STORAGE_URL);
  if (!url) return null;

  const pathname = url.pathname.replace(/\/+$/, "");
  return {
    protocol: url.protocol === "http:" ? "http" : "https",
    hostname: url.hostname,
    port: url.port,
    pathname: pathname ? `${pathname}/**` : "/**",
    search: "",
  };
}

function buildCsp(): string {
  const origin = apiOrigin();
  const storage = storageOrigin();
  const analyticsEnabled = Boolean(process.env.NEXT_PUBLIC_YM_ID?.trim());
  const api = origin ? ` ${origin}` : "";
  const storageSource = storage ? ` ${storage}` : "";
  const metrika = analyticsEnabled
    ? " https://mc.yandex.ru https://mc.yandex.com https://yastatic.net"
    : "";
  const maybeUnsafeEval =
    process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src 'self' 'unsafe-inline'${maybeUnsafeEval}${metrika}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${api}${metrika}${storageSource}`,
    "font-src 'self' data:",
    `connect-src 'self'${api}${metrika}`,
    `media-src 'self'${storageSource}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  cacheComponents: false,
  images: {
    remotePatterns: [storageRemotePattern()].filter(
      (pattern): pattern is StorageRemotePattern => pattern !== null,
    ),
    // Local MinIO uses localhost; allow it only for development. Production
    // storage must be a public CDN/domain so the optimizer cannot reach the
    // private network.
    dangerouslyAllowLocalIP: process.env.NODE_ENV === "development",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy-Report-Only",
            value: buildCsp(),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
