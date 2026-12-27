"use client";

import { Children, cloneElement, isValidElement, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { TEXT } from "./messages";
import styles from "./recipe-editor.module.css";

export type LineState = {
  openId: string | null;
  toggle: (id: string, fieldId: string) => void;
};

export const lineToggleId = (id: string) => `${id}-toggle`;
export const moreButtonId = (id: string) => `${id}-more`;

// A blur would commit, add History above the list and move the button before the click lands.
const keepFocus = (event: MouseEvent) => event.preventDefault();

export function LineToggle({
  id,
  nameId,
  fieldId,
  amount,
  name,
  lines,
}: {
  id: string;
  nameId: string;
  fieldId: string;
  amount: string;
  name: string;
  lines: LineState;
}) {
  return (
    <button
      type="button"
      id={lineToggleId(id)}
      className={styles.lineToggle}
      aria-expanded={lines.openId === id}
      onMouseDown={keepFocus}
      onClick={() => lines.toggle(id, fieldId)}
    >
      <span className={styles.amount}>{amount}</span> <strong id={nameId}>{name}</strong>
    </button>
  );
}

export function LineFields({ id, lines, children }: { id: string; lines?: LineState; children: ReactNode }) {
  const onKeyDown =
    lines &&
    ((event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      lines.toggle(id, "");
    });
  return (
    <div className={styles.lineFields} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

type ItemProps = { id?: string; role?: string; tabIndex?: number; "aria-disabled"?: boolean; onClick: () => void };

function MoreMenu({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const items = () => Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    // Not pointerdown: closing moves what is below the menu before the click lands.
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("click", outside);
    return () => document.removeEventListener("click", outside);
  }, [open]);

  function onKeyDown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      button.current?.focus();
      setOpen(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const all = items();
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[(at + (event.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
    }
  }

  return (
    <div ref={root} className={styles.more} onKeyDown={onKeyDown}>
      <button
        type="button"
        ref={button}
        id={moreButtonId(id)}
        className={styles.secondary}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={TEXT.moreName(name)}
        onMouseDown={keepFocus}
        onClick={() => setOpen(!open)}
      >
        {TEXT.more}
      </button>
      <div ref={menu} role="menu" aria-labelledby={moreButtonId(id)} className={styles.menu} hidden={!open}>
        {Children.map(children, (child) => {
          if (!isValidElement(child) || child.type !== "button") return child;
          const item = child as ReactElement<ItemProps>;
          return cloneElement(item, {
            role: "menuitem",
            tabIndex: -1,
            onClick: () => {
              item.props.onClick();
              const moves = /-(up|down)$/.test(item.props.id ?? "");
              if (!moves && !item.props["aria-disabled"]) setOpen(false);
            },
          });
        })}
      </div>
    </div>
  );
}

export function LineActions({ menu, children }: { menu?: { id: string; name: string }; children: ReactNode }) {
  return menu ? (
    <MoreMenu id={menu.id} name={menu.name}>
      {children}
    </MoreMenu>
  ) : (
    <div className={styles.lineActions}>{children}</div>
  );
}
