"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { UI_COOKIE, type UiVersion } from "../lib/ui-version";
import styles from "./ui-switch.module.css";

let toggled: UiVersion | null = null;

export function UiSwitch({ initial }: { initial: UiVersion }) {
  const [ui, setUi] = useState(initial);
  const router = useRouter();
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (toggled !== initial) return;
    toggled = null;
    const details = box.current!.closest("details");
    if (details) details.open = true;
    box.current!.focus();
  }, [initial]);

  function choose(next: UiVersion) {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${UI_COOKIE}=${next}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax${secure}`;
    toggled = next;
    setUi(next);
    router.refresh();
  }

  return (
    <label className={styles.switch}>
      <input ref={box} type="checkbox" checked={ui === "2"} onChange={(event) => choose(event.target.checked ? "2" : "1")} />
      New look
    </label>
  );
}
