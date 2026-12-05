// Independent re-verification: the same signed coupon can be re-opened with a
// different target hole, protected segment or per-seam cap. Each run is judged
// against that run's own material and real routing, and only an issued, replayed
// rework receipt is written. Run: node scripts/rework_recheck.mjs
import {writeFileSync, mkdirSync} from 'node:fs';
import {coupon} from '../src/material.mjs';
import {start, sewHole, step} from '../src/stitch.mjs';
import {issue} from '../src/ticket.mjs';
import {planRework, reworkReceipt, verifyRework, reworkLedger} from '../src/rework.mjs';

let work = start(coupon('training'));
for (let index = 0; index < 6; index += 1) {
  if (index === 4) work = step(work, {type: 'fit', bias: 2});
  work = sewHole(work);
}
const signed = issue(work, {upperLimit: 38, switchLimit: 1});

// Same old piece, three independent orders: different target, protected segment
// (raised D floor only on the D orders), and a different cap.
const orders = [
  {name: 'C target, protect A,B, cap 1', target: {bay: 'C', depthGain: 0.5},
    openSegment: ['C', 'D', 'E', 'F'], perSeam: 1, bandOverrides: []},
  {name: 'D target, narrow D–F segment, cap 1', target: {bay: 'D', depthGain: 1},
    openSegment: ['D', 'E', 'F'], perSeam: 1, bandOverrides: [{bay: 'D', floor: 1.25}],
    faceBand: {bay: 'D', floor: 1.25}},
  {name: 'D target, whole seam, cap 0.5', target: {bay: 'D', depthGain: 1},
    openSegment: ['A', 'B', 'C', 'D', 'E', 'F'], perSeam: 0.5,
    bandOverrides: [{bay: 'D', floor: 1.25}], faceBand: {bay: 'D', floor: 1.25}},
];

mkdirSync('out', {recursive: true});
for (const order of orders) {
  const plan = planRework(signed, order);
  console.log(`\n${order.name}: ${plan.feasible ? 'ADOPTABLE' : 'rejected'}` +
    (plan.feasible ? '' : ` — unmet ${plan.unmet.total} mm at ${plan.blocking.map(row => row.seamName).join(', ')}`));
  if (!plan.feasible) continue;
  const receipt = reworkReceipt(signed, order);
  const checked = verifyRework(receipt);
  if (!checked.feasible) throw new Error('Re-check failed.');
  const file = `out/rework-${order.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
  writeFileSync(`${file}.json`, JSON.stringify(receipt, null, 2) + '\n');
  writeFileSync(`${file}.csv`, reworkLedger(receipt));
  console.log(`  wrote ${file}.json and ${file}.csv; net reels ${receipt.used.upper}/${receipt.used.lower} mm.`);
}
console.log('\nThe original signed coupon is unchanged; every rework receipt replays its source first.');
