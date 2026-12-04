import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { checkIngredientTexts } from "../../lib/library/body";
import type { OwnIngredient, OwnStyle } from "../../lib/library/repository";
import { LibraryView } from "./library-view";
import { FIELD_COPY, MESSAGES, noMatches, STYLE_COPY, createdIngredient, createdStyle, numberFieldError, styleFieldError } from "./messages";

const OWN: OwnIngredient[] = [
  { id: "i1", name: "House malt", kind: "fermentable", body: { potentialPpg: 36, colourLovibond: 10, fermentable: true } },
  { id: "i2", name: "Garden hop", kind: "hop", body: { alphaAcidPercent: 6 } },
  { id: "i3", name: "House yeast", kind: "yeast", body: { attenuation: 0.78 } },
];
const STYLES: OwnStyle[] = [
  {
    id: "s1",
    name: "House pale",
    body: { ogMin: 1.044, ogMax: 1.056, fgMin: 1.008, fgMax: 1.014, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 7, abvMin: 4.5, abvMax: 5.5 },
  },
];

function render(props: { ingredients?: OwnIngredient[]; styles?: OwnStyle[]; loadFailed?: boolean } = {}) {
  return renderToStaticMarkup(
    <LibraryView
      initialIngredients={props.ingredients ?? []}
      initialStyles={props.styles ?? []}
      loadFailed={props.loadFailed ?? false}
    />,
  );
}

describe("library page", () => {
  it("shows the catalogue with a labelled search and the table columns", () => {
    const html = render();
    expect(html).toContain('<label for="library-search"');
    expect(html).toContain('id="library-search"');
    for (const column of ["Name", "Type", "Key values", "Origin"]) expect(html).toContain(`>${column}</th>`);
    expect(html).toContain(">Pilsner malt<span");
    expect(html).toContain(">Catalogue</td>");
    expect(html).toContain("typical value");
    expect(html).toContain("58 results");
  });

  it("shows own rows first with their origin and key values", () => {
    const html = render({ ingredients: OWN, styles: STYLES });
    expect(html.indexOf("House malt")).toBeLessThan(html.indexOf("Pilsner malt"));
    expect(html).toContain(">Yours</td>");
    expect(html).toContain("36\u00a0PPG");
    expect(html).toContain("19.7 EBC");
    expect(html).toContain("10.0 °L");
    expect(html).toContain("α 6.0 %");
    expect(html).toContain("Attenuation 78 %");
    expect(html).toContain("OG 1.044–1.056 · IBU 20–40");
    expect(html).toContain("5.9–13.8 EBC");
  });

  it("shows colour in EBC as the primary unit with degrees Lovibond in smaller text", () => {
    const html = render();
    expect(html).toMatch(/3\.0 EBC <span class="[^"]*small[^"]*">1\.5 °L<\/span>/);
  });

  it("shows no typical-value marker on the user's own rows and folds type and origin into the name cell", () => {
    const html = render({ ingredients: OWN });
    const own = html.slice(html.indexOf("House malt"), html.indexOf("Pilsner malt"));
    expect(own).not.toContain("typical value");
    expect(own).toContain("Fermentable · Yours");
  });

  it("invites when there is nothing of the user's own, and not otherwise", () => {
    expect(render()).toContain(MESSAGES.emptyOwn);
    expect(render({ ingredients: OWN })).not.toContain(MESSAGES.emptyOwn);
  });

  it("still shows the catalogue and a failure notice when the own data could not load", () => {
    const html = render({ loadFailed: true });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Couldn&#x27;t load your own ingredients");
    expect(html).toContain(">Pilsner malt<span");
    expect(html).not.toContain(MESSAGES.emptyOwn);
  });
});

describe("create forms", () => {
  const html = render();

  it("labels every control and uses slug ids for the regions", () => {
    expect(html).toContain('aria-labelledby="new-ingredient-title"');
    expect(html).toContain('id="new-ingredient-title"');
    expect(html).toContain('aria-labelledby="new-style-title"');
    expect(html).toContain('id="library-results-title"');
    for (const id of ["ingredient-kind", "ingredient-name", "ingredient-potentialPpg", "ingredient-colourLovibond", "style-name", "style-ogMin", "style-srmMax", "style-abvMax"]) {
      expect(html).toContain(`<label for="${id}"`);
      expect(html).toContain(`id="${id}"`);
    }
  });

  it("uses aria-disabled, never disabled, on the submit buttons", () => {
    expect(html).toContain('aria-disabled="false"');
    expect(html).not.toMatch(/\sdisabled(=|\s|>)/);
    expect(html).toContain(">Add ingredient</button>");
    expect(html).toContain(">Add style</button>");
  });

  it("asks for colour in EBC", () => {
    expect(FIELD_COPY.colourLovibond.unit).toBe("EBC");
    expect(STYLE_COPY.srm.unit).toBe("EBC");
  });

  it("starts with no notice", () => {
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('tabindex="-1"');
  });
});

describe("form validation", () => {
  it("rejects attenuation of 120 % with a message naming the range, and picks that field to focus", () => {
    const checked = checkIngredientTexts("yeast", "Own yeast", { attenuation: "120" }, true);
    expect(checked.errors.attenuation).toBe("range");
    expect(numberFieldError("attenuation", "range")).toBe("Attenuation must be above 0 and at most 100 %.");
    expect(checked.order.find((field) => checked.errors[field])).toBe("attenuation");
  });

  it("names ranges in EBC for colour and in gravity decimals for styles", () => {
    expect(numberFieldError("colourLovibond", "number")).toBe("Enter a number. Colour must be between 0 and 1182 EBC.");
    expect(styleFieldError("og", "range")).toBe("Original gravity must be between 1.000 and 1.200.");
    expect(styleFieldError("srm", "range")).toBe("Colour must be between 0 and 197 EBC.");
    expect(styleFieldError("ibu", "order")).toBe(MESSAGES.orderError);
  });
});

describe("copy", () => {
  it("gives spelling advice for an empty search", () => {
    expect(noMatches(" yest ")).toBe("Nothing matches “yest”. Check the spelling, or try another word.");
  });

  it("has no exclamation marks", () => {
    const all = [
      ...Object.values(MESSAGES),
      createdIngredient("x"),
      createdStyle("x"),
      ...Object.values(FIELD_COPY).flatMap((c) => [c.label, c.help]),
      ...Object.values(STYLE_COPY).flatMap((c) => [c.label, c.help]),
    ];
    expect(all.join("")).not.toContain("!");
  });
});
