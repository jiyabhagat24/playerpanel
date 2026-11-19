// `npm run dev`: starts Next.js, then opens every page once in the background so each one is already built.
// Without this, the FIRST click on each menu item waits for the dev server to build that page (0.5 to 2.5 s).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const port = process.env.PORT || "3100";
const routes = ["/", "/players", "/payments", "/verification", "/cashout", "/chat", "/rake", "/rakeback", "/credits", "/settlement", "/ledger", "/day-closing", "/support", "/settings"];
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");

const child = spawn(process.execPath, [next, "dev", "-p", port], { stdio: "inherit", env: process.env });
child.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));

(async () => {
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 90; i++) { // wait for the server to come up
    try { await fetch(base + "/"); break; } catch { await new Promise((r) => setTimeout(r, 1000)); }
  }
  const t0 = Date.now();
  for (const r of routes) { try { await fetch(base + r); } catch {} }
  console.log(`\n  ✓ All ${routes.length} pages are ready (${((Date.now() - t0) / 1000).toFixed(1)}s). Menu clicks are now instant.\n`);
})();
