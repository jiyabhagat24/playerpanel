import "./globals.css";
import type { Metadata } from "next";
import { Bricolage_Grotesque, Manrope } from "next/font/google";
import { StoreProvider } from "@/lib/store";
import Shell from "@/components/Shell";
import { OwedProvider } from "@/components/OwedProvider";

const display = Bricolage_Grotesque({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-display", display: "swap" });
const text = Manrope({ subsets: ["latin"], variable: "--font-text", display: "swap" });

export const metadata: Metadata = {
  title: "7deuce", description: "7deuce club operations: payments, cashouts, credits and weekly settlement.",
  // Installable on phones (needed for iPhone notifications).
  appleWebApp: { capable: true, title: "7deuce", statusBarStyle: "black-translucent" },
  icons: { apple: "/pwa-icon/180" },
};
export const viewport = { themeColor: "#06110d", width: "device-width", initialScale: 1, viewportFit: "cover" as const };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${text.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('ops-theme')!=='light')document.documentElement.classList.add('dark')}catch(e){document.documentElement.classList.add('dark')}" }} /></head>
      <body><StoreProvider><OwedProvider><Shell>{children}</Shell></OwedProvider></StoreProvider></body>
    </html>
  );
}
