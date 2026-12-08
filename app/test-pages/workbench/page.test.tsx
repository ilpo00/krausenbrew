import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkbenchTestPage from "./page";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("workbench test host", () => {
  it("calls notFound without KRAUSENBREW_TEST_PAGES=1", () => {
    vi.stubEnv("KRAUSENBREW_TEST_PAGES", "");
    expect(() => WorkbenchTestPage()).toThrow("NEXT_NOT_FOUND");
    vi.stubEnv("KRAUSENBREW_TEST_PAGES", "0");
    expect(() => WorkbenchTestPage()).toThrow("NEXT_NOT_FOUND");
  });

  it("renders the workbench with KRAUSENBREW_TEST_PAGES=1", () => {
    vi.stubEnv("KRAUSENBREW_TEST_PAGES", "1");
    const html = renderToStaticMarkup(WorkbenchTestPage());
    expect(html).toContain("<h1>Workbench</h1>");
    expect(html).toContain(">Citra pale ale</h2>");
    expect(html).toContain('type="range"');
  });
});
