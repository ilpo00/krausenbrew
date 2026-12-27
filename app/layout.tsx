import type { Metadata } from "next";
import { Nunito_Sans } from "next/font/google";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { parseTheme, THEME_COOKIE } from "../lib/theme";
import { parseUi, UI_COOKIE } from "../lib/ui-version";
import { AppFooter, AppNav } from "./app-nav";
import "./tokens.css";
import "./base.css";

const nunito = Nunito_Sans({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-nunito", display: "swap" });

export const metadata: Metadata = {
  title: "Krausenbrew",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const ui = parseUi(jar.get(UI_COOKIE)?.value);
  return (
    <html lang="en" className={nunito.variable} data-theme={theme} data-ui={ui}>
      <body>
        <AppNav />
        {children}
        <AppFooter />
      </body>
    </html>
  );
}
