const RAW_STORAGE_URL = process.env.NEXT_PUBLIC_STORAGE_URL?.trim() ?? "";

export const STORAGE_URL = RAW_STORAGE_URL.replace(/\/+$/, "");

/**
 * Prefix canonical /media/... paths with the public object-storage base.
 * Absolute URLs and non-media paths are returned unchanged, so the same
 * content keeps working with local public/media during development.
 */
export function resolveMediaUrl(src: string, base = STORAGE_URL): string {
  if (!src.startsWith("/media/")) return src;
  const normalizedBase = base.trim().replace(/\/+$/, "");
  if (!normalizedBase) return src;
  return `${normalizedBase}${src}`;
}
