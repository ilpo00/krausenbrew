import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createVitest } from "vitest/node";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const vitest = await createVitest({ root, watch: false });
try {
  const { main } = await vitest.import("/lib/recipe-gen/eval/main.ts");
  process.exitCode = await main(process.argv.slice(2), {
    write: (path, text) => {
      const file = resolve(root, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    },
    log: (message) => console.log(message),
  });
} finally {
  await vitest.close();
}
