const fs = require("fs");
const root = process.argv[2];
const pick = (f, keys) => require(`${root}/packages/catalog/data/${f}.json`).items.map((x) => Object.fromEntries(keys.map((k) => [k, x[k]])));
const data = {
  fermentables: pick("fermentables", ["id", "name", "category", "description", "potentialPpg", "colourLovibond", "fermentable"]),
  hops: pick("hops", ["id", "name", "purpose", "description", "alphaAcidPercent"]),
  yeasts: pick("yeasts", ["id", "name", "kind", "description", "attenuation"]),
};
fs.writeFileSync(
  `${root}/docs/v2/home-page/catalog-data.js`,
  "/* Generated from packages/catalog/data (all rows verified: false). Do not edit; regenerate. */\nwindow.Catalog = " + JSON.stringify(data, null, 1) + ";\n",
);
