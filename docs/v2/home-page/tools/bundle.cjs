const fs = require("fs");
const p = require("path");
const [dir, outFile] = process.argv.slice(2);
let out = "/* Generated from packages/brew-calc/src (tsc, CommonJS) for the static mockups in this folder. Do not edit; regenerate. */\n";
out += "(function () {\n  var m = {};\n  function r(n) { n = n.replace(/^\\.\\//, \"\"); var e = m[n]; if (e.x) return e.x; e.x = {}; e.f(e.x, r); return e.x; }\n";
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
  out += "  m[" + JSON.stringify(f.replace(/\.js$/, "")) + "] = { f: function (exports, require) {\n" + fs.readFileSync(p.join(dir, f), "utf8") + "\n} };\n";
}
out += "  window.BrewCalc = r(\"index\");\n})();\n";
fs.writeFileSync(outFile, out);
