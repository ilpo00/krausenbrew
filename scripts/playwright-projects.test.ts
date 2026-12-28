import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../playwright.config";

const excluded = ["batch-v2", "nav", "nav-v2", "public-v2", "security-headers", "ui-version"];

const project = (name: string) => config.projects!.find((p) => p.name === name)!;

describe("playwright projects", () => {
  it("runs every spec in the new look except the listed ones", () => {
    const newLook = project("chromium-new-look");
    expect(newLook.testMatch).toBeUndefined();
    expect([newLook.testIgnore].flat().sort()).toEqual(excluded.map((spec) => `**/${spec}.spec.ts`).sort());
  });

  it("excludes only existing specs and runs every spec in chromium", () => {
    const specs = readdirSync(new URL("../e2e", import.meta.url));
    for (const spec of excluded) expect(specs).toContain(`${spec}.spec.ts`);
    expect(project("chromium").testMatch).toBeUndefined();
    expect(project("chromium").testIgnore).toBeUndefined();
  });

  it("sends the ui=2 cookie in the new look", () => {
    expect(project("chromium-new-look").use!.storageState).toMatchObject({
      cookies: [{ name: "ui", value: "2", domain: "localhost", path: "/" }],
    });
  });
});
