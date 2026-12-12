"use client";

import { useRef, useState } from "react";
import { buildExport } from "../../lib/account/export";
import { createClient } from "../../lib/supabase/browser";
import styles from "./account.module.css";

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function DownloadButton() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function download() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    const data = await buildExport(createClient()!, new Date());
    if (data) save(`krausenbrew-data-${data.exported_at.slice(0, 10)}.json`, JSON.stringify(data, null, 2));
    else setFailed(true);
    running.current = false;
    setBusy(false);
  }

  return (
    <div>
      <button type="button" className={styles.button} aria-disabled={busy} onClick={download}>
        {busy ? "Preparing your data…" : "Download my data"}
      </button>
      {failed && (
        <p role="alert" className={styles.alert}>
          Couldn&apos;t download your data. Try again.
        </p>
      )}
    </div>
  );
}
