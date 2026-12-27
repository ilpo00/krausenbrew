import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import BatchPage from "./page";

const ui = vi.hoisted(() => ({ v2: false }));
const body = () => buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("../../ui-v2", () => ({ isV2: async () => ui.v2 }));
vi.mock("../../../lib/supabase/env", () => ({ getSupabaseEnv: () => ({ url: "http://x", anonKey: "k" }) }));
vi.mock("../../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } }) }));
vi.mock("../../../lib/batch/repository", () => ({ loadBatch: async () => ({ status: "missing" }), listReadings: async () => [] }));
vi.mock("../../../lib/tap/repository", async (original) => ({ ...(await original<object>()), loadTapSlot: async () => ({ status: "failed" }) }));
vi.mock("../../../lib/batch/use-batch-document", () => ({
  useBatchDocument: () => ({
    lockState: "held",
    writable: true,
    phase: "ready",
    deleted: false,
    body: body(),
    view: { text: "Saved", signIn: false },
    localStoreFailed: false,
    progress: "idle",
  }),
}));

const page = async () => renderToStaticMarkup(await BatchPage({ params: Promise.resolve({ id: "b1" }) }));

describe("batch page version", () => {
  it("renders the v1 view without the new look", async () => {
    ui.v2 = false;
    const html = await page();
    expect(html).toContain(">Details</h2>");
    expect(html).not.toContain("<details");
  });

  it("renders the v2 view with the new look", async () => {
    ui.v2 = true;
    const html = await page();
    expect(html).toContain("<details");
    expect(html).not.toContain(">Details</h2>");
  });
});
