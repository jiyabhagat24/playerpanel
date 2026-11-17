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
  const item = "flex items-center gap-3 h-10 px-3 rounded-full text-[13.5px] cursor-pointer text-mute data-[selected=true]:bg-[rgb(var(--rim)/calc(var(--hi-a)*.5))] data-[selected=true]:text-ink";
  return (
    <Command.Dialog open={open} onOpenChange={setOpen} label="Go to page or player"
      overlayClassName="fade fixed inset-0 z-[70] bg-[rgb(6_17_13/.35)] backdrop-blur-[6px]"
      contentClassName="rise fixed inset-x-0 mx-auto top-[14vh] z-[71] w-[min(560px,calc(100vw-32px))] glass-strong rounded-[28px] overflow-hidden">
      <div className="flex items-center gap-3 px-5 border-b border-line/60"><Search size={17} className="text-mute" aria-hidden />
        <Command.Input autoFocus placeholder="Go to a page or player…" className="h-14 flex-1 bg-transparent !outline-none text-[15px] placeholder:text-mute/70 focus-visible:!outline-none" /></div>
      <Command.List className="max-h-[min(60vh,440px)] overflow-y-auto px-2 pb-2">
        <Command.Empty className="py-8 text-center text-mute">Nothing matches that.</Command.Empty>
        <Command.Group heading="Pages" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[.12em] [&_[cmdk-group-heading]]:text-mute">
          {pages.map((p) => { const I = p.icon; return <Command.Item key={p.href} value={p.name} onSelect={() => go(p.href)} className={item}><I size={16} />{p.name}</Command.Item>; })}
        </Command.Group>
        {db.players.some((p) => !p.deletedAt) && <Command.Group heading="Players" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[.12em] [&_[cmdk-group-heading]]:text-mute">
          {db.players.filter((p) => !p.deletedAt).map((p) => (
            <Command.Item key={p.id} value={`${p.name} ${p.code}`} onSelect={() => { if (window.location.pathname === "/players") { setOpen(false); window.dispatchEvent(new CustomEvent("open-player", { detail: p.id })); } else go(`/players?open=${p.id}`); }} className={item}>
              <User size={16} /><span className="flex-1 truncate text-ink">{p.name}</span><span className="text-xs tabular-nums">{p.code}</span>
            </Command.Item>))}
        </Command.Group>}
      </Command.List>
    </Command.Dialog>
  );
}
