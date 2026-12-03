import { validateFermentable, validateHop, validateYeast, type IngredientProblem } from "@krausenbrew/brew-calc";

const FORBIDDEN_HOST = new RegExp(["grain", "father\\.com"].join(""), "i");

export const PROVENANCE_FIELDS = ["source_name", "source_url", "retrieved_at", "basis"] as const;

const VALIDATORS: Record<string, (value: unknown) => IngredientProblem[]> = {
  fermentables: validateFermentable,
  hops: validateHop,
  yeasts: validateYeast,
};

export function licenceRows(markdown: string): { file: string; status: string }[] {
  const rows: { file: string; status: string }[] = [];
  for (const line of markdown.split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (cells.length < 5) continue;
    const file = cells[1].match(/^`([^`]+)`$/)?.[1];
    if (file) rows.push({ file, status: cells[cells.length - 2] });
  }
  return rows;
}

export const LISTED_STATUSES = ["verified", "authored-unverified"];
export const UNVERIFIED_BASIS_PREFIX = "Typical value from the author's general knowledge, not checked against a cited source;";

export function unlistedFiles(files: string[], markdown: string): string[] {
  const listed = new Set(licenceRows(markdown).filter((row) => LISTED_STATUSES.includes(row.status)).map((row) => row.file));
  return files.filter((file) => !listed.has(file));
}

export function statusProblems(file: string, markdown: string, items: Record<string, unknown>[]): string[] {
  const status = licenceRows(markdown).find((row) => row.file === file)?.status;
  const allVerified = items.every((item) => item.verified === true);
  if (status === "verified" && !allVerified) return [`${file} is marked verified but has unverified rows`];
  if (status === "authored-unverified" && allVerified) return [`${file} is marked authored-unverified but every row is verified`];
  return [];
}

export function provenanceProblems(item: Record<string, unknown>): string[] {
  const problems: string[] = [];
  for (const field of PROVENANCE_FIELDS) {
    const value = item[field];
    if (typeof value !== "string" || value.trim() === "") problems.push(`${field} is empty`);
  }
  const url = item.source_url;
  if (typeof url === "string" && url.trim() !== "") {
    if (!url.startsWith("https://")) problems.push("source_url is not https");
    if (FORBIDDEN_HOST.test(url)) problems.push("source_url uses a forbidden host");
    if (item.verified === true && isHomepage(url)) problems.push("a verified row cites a homepage, not a page");
  }
  if (typeof item.verified !== "boolean") problems.push("verified is missing");
  else if (item.verified === false && !String(item.basis ?? "").startsWith(UNVERIFIED_BASIS_PREFIX)) {
    problems.push("an unverified row must say so in basis");
  } else if (item.verified === true && String(item.basis ?? "").startsWith(UNVERIFIED_BASIS_PREFIX)) {
    problems.push("a verified row still says it is unchecked");
  }
  return problems;
}

function isHomepage(url: string): boolean {
  try {
    const { pathname, hash } = new URL(url);
    return (pathname === "" || pathname === "/") && hash === "";
  } catch {
    return true;
  }
}

export function engineProblems(dataset: string, item: unknown): string[] {
  const validate = VALIDATORS[dataset];
  if (!validate) return [`no validator for ${dataset}`];
  return validate(item).map((problem) => problem.message);
}
