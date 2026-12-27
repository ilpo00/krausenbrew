"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NavBar } from "./nav-bar";
import styles from "./nav.module.css";
import { ThemeToggle } from "./theme-toggle";

const LINKS = [
  { href: "/starters", label: "Starters" },
  { href: "/ingredients", label: "Ingredients" },
] as const;

export function PublicNav({ v2 }: { v2?: boolean }) {
  const pathname = usePathname();
  const isCurrent = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const links = LINKS.map(({ href, label }) => ({
    key: href,
    node: (
      <Link href={href} className={styles.link} aria-current={isCurrent(href) ? "page" : undefined}>
        {label}
      </Link>
    ),
  }));
  const inBar = v2 ? 2 : 1;
  return (
    <NavBar
      label="Site"
      v2={v2}
      bar={[
        {
          key: "/",
          className: styles.brand,
          node: (
            <Link href="/" className={styles.link}>
              Krausenbrew
            </Link>
          ),
        },
        ...links.slice(0, inBar),
      ]}
      menu={[
        ...links.slice(inBar),
        {
          key: "/#how",
          node: (
            <Link href="/#how" className={styles.link}>
              How it works
            </Link>
          ),
        },
        {
          key: "/sign-in",
          node: (
            <Link href="/sign-in" className={v2 ? styles.link : styles.primary} aria-current={isCurrent("/sign-in") ? "page" : undefined}>
              Sign in
            </Link>
          ),
        },
        { key: "theme", node: <ThemeToggle /> },
      ]}
    />
  );
}
