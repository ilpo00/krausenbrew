"use client";

import { useState } from "react";
import { hashKey, newKey, PAYLOAD_TEMPLATE, RESULT_TEXT } from "../../lib/rapt/key";
import { createClient } from "../../lib/supabase/browser";
import styles from "./account.module.css";

export type RaptLink = { lastSeenAt: string | null; lastResult: string | null };

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Helsinki" });

export function RaptSection({ userId, initial }: { userId: string; initial: RaptLink | null }) {
  const [link, setLink] = useState(initial);
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function run(action: () => Promise<boolean>) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const done = await action().catch(() => false);
    setBusy(false);
    setFailed(!done);
  }

  const create = () =>
    run(async () => {
      const supabase = createClient();
      if (!supabase) return false;
      const fresh = newKey();
      const { error } = await supabase
        .from("rapt_link")
        .upsert({ owner_id: userId, key_hash: await hashKey(fresh), last_seen_at: null, last_result: null });
      if (error) return false;
      setKey(fresh);
      setLink({ lastSeenAt: null, lastResult: null });
      return true;
    });

  const remove = () =>
    run(async () => {
      const supabase = createClient();
      if (!supabase) return false;
      const { error } = await supabase.from("rapt_link").delete().eq("owner_id", userId);
      if (error) return false;
      setKey(null);
      setLink(null);
      return true;
    });

  return (
    <section aria-labelledby="rapt-title">
      <h2 id="rapt-title" className={styles.subtitle}>
        RAPT Pill
      </h2>
      <p>Send your Pill&apos;s gravity and temperature to the batch you have marked Fermenting.</p>
      {link && (
        <p role="status">
          {link.lastSeenAt
            ? `Last message ${when.format(new Date(link.lastSeenAt))}. ${RESULT_TEXT[link.lastResult ?? ""] ?? ""}`
            : "Connected. Nothing received yet."}
        </p>
      )}
      {key && (
        <>
          <p>In the RAPT portal, add a Custom data stream with these. The key is shown only now.</p>
          <dl className={styles.identity}>
            <dt>Method</dt>
            <dd>POST</dd>
            <dt>URL</dt>
            <dd>
              <code>{`${window.location.origin}/api/rapt`}</code>
            </dd>
            <dt>Header x-rapt-key</dt>
            <dd>
              <code>{key}</code>
            </dd>
            <dt>Header Content-Type</dt>
            <dd>
              <code>application/json</code>
            </dd>
            <dt>Payload</dt>
            <dd>
              <code>{PAYLOAD_TEMPLATE}</code>
            </dd>
          </dl>
        </>
      )}
      <div className={styles.actions}>
        <button type="button" className={styles.button} aria-disabled={busy} onClick={create}>
          {link ? "Make a new key" : "Connect RAPT Pill"}
        </button>
        {link && (
          <button type="button" className={styles.button} aria-disabled={busy} onClick={remove}>
            Disconnect
          </button>
        )}
      </div>
      {failed && <p role="alert">That didn&apos;t work. Check your connection and try again.</p>}
    </section>
  );
}
