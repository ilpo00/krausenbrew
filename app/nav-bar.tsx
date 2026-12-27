"use client";

import { useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import styles from "./nav.module.css";

export type NavItem = { key: string; node: ReactNode; className?: string };

export function NavBar({ label, bar, menu, v2 }: { label: string; bar: NavItem[]; menu: NavItem[]; v2?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuIds = menu.map((_, index) => `${id}-${index}`);

  function toggle() {
    const hidden = [...(list.current?.querySelectorAll<HTMLElement>("li :is(a, button)") ?? [])].filter((item) => item.getClientRects().length === 0);
    flushSync(() => setOpen(!open));
    if (!open) hidden.find((item) => item.getClientRects().length > 0)?.focus();
  }

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (open && event.key === "Escape") close();
  }

  function onClick(event: MouseEvent) {
    if (open && (event.target as Element).closest(v2 ? "a" : "[data-menu] a")) close();
  }

  return (
    <nav aria-label={label} className={v2 ? `${styles.nav} ${styles.v2}` : styles.nav} onKeyDown={onKeyDown} onClick={onClick}>
      <ul ref={list} className={styles.list} data-open={open}>
        {bar.map(({ key, node, className }) => (
          <li key={key} className={className}>
            {node}
          </li>
        ))}
        <li className={styles.toggle}>
          <button ref={button} type="button" className={styles.menuButton} aria-expanded={open} aria-controls={menuIds.join(" ")} onClick={toggle}>
            Menu
          </button>
        </li>
        {menu.map(({ key, node, className }, index) => (
          <li key={key} id={menuIds[index]} className={className ? `${styles.menu} ${className}` : styles.menu} data-menu="">
            {node}
          </li>
        ))}
      </ul>
    </nav>
  );
}
