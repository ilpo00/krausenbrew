"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { DISPLAY_NAME_MAX } from "../../lib/account/display-name";
import { createClient } from "../../lib/supabase/browser";
import styles from "./account.module.css";

export function DisplayNameForm({ initial }: { initial: string }) {
  const router = useRouter();
  const running = useRef(false);
  const typed = useRef(initial);
  const [name, setName] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  async function save(event: FormEvent) {
    event.preventDefault();
    if (running.current) return;
    running.current = true;
    setStatus("saving");
    const sent = typed.current;
    let saved = false;
    try {
      const { error } = await createClient()!.auth.updateUser({ data: { display_name: sent.trim() } });
      saved = !error;
    } catch {
      saved = false;
    }
    running.current = false;
    if (!saved) return setStatus("failed");
    setStatus(typed.current === sent ? "saved" : "idle");
    router.refresh();
  }

  return (
    <form className={styles.nameForm} onSubmit={save}>
      <label htmlFor="display-name" className={styles.label}>
        Display name (optional)
      </label>
      <div className={styles.actions}>
        <input
          id="display-name"
          className={styles.input}
          value={name}
          maxLength={DISPLAY_NAME_MAX}
          autoComplete="nickname"
          onChange={(event) => {
            typed.current = event.target.value;
            setName(event.target.value);
            setStatus((current) => (current === "saving" ? current : "idle"));
          }}
        />
        <button type="submit" className={styles.button} aria-disabled={status === "saving"}>
          Save
        </button>
      </div>
      <p role="status" className={styles.status}>
        {status === "saved" ? "Saved" : ""}
      </p>
      {status === "failed" && (
        <p role="alert" className={styles.alert}>
          Couldn&apos;t save your name. Try again.
        </p>
      )}
    </form>
  );
}
