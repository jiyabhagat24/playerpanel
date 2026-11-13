"use client";
import { createContext, useContext, type ReactNode } from "react";
import { useOwed, type OwedApi } from "./useOwed";
import { useStore } from "@/lib/store";

const C = createContext<OwedApi | null>(null);
export const useOwedCtx = () => { const c = useContext(C); if (!c) throw new Error("no owed provider"); return c; };

/** Loads owed balances once for the whole panel, so every screen shows the same live figure. */
export function OwedProvider({ children }: { children: ReactNode }) {
  const { live, auth } = useStore();
  const owed = useOwed(live && auth === "ready");
  return <C.Provider value={owed}>{children}</C.Provider>;
}
