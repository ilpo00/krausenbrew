import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ client: true, user: null as { id: string } | null, ui: undefined as string | undefined }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "ui" && auth.ui !== undefined ? { value: auth.ui } : undefined) }),
}));
vi.mock("../lib/supabase/server", () => ({
  createClient: async () =>
    auth.client ? { auth: { getUser: async () => ({ data: { user: auth.user } }) } } : null,
}));

import { AppFooter, AppNav } from "./app-nav";

async function render() {
  return renderToStaticMarkup(
    <>
      {await AppNav()}
      {await AppFooter()}
    </>,
  );
}

describe("app nav", () => {
  beforeEach(() => {
    auth.client = true;
    auth.user = null;
    auth.ui = undefined;
  });

  it("shows the Main nav with Starters and Account and no public bar or footer when signed in", async () => {
    auth.user = { id: "u1" };
    const html = await render();
    expect(html).toContain('aria-label="Main"');
    expect(html).toMatch(/href="\/starters"[^>]*>Starters</);
    expect(html).toMatch(/href="\/account"[^>]*>Account</);
    expect(html).not.toContain('aria-label="Site"');
    expect(html).not.toContain("<footer");
    expect(html).not.toContain("New look");
  });

  it.each([
    ["unchecked with no cookie", undefined, false],
    ["checked with ui=2", "2", true],
  ])("renders the footer New look checkbox %s when signed out", async (_label, ui, checked) => {
    auth.ui = ui;
    const boxes = (await render()).match(/<input type="checkbox"[^>]*>/g);
    expect(boxes).toHaveLength(1);
    expect(boxes![0].includes("checked")).toBe(checked);
  });

  it("shows the Site nav and the footer when signed out", async () => {
    const html = await render();
    expect(html).toContain('aria-label="Site"');
    expect(html).toContain("<footer");
    expect(html).not.toContain('aria-label="Main"');
    expect(html).not.toContain('href="/account"');
  });

  it("shows the Site nav and the footer without Supabase", async () => {
    auth.client = false;
    const html = await render();
    expect(html).toContain('aria-label="Site"');
    expect(html).toContain("<footer");
    expect(html).not.toContain('aria-label="Main"');
    expect(html).not.toContain('href="/account"');
  });
});
