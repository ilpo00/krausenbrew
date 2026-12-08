import { describe, expect, it } from "vitest";
import { NEXT_COOKIE, nextCookie, safeNext } from "./next";

describe("safeNext", () => {
  it.each([
    ["//evil.example"],
    ["/\\evil"],
    ["\\evil"],
    ["https://evil.example"],
    ["javascript:alert(1)"],
    ["/a//b"],
    ["/x:y"],
    ["/a\nb"],
    ["/a\tb"],
    ["/a\u0000b"],
    ["/a b"],
    ["/a\u007fb"],
    [""],
    [undefined],
    [null],
    [["/a"]],
  ])("rejects %j", (value) => {
    expect(safeNext(value)).toBe("/recipes");
  });

  it("keeps a same-origin path", () => {
    expect(safeNext("/starters/citra-pale-ale?start=1")).toBe("/starters/citra-pale-ale?start=1");
    expect(safeNext("/recipes/abc")).toBe("/recipes/abc");
  });
});

describe("nextCookie", () => {
  it("encodes the validated next for /auth/callback, Secure on https", () => {
    expect(NEXT_COOKIE).toBe("kb_next");
    expect(nextCookie("/starters/x?start=1", true)).toBe(
      "kb_next=%2Fstarters%2Fx%3Fstart%3D1; Path=/auth/callback; Max-Age=600; SameSite=Lax; Secure",
    );
    expect(nextCookie("//evil", false)).toBe("kb_next=%2Frecipes; Path=/auth/callback; Max-Age=600; SameSite=Lax");
  });
});
