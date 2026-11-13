// Run: npx tsc lib/calc.ts lib/format.ts --outDir .calc-check --module commonjs --target es2020 --skipLibCheck && node lib/calc.check.cjs
const assert = require("node:assert");
const { pctOf, sumMoney, money, figures, weekRows, refreshCalc, finalOf, positionOf } = require("../.calc-check/calc.js");

// the example from the brief: Rs 5,000 rake x 40% = 2,000 gross, minus Rs 1,000 credit = 1,000
const wk = "2026-11-09";
const db = {
  rake: [{ playerId: "a", weekStart: wk, rake: 5000 }, { playerId: "b", weekStart: wk, rake: 6000 }],
  players: [{ id: "a", rakebackPct: 40 }, { id: "b", rakebackPct: 30 }, { id: "c", rakebackPct: 25 }],
  credits: [
    { playerId: "a", amount: 1000, date: "2026-11-11", status: "approved" },
    { playerId: "b", amount: 3000, date: "2026-11-12", status: "approved" },
    { playerId: "c", amount: 700, date: "2026-11-10", status: "approved" },   // credit but no rake
    { playerId: "a", amount: 999, date: "2026-11-16", status: "approved" },   // next week: must not count
    { playerId: "a", amount: 555, date: "2026-11-10", status: "rejected" },   // not approved: must not count
  ],
  calcs: [],
};
assert.deepEqual(figures(db, "a", wk), { rake: 5000, pct: 40, gross: 2000, credits: 1000, net: 1000 });
assert.equal(figures(db, "b", wk).net, -1200);                                // credits above gross show as owed back
assert.equal(figures(db, "c", wk).net, -700);
const rows = weekRows(db, wk);
assert.equal(rows.length, 3, "credit-only player must appear in the week");
assert.equal(sumMoney(rows.map((r) => r.net)), sumMoney(rows.map((r) => r.gross)) - sumMoney(rows.map((r) => r.credits)), "settlement total = gross - credits");

// a pending calculation follows later changes; an approved one never moves
const calc = { playerId: "a", weekStart: wk, status: "pending", rake: 5000, pct: 40, gross: 2000, credits: 1000, net: 1000 };
db.credits.push({ playerId: "a", amount: 250.5, date: "2026-11-12", status: "approved" });
assert.equal(refreshCalc(db, calc), true); assert.equal(calc.net, 749.5);
calc.status = "approved"; db.credits.push({ playerId: "a", amount: 1, date: "2026-11-12", status: "approved" });
assert.equal(refreshCalc(db, calc), false); assert.equal(calc.net, 749.5);

// adjustments and owed balances (mirrors Postgres owed_position)
assert.equal(finalOf(-1200, 500), -700);                       // a +500 adjustment shrinks a 1200 shortfall to 700
assert.equal(positionOf([1200], 0, 0), 1200);                  // owes 1200
assert.equal(positionOf([1200], 200, 0), 1000);                // repaid 200 -> owes 1000
assert.equal(positionOf([700], 1200, 0), -500);                // repaid 1200 but really owed 700 -> we owe a 500 refund
assert.equal(positionOf([700], 1200, 500), 0);                 // after refunding 500 -> square
assert.equal(positionOf([], 0, 0), 0);                         // nobody owes anything
assert.equal(positionOf([0.1, 0.2], 0, 0), 0.3); // no float drift when several shortfalls are added

// float drift
assert.equal(0.1 + 0.2 === 0.3, false); assert.equal(sumMoney([0.1, 0.2]), 0.3);
assert.equal(money(1.005), 1.01); assert.equal(pctOf(0.01, 50), 0.01);

// fuzz: pctOf must equal exact integer maths (round half up to the paisa), like Postgres round(x * pct / 100, 2)
let n = 0;
for (let i = 0; i < 50000; i++) {
  const paise = Math.floor(Math.random() * 1e9), p100 = Math.floor(Math.random() * 10001);
  const exact = Number((BigInt(paise) * BigInt(p100) + 5000n) / 10000n) / 100;
  assert.equal(pctOf(paise / 100, p100 / 100), exact, `rake ${paise / 100} @ ${p100 / 100}%`); n++;
}
console.log(`calc checks ok (${n} fuzz cases)`);
