import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { catalog, fermentables, hops, searchCatalog, yeasts } from "../src/index";
import { UNVERIFIED_BASIS_PREFIX, engineProblems, licenceRows, provenanceProblems, statusProblems, unlistedFiles } from "./checks";

const ROOT = join(import.meta.dirname, "../../..");
const DATA_DIR = join(ROOT, "packages/catalog/data");
const LICENCE_DOC = readFileSync(join(ROOT, "docs/phase-2/ingredient-data-sources.md"), "utf8");
const DATA_FILES = readdirSync(DATA_DIR).filter((name) => name.endsWith(".json")).map((name) => `packages/catalog/data/${name}`);
const STARTERS_FILE = "packages/catalog/data/starters.json";
const FILES = DATA_FILES.filter((file) => file !== STARTERS_FILE);

type Dataset = { schema_version: number; dataset: string; items: Record<string, unknown>[] };
const load = (file: string): Dataset => JSON.parse(readFileSync(join(ROOT, file), "utf8"));
const allData: Dataset[] = DATA_FILES.map(load);
const datasets: Dataset[] = FILES.map(load);

describe("licence table", () => {
  it("lists every data file with a status that matches its rows", () => {
    expect(DATA_FILES).toContain(STARTERS_FILE);
    expect(unlistedFiles(DATA_FILES, LICENCE_DOC)).toEqual([]);
    allData.forEach((d, index) => expect(statusProblems(DATA_FILES[index], LICENCE_DOC, d.items)).toEqual([]));
  });

  it("marks files with unverified rows authored-unverified, never verified", () => {
    const statuses = licenceRows(LICENCE_DOC).filter((row) => DATA_FILES.includes(row.file));
    expect(statuses.map((row) => row.file).sort()).toEqual([...DATA_FILES].sort());
    expect(statuses.every((row) => row.status === "authored-unverified")).toBe(true);
    expect(allData.every((d) => d.items.every((item) => item.verified === false))).toBe(true);
  });

  it("fails for a starters file with no row and passes with the committed authored-unverified row", () => {
    const withoutStarters = LICENCE_DOC.split("\n").filter((line) => !line.includes(`\`${STARTERS_FILE}\``)).join("\n");
    expect(unlistedFiles(DATA_FILES, withoutStarters)).toEqual([STARTERS_FILE]);
    expect(unlistedFiles([STARTERS_FILE], LICENCE_DOC)).toEqual([]);
    expect(licenceRows(LICENCE_DOC).find((row) => row.file === STARTERS_FILE)?.status).toBe("authored-unverified");
  });

  it("fails when a file claims verified but has unverified rows, or the reverse", () => {
    const file = FILES[0];
    const claimed = `| \`${file}\` | source | verified |`;
    expect(statusProblems(file, claimed, [{ verified: false }])).toHaveLength(1);
    const honest = `| \`${file}\` | source | authored-unverified |`;
    expect(statusProblems(file, honest, [{ verified: true }])).toHaveLength(1);
    expect(statusProblems(file, honest, [{ verified: false }])).toEqual([]);
  });

  it("fails on a data file with no verified row, naming it", () => {
    expect(unlistedFiles([...FILES, "packages/catalog/data/copy.json"], LICENCE_DOC)).toEqual(["packages/catalog/data/copy.json"]);
    const draft = "| `packages/catalog/data/x.json` | source | draft |";
    expect(licenceRows(draft)).toEqual([{ file: "packages/catalog/data/x.json", status: "draft" }]);
    expect(unlistedFiles(["packages/catalog/data/x.json"], draft)).toEqual(["packages/catalog/data/x.json"]);
    expect(unlistedFiles(["packages/catalog/data/x.json"], "| `packages/catalog/data/x.json` | source | authored-unverified |")).toEqual([]);
  });
});

describe("datasets", () => {
  it("are exactly the three ingredient files", () => {
    expect(FILES).toHaveLength(3);
    expect(datasets.map((d) => d.dataset).sort()).toEqual(["fermentables", "hops", "yeasts"]);
  });

  it.each(datasets.map((d) => [d.dataset, d] as const))("%s has a schema version, a name and items", (_name, d) => {
    expect(d.schema_version).toBe(1);
    expect(d.items.length).toBeGreaterThan(0);
  });

  it.each(datasets.map((d) => [d.dataset, d] as const))("%s: every item has provenance, no Grainfather URL", (_name, d) => {
    for (const item of d.items) expect(provenanceProblems(item), String(item.id)).toEqual([]);
  });

  it.each(datasets.map((d) => [d.dataset, d] as const))("%s: every item passes the engine validator", (name, d) => {
    for (const item of d.items) expect(engineProblems(name, item), String(item.id)).toEqual([]);
  });

  it.each(datasets.map((d) => [d.dataset, d] as const))("%s: ids are unique slugs and descriptions are present", (_name, d) => {
    const ids = d.items.map((item) => item.id as string);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of d.items) {
      expect(item.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(String(item.name).length).toBeGreaterThan(0);
      expect(String(item.description).length).toBeGreaterThan(0);
      expect(String(item.retrieved_at)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("stays within the intake ceilings", () => {
    expect(fermentables.length).toBeLessThanOrEqual(25);
    expect(hops.length).toBeLessThanOrEqual(25);
    expect(yeasts.length).toBeLessThanOrEqual(15);
  });

  it("includes lactose and maltodextrin as unfermentable and at least two sugars", () => {
    for (const id of ["lactose", "maltodextrin"]) {
      expect(fermentables.find((item) => item.id === id)?.fermentable).toBe(false);
    }
    expect(fermentables.filter((item) => item.category === "sugar").length).toBeGreaterThanOrEqual(2);
    expect(fermentables.filter((item) => item.fermentable === false).map((item) => item.id).sort()).toEqual(["lactose", "maltodextrin"]);
  });

  it("keeps ranges around the typical value", () => {
    for (const hop of hops) {
      expect(hop.alphaMinPercent).toBeLessThanOrEqual(hop.alphaAcidPercent);
      expect(hop.alphaAcidPercent).toBeLessThanOrEqual(hop.alphaMaxPercent);
    }
    for (const yeast of yeasts) {
      expect(yeast.attenuationMin).toBeLessThanOrEqual(yeast.attenuation);
      expect(yeast.attenuation).toBeLessThanOrEqual(yeast.attenuationMax);
    }
  });
});

describe("the checks fail on bad rows", () => {
  const HOST = ["Grain", "father.com"].join("");
  const good = { source_name: "n", source_url: "https://example.org/a", retrieved_at: "2026-12-04", basis: "b", verified: true };

  it("accepts a good row", () => {
    expect(provenanceProblems(good)).toEqual([]);
  });

  it("rejects an empty source_url", () => {
    expect(provenanceProblems({ ...good, source_url: "" })).toEqual(["source_url is empty"]);
  });

  it("rejects a forbidden-host URL in any case", () => {
    expect(provenanceProblems({ ...good, source_url: `https://${HOST}/x` })).toEqual(["source_url uses a forbidden host"]);
    expect(provenanceProblems({ ...good, source_url: `https://app.${HOST.toLowerCase()}/x` })).toHaveLength(1);
  });

  it("rejects missing source_name, retrieved_at and basis", () => {
    expect(provenanceProblems({ source_url: good.source_url, verified: true })).toEqual([
      "source_name is empty",
      "retrieved_at is empty",
      "basis is empty",
    ]);
  });

  it("rejects a verified row that cites only a homepage", () => {
    expect(provenanceProblems({ ...good, source_url: "https://example.org/" })).toEqual(["a verified row cites a homepage, not a page"]);
    expect(provenanceProblems({ ...good, source_url: "https://example.org" })).toHaveLength(1);
    expect(provenanceProblems({ ...good, source_url: "https://example.org/", verified: false, basis: `${UNVERIFIED_BASIS_PREFIX} x` })).toEqual([]);
  });

  it("rejects a row without the verified flag", () => {
    const { verified: _flag, ...unflagged } = good;
    void _flag;
    expect(provenanceProblems(unflagged)).toEqual(["verified is missing"]);
  });

  it("rejects an unverified row that does not say so, and a verified row that still does", () => {
    expect(provenanceProblems({ ...good, verified: false })).toEqual(["an unverified row must say so in basis"]);
    expect(provenanceProblems({ ...good, basis: `${UNVERIFIED_BASIS_PREFIX} x` })).toEqual(["a verified row still says it is unchecked"]);
  });

  it("rejects an out-of-range value", () => {
    expect(engineProblems("hops", { alphaAcidPercent: 31 })).toHaveLength(1);
    expect(engineProblems("yeasts", { attenuation: 75 })).toHaveLength(1);
    expect(engineProblems("fermentables", { potentialPpg: 99, colourLovibond: 2, fermentable: true })).toHaveLength(1);
    expect(engineProblems("misc", {})).toHaveLength(1);
  });
});

describe("searchCatalog", () => {
  it("returns everything for an empty query", () => {
    expect(searchCatalog("")).toHaveLength(fermentables.length + hops.length + yeasts.length);
    expect(searchCatalog("   ")).toHaveLength(catalog.length);
  });

  it("matches name, group and id, case-insensitively", () => {
    expect(searchCatalog("PILSNER").map((item) => item.id)).toContain("pilsner-malt");
    expect(searchCatalog("crystal").every((item) => item.type === "fermentable")).toBe(true);
    expect(searchCatalog("crystal").length).toBe(4);
    expect(searchCatalog("lager").some((item) => item.type === "yeast")).toBe(true);
    expect(searchCatalog("east-kent")).toHaveLength(1);
    expect(searchCatalog("yeast")).toHaveLength(yeasts.length);
    expect(searchCatalog("hop").filter((item) => item.type === "hop")).toHaveLength(hops.length);
  });

  it("filters by type", () => {
    expect(searchCatalog("", ["hop"])).toHaveLength(hops.length);
    expect(searchCatalog("pilsner", ["hop"])).toEqual([]);
    expect(searchCatalog("", ["hop", "yeast"])).toHaveLength(hops.length + yeasts.length);
  });

  it("returns nothing when nothing matches", () => {
    expect(searchCatalog("zzzz")).toEqual([]);
  });
});
