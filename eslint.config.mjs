import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const ENGINE_FORBIDDEN_GLOBALS = [
  "window", "document", "navigator", "location", "self", "globalThis",
  "localStorage", "sessionStorage", "indexedDB", "caches",
  "fetch", "XMLHttpRequest", "WebSocket", "EventSource",
  "process", "require", "Buffer", "__dirname", "__filename",
].map((name) => ({ name, message: "brew-calc is pure: no DOM, Node or network APIs (ADR 0004)." }));


const MATH_PATTERN = { regex: "(^|/)math$", message: "Calculations live in @krausenbrew/brew-calc; app code only formats." };

const config = [
  ...nextVitals,
  ...nextTs,
  {
    files: ["packages/brew-calc/src/**"],
    rules: {
      "no-restricted-globals": ["error", ...ENGINE_FORBIDDEN_GLOBALS],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^(?!\\./|\\.\\./)",
              message: "brew-calc imports only its own files: no packages, no node: modules, no app code (ADR 0004).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.{ts,tsx,mjs,js}"],
    ignores: ["packages/brew-calc/**", "**/*.test.{ts,tsx}", "e2e/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...["131.25", "1.4922", "0.000125", "1.65", "4.15"].map((value) => ({
          selector: `Literal[value=${value}]:not([raw=/^[\\x22\\x27\\x60]/])`,
          message: "Brewing constants live in @krausenbrew/brew-calc; import the function that uses them.",
        })),
      ],
      "no-restricted-imports": [
        "error",
        { patterns: [MATH_PATTERN] },
      ],
    },
  },
  {
    files: ["app/batches/[[]id]/brew-day/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            MATH_PATTERN,
            {
              regex: "(^|/)recipes(/|$)",
              message: "The brew-day surface shares no components with the recipe page.",
            },
            {
              regex: "(^|/)(batch-editor|batch-view)$",
              message: "The brew-day surface shares no components with the batch page, which pulls in recipe components.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["app/recipes/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            MATH_PATTERN,
            { regex: "(^|/)brew-day(/|$)", message: "The recipe page shares no components with the brew-day surface." },
          ],
        },
      ],
    },
  },
  {
    ignores: [".claude/**", "factory/**", "docs/v2/home-page/**", ".next/**", "next-env.d.ts", "playwright-report/**", "test-results/**"],
  },
];

export default config;
