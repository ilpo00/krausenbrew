import { catalog } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hooksOver, mount, unmount } from "../../../recipes/[id]/hooks-harness";
import { START_FAILED, StartIngredientButton, StartIngredientButtonView } from "./start-button";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
const start = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
vi.mock("../../../../lib/outbox/browser", () => ({ getOutbox: () => null }));
vi.mock("../../../../lib/recipe/start-ingredient", () => ({ startFromIngredient: start.run }));

afterEach(() => {
  unmount();
  nav.replace.mockReset();
  start.run.mockReset();
});

const item = catalog.find((entry) => entry.type === "hop")!;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const noop = () => {};

describe("Start a recipe with this button", () => {
  it("renders one focusable alert with the retry text when starting failed", () => {
    const html = renderToStaticMarkup(<StartIngredientButtonView busy={false} failed onStart={noop} />);
    expect(START_FAILED).toBe("Couldn't start a recipe with this ingredient. Give it another go.");
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toMatch(/<p tabindex="-1" role="alert"[^>]*>Couldn&#x27;t start a recipe with this ingredient. Give it another go.<\/p>/);
    expect(html).not.toContain("aria-disabled");
  });

  it("is aria-disabled while busy and shows no alert", () => {
    const html = renderToStaticMarkup(<StartIngredientButtonView busy failed={false} onStart={noop} />);
    expect(html).toMatch(/<button type="button"[^>]*aria-disabled="true"[^>]*>Start a recipe with this<\/button>/);
    expect(html).not.toContain('role="alert"');
  });

  it("renders the label it is given, and Start a recipe with this without one", () => {
    expect(renderToStaticMarkup(<StartIngredientButtonView busy={false} failed={false} onStart={noop} />)).toMatch(
      /<button type="button"[^>]*>Start a recipe with this<\/button>/,
    );
    expect(renderToStaticMarkup(<StartIngredientButtonView busy={false} failed={false} onStart={noop} label="Start a recipe with Citra" />)).toMatch(
      /<button type="button"[^>]*>Start a recipe with Citra<\/button>/,
    );
  });
});

describe("Start a recipe with this auto start", () => {
  it("starts exactly once on mount and routes to the new recipe", async () => {
    start.run.mockResolvedValue("r-1");
    const view = mount(StartIngredientButton, { userId: "u1", item, autoStart: true });
    view.render();
    view.flushEffects();
    view.render();
    view.flushEffects();
    await settle();
    expect(start.run).toHaveBeenCalledTimes(1);
    expect(start.run.mock.calls[0][1]).toBe(item);
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledWith("/recipes/r-1");
  });

  it("shows the alert and replaces the URL with the clean ingredient path when it fails", async () => {
    start.run.mockRejectedValue(new Error("nope"));
    const view = mount(StartIngredientButton, { userId: "u1", item, autoStart: true });
    view.render();
    view.flushEffects();
    await settle();
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledWith(`/ingredients/${item.type}/${item.id}`);
    expect(renderToStaticMarkup(view.render())).toContain('role="alert"');
  });

  it("does not start on mount without autoStart", async () => {
    const view = mount(StartIngredientButton, { userId: "u1", item });
    view.render();
    view.flushEffects();
    await settle();
    expect(start.run).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
