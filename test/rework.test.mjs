import assert from 'node:assert/strict';
import test from 'node:test';
import {coupon} from '../src/material.mjs';
import {start, sewHole, step} from '../src/stitch.mjs';
import {issue} from '../src/ticket.mjs';
import {planRework, reworkReceipt, verifyRework, reworkLedger, baseline} from '../src/rework.mjs';

function signed38() {
  let work = start(coupon('training'));
  for (let index = 0; index < 6; index += 1) {
    if (index === 4) work = step(work, {type: 'fit', bias: 2});
    work = sewHole(work);
  }
  return issue(work, {upperLimit: 38, switchLimit: 1});
}

function missedLoop() {
  let work = start(coupon('training'));
  for (let index = 0; index < 6; index += 1) {
    if (index === 3) work = step(work, {type: 'fit', hookHeight: 2});
    if (index === 4) work = step(work, {type: 'fit', bias: 2, hookHeight: 1});
    work = sewHole(work);
  }
  return work;
}

const face = [{bay: 'D', floor: 1.25}];
const order1 = {target: {bay: 'D', depthGain: 1.0}, openSegment: ['C', 'D', 'E', 'F'],
  perSeam: 1, bandOverrides: face, faceBand: {bay: 'D', floor: 1.25}};
const order2a = {target: {bay: 'D', depthGain: 1.5}, openSegment: ['C', 'D', 'E', 'F'],
  perSeam: 1, bandOverrides: face, faceBand: {bay: 'D', floor: 1.25}};
const order2b = {target: {bay: 'D', depthGain: 1.5}, openSegment: ['A', 'B', 'C', 'D', 'E', 'F'],
  perSeam: 2, bandOverrides: face, faceBand: {bay: 'D', floor: 1.25}};

test('rework | protecting A,B reaches a 2 mm D lock by borrowing from C,E,F', () => {
  const plan = planRework(signed38(), order1);
  assert.equal(plan.feasible, true);
  assert.deepEqual(plan.openSegment, ['C', 'D', 'E', 'F']);
  assert.deepEqual(plan.sealedEnds, ['C', 'F']);
  assert.equal(plan.target.reworkedDepth, 2);
  const byBay = Object.fromEntries(plan.holes.map(hole => [hole.bay, hole]));
  assert.equal(byBay.C.reworkedDepth, 0.5);
  assert.equal(byBay.E.reworkedDepth, 2.75);
  assert.equal(byBay.F.reworkedDepth, 2.75);
  // givesUpper = reworked minus original upper. Donors give thread away
  // (negative); D receives the full 2 mm (positive) and returns lower thread.
  assert.equal(byBay.C.givesUpper, -1);
  assert.equal(byBay.F.givesUpper, -0.5);
  assert.equal(byBay.E.givesUpper, 0); // E passes F's thread through, net zero
  assert.equal(byBay.D.givesUpper, 1.5);
  assert.equal(byBay.D.reworkedUpper, 6.5);
  assert.equal(byBay.D.reworkedLower, 7.5);
});

test('rework | every active seam stays at or under the per-seam cap', () => {
  const plan = planRework(signed38(), order1);
  for (const seam of plan.seams.filter(seam => seam.active)) {
    assert.ok(seam.upper <= 1 && seam.lower <= 1, `${seam.between.join('-')} exceeded the cap`);
    assert.equal(seam.upper, seam.lower);
  }
  const active = plan.seams.filter(seam => seam.active).map(seam => seam.between.join('-'));
  assert.deepEqual(active, ['C-D', 'D-E', 'E-F']);
});

test('rework | upper thread moves toward D while lower thread returns the other way', () => {
  const plan = planRework(signed38(), order1);
  const cd = plan.seams.find(seam => seam.between.join('-') === 'C-D');
  assert.equal(cd.upperDirection, 'C → D');
  assert.equal(cd.lowerDirection, 'D → C');
  const ef = plan.seams.find(seam => seam.between.join('-') === 'E-F');
  assert.equal(ef.upperDirection, 'F → E');
  assert.equal(ef.lowerDirection, 'E → F');
});

test('rework | net reel use and every two-line total are preserved', () => {
  const plan = planRework(signed38(), order1);
  assert.equal(plan.totals.preserved, true);
  assert.deepEqual([plan.totals.reworkedUpper, plan.totals.reworkedLower], [38, 46]);
  assert.ok(plan.conservation.every(row => row.conserved));
  const byBay = Object.fromEntries(plan.holes.map(hole => [hole.bay, hole]));
  for (const bay of ['A', 'B', 'C', 'D', 'E', 'F']) {
    const hole = byBay[bay];
    assert.equal(hole.reworkedUpper + hole.reworkedLower, hole.originalUpper + hole.originalLower);
  }
});

test('rework | the 2.5 mm target fails under protection and names the blocking seams', () => {
  const plan = planRework(signed38(), order2a);
  assert.equal(plan.feasible, false);
  assert.equal(plan.unmet.total, 1);
  const names = plan.blocking.map(row => row.seamName);
  assert.ok(names.includes('D–E'));
  assert.ok(names.includes('E–F'));
  for (const row of plan.blocking) assert.ok(row.needed > row.carried);
  // D only ever receives the 2 mm that the C–F segment can route.
  assert.equal(plan.target.upperSupplied, 2);
});

test('rework | loosening the whole seam at a 2 mm cap reaches 2.5 mm at D', () => {
  const plan = planRework(signed38(), order2b);
  assert.equal(plan.feasible, true);
  assert.equal(plan.target.reworkedDepth, 2.5);
  assert.deepEqual(plan.sealedEnds, ['A', 'F']);
  assert.deepEqual(plan.unmet, {left: 0, right: 0, total: 0});
  const byBay = Object.fromEntries(plan.holes.map(hole => [hole.bay, hole]));
  assert.equal(byBay.A.reworkedDepth, 0.75);
  assert.equal(byBay.B.reworkedDepth, 0.75);
  assert.equal(byBay.C.reworkedDepth, 0.5);
  assert.equal(byBay.F.reworkedDepth, 2.75);
});

test('rework | quarter-mm steps and the new D floor are enforced', () => {
  assert.throws(() => planRework(signed38(),
    {...order1, target: {bay: 'D', depthGain: 0.3}}), /quarter-millimetre/);
  // The smallest legal gain (0.25 mm) seats D exactly on the new 1.25 mm floor.
  const onFloor = planRework(signed38(),
    {...order1, target: {bay: 'D', depthGain: 0.25}});
  assert.equal(onFloor.target.reworkedDepth, 1.25);
  // Raising the interlining floor above the seated depth makes the same move illegal.
  assert.throws(() => planRework(signed38(),
    {...order1, target: {bay: 'D', depthGain: 0.25},
      bandOverrides: [{bay: 'D', floor: 1.5}], faceBand: {bay: 'D', floor: 1.5}}),
    /leaves its 1.5–3.5/);
});

test('rework | a non-continuous or target-free segment is refused', () => {
  assert.throws(() => planRework(signed38(), {...order1, openSegment: ['B', 'D', 'E']}), /continuous/);
  assert.throws(() => planRework(signed38(), {...order1, openSegment: ['A', 'B']}), /target hole/);
});

test('rework | every seam records its two original reels and the co-axial segment', () => {
  const receipt = reworkReceipt(signed38(), order2b);
  const plan = verifyRework(receipt);
  for (const seam of plan.seams) {
    assert.equal(seam.upperReel, 'upper-cobalt');
    assert.equal(seam.lowerReel, 'bobbin-copper');
    assert.match(seam.segment, /original segment on this seam/);
  }
  // In the whole-seam order every loosened lock is re-seated, including the
  // pass-through E, whose net thread is zero but whose lock still shallows.
  const moved = plan.crossSectionLocks.filter(lock => lock.moved).map(lock => lock.bay);
  assert.deepEqual(moved, ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.ok(plan.crossSectionLocks.every(lock => lock.originalHole && lock.inBand));
  const dLock = plan.crossSectionLocks.find(lock => lock.bay === 'D');
  assert.deepEqual([dLock.reworkedDepth, dLock.band], [2.5, [1.25, 3.5]]);
  const csv = reworkLedger(receipt);
  assert.match(csv, /upperReel,lowerReel,segment/);
  assert.match(csv, /C-D,1,C → D,1,D → C,true,upper-cobalt,bobbin-copper/);
});

test('rework | an issued rework receipt replays its source and re-plan exactly', () => {
  const packet = signed38();
  const receipt = reworkReceipt(packet, order2b);
  const checked = verifyRework(receipt);
  assert.equal(checked.feasible, true);
  assert.deepEqual(receipt.used, {upper: 38, lower: 46});
  assert.equal(receipt.material.bays.find(row => row[0] === 'D')[2], 1.25);
  // Tampering with a recorded seam is detected.
  receipt.plan.seams[0].upper = 9;
  assert.throws(() => verifyRework(receipt), /differ from a physical re-plan/);
  const csv = reworkLedger(reworkReceipt(packet, order2b));
  assert.match(csv, /seam,upperMm,upperDirection/);
  assert.match(csv, /C-D,1,C → D/);
});

test('rework | a missed-loop surface trace is not a valid rework base', () => {
  const work = missedLoop();
  assert.equal(work.used.upper, 38); // totals match the good coupon...
  // ...but the bench refuses to issue it, so it can never become a rework base.
  assert.throws(() => issue(work, {upperLimit: 38, switchLimit: 1}), /missed the loop/);
  // And a hand-built packet carrying the missed stitch never passes physical
  // replay, so it cannot enter the rework planner.
  const fake = {version: 1, material: {id: work.piece.id, title: work.piece.title, pitch: work.piece.pitch,
    bays: work.piece.bays.map(bay => [bay.key, bay.height, bay.floor, bay.ceiling])},
    settings: work.settings, events: work.events, order: {upperLimit: 38, switchLimit: 1},
    stitches: work.stitches, used: {...work.used}};
  assert.throws(() => baseline(fake), /physical replay|seated signed seam|missed-loop/);
});

test('rework | the same old coupon can be re-planned with a different cap or segment', () => {
  const packet = signed38();
  // A narrower segment cannot reach 2 mm: only E,F free 1 mm on the right and C is absent.
  const narrow = planRework(packet, {...order1, openSegment: ['D', 'E', 'F']});
  assert.equal(narrow.feasible, false);
  // Re-running the same old piece with the whole seam open succeeds.
  assert.equal(planRework(packet, order2b).feasible, true);
});
