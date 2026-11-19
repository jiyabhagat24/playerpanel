// Self-check for the screenshot reader: npx tsx scripts/check-ocr.ts
import assert from "node:assert";
import { parseReceipt } from "../lib/ocr";

const gpay = parseReceipt(["To SAMA SRIYANSH REDDY", "₹1,500", "Completed", "19 Nov 2026, 1:17am", "Axis Bank 9539", "UPI transaction ID", "632349128499",
  "To: SAMA SRIYANSH REDDY", "••••••6357@pthdfc on Paytm", "From: DAKSH AGARWAL (Axis Bank)", "••••1105@okaxis on Google Pay", "Google transaction ID", "CICAgPjTu_D4Ug"]);
assert.equal(gpay.utr, "632349128499"); assert.equal(gpay.amount, 1500); assert.equal(gpay.time, "2026-11-19T01:17");
assert.ok(gpay.upi?.endsWith("6357@pthdfc"));
assert.equal(gpay.payee, "SAMA SRIYANSH REDDY");
const phonepe = parseReceipt(["Paid to", "jeev", "₹2,000", "Transaction ID", "T2611191234567890123", "UTR: 401234567890"]);
assert.equal(phonepe.utr, "401234567890");
assert.equal(phonepe.payee, "jeev");
const paytm = parseReceipt(["₹500", "UPI Ref No: 512345678901"]);
assert.equal(paytm.utr, "512345678901");
console.log("ocr checks pass");

// Masked UPI IDs match our account on the visible ending + bank handle; anyone else's UPI matches nothing.
import("../lib/autoRead").then(({ matchAccount }) => {
  const acc = [{ id: "jeev", identifier: "Yespay.mabs0577634wkit2549@yesbankltd" }, { id: "eko", identifier: "mab.037216032050008@axisbank" }] as never[];
  assert.equal(matchAccount(gpay.upis!, acc), undefined);
  assert.equal((matchAccount(["••••••2050008@axisbank"], acc) as { id: string } | undefined)?.id, "eko");
  assert.equal((matchAccount(["mab.037216032050008@axisbank"], acc) as { id: string } | undefined)?.id, "eko");
  assert.equal(matchAccount(["••••0008@ybl"], acc), undefined);
  console.log("account checks pass");
});
