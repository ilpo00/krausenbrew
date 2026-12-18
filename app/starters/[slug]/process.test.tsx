import { starters } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { starterToBody } from "../../../lib/recipe/starter";
import { Process, processRows } from "./process";

const { fermentationSteps: _steps, ...body } = starterToBody(starters[0]);

describe("Process", () => {
  it("lists mash and boil only when the body has no fermentation steps", () => {
    expect(processRows(body).map((row) => row.id)).toEqual(["mash-temperature", "boil-time"]);
    expect(renderToStaticMarkup(<Process body={body} />)).not.toContain("Fermentation");
  });

  it("lists each fermentation step with its name, temperature and days", () => {
    const withSteps = {
      ...body,
      fermentationSteps: [
        { id: "s1", name: "Primary", temperatureC: 19, days: 10 },
        { id: "s2", name: "Cold crash", temperatureC: 2, days: 1 },
      ],
    };
    const html = renderToStaticMarkup(<Process body={withSteps} />);
    expect(html).toContain('data-testid="process-fermentation-1">Primary: 19 °C for 10 days<');
    expect(html).toContain('data-testid="process-fermentation-2">Cold crash: 2 °C for 1 day<');
  });
});
