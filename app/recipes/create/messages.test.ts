import { describe, expect, it } from "vitest";
import type { Finding } from "../../../lib/recipe-gen/assemble";
import { GENERIC_ERROR, NOT_SWITCHED_ON, findingText, generateErrorMessage } from "./messages";

const FINDINGS: Finding[] = [
  { kind: "unresolved", line: "fermentable", id: "roast-barley", matches: ["roasted-barley", "black-barley"] },
  { kind: "unresolved-style", id: "style-1" },
  { kind: "solver-null", solver: "ibu" },
  { kind: "not-computed" },
  { kind: "target-miss", target: "ebc", aimed: 3, computed: 70.4 },
  { kind: "dms", pilsPercent: 90, boilTimeMin: 30 },
  { kind: "drier-than-yeast", yeastPercent: 75, effectivePercent: 85.1 },
];

describe("findingText", () => {
  it.each(FINDINGS.map((finding) => [finding.kind, finding] as const))("gives a plain sentence for %s", (_kind, finding) => {
    const text = findingText(finding);
    expect(text).toMatch(/^[A-Z].*\.$/);
    expect(text).not.toContain("undefined");
    expect(text).not.toContain(finding.kind);
  });

  it("names the target and both values for a target miss", () => {
    expect(findingText({ kind: "target-miss", target: "ebc", aimed: 3, computed: 70.4 })).toBe(
      "Colour misses its target: aimed at 3.0 EBC, computed 70.4 EBC.",
    );
    expect(findingText({ kind: "target-miss", target: "og", aimed: 1.045, computed: 1.0512 })).toBe(
      "OG misses its target: aimed at 1.045, computed 1.051.",
    );
  });

  it("names the id and its close matches for an unresolved line", () => {
    const text = findingText(FINDINGS[0]);
    expect(text).toContain('"roast-barley"');
    expect(text).toContain("roasted-barley, black-barley");
    expect(findingText({ kind: "unresolved", line: "hop", id: "zzz", matches: [] })).toContain("No close matches.");
  });
});

describe("findingText for drier-than-yeast", () => {
  it("starts with the required sentence and gives both percentages", () => {
    const text = findingText({ kind: "drier-than-yeast", yeastPercent: 75, effectivePercent: 85.1 });
    expect(text.startsWith("Mash schedule makes this finish drier than the yeast's rated attenuation.")).toBe(true);
    expect(text).toContain("75 %");
    expect(text).toContain("85 %");
  });
});

describe("generateErrorMessage", () => {
  it.each([
    ["daily_limit", "You've reached today's limit of 20 drafts. Try again tomorrow."],
    ["global_limit", "The recipe creator has reached its monthly limit. Try again later."],
    ["model_timeout", "The creator took too long to write a draft. Try again."],
    ["model_failed", "The creator couldn't write a usable draft. Rephrase your description and try again."],
    ["invalid_intent", "The creator couldn't write a usable draft. Rephrase your description and try again."],
    ["unauthenticated", "Your session has ended. Sign in again, then generate."],
    ["not_configured", "The recipe creator is not switched on yet."],
    ["load_failed", GENERIC_ERROR],
  ])("maps %s to its message", (error, message) => {
    expect(generateErrorMessage({ error })).toBe(message);
  });

  it("gives invalid_intent the unusable-draft text even with problems", () => {
    expect(generateErrorMessage({ error: "invalid_intent", problems: [{ path: "targets.og", message: "Too high." }] })).toBe(
      generateErrorMessage({ error: "model_failed" }),
    );
  });

  it("gives every failure a retry hint except not_configured", () => {
    for (const error of ["model_timeout", "model_failed", "invalid_intent"]) {
      expect(generateErrorMessage({ error }).toLowerCase()).toContain("try again");
    }
    expect(generateErrorMessage({ error: "not_configured" })).toBe("The recipe creator is not switched on yet.");
    expect(generateErrorMessage({ error: "not_configured" }).toLowerCase()).not.toContain("try again");
  });

  it("lists each invalid_request problem with its path", () => {
    const text = generateErrorMessage({
      error: "invalid_request",
      problems: [
        { path: "boilTimeMin", message: "Must be whole minutes from 30 to 90." },
        { path: "", message: "Must be a JSON body." },
      ],
    });
    expect(text).toBe("Check the form. boilTimeMin: Must be whole minutes from 30 to 90. Must be a JSON body.");
  });

  it("gives the generic message for a network failure or an unknown body", () => {
    expect(GENERIC_ERROR).toMatch(/^Something went wrong/);
    expect(generateErrorMessage(null)).toBe(GENERIC_ERROR);
    expect(generateErrorMessage("oops")).toBe(GENERIC_ERROR);
    expect(generateErrorMessage({ error: "toString" })).toBe(GENERIC_ERROR);
    expect(NOT_SWITCHED_ON).toBe("The recipe creator is not switched on yet.");
  });
});
