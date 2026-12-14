"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./nav.module.css";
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

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className={styles.nav}>
      <ul className={styles.list}>
        {LINKS.map(({ href, label, className, itemClassName }) => {
          const current = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href} className={itemClassName}>
              <Link href={href} className={className ? `${styles.link} ${className}` : styles.link} aria-current={current ? "page" : undefined}>
                {label}
              </Link>
            </li>
          );
        })}
        <li>
          <ThemeToggle />
        </li>
      </ul>
    </nav>
  );
}
