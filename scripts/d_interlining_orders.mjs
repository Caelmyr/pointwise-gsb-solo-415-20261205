// Foreman work-order runner for the D-hole face-interlining rework.
// Run from the repository root: node scripts/d_interlining_orders.mjs
import {coupon} from '../src/material.mjs';
import {start, sewHole, step} from '../src/stitch.mjs';
import {issue} from '../src/ticket.mjs';
import {planRework, reworkReceipt, verifyRework, reworkLedger} from '../src/rework.mjs';

// The real signed coupon: 38 mm upper reel, brake change after C (seam(4)).
let work = start(coupon('training'));
for (let index = 0; index < work.piece.bays.length; index += 1) {
  if (index === 4) work = step(work, {type: 'fit', bias: 2});
  work = sewHole(work);
}
const signed = issue(work, {upperLimit: 38, switchLimit: 1});

// The thin face interlining raises only D's lower bound to 1.25 mm; its ceiling
// and every other hole keep their old real-material band.
const faceBand = {bay: 'D', floor: 1.25};
const bandOverrides = [faceBand];

const orders = [
  {name: '1 · protect A,B · cap 1 mm · D ≥ 2.00 mm',
    target: {bay: 'D', depthGain: 1.0}, openSegment: ['C', 'D', 'E', 'F'], perSeam: 1, bandOverrides, faceBand},
  {name: '2a · protect A,B · cap 1 mm · D ≥ 2.50 mm',
    target: {bay: 'D', depthGain: 1.5}, openSegment: ['C', 'D', 'E', 'F'], perSeam: 1, bandOverrides, faceBand},
  {name: '2b · whole seam loosened · cap 2 mm · D ≥ 2.50 mm',
    target: {bay: 'D', depthGain: 1.5}, openSegment: ['A', 'B', 'C', 'D', 'E', 'F'], perSeam: 2, bandOverrides, faceBand},
];

for (const order of orders) {
  const plan = planRework(signed, order);
  console.log('='.repeat(96));
  console.log(order.name);
  console.log('-'.repeat(96));
  console.log(`D: ${plan.target.originalDepth} → ${plan.target.reworkedDepth} mm ` +
    `(band ${plan.target.band[0]}–${plan.target.band[1]}), needs ${plan.target.upperNeeded} mm upper, ` +
    `supplied ${plan.target.upperSupplied} mm. Open ${plan.openSegment.length} holes: ${plan.openSegment.join(', ')}; ` +
    `sealed ends ${plan.sealedEnds.join(' & ')}. Per-seam cap ${plan.perSeam} mm.`);
  console.log('HOLE  depth        upper (orig→new; −gives away / +receives)   lower (orig→new)   band');
  for (const hole of plan.holes) {
    console.log(` ${hole.bay}    ${hole.originalDepth.toFixed(2)}→${hole.reworkedDepth.toFixed(2)}   ` +
      `${hole.originalUpper.toFixed(2)}→${hole.reworkedUpper.toFixed(2)} (net ${hole.givesUpper >= 0 ? '+' : ''}${hole.givesUpper.toFixed(2)})   ` +
      `${hole.originalLower.toFixed(2)}→${hole.reworkedLower.toFixed(2)}        [${hole.band[0]}, ${hole.band[1]}]`);
  }
  console.log('SEAM                 upper move              lower move');
  for (const seam of plan.seams) {
    if (!seam.active) continue;
    console.log(` ${seam.between[0]}–${seam.between[1]}              ${seam.upper.toFixed(2)} mm  ${seam.upperDirection}` +
      `   ${seam.lower.toFixed(2)} mm  ${seam.lowerDirection}`);
  }
  console.log(`Net reel use preserved: ${plan.totals.preserved} ` +
    `(upper ${plan.totals.originalUpper}→${plan.totals.reworkedUpper}, lower ${plan.totals.originalLower}→${plan.totals.reworkedLower}).`);
  if (plan.feasible) {
    console.log('VERDICT: ADOPTABLE.');
    const receipt = reworkReceipt(signed, order);
    const checked = verifyRework(receipt);
    console.log(`Receipt re-check: ${checked.feasible ? 'passes physical replay and conservation' : 'FAILED'}.`);
  } else {
    console.log('VERDICT: NOT ADOPTABLE.');
    for (const row of plan.blocking) {
      console.log(`  blocked seam ${row.seamName}: needs ${row.needed} mm past it, ` +
        `carries ${row.carried} mm — ${row.reason} (donor free ${row.donorGive} mm, cap ${row.perSeam} mm).`);
    }
    console.log(`  unmet upper thread: ${plan.unmet.total} mm (left ${plan.unmet.left}, right ${plan.unmet.right}).`);
  }
}

// The "ledger looks enough, the cloth says no" control. Across the whole coupon
// the donors free 3.0 mm of upper thread (A .5, B .5, C 1, E .5, F .5), equal to
// D's 3 mm need, so the aggregate ledger looks sufficient. But while A and B
// stay protected the B–C seam is sealed: their combined 1 mm cannot reach D, so
// only the C–F segment's 2 mm is routable and the job is 1 mm short. The block
// is reported seam by seam from the real routing, not from the aggregate.
const paperTotal = 0.5 + 0.5 + 1 + 0.5 + 0.5;
const protectedPlan = planRework(signed, {
  target: {bay: 'D', depthGain: 1.5}, openSegment: ['C', 'D', 'E', 'F'],
  perSeam: 1, bandOverrides, faceBand});
console.log('='.repeat(96));
console.log('CONTROL · ledger total vs. real per-seam routing · D gain 1.50 mm');
console.log('-'.repeat(96));
console.log(`Whole-coupon donor upper thread on paper: ${paperTotal} mm = D need 3 mm, yet A,B are protected.`);
console.log(`Routable inside the loosened C–F segment: 2 mm. Feasible: ${protectedPlan.feasible}; the piece is ${protectedPlan.unmet.total} mm short when seams are checked one by one.`);
for (const row of protectedPlan.blocking) {
  console.log(`  ${row.seamName}: the route needs ${row.needed} mm past it, the seam passes only ${row.carried} mm (${row.reason}).`);
}
console.log('  The B–C seam is sealed by the protected A,B band, so the 1 mm held at A and B is ledger-only.');

// Demonstrate the audit ledger for the adoptable whole-seam order.
const ledgerOrder = orders[2];
const receipt = reworkReceipt(signed, ledgerOrder);
console.log('='.repeat(96));
console.log('Downstream audit ledger (whole-seam rework):');
console.log('-'.repeat(96));
console.log(reworkLedger(receipt));

// A calculation-only plan must never be accepted as a rework: only an issued,
// replayed rework receipt counts. A missed-loop trace is rejected as a base.
let bad = start(coupon('training'));
for (let index = 0; index < 6; index += 1) {
  if (index === 3) bad = step(bad, {type: 'fit', hookHeight: 2});
  if (index === 4) bad = step(bad, {type: 'fit', bias: 2, hookHeight: 1});
  bad = sewHole(bad);
}
try {
  issue(bad, {upperLimit: 38, switchLimit: 1});
  console.log('ERROR: a missed-loop coupon was issued.');
} catch (error) {
  console.log(`Missed-loop trace refused as a rework base: ${error.message}`);
}
