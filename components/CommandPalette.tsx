"use client";
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Search, User } from "lucide-react";
import { useStore } from "@/lib/store";

type Page = { href: string; name: string; icon: LucideIcon };

/** Ctrl/Cmd+K: jump to any page or player. */
export default function CommandPalette({ pages }: { pages: Page[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { db } = useStore();
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setOpen((o) => !o); } };
    const o = () => setOpen(true);
    window.addEventListener("keydown", h); window.addEventListener("open-palette", o);
    return () => { window.removeEventListener("keydown", h); window.removeEventListener("open-palette", o); };
  }, []);
  const go = (href: string) => { setOpen(false); router.push(href); };
  const item = "flex items-center gap-3 h-10 px-3 rounded-[10px] text-[13.5px] cursor-pointer text-mute data-[selected=true]:bg-panel2 data-[selected=true]:text-ink";
  return (
    <Command.Dialog open={open} onOpenChange={setOpen} label="Go to page or player"
      overlayClassName="fade fixed inset-0 z-[70] bg-[rgb(6_17_13/.55)] backdrop-blur-[2px]"
      contentClassName="rise fixed inset-x-0 mx-auto top-[14vh] z-[71] w-[min(560px,calc(100vw-32px))] rounded-[20px] border border-line bg-panel shadow-[0_24px_64px_-12px_rgb(6_17_13/.5)] overflow-hidden">
      <div className="flex items-center gap-2.5 px-4 border-b border-line"><Search size={16} className="text-mute" aria-hidden />
        <Command.Input autoFocus placeholder="Go to a page or player…" className="h-12 flex-1 bg-transparent outline-none text-[14px] placeholder:text-mute/70" /></div>
      <Command.List className="max-h-[50vh] overflow-y-auto p-2">
        <Command.Empty className="py-8 text-center text-mute">Nothing matches that.</Command.Empty>
        <Command.Group heading="Pages" className="[&_[cmdk-group-heading]]:eyebrow [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2">
          {pages.map((p) => { const I = p.icon; return <Command.Item key={p.href} value={p.name} onSelect={() => go(p.href)} className={item}><I size={16} />{p.name}</Command.Item>; })}
        </Command.Group>
        <Command.Group heading="Players" className="[&_[cmdk-group-heading]]:eyebrow [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2">
          {db.players.filter((p) => !p.deletedAt).map((p) => (
            <Command.Item key={p.id} value={`${p.name} ${p.code}`} onSelect={() => { if (window.location.pathname === "/players") { setOpen(false); window.dispatchEvent(new CustomEvent("open-player", { detail: p.id })); } else go(`/players?open=${p.id}`); }} className={item}>
              <User size={16} /><span className="flex-1 truncate text-ink">{p.name}</span><span className="text-xs tabular-nums">{p.code}</span>
            </Command.Item>))}
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
