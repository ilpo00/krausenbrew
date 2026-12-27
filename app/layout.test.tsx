import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ values: {} as Record<string, string> }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in jar.values ? { value: jar.values[name] } : undefined) }),
}));
const fonts = vi.hoisted(() => ({ gabarito: [] as unknown[] }));
vi.mock("next/font/google", () => ({
  Nunito_Sans: () => ({ variable: "font" }),
  Gabarito: (options: unknown) => {
    fonts.gabarito.push(options);
    return { variable: "gabarito-font" };
  },
}));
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

  it("loads Gabarito without preloading it", () => {
    expect(fonts.gabarito).toEqual([
      { subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-gabarito", display: "swap", preload: false },
    ]);
  });

  it.each([
    ["no cookie", {}, "font"],
    ["ui=1", { ui: "1" }, "font"],
    ["ui=2", { ui: "2" }, "font gabarito-font"],
  ])("sets the font classes for %s", async (_label, values, classes) => {
    expect(await htmlTag(values as Record<string, string>)).toContain(`class="${classes}"`);
  });

  it("still sets data-theme from the theme cookie", async () => {
    const tag = await htmlTag({ theme: "dark", ui: "2" });
    expect(tag).toContain('data-theme="dark"');
    expect(tag).toContain('data-ui="2"');
  });
});
