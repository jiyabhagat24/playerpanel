/** Browser-side helpers for reading a payment screenshot. The text is only a prefill: staff confirm it, and the
 *  merchant-record check (not the image) decides whether a payment is real. */

/** NVIDIA's hosted OCR rejects base64 over ~180k chars, so shrink the image until it fits. */
export async function toOcrImage(blob: Blob): Promise<string> {
  const bmp = await createImageBitmap(blob);
  for (const [w, q] of [[1000, 0.8], [800, 0.7], [640, 0.6], [480, 0.55]] as const) {
    const scale = Math.min(1, w / bmp.width);
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", q);
    if (url.length < 175000) return url;
  }
  throw new Error("Screenshot is too large to read automatically. Enter the details by hand.");
}

/**
 * Any picture a phone gives us (big PNG screenshots, iPhone HEIC photos…) becomes a JPEG under the chat bucket's 2 MB
 * limit, keeping it sharp enough to read the UTR. Decodes through <img>, which also handles HEIC on iPhones.
 */
export async function toUploadJpeg(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("This file isn't a picture we can open. Send a screenshot.")); i.src = url; });
    await img.decode?.().catch(() => {}); // some phones fire onload before the picture can be drawn
    // Phones whose browser blocks reading back a canvas (privacy / anti-fingerprinting) give a blank page.
    // A real screenshot never compresses this small, so send the original file instead of a blank one.
    const original = /^image\/(jpeg|png|webp)$/.test(file.type) && file.size < 2_000_000 ? file : null;
    for (const [w, q] of [[1440, 0.85], [1280, 0.8], [1080, 0.75], [900, 0.7]] as const) {
      const scale = Math.min(1, w / img.naturalWidth);
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
      if (blob && blob.size < (c.width * c.height) / 150) { // ~blank (e.g. 7.5 KB for a 1080×2316 screenshot)
        if (original) return original;
        throw new Error("Your phone's browser blocked this picture. Open 7deuce in Chrome, or send a smaller screenshot.");
      }
      if (blob && blob.size < 1_900_000) return blob;
    }
    if (original) return original;
    throw new Error("This picture is too large. Take a screenshot and send that instead.");
  } finally { URL.revokeObjectURL(url); }
}

export interface Guess { amount?: number; utr?: string; time?: string; upi?: string; upis?: string[]; payee?: string }

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const p2 = (n: number) => String(n).padStart(2, "0");

/** Pull amount, UTR, time and receiving UPI out of OCR lines. Every field is a best guess and may be missing. */
export function parseReceipt(lines: string[]): Guess {
  const t = lines.join("\n");
  const g: Guess = {};

  const amt = t.match(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (amt) g.amount = Number(amt[1].replace(/,/g, ""));

  // Prefer the 12-digit UPI reference (GPay "UPI transaction ID", Paytm "UPI Ref No", PhonePe "UTR") over app IDs.
  // A value must contain a digit, so a label word like "TRANSACTION" is never taken as the UTR.
  const LABEL = /(?:UTR|UPI\s*(?:transaction|txn|ref(?:erence)?)?\s*(?:No\.?|ID|Number)?|Ref(?:erence)?\s*(?:No\.?|ID|Number)?|Transaction\s*ID)\s*[:#-]?\s*/.source;
  const labelled12 = t.match(new RegExp(LABEL + /(\d{12})\b/.source, "i"));
  const twelve = t.match(/\b\d{12}\b/);
  const labelled = t.match(new RegExp(LABEL + /((?=[A-Z0-9]*\d)[A-Z0-9]{9,22})\b/.source, "i"));
  g.utr = (labelled12?.[1] ?? twelve?.[0] ?? labelled?.[1])?.toUpperCase();

  // UPI IDs, often masked in screenshots ("••••6357@pthdfc"): keep them all; the first is usually the receiver.
  g.upis = [...t.matchAll(/[\w.-]{2,}@[a-z][a-z0-9]{1,30}/gi)].map((m) => m[0].toLowerCase());
  g.upi = g.upis[0];

  // Who it was paid to: "To SAMA REDDY", "To: SAMA REDDY", or "Paid to" with the name on the next line.
  for (let i = 0; i < lines.length && !g.payee; i++) {
    const m = lines[i].trim().match(/^(?:paid\s+)?to\b[:\s]*(.*)$/i);
    if (!m) continue;
    const name = (m[1] || lines[i + 1] || "").replace(/\S*@\S+/g, "").replace(/\bon\s+\w+.*$/i, "").trim();
    if (/[a-z]{2}/i.test(name) && !/@/.test(name)) g.payee = name.slice(0, 80);
  }

  // "12 Nov 2026, 3:45 PM" or "12/11/2026 15:45"
  const a = t.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})[\s,at-]*(\d{1,2}):(\d{2})\s*([ap]m)?/i);
  const b = t.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})[\s,at-]*(\d{1,2}):(\d{2})\s*([ap]m)?/i);
  const m = a ? { d: +a[1], mo: MONTHS.indexOf(a[2].toLowerCase()) + 1, y: +a[3], h: +a[4], mi: +a[5], ap: a[6] }
          : b ? { d: +b[1], mo: +b[2], y: +b[3], h: +b[4], mi: +b[5], ap: b[6] } : null;
  if (m && m.mo > 0 && m.mo <= 12) {
    let h = m.h; const ap = m.ap?.toLowerCase();
    if (ap === "pm" && h < 12) h += 12; if (ap === "am" && h === 12) h = 0;
    const iso = `${m.y}-${p2(m.mo)}-${p2(m.d)}T${p2(h)}:${p2(m.mi)}`;
    // Only a real date and time (a misread "31 Nov" or "25:70" would crash the payment window).
    const d = new Date(iso + ":00Z");
    if (h <= 23 && m.mi <= 59 && !isNaN(+d) && d.getUTCDate() === m.d) g.time = iso;
  }
  return g;
}
