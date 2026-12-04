import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

const BREW_DAY = "app/batches/[id]/brew-day/probe.tsx";
const RECIPES = "app/recipes/[id]/probe.tsx";

async function restricted(source: string, filePath: string) {
  const [result] = await eslint.lintText(`import x from "${source}";\nexport default x;\n`, { filePath });
  return result.messages.filter((message) => message.ruleId === "no-restricted-imports");
}

describe("brew-day isolation", () => {
  it.each([
    ["a recipe module", "../../../recipes/[id]/save-status"],
    ["the batch view", "../../batch-view"],
    ["the batch editor", "../../batch-editor"],
    ["a math module", "./math"],
  ])("rejects %s inside the brew-day folder", async (_name, source) => {
    expect(await restricted(source, BREW_DAY)).toHaveLength(1);
  });

  it("rejects the brew-day folder inside the recipes folder", async () => {
    expect(await restricted("../../batches/[id]/brew-day/checklist", RECIPES)).toHaveLength(1);
  });

  it("still rejects a math import inside the recipes folder", async () => {
    expect(await restricted("./math", RECIPES)).toHaveLength(1);
  });

  it.each(["@krausenbrew/brew-calc", "@krausenbrew/catalog", "../../../../lib/batch/brew-day", "./local", "../../../tokens.css", "react"])(
    "allows %s inside the brew-day folder",
    async (source) => {
      expect(await restricted(source, BREW_DAY)).toEqual([]);
    },
  );
});
