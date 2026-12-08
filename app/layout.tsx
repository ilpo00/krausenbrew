import type { Metadata } from "next";
import { Nunito_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { AppFooter, AppNav } from "./app-nav";
import "./tokens.css";
import "./base.css";

const nunito = Nunito_Sans({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-nunito", display: "swap" });

export const metadata: Metadata = {
  title: "Krausenbrew",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={nunito.variable}>
      <body>
        <AppNav />
        {children}
        <AppFooter />
      </body>
    </html>
  );
}
