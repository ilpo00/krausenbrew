import { describe, expect, it } from "vitest";
import { FIXTURES } from "./fixtures";
import { DESCRIPTION_LIMIT, RATIONALE_LIMIT, removeFigures, shorten } from "./rationale";

describe("removeFigures", () => {
  it("keeps exactly the wording-only sentences of a mixed rationale, in order", () => {
    const text = [
      "Pale malt makes a clean base.",
      "It lands near 4.2% ABV.",
      "Cascade brings citrus.",
      "We aim for a target OG of 1.042.",
      "Expect mid-30s IBU.",
      "A clean yeast stays out of the way.",
      "Mash at 66 C for body.",
    ].join(" ");
    expect(removeFigures(text)).toBe("Pale malt makes a clean base. Cascade brings citrus. A clean yeast stays out of the way.");
  });

  it.each([
    "It lands near 4.2% ABV.",
    "About 80 percent of the grist is pale.",
    "Ten per cent is wheat.",
    "It should finish at 1.010.",
    "It starts at 12 °P.",
    "Around 12 Plato to begin.",
    "Expect EBC 25 in the glass.",
    "Expect EBC25 in the glass.",
    "It sits at SG1.042 then.",
    "Aim for 34 IBU.",
    "IBU: about 34.",
    "An OG of 1.042 suits it.",
    "ABV lands near 4.",
    "Expect mid-30s IBU.",
    "SRM stays around 6.",
    "A colour of 25 works.",
    "Gravity of 40 points.",
    "Mash at 152 °F.",
    "Mash at 66 C.",
    "Mash at 66C.",
    "Mash in the mid-60s °C.",
    "Hold 80° during the stand.",
    "Ferment at 19 degrees.",
    "Hold it at 66 Celsius.",
    "Mash at 66℃ today.",
    "Sized for 23 L.",
    "A 23-litre batch.",
    "Makes 5 gallons.",
    "Takes 500 ml of starter.",
    "Uses 5 kg of malt.",
    "Add 50 g late.",
    "Add 2 oz late.",
    "About 11 lb of grain.",
    "Dry hop at 4 g/L.",
    "It has 80% pale malt.",
  ])("removes a sentence with a figure in digits: %s", (sentence) => {
    expect(removeFigures(`Keep this. ${sentence} And this.`)).toBe("Keep this. And this.");
  });

  it.each([
    "It is about four percent.",
    "Expect thirty IBU.",
    "Mash at sixty-six degrees.",
    "It makes twenty-three litres.",
    "Aim for the mid thirties for bitterness.",
    "A hundred grams of late hops.",
  ])("removes a sentence with a spelled-out figure: %s", (sentence) => {
    expect(removeFigures(sentence)).toBe("");
  });

  it.each([
    "Cascade goes in at 15 minutes for flavour.",
    "Magnum boils for 60 min for bitterness.",
    "Give it ten to fourteen days.",
    "US-05 ferments clean.",
    "US-05 keeps the colour and bitterness in front.",
    "WLP001 suits this gravity.",
    "2-row malt keeps it light.",
    "Two-row malt keeps the colour pale.",
    "A high mash temperature leaves more body.",
    "Low alcohol and a gentle bitterness suit a session.",
  ])("keeps a sentence without a figure: %s", (sentence) => {
    expect(removeFigures(sentence)).toBe(sentence);
  });

  it("splits on newlines and not on decimal points", () => {
    expect(removeFigures("Keep this\nIt lands near 4.2% ABV\nAnd this")).toBe("Keep this And this");
  });

  it("returns an empty string when every sentence has a figure", () => {
    expect(removeFigures("Aim for 34 IBU. Mash at 66 C!")).toBe("");
  });

  it("returns a clean multi-sentence rationale unchanged", () => {
    const text = "  Pale malt first.\n\nThen a late hop?  Yes, for aroma. ";
    expect(removeFigures(text)).toBe(text);
  });

  it.each(Object.entries(FIXTURES))("leaves the fixture rationale of %s as it is", (_prompt, intent) => {
    expect(intent.rationale).not.toBe("");
    expect(removeFigures(intent.rationale)).toBe(intent.rationale);
  });
});

describe("shorten", () => {
  it("keeps the first three sentences of a description", () => {
    expect(shorten("First one. Second one! Third one? Fourth one. Fifth one.", DESCRIPTION_LIMIT)).toBe("First one. Second one! Third one?");
    expect(shorten("First one.\n\nSecond one.\n\nThird one.\n\nFourth one.", DESCRIPTION_LIMIT)).toBe("First one. Second one. Third one.");
  });

  it("keeps whole sentences within 400 characters", () => {
    const sentence = `${"A".repeat(149)}.`;
    expect(shorten([sentence, sentence, sentence].join(" "), RATIONALE_LIMIT)).toBe(`${sentence} ${sentence}`);
    const exact = `${"A".repeat(199)}. ${"B".repeat(198)}.`;
    expect(exact).toHaveLength(400);
    expect(shorten(`${exact} More.`, RATIONALE_LIMIT)).toBe(exact);
  });

  it("cuts a single over-long sentence at a word end with an ellipsis within 400", () => {
    const text = `Malt, ${"hops and yeast, ".repeat(40)}done.`;
    const short = shorten(text, RATIONALE_LIMIT);
    expect(short.length).toBeLessThanOrEqual(400);
    expect(short).toMatch(/(hops|and|yeast)…$/);
    expect(text.startsWith(short.slice(0, -1))).toBe(true);
    expect(shorten("a".repeat(500), RATIONALE_LIMIT)).toBe(`${"a".repeat(399)}…`);
  });

  it("does not split at a decimal point", () => {
    const text = "It rests for 1.5 hours. Then it cools. Then it ferments.";
    expect(shorten(text, DESCRIPTION_LIMIT)).toBe(text);
    expect(shorten(`${text} Then it is done.`, DESCRIPTION_LIMIT)).toBe(text);
  });

  it.each(["", "One short sentence.", "  Pale malt first.\n\nThen a late hop. "])("leaves short text unchanged: %j", (text) => {
    expect(shorten(text, DESCRIPTION_LIMIT)).toBe(text);
    expect(shorten(text, RATIONALE_LIMIT)).toBe(text);
  });
});

describe("yeast products in a rationale", () => {
  it("keeps a sentence naming products by their codes", () => {
    const sentence = "Yeast to buy: SafLager W-34/70, WLP830 or Wyeast 2124.";
    expect(removeFigures(sentence)).toBe(sentence);
  });
});
