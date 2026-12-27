import { describe, expect, it } from "vitest";
import { SHORTCUTS, choiceSentences, selectionsToSend, shownSelections, styleFamily } from "./selections";

const HOPPY = ["dryHop", "strength", "bitterness"];
const BODY = ["strength", "body"];
const BITTER = ["strength", "bitterness"];
const ids = (text: string) => shownSelections(text).map(({ id }) => id);
const value = (text: string, id: string) => shownSelections(text).find((item) => item.id === id)?.value;

describe("styleFamily and shownSelections", () => {
  it.each([
    ["a pale ale", "pale-ipa", HOPPY, "pale-ipa"],
    ["an IPA", "pale-ipa", HOPPY, "pale-ipa"],
    ["a hazy IPA", "hazy-ipa", HOPPY, "hazy-ipa"],
    ["a lager", "lager", BITTER, "light-lager"],
    ["a stout", "dark", BODY, "dark-stout"],
    ["a wheat beer", "wheat", BODY, "pale-ipa"],
    ["NEIPA", "hazy-ipa", HOPPY, "hazy-ipa"],
    ["a New England pale ale", "hazy-ipa", HOPPY, "hazy-ipa"],
    ["something juicy, like two IPAs in one", "hazy-ipa", HOPPY, "hazy-ipa"],
    ["a hazy wheat", "wheat", BODY, "pale-ipa"],
    ["a basic IPA", "pale-ipa", HOPPY, "pale-ipa"],
    ["an India Pale Ale", "pale-ipa", HOPPY, "pale-ipa"],
    ["an APA", "pale-ipa", HOPPY, "pale-ipa"],
    ["a wheat IPA", "pale-ipa", HOPPY, "pale-ipa"],
    ["two robust porters", "dark", BODY, "dark-stout"],
    ["a wheat stout", "dark", BODY, "dark-stout"],
    ["a Vienna lager", "lager", BITTER, "light-lager"],
    ["an autumn MÄRZEN", "lager", BITTER, "light-lager"],
    ["a German pils", "lager", BITTER, "light-lager"],
    ["a doppelbock", "lager", BITTER, "light-lager"],
    ["a hefeweizen", "wheat", BODY, "pale-ipa"],
    ["a hoppy red ale", "hoppy", HOPPY, "pale-ipa"],
    ["something nice for sauna", "unrecognised", BITTER, "pale-ipa"],
    ["a stoutly built amber with buckwheat", "unrecognised", BITTER, "pale-ipa"],
  ])("gives %s the %s family", (text, family, selections, dryHopFamily) => {
    expect(styleFamily(text)).toMatchObject({ id: family, dryHopFamily });
    expect(ids(text)).toEqual(selections);
  });

  it("covers every shortcut and never shows more than three", () => {
    expect(SHORTCUTS.map(({ text }) => text)).toEqual(["a pale ale", "an IPA", "a hazy IPA", "a lager", "a stout", "a wheat beer"]);
    for (const text of ["a dry-hopped lager", "a dry hopped stout", "a dry hopped hazy IPA", "a dryhopped saison"]) {
      expect(ids(text)[0]).toBe("dryHop");
      expect(ids(text)).toHaveLength(3);
    }
  });

  it("offers dry hop only for a hoppy style or a mention, and defaults to Out when the text rules it out", () => {
    for (const text of ["a stout", "a lager", "a dry hoppy-ish lager"]) expect(ids(text)).not.toContain("dryHop");
    for (const text of ["a dry-hopped lager", "an IPA", "a stout with dry hops"]) expect(value(text, "dryHop")).toBe("in");
    for (const text of ["an IPA without dry hopping", "an IPA, no dry hop", "a pale ale, not dry-hopped", "a lager without any dry hops"]) {
      expect(value(text, "dryHop")).toBe("out");
    }
  });

  it("shows nothing below three trimmed characters", () => {
    expect(ids("  ab ")).toEqual([]);
    expect(ids("ipa")).toEqual(HOPPY);
  });

  it("keeps a brewer's choice across a text change and sends it only while shown", () => {
    const choices = { dryHop: "out", strength: "stronger" };
    expect(selectionsToSend("an IPA", choices)).toEqual({ dryHop: "out", strength: "stronger" });
    expect(selectionsToSend("a stout", choices)).toEqual({ strength: "stronger" });
    expect(selectionsToSend("a hazy IPA", choices)).toEqual({ dryHop: "out", strength: "stronger" });
    expect(selectionsToSend("an IPA", {})).toEqual({ dryHop: "in" });
    expect(selectionsToSend("", choices)).toEqual({});
  });

  it("turns selections into one sentence each", () => {
    expect(choiceSentences({})).toEqual([]);
    expect(choiceSentences({ dryHop: "out", body: "fuller" })).toHaveLength(2);
  });
});
