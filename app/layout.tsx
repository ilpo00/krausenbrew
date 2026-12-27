import type { Metadata } from "next";
import { Gabarito, Nunito_Sans } from "next/font/google";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { parseTheme, THEME_COOKIE } from "../lib/theme";
import { parseUi, UI_COOKIE } from "../lib/ui-version";
import { AppFooter, AppNav } from "./app-nav";
import "./tokens.css";
import "./base.css";
import "./tokens-v2.css";

const nunito = Nunito_Sans({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-nunito", display: "swap" });
const gabarito = Gabarito({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-gabarito",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Krausenbrew",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const ui = parseUi(jar.get(UI_COOKIE)?.value);
  const fonts = ui === "2" ? `${nunito.variable} ${gabarito.variable}` : nunito.variable;
  return (
    <html lang="en" className={fonts} data-theme={theme} data-ui={ui}>
      <body>
        <AppNav />
        {children}
        <AppFooter />
      </body>
    </html>
  );
}
