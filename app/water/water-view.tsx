"use client";

import { useEffect, useRef, useState } from "react";
import type { WaterProfile } from "../../lib/water/repository";
import { MESSAGES } from "./messages";
import { ProfileForm } from "./profile-form";
import styles from "./water.module.css";

type Item = { id: string; profile: WaterProfile | null };
type Focus = { to: "notice" | "add" };

export function WaterView({ initial, v2 }: { initial: WaterProfile[]; v2?: boolean }) {
  const [items, setItems] = useState<Item[]>(() => initial.map((profile) => ({ id: profile.id, profile })));
  const [notice, setNotice] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (focus === null) return;
    if (focus.to === "notice") noticeRef.current?.focus();
    else addRef.current?.focus();
  }, [focus]);

  function add() {
    const draft = items.find((item) => item.profile === null);
    if (draft) {
      document.getElementById(`${draft.id}-name`)?.focus();
      return;
    }
    setNotice(null);
    setItems((current) => [...current, { id: crypto.randomUUID(), profile: null }]);
  }

  return (
    <>
      <p className={styles.summary}>{MESSAGES.intro}</p>
      {notice && (
        <div ref={noticeRef} tabIndex={-1} role="status" className={styles.notice}>
          {notice}
        </div>
      )}
      {items.length === 0 && <p className={styles.summary}>{MESSAGES.empty}</p>}
      <ul className={styles.list}>
        {items.map((item) => (
          <li key={item.id}>
            <ProfileForm
              id={item.id}
              v2={v2}
              initial={item.profile}
              onSaved={(profile) =>
                setItems((current) => current.map((other) => (other.id === item.id ? { ...other, profile } : other)))
              }
              onDeleted={(name) => {
                setItems((current) => current.filter((other) => other.id !== item.id));
                setNotice(`Deleted “${name}”.`);
                setFocus({ to: "notice" });
              }}
              onCancel={() => {
                setItems((current) => current.filter((other) => other.id !== item.id));
                setFocus({ to: "add" });
              }}
            />
          </li>
        ))}
      </ul>
      <button ref={addRef} type="button" className={styles.secondary} onClick={add}>
        New profile
      </button>
    </>
  );
}
