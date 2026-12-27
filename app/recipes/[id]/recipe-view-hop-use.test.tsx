import { hooksOver, mount, unmount } from "./hooks-harness";
import type { ComponentProps, ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { newRecipeBody, type HopLine, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { Field } from "./field";
import { RecipeView, type Actions } from "./recipe-view";
import { Select } from "./select";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));

afterEach(unmount);

const HOP: HopLine = { id: "h1", name: "Citra", form: "pellet", massG: 30, alphaAcidPercent: 12, use: "boil", timeMin: 60, temperatureC: null };

const START: RecipeBody = {
  ...newRecipeBody("Pale"),
  equipmentProfileId: "e1",
  fermentables: [{ id: "f1", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 3, use: "mash", fermentable: true }],
  hops: [HOP],
  yeasts: [{ id: "y1", name: "House ale", attenuation: 0.77 }],
};

type Element = ReactElement<Record<string, unknown>>;

function find(node: unknown, type: unknown, id: string): Element | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, type, id);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return null;
  const element = node as Element;
  if (element.type === type && element.props.id === id) return element;
  const name = typeof element.type === "function" ? element.type.name : "";
  if (name === "Section" || name === "LineItem") return find((element.type as (props: unknown) => unknown)(element.props), type, id);
  return find(element.props.children, type, id);
}

function open() {
  const state = { body: START };
  const actions = {
    edit: (update: (body: RecipeBody) => RecipeBody) => {
      state.body = update(state.body);
    },
  } as unknown as Actions;
  const props: ComponentProps<typeof RecipeView> = {
    body: state.body,
    styleOptions: [],
    equipment: [{ id: "e1", name: "Brew Monk", body: PRESET }],
    waterProfiles: [],
    ingredients: [],
    numbers: null,
    adding: null,
    substituting: null,
    fitting: null,
    targeting: false,
    actions,
  };
  const view = mount(RecipeView, props);
  const element = (type: unknown, id: string) => {
    props.body = state.body;
    return find(view.render(), type, id)!;
  };
  const choose = (use: HopLine["use"]) => (element(Select, "h1-use").props.onChange as (value: string) => void)(use);
  const time = () => element(Field, "h1-time");
  return { state, choose, time };
}

const ibu = (body: RecipeBody) => computeNumbers(body, PRESET)!.ibu;

describe("changing a hop's use in the editor", () => {
  it("sets 20 min and no temperature for whirlpool", () => {
    const editor = open();
    editor.choose("hopStand");
    expect(editor.state.body.hops[0]).toEqual({ ...HOP, use: "hopStand", timeMin: 20, temperatureC: null });
  });

  it("sets 0 min and no temperature for dry hop", () => {
    const editor = open();
    editor.choose("dryHop");
    expect(editor.state.body.hops[0]).toEqual({ ...HOP, use: "dryHop", timeMin: 0, temperatureC: null });
  });

  it("gives the engine's whirlpool IBU, lower than the boil one", () => {
    const editor = open();
    editor.choose("hopStand");
    const direct: RecipeBody = { ...START, hops: [{ ...HOP, use: "hopStand", timeMin: 20, temperatureC: null }] };
    expect(ibu(editor.state.body)).toBe(ibu(direct));
    expect(ibu(editor.state.body)).toBeLessThan(ibu(START));
  });

  it("remounts the Time field with the new time", () => {
    const editor = open();
    const before = editor.time();
    editor.choose("hopStand");
    const after = editor.time();
    expect(after.key).not.toBe(before.key);
    expect(after.props.initial).toBe("20");
  });

  it("keeps a time committed after the change", () => {
    const editor = open();
    editor.choose("hopStand");
    (editor.time().props.onCommit as (value: number) => void)(10);
    expect(editor.state.body.hops[0]).toMatchObject({ use: "hopStand", timeMin: 10, temperatureC: null });
  });
});
