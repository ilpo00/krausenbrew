"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./nav.module.css";
import { ThemeToggle } from "./theme-toggle";

const LINKS = [
  { href: "/starters", label: "Starters" },
  { href: "/ingredients", label: "Ingredients" },
] as const;

export function PublicNav() {
  const pathname = usePathname();
  const isCurrent = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  return (
    <nav aria-label="Site" className={styles.nav}>
      <ul className={styles.list}>
        <li className={styles.brand}>
          <Link href="/" className={styles.link}>
            Krausenbrew
          </Link>
        </li>
        {LINKS.map(({ href, label }) => (
          <li key={href}>
            <Link href={href} className={styles.link} aria-current={isCurrent(href) ? "page" : undefined}>
              {label}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/#how" className={styles.link}>
            How it works
          </Link>
        </li>
        <li>
          <Link href="/sign-in" className={styles.primary} aria-current={isCurrent("/sign-in") ? "page" : undefined}>
            Sign in
          </Link>
        </li>
        <li>
          <ThemeToggle />
        </li>
      </ul>
    </nav>
  );
}
