import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { newRecipeBody, validateRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import { TasteSection, tasteId } from "./taste-section";

type NodeProps = { id?: string; value?: string; children?: ReactNode; onChange?: (value: string) => void };

function find(node: ReactNode, id: string): ReactElement<NodeProps> | null {
  if (Array.isArray(node)) return node.reduce<ReactElement<NodeProps> | null>((found, child) => found ?? find(child, id), null);
  if (!isValidElement<NodeProps>(node)) return null;
  return node.props.id === id ? node : find(node.props.children, id);
}

function session(initial: RecipeBody) {
  let current = initial;
  const modes: string[] = [];
  const edit = (update: (body: RecipeBody) => RecipeBody, mode: string) => {
    modes.push(mode);
    current = update(current);
  };
  const tree = () => TasteSection({ body: current, edit });
  return {
    body: () => current,
    modes,
    html: () => renderToStaticMarkup(<TasteSection body={current} edit={edit} />),
    pick: (key: Parameters<typeof tasteId>[0], value: string) => find(tree(), tasteId(key))!.props.onChange!(value),
  };
}

describe("recipe editor Taste section", () => {
  it("lists five labelled selects from Not set to 5", () => {
    const html = session(newRecipeBody("x")).html();
    expect(html).toContain(">Taste</h2>");
    for (const label of ["Bitterness", "Sweetness", "Body", "Fruitiness", "Roast"]) {
      expect(html).toContain(`>${label}</label>`);
    }
    expect(html.match(/<select/g)).toHaveLength(5);
    expect(html.match(/<option value="" selected="">Not set<\/option>/g)).toHaveLength(5);
    expect(html.match(/<option value="5">5<\/option>/g)).toHaveLength(5);
  });

  it("sets, changes and clears a scale and the edit reaches the saved body", () => {
    const s = session(newRecipeBody("x"));
    s.pick("bitterness", "4");
    expect(s.body().taste).toEqual({ bitterness: 4 });
    expect(s.html()).toMatch(/<option value="4" selected="">4<\/option>/);
    s.pick("roast", "2");
    s.pick("bitterness", "5");
    expect(s.body().taste).toEqual({ bitterness: 5, roast: 2 });
    expect(validateRecipeBody(s.body())).toBe(true);
    s.pick("bitterness", "");
    expect(s.body().taste).toEqual({ roast: 2 });
    s.pick("roast", "");
    expect("taste" in s.body()).toBe(false);
    expect(validateRecipeBody(s.body())).toBe(true);
    expect(s.modes.every((mode) => mode === "now")).toBe(true);
  });
});
