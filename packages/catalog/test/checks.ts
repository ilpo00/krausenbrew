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

export function unlistedFiles(files: string[], markdown: string): string[] {
  const verified = new Set(licenceRows(markdown).filter((row) => row.status === "verified").map((row) => row.file));
  return files.filter((file) => !verified.has(file));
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
  }
  return problems;
}

export function engineProblems(dataset: string, item: unknown): string[] {
  const validate = VALIDATORS[dataset];
  if (!validate) return [`no validator for ${dataset}`];
  return validate(item).map((problem) => problem.message);
}
