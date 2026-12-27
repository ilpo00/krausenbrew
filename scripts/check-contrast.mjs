import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "app/tokens.css";
const css = readFileSync(file, "utf8");
const cssV2 = readFileSync(process.argv[3] ?? "app/tokens-v2.css", "utf8");
const beer = JSON.parse(readFileSync(process.argv[4] ?? "lib/recipe/beer-colours.json", "utf8"));

function block(re, css) {
  const m = css.match(re);
  if (!m) throw new Error(`block not found: ${re}`);
  return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((x) => [x[1], x[2]]));
}

const light = block(/^:root\s*\{([\s\S]*?)^\}/m, css);
const darkMedia = block(/:root:not\(\[data-theme="light"\]\)\s*\{([\s\S]*?)\}/, css);
const dark = { ...light, ...block(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\}/, css) };
const lightV2 = block(/^:root\[data-ui="2"\]\s*\{([\s\S]*?)^\}/m, cssV2);
const darkMediaV2 = block(/:root\[data-ui="2"\]:not\(\[data-theme="light"\]\)\s*\{([\s\S]*?)\}/, cssV2);
const darkChoiceV2 = block(/:root\[data-ui="2"\]\[data-theme="dark"\]\s*\{([\s\S]*?)\}/, cssV2);

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const TEXT = 4.5;
const UI = 3;
const pairs = [
  ["ink", "bg", TEXT], ["ink", "surface", TEXT], ["ink", "field", TEXT], ["ink", "current", TEXT], ["ink", "surface-sunk", TEXT],
  ["mute", "bg", TEXT], ["mute", "surface", TEXT], ["mute", "surface-sunk", TEXT],
  ["accent", "surface", TEXT], ["accent", "bg", TEXT], ["on-accent", "accent", TEXT], ["on-accent", "accent-hover", TEXT],
  ["warn", "surface", TEXT], ["warn", "bg", TEXT], ["warn", "warn-bg", TEXT],
  ["ok", "surface", TEXT], ["ok", "bg", TEXT], ["danger", "surface", TEXT],
  ["line-strong", "surface", UI], ["line-strong", "field", UI], ["line-strong", "bg", UI],
  ["ink", "track", UI], ["warn", "track", UI], ["focus", "surface", UI],
];

let failed = 0;
const darkKeys = Object.keys(darkMedia);
const mismatch = darkKeys.filter((k) => darkMedia[k] !== dark[k]);
if (mismatch.length) {
  failed++;
  console.log(`FAIL dark media block and [data-theme="dark"] differ: ${mismatch.join(", ")}`);
}
for (const [name, theme] of [["light", light], ["dark", dark]]) {
  for (const [fg, bg, min] of pairs) {
    const r = ratio(theme[fg], theme[bg]);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"} ${name.padEnd(5)} ${fg.padEnd(12)} on ${bg.padEnd(12)} ${r.toFixed(2).padStart(5)} (min ${min})`);
  }
}
const serving = readFileSync("app/serving/serving.module.css", "utf8");
const servingPairs = [
  ["serving-ink", "serving-bg"], ["serving-ink", "serving-card"], ["serving-mute", "serving-bg"], ["serving-mute", "serving-card"],
  ["serving-accent", "serving-bg"], ["serving-danger", "serving-bg"],
];
const servingBlocks = [...serving.matchAll(/\.screen \{([^}]*)\}/g)].map((m) =>
  Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((x) => [x[1], x[2]])),
);
const [servingLight, ...servingDark] = servingBlocks;
if (servingDark.length !== 2 || JSON.stringify(servingDark[0]) !== JSON.stringify(servingDark[1])) {
  failed++;
  console.log("FAIL the two dark serving blocks differ");
}
for (const [name, theme] of [["light", servingLight], ["dark", servingDark[0]]]) {
  for (const [fg, bg] of servingPairs) {
    const r = ratio(theme[fg], theme[bg]);
    const ok = r >= TEXT;
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"} ${name.padEnd(5)} ${fg.padEnd(14)} on ${bg.padEnd(12)} ${r.toFixed(2).padStart(5)} (min ${TEXT})`);
  }
}
const sorted = (tokens) => JSON.stringify(Object.entries(tokens).sort());
if (sorted(darkMediaV2) !== sorted(darkChoiceV2)) {
  failed++;
  console.log("FAIL the two dark v2 blocks differ");
}
let v2Pairs = 0;
for (const [name, theme] of [["light", lightV2], ["dark", { ...lightV2, ...darkChoiceV2 }]]) {
  const checks = beer.colours.map((colour, index) => {
    const srm = index + 1;
    const text = srm < beer.firstWhiteTextSrm ? "v2-ink" : "v2-white";
    return [text, theme[text], `beer SRM ${srm}`, colour];
  });
  checks.push(["v2-on-foam", theme["v2-on-foam"], "v2-foam", theme["v2-foam"]]);
  for (const [fg, fgColour, bg, bgColour] of checks) {
    const r = ratio(fgColour, bgColour);
    const ok = r >= TEXT;
    if (!ok) failed++;
    v2Pairs++;
    console.log(`${ok ? "PASS" : "FAIL"} ${name.padEnd(5)} ${fg.padEnd(14)} on ${bg.padEnd(12)} ${r.toFixed(2).padStart(5)} (min ${TEXT})`);
  }
}
console.log(failed ? `${failed} failing` : `all ${(pairs.length + servingPairs.length) * 2 + v2Pairs} pairs pass WCAG AA`);
process.exit(failed ? 1 : 0);
