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
- **Radius:** 10px controls, 16px cards, 20px dialogs. **Depth:** hairline borders + one soft shadow in light, borders only in dark.
- **Motion:** 180ms, `cubic-bezier(.23,1,.32,1)`, transform/opacity only, press = scale(.97); reduced-motion respected.
- **Libraries:** Motion (sliding active-nav highlight), Sonner (toasts), cmdk (Ctrl+K palette: pages and players),
  Auto-Animate (table rows), Recharts (charts), Lucide (only icon set).
- **Signature:** the business-day clock in the sidebar (current panel day and when it closes).
- **Sidebar order:** Dashboard · Desk (Players, Chat, Cashout, Credits, Rake, Rakeback & Freebies, Settlement) ·
  Records (Payments, Verification, All Transactions, Support) · Admin (Settings).
