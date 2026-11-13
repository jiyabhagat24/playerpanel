// Run: node --experimental-strip-types lib/ocr.check.mjs
import assert from "node:assert";
import { parseReceipt } from "./ocr.ts";
const g = parseReceipt(["Payment successful", "₹2,000", "Paid to test-merchant@bank", "12 Nov 2026, 3:45 PM", "UPI Ref No: 784351290021"]);
assert.equal(g.amount, 2000); assert.equal(g.utr, "784351290021"); assert.equal(g.upi, "test-merchant@bank"); assert.equal(g.time, "2026-11-12T15:45");
const h = parseReceipt(["Rs. 1,500.50", "Transaction ID T2611121545ABC123", "12/11/2026 09:05 AM"]);
assert.equal(h.amount, 1500.5); assert.equal(h.utr, "T2611121545ABC123"); assert.equal(h.time, "2026-11-12T09:05");
const n = parseReceipt(["nothing useful here"]); assert.ok(!n.amount && !n.utr && !n.time && !n.upi);
console.log("ocr parser ok");
