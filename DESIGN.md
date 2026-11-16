# 7deuce Ops — design

Mode: Operate (internal cashier/ops tool for a poker club, used on the 12 PM–6 AM night shift).
Benchmark: Mercury / Stripe Dashboard — calm money UI, honest numbers, quiet structure.

- **Palette "card room"** (built in OKLCH, contrast measured, all text pairs ≥ 5.4:1):
  neutrals tinted toward table felt (hue 168), ivory ink (hue 95), one brass accent (`--brand`, hue 72–82).
  Logo red `#ed1c24` lives in the logo only. Status: emerald = done, orange = waiting, red = problem, sky = in review.
  Amber is not used (too close to brass).
- **Tokens:** `app/globals.css` (`--bg --panel --panel2 --line --ink --mute --brand --brand-ink`, light + `.dark`).
  The login page forces the dark tokens with a `dark` wrapper class.
- **Type:** Bricolage Grotesque (display: page titles, stat figures), Manrope (text). Tabular figures in tables and stats.
  Scale ≈1.25: 11 label · 13.5 body · 16 card title · 30 h1 · 28 stat.
- **Spacing:** 4/8 base. Cards p-5, page gutter 16/32px.
- **Material: Liquid Glass** (Apple iOS 26 style, CSS-only — Glassy UI needs React 19 + Tailwind 4, this app is Next 14/React 18).
  Soft colour blobs on `body` (felt, brass, teal, a hint of logo red) are the backdrop. `.card`/`.glass` = regular glass,
  `.glass-strong` = sidebar, dialogs, palette, phone header, toasts; `.glass-chip` = small controls. All blur + saturate,
  with a bright top rim. `prefers-reduced-transparency` and no-blur browsers fall back to solid panels.
  Dialogs render through a portal to `<body>` (backdrop-filter would trap fixed children inside a card).
  Measured: text on glass over the brightest blob stays ≥ 5.1:1 (light) and ≥ 6.1:1 (dark).
- **Radius:** capsule (full) buttons, inputs and nav items; 24px cards; 28px sidebar, dialogs and sheets.
- **Motion:** 180ms, `cubic-bezier(.23,1,.32,1)`, transform/opacity only, press = scale(.97); reduced-motion respected.
- **Libraries:** Motion (sliding active-nav highlight), Sonner (toasts), cmdk (Ctrl+K palette: pages and players),
  Auto-Animate (table rows), Recharts (charts), Lucide (only icon set).
- **Signature:** the business-day clock in the sidebar (current panel day and when it closes).
- **Sidebar order:** Dashboard · Desk (Players, Chat, Cashout, Credits, Rake, Rakeback & Freebies, Settlement) ·
  Records (Payments, Verification, All Transactions, Support) · Admin (Settings).
