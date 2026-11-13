// Manual end-to-end check (needs NVIDIA_API_KEY in .env.local): node --experimental-strip-types lib/ocr.e2e.mjs <image.jpg>
import fs from "node:fs";
import { parseReceipt } from "./ocr.ts";
const key = fs.readFileSync(".env.local", "utf8").match(/^NVIDIA_API_KEY=(.*)$/m)[1].trim();
const url = "data:image/jpeg;base64," + fs.readFileSync(process.argv[2]).toString("base64");
const r = await fetch("https://ai.api.nvidia.com/v1/cv/nvidia/nemotron-ocr-v2", { method: "POST", headers: { Authorization: "Bearer " + key, Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify({ input: [{ type: "image_url", url }] }) });
const lines = [];
const walk = (v, k = "") => { if (typeof v === "string") { if (k === "text" || k === "ocr_txts" || k === "txt") lines.push(v); } else if (Array.isArray(v)) v.forEach((x) => walk(x, k)); else if (v && typeof v === "object") for (const [kk, x] of Object.entries(v)) walk(x, kk); };
walk(await r.json());
console.log("status", r.status, "| lines:", lines);
console.log("parsed:", parseReceipt(lines));
