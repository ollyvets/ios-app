import { describe, it, expect } from "vitest";
import { pickExtension } from "@/lib/compress";

describe("pickExtension", () => {
  it("lowercases extension from a filename", () => {
    expect(pickExtension("dress.JPG")).toBe("jpg");
  });

  it("returns fallback when extension is missing", () => {
    expect(pickExtension("dress")).toBe("jpg");
  });

  it("returns fallback when extension is suspiciously long", () => {
    expect(pickExtension("dress.thisisnotanextension")).toBe("jpg");
  });

  it("honors a custom fallback", () => {
    expect(pickExtension("dress", "png")).toBe("png");
  });

  it("handles multi-dot filenames", () => {
    expect(pickExtension("my.dress.v2.png")).toBe("png");
  });
});
