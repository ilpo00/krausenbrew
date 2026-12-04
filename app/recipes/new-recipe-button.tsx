"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getOutbox } from "../../lib/outbox/browser";
import { SCHEMA_VERSION, TABLE, newRecipeBody } from "../../lib/recipe/body";
import styles from "./recipes.module.css";

export const NEW_RECIPE_NAME = "Untitled recipe";

export function NewRecipeButton({ userId }: { userId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const notice = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (failed) notice.current?.focus();
  }, [failed]);

  async function create() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const outbox = getOutbox(userId);
      if (!outbox) throw new Error("not connected");
      const id = crypto.randomUUID();
      await outbox.create(TABLE, id, SCHEMA_VERSION, newRecipeBody(NEW_RECIPE_NAME));
      router.push(`/recipes/${id}`);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className={styles.primary} aria-disabled={busy ? true : undefined} onClick={create}>
        New recipe
      </button>
      {failed && (
        <p ref={notice} tabIndex={-1} role="alert" className={styles.notice}>
          Couldn&apos;t start a new recipe. Give it another go.
        </p>
      )}
    </div>
  );
}
