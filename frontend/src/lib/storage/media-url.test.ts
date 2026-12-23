import { describe, expect, it } from "vitest";

import { resolveMediaUrl } from "@/lib/storage/media-url";

describe("resolveMediaUrl", () => {
  it("prefixes canonical media paths with the storage base", () => {
    expect(
      resolveMediaUrl("/media/fipi/x.png", "https://cdn.example.com/site-bank-media"),
    ).toBe("https://cdn.example.com/site-bank-media/media/fipi/x.png");
  });

  it("normalizes a trailing slash on the base", () => {
    expect(resolveMediaUrl("/media/x.svg", "https://cdn.example.com/")).toBe(
      "https://cdn.example.com/media/x.svg",
    );
  });

  it("keeps relative paths when storage is not configured", () => {
    expect(resolveMediaUrl("/media/x.svg", "")).toBe("/media/x.svg");
  });

  it("does not rewrite absolute URLs or non-media paths", () => {
    expect(resolveMediaUrl("https://cdn.example.com/media/x.svg", "https://cdn.example.com")).toBe(
      "https://cdn.example.com/media/x.svg",
    );
    expect(resolveMediaUrl("/images/logo.png", "https://cdn.example.com")).toBe(
      "/images/logo.png",
    );
  });
});
