"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavBar } from "./nav-bar";
import styles from "./nav.module.css";
import { LazySignOutButton } from "./sign-out-lazy";
import { ThemeToggle } from "./theme-toggle";

const LINKS = [
  { href: "/", label: "Krausenbrew", className: styles.home },
  { href: "/recipes", label: "Recipes" },
  { href: "/equipment", label: "Equipment" },
  { href: "/water", label: "Water" },
  { href: "/library", label: "Library" },
  { href: "/starters", label: "Starters" },
  { href: "/serving", label: "Serving" },
  { href: "/account", label: "Account", itemClassName: styles.account },
];

export function NavLinks({ v2 }: { v2?: boolean }) {
  const pathname = usePathname();
  const items = LINKS.map(({ href, label, className, itemClassName }) => {
    const current = pathname === href || pathname.startsWith(`${href}/`);
    return {
      key: href,
      className: itemClassName,
      node: (
        <Link href={href} className={className ? `${styles.link} ${className}` : styles.link} aria-current={current ? "page" : undefined}>
          {label}
        </Link>
      ),
    };
  });
  return (
    <NavBar
      label="Main"
      v2={v2}
      bar={items.slice(0, v2 ? 3 : 2)}
      menu={[
        ...items.slice(v2 ? 3 : 2),
        { key: "theme", node: <ThemeToggle /> },
        { key: "sign-out", className: styles.narrowOnly, node: <LazySignOutButton scope="local" label="Sign out" /> },
      ]}
    />
  );
}
