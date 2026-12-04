import { createClient } from "@supabase/supabase-js";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { SCHEMA_VERSION, TABLE, newRecipeBody } from "../recipe/body";
import { Outbox } from "./outbox";
import { openDraftStore } from "./store";
import { supabaseTransport } from "./supabase-transport";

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

describe.skipIf(!url || !anonKey || !mailpit)("outbox against the database", () => {
  it("creates, updates, overwrites on conflict and reports a rejection", { timeout: 120_000 }, async () => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false, autoRefreshToken: false } });
    const address = `outbox-${Date.now()}@example.com`;
    expect((await supabase.auth.signInWithOtp({ email: address })).error).toBeNull();
    const verified = await supabase.auth.verifyOtp({ email: address, token: await readCode(address), type: "email" });
    expect(verified.error).toBeNull();
    const userId = verified.data.user!.id;

    const outbox = new Outbox({
      ownerId: userId,
      store: openDraftStore(userId, new IDBFactory()),
      transport: supabaseTransport(supabase),
    });
    const id = crypto.randomUUID();
    const row = async () => (await supabase.from("recipe").select("version, name, body").eq("id", id).maybeSingle()).data;
    const synced = () => outbox.status(TABLE, id).status === "synced";

    const body = newRecipeBody("First");
    await outbox.create(TABLE, id, SCHEMA_VERSION, body);
    await until(async () => synced() && (await row())?.version === 1, "the create");
    expect((await row())?.name).toBe("First");

    await outbox.commit(TABLE, id, { ...body, name: "Second" });
    await until(async () => synced() && (await row())?.version === 2, "the update");

    const other = await supabase.rpc("save_document", {
      p_table: TABLE,
      p_id: id,
      p_expected_version: 2,
      p_schema_version: SCHEMA_VERSION,
      p_body: { ...body, name: "Other device" },
      p_overwrite_reason: null,
    });
    expect(other.data).toEqual({ status: "ok", version: 3 });

    await outbox.commit(TABLE, id, { ...body, name: "Mine" });
    await until(async () => synced() && (await row())?.version === 4, "the conflict overwrite");
    expect((await row())?.name).toBe("Mine");
    const revisions = await supabase
      .from("document_revision")
      .select("version, body")
      .eq("subject_id", id)
      .eq("reason", "conflict_overwritten");
    expect(revisions.data).toHaveLength(1);
    expect(revisions.data![0]).toMatchObject({ version: 3, body: { name: "Other device" } });

    await outbox.commit(TABLE, id, { ...body, name: "" });
    await until(() => outbox.status(TABLE, id).status === "rejected", "the rejection");
    expect(outbox.status(TABLE, id).reason).toBe("invalid_body");
    expect((await row())?.name).toBe("Mine");

    const kinds = async () =>
      ((await supabase.from("client_event").select("kind").eq("subject_id", id)).data ?? []).map((event) => event.kind).sort();
    await until(async () => (await kinds()).length === 2, "the events");
    expect(await kinds()).toEqual(["save_conflict", "save_rejected"]);
    const s3 = await supabase.from("pilot_s3").select("kind").eq("subject_id", id);
    expect(s3.data).toEqual([{ kind: "save_rejected" }]);
  });
});
