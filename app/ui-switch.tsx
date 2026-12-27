"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { UI_COOKIE, type UiVersion } from "../lib/ui-version";
import styles from "./ui-switch.module.css";

export function UiSwitch({ initial }: { initial: UiVersion }) {
  const [ui, setUi] = useState(initial);
  const router = useRouter();

  function choose(next: UiVersion) {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${UI_COOKIE}=${next}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax${secure}`;
    setUi(next);
    router.refresh();
  }

  return (
    <label className={styles.switch}>
      <input type="checkbox" checked={ui === "2"} onChange={(event) => choose(event.target.checked ? "2" : "1")} />
      New look
    </label>
  );
}
