import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ values: {} as Record<string, string> }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in jar.values ? { value: jar.values[name] } : undefined) }),
}));
vi.mock("next/font/google", () => ({ Nunito_Sans: () => ({ variable: "font" }) }));
vi.mock("./app-nav", () => ({ AppNav: () => null, AppFooter: () => null }));

import RootLayout from "./layout";

async function htmlTag(values: Record<string, string>) {
  jar.values = values;
  return renderToStaticMarkup(await RootLayout({ children: null })).match(/<html[^>]*>/)![0];
}

describe("root layout", () => {
  it.each([
    ["no cookie", {}, "1"],
    ["an invalid cookie", { ui: "v2" }, "1"],
    ["ui=2", { ui: "2" }, "2"],
  ])("sets data-ui from %s", async (_label, values, ui) => {
    const tag = await htmlTag(values as Record<string, string>);
    expect(tag).toContain(`data-ui="${ui}"`);
    expect(tag).not.toContain("data-theme");
  });

  it("still sets data-theme from the theme cookie", async () => {
    const tag = await htmlTag({ theme: "dark", ui: "2" });
    expect(tag).toContain('data-theme="dark"');
    expect(tag).toContain('data-ui="2"');
  });
});
