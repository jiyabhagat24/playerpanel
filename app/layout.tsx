import "./globals.css";
import type { Metadata } from "next";
import { StoreProvider } from "@/lib/store";
import Shell from "@/components/Shell";
import { OwedProvider } from "@/components/OwedProvider";

export const metadata: Metadata = { title: "7deuceOps — Operations Panel" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body><StoreProvider><OwedProvider><Shell>{children}</Shell></OwedProvider></StoreProvider></body>
    </html>
  );
}
