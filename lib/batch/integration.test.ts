import { createClient } from "@supabase/supabase-js";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { Outbox } from "../outbox/outbox";
import { openDraftStore } from "../outbox/store";
import { supabaseTransport } from "../outbox/supabase-transport";
import { SCHEMA_VERSION as RECIPE_SCHEMA_VERSION, TABLE as RECIPE_TABLE } from "../recipe/body";
import { SCHEMA_VERSION, TABLE } from "./body";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { manualReadingRow, TABLE as READING_TABLE } from "./reading";
import { listFinishedBatches, listRecentBatches, loadBatch } from "./repository";
import { buildBatchBody } from "./snapshot";
import { archiveBatch, finishBatch } from "./status";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

async function readCode(address: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const list = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
    const { messages } = (await list.json()) as { messages: { ID: string }[] };
    if (messages.length > 0) {
      const message = await fetch(`${mailpit}/api/v1/message/${messages[0].ID}`);
      const { Text } = (await message.json()) as { Text: string };
      const match = Text.match(/\b(\d{6})\b/);
      if (match) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code arrived for ${address}`);
}

async function until(check: () => boolean | Promise<boolean>, what: string, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

describe.skipIf(!url || !anonKey || !mailpit)("batch and readings through the outbox against the database", () => {
  it("creates a batch, inserts a reading once, and reports a rejected reading", { timeout: 120_000 }, async () => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false, autoRefreshToken: false } });
    const address = `batch-${Date.now()}@example.com`;
    expect((await supabase.auth.signInWithOtp({ email: address })).error).toBeNull();
    const verified = await supabase.auth.verifyOtp({ email: address, token: await readCode(address), type: "email" });
    expect(verified.error).toBeNull();
    const userId = verified.data.user!.id;

    const outbox = new Outbox({
      ownerId: userId,
      store: openDraftStore(userId, new IDBFactory()),
      transport: supabaseTransport(supabase),
    });

    const recipeId = crypto.randomUUID();
    const source = recipe();
    await outbox.create(RECIPE_TABLE, recipeId, RECIPE_SCHEMA_VERSION, { ...source, equipmentProfileId: null, styleId: null });
    await until(() => outbox.status(RECIPE_TABLE, recipeId).status === "synced", "the recipe");

    const batchId = crypto.randomUUID();
    const body = buildBatchBody({ recipeId, recipe: source, equipment: EQUIPMENT, waterProfiles: WATER })!;
    await outbox.create(TABLE, batchId, SCHEMA_VERSION, body);
    await until(() => outbox.status(TABLE, batchId).status === "synced", "the batch");
    const stored = await supabase.from(TABLE).select("recipe_id, status, engine_version, body").eq("id", batchId).single();
    expect(stored.data).toMatchObject({ recipe_id: recipeId, status: "planned", engine_version: body.engineVersion });
    expect(stored.data?.body.calc_snapshot).toEqual(body.calc_snapshot);

    const readingId = crypto.randomUUID();
    const row = manualReadingRow({ batchId, role: "og", gravitySg: 1.052, measuredAt: new Date().toISOString() });
    await outbox.insertRow(READING_TABLE, readingId, row);
    await until(async () => ((await supabase.from(READING_TABLE).select("id").eq("id", readingId)).data ?? []).length === 1, "the reading");
    await outbox.insertRow(READING_TABLE, readingId, row);
    const resend = new Outbox({
      ownerId: userId,
      store: openDraftStore(userId, new IDBFactory()),
      transport: supabaseTransport(supabase),
    });
    await resend.insertRow(READING_TABLE, readingId, row);
    await until(() => resend.status(READING_TABLE, readingId).status === "synced", "the repeated insert");
    const readings = await supabase.from(READING_TABLE).select("id, gravity_sg, role, source").eq("batch_id", batchId);
    expect(readings.data).toEqual([{ id: readingId, gravity_sg: 1.052, role: "og", source: "manual" }]);

    const badId = crypto.randomUUID();
    await outbox.insertRow(READING_TABLE, badId, { ...row, gravity_sg: 2 });
    await until(async () => (await outbox.openRows(READING_TABLE)).some((view) => view.id === badId && view.status.status === "rejected"), "the rejection");
    expect(((await supabase.from(READING_TABLE).select("id").eq("id", badId)).data ?? []).length).toBe(0);

    const frozen = await supabase.rpc("save_document", {
      p_table: TABLE,
      p_id: batchId,
      p_expected_version: 1,
      p_schema_version: SCHEMA_VERSION,
      p_body: { ...body, notes: "kept", recipe_snapshot: { ...body.recipe_snapshot, recipe: { ...body.recipe_snapshot.recipe, name: "Changed" } } },
      p_overwrite_reason: null,
    });
    expect(frozen.data).toEqual({ status: "rejected", reason: "invalid_body" });

    await outbox.commit(TABLE, batchId, { ...body, ticked: ["mash-water", "mash"] });
    await until(async () => ((await supabase.from(TABLE).select("body").eq("id", batchId).single()).data?.body.ticked ?? []).length === 2, "the ticks");
  });
});

describe.skipIf(!url || !anonKey || !mailpit)("batch status and archive against the database", () => {
  it("keeps finished and archived batches out of the recent list and loadable by id", { timeout: 120_000 }, async () => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false, autoRefreshToken: false } });
    const address = `batch-finish-${Date.now()}@example.com`;
    expect((await supabase.auth.signInWithOtp({ email: address })).error).toBeNull();
    const verified = await supabase.auth.verifyOtp({ email: address, token: await readCode(address), type: "email" });
    expect(verified.error).toBeNull();
    const userId = verified.data.user!.id;
    const outbox = new Outbox({ ownerId: userId, store: openDraftStore(userId, new IDBFactory()), transport: supabaseTransport(supabase) });

    const recipeId = crypto.randomUUID();
    const source = recipe();
    await outbox.create(RECIPE_TABLE, recipeId, RECIPE_SCHEMA_VERSION, { ...source, equipmentProfileId: null, styleId: null });
    await until(() => outbox.status(RECIPE_TABLE, recipeId).status === "synced", "the recipe");

    const body = buildBatchBody({ recipeId, recipe: source, equipment: EQUIPMENT, waterProfiles: WATER })!;
    const legacy = crypto.randomUUID();
    const done = crypto.randomUUID();
    const archived = crypto.randomUUID();
    const doneArchived = crypto.randomUUID();
    const bodies = {
      [legacy]: body,
      [done]: finishBatch({ ...body, status: "brewing" }),
      [archived]: archiveBatch(body),
      [doneArchived]: archiveBatch(finishBatch(body)),
    };
    for (const [id, batchBody] of Object.entries(bodies)) {
      await outbox.create(TABLE, id, SCHEMA_VERSION, batchBody);
      await until(() => outbox.status(TABLE, id).status === "synced", `batch ${id}`);
    }

    const stored = await supabase.from(TABLE).select("id, status").in("id", [done, doneArchived, archived, legacy]);
    expect(Object.fromEntries((stored.data ?? []).map((row) => [row.id, row.status]))).toEqual({
      [legacy]: "planned",
      [done]: "done",
      [archived]: "planned",
      [doneArchived]: "done",
    });
    expect("archived" in body).toBe(false);

    const recent = await listRecentBatches(supabase);
    expect(recent?.batches.map((batch) => batch.id)).toEqual([legacy]);
    const finished = await listFinishedBatches(supabase);
    expect(finished?.map((batch) => batch.id)).toEqual([done]);
    expect(await loadBatch(supabase, archived)).toMatchObject({ status: "found", body: { archived: true, status: "planned" } });
    expect(await loadBatch(supabase, doneArchived)).toMatchObject({ status: "found", body: { archived: true, status: "done" } });

    await outbox.commit(TABLE, legacy, finishBatch(body));
    await until(async () => ((await listFinishedBatches(supabase)) ?? []).length === 2, "the finished batch");
    expect((await listRecentBatches(supabase))?.batches).toEqual([]);
  });
});
