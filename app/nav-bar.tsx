"use client";

import { useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import styles from "./nav.module.css";

export type NavItem = { key: string; node: ReactNode; className?: string };

export function NavBar({ label, bar, menu }: { label: string; bar: NavItem[]; menu: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuIds = menu.map((_, index) => `${id}-${index}`);

  function toggle() {
    flushSync(() => setOpen(!open));
    if (!open) list.current?.querySelector<HTMLElement>("[data-menu] :is(a, button)")?.focus();
  }

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (open && event.key === "Escape") close();
  }

  function onClick(event: MouseEvent) {
    if (open && (event.target as Element).closest("[data-menu] a")) close();
  }

  return (
    <nav aria-label={label} className={styles.nav} onKeyDown={onKeyDown} onClick={onClick}>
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
