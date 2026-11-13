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

export interface Guess { amount?: number; utr?: string; time?: string; upi?: string }

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const p2 = (n: number) => String(n).padStart(2, "0");

/** Pull amount, UTR, time and receiving UPI out of OCR lines. Every field is a best guess and may be missing. */
export function parseReceipt(lines: string[]): Guess {
  const t = lines.join("\n");
  const g: Guess = {};

  const amt = t.match(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (amt) g.amount = Number(amt[1].replace(/,/g, ""));

  const labelled = t.match(/(?:UTR|UPI\s*(?:Ref(?:erence)?)?\s*(?:No\.?|ID|Number)?|Ref(?:erence)?\s*(?:No\.?|ID|Number)?|Transaction\s*ID)\s*[:#-]?\s*([A-Z0-9]{9,22})/i);
  const twelve = t.match(/\b\d{12}\b/);
  g.utr = (labelled?.[1] ?? twelve?.[0])?.toUpperCase();

  const upi = t.match(/[\w.-]{2,}@[a-z][a-z0-9]{1,30}/i);
  if (upi) g.upi = upi[0].toLowerCase();

  // "12 Nov 2026, 3:45 PM" or "12/11/2026 15:45"
  const a = t.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})[\s,at-]*(\d{1,2}):(\d{2})\s*([ap]m)?/i);
  const b = t.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})[\s,at-]*(\d{1,2}):(\d{2})\s*([ap]m)?/i);
  const m = a ? { d: +a[1], mo: MONTHS.indexOf(a[2].toLowerCase()) + 1, y: +a[3], h: +a[4], mi: +a[5], ap: a[6] }
          : b ? { d: +b[1], mo: +b[2], y: +b[3], h: +b[4], mi: +b[5], ap: b[6] } : null;
  if (m && m.mo > 0 && m.mo <= 12) {
    let h = m.h; const ap = m.ap?.toLowerCase();
    if (ap === "pm" && h < 12) h += 12; if (ap === "am" && h === 12) h = 0;
    g.time = `${m.y}-${p2(m.mo)}-${p2(m.d)}T${p2(h)}:${p2(m.mi)}`;
  }
  return g;
}
