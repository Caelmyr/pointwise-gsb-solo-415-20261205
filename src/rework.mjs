// Rework planner for an already signed Shuttle Trace lockstitch coupon.
//
// The physical operation re-seats existing locks in their original holes: a
// continuous run of existing presser stitches is opened and the two original
// lines are nudged along the original holes. No new needle hole is pierced and
// no fresh thread leaves either reel, so the combined two-line length at every
// hole and the net use of each reel are preserved.
//
// Moving a lock 1 mm deeper needs 2 mm of upper thread and returns 2 mm of
// lower thread along the same original line. All moves are in quarter-mm steps,
// only the interior seams of one loosened segment may carry thread, and the
// two ends of that segment (and every unloosened or unknotted hole) pass no
// thread across their outer seam.

import {material} from './material.mjs';
import {verifyPacket} from './ticket.mjs';

const Q = 4; // quarter-mm denominator

const q = value => {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value * Q)) {
    throw new RangeError('Rework moves and limits must be real quarter-millimetre values.');
  }
  return value;
};
const round4 = value => Math.round(value * Q) / Q;

// A reworked piece must stand on a fully sewn, captured, in-band receipt.
// A missed-loop surface trace is never a valid base, even if totals match.
export function baseline(packet) {
  const work = verifyPacket(packet);
  const bad = work.stitches.find(row => !row.caught);
  if (bad) throw new Error(`${bad.bay}: a missed-loop surface trace is not a seated signed seam and cannot be reworked.`);
  const loose = work.stitches.find(row => row.slack > 0 || !row.approved);
  if (loose) throw new Error(`${loose.bay}: only a fully seated signed seam can be reworked.`);
  return work;
}

// Raising a hole's lower clearance floor models the thin face interlining at D
// without changing its upper bound or touching any other original band.
function faceMaterial(piece, faceBand) {
  if (!faceBand) return piece;
  const bays = piece.bays.map(bay => bay.key === faceBand.bay
    ? [bay.key, bay.height, faceBand.floor, bay.ceiling]
    : [bay.key, bay.height, bay.floor, bay.ceiling]);
  return material({id: `${piece.id}-faced-${faceBand.bay.toLowerCase()}`,
    title: `${piece.title} · face interlining at ${faceBand.bay}`, pitch: piece.pitch, bays});
}

function buildModel(work, order) {
  const targetHole = order?.target?.bay;
  const depthGain = q(order?.target?.depthGain ?? 0);
  if (depthGain <= 0) throw new RangeError('State a positive quarter-mm depth gain for the target hole.');

  const openSet = new Set(order.openSegment ?? []);
  if (!openSet.has(targetHole)) throw new RangeError('The target hole must lie inside the loosened segment.');
  const piece = work.piece;
  const indices = piece.bays.map((_, index) => index).filter(index => openSet.has(piece.bays[index].key));
  if (indices.length < 2 || indices.some((index, i) => i && index !== indices[i - 1] + 1)) {
    throw new RangeError('Open one continuous run of at least two existing holes.');
  }
  const targetIndex = piece.bays.findIndex(bay => bay.key === targetHole);
  if (targetIndex < 0 || !indices.includes(targetIndex)) {
    throw new RangeError('The target hole must be an original hole inside the opened segment.');
  }
  const perSeam = q(order.perSeam ?? 1);
  if (perSeam <= 0) throw new RangeError('Set a positive per-seam movement allowance.');
  const bandOverrides = new Map((order.bandOverrides ?? []).map(row => [row.bay, q(row.floor)]));

  const holes = piece.bays.map((bay, index) => {
    const row = work.stitches[index];
    const floor = bandOverrides.has(bay.key) ? bandOverrides.get(bay.key) : bay.floor;
    const give = round4(Math.max(0, 2 * (row.depth - floor)));
    return {key: bay.key, index, floor: round4(floor), ceiling: bay.ceiling,
      originalDepth: row.depth, originalUpper: row.upper, originalLower: row.lower,
      upper: row.upper, lower: row.lower, give,
      sink: index === targetIndex ? depthGain : 0,
      depth: round4(row.depth + (index === targetIndex ? depthGain : 0)),
      open: openSet.has(bay.key)};
  });
  const target = holes[targetIndex];
  if (target.depth < target.floor - 1e-9 || target.depth > target.ceiling + 1e-9) {
    throw new RangeError(`${target.key}: the re-seated lock at ${target.depth} mm leaves its ${target.floor}–${target.ceiling} mm band.`);
  }
  // A target gain smaller than the interlining floor cannot seat a legal lock.
  if (target.depth < target.floor) {
    throw new RangeError(`${target.key}: the ${depthGain} mm gain seats the lock at ${target.depth} mm, below the ${target.floor} mm floor.`);
  }

  return {piece, holes, indices, leftEnd: indices[0], rightEnd: indices[indices.length - 1],
    targetIndex, perSeam, depthGain, targetHole};
}

// Resolve one side of the target into signed seam flows, walking from the
// nearest donor outward. `share` is the upper thread this side must deliver.
// A donor that frees `carry` mm shallows its own lock by carry/2.
function resolveSide(model, side, share) {
  const {holes, targetIndex, perSeam} = model;
  const sideIndices = side === 'left'
    ? model.indices.filter(index => index < targetIndex).sort((a, b) => b - a)
    : model.indices.filter(index => index > targetIndex).sort((a, b) => a - b);
  const flows = [];
  const blocking = [];
  let demand = q(share); // upper thread that must cross this side
  for (const index of sideIndices) {
    const seam = side === 'left' ? index : index - 1;
    const need = round4(demand);
    const cap = round4(Math.min(perSeam, holes[index].give));
    const carry = round4(Math.min(need, cap));
    if (need > carry + 1e-9) {
      blocking.push({seam, between: [holes[index].key, holes[side === 'left' ? index + 1 : index - 1].key],
        needed: need, carried: carry, perSeam, donorGive: holes[index].give,
        reason: holes[index].give <= perSeam + 1e-9 ? 'donor band exhausted' : 'per-seam movement cap reached'});
    }
    flows.push({seam, carry});
    holes[index].sink = round4(-carry / 2);
    holes[index].depth = round4(holes[index].originalDepth + holes[index].sink);
    if (holes[index].depth < holes[index].floor - 1e-9) {
      throw new Error(`${holes[index].key}: donor lock would leave its ${holes[index].floor} mm floor.`);
    }
    demand = round4(need - carry);
  }
  return {flows, unmet: demand, blocking};
}

// Maximum upper thread one side can deliver, honoring donor floors and caps.
function sideCapacity(model, side) {
  const {holes, targetIndex, perSeam} = model;
  const sideIndices = side === 'left'
    ? model.indices.filter(index => index < targetIndex).sort((a, b) => b - a)
    : model.indices.filter(index => index > targetIndex).sort((a, b) => a - b);
  let total = 0;
  for (const index of sideIndices) total = round4(total + Math.min(perSeam, holes[index].give));
  return total;
}

export function planRework(packet, order) {
  const work = baseline(packet);
  const model = buildModel(work, order);
  const targetNeed = round4(2 * model.depthGain);
  const capLeft = sideCapacity(model, 'left');
  const capRight = sideCapacity(model, 'right');

  // Split the target need across the two sides in quarter-mm steps, taking the
  // left side up to its capacity and the remainder from the right.
  const shareLeft = round4(Math.min(targetNeed, capLeft));
  const shareRight = round4(targetNeed - shareLeft);

  const left = resolveSide(model, 'left', shareLeft);
  const right = resolveSide(model, 'right', shareRight);
  const unmetTotal = round4(left.unmet + right.unmet);
  const feasible = unmetTotal === 0;

  const carryBySeam = new Map();
  for (const item of [...left.flows, ...right.flows]) carryBySeam.set(item.seam, item.carry);

  const seamName = seamIndex => `${model.holes[seamIndex].key}–${model.holes[seamIndex + 1].key}`;
  const blocking = feasible ? [] : [...left.blocking, ...right.blocking].map(row => ({...row, seamName: seamName(row.seam)}));

  const seams = [];
  for (let index = 0; index < model.holes.length - 1; index += 1) {
    const carry = round4(carryBySeam.get(index) ?? 0);
    const active = carry > 0;
    const [a, b] = [model.holes[index].key, model.holes[index + 1].key];
    seams.push({index, between: [a, b], upper: carry, lower: carry, active,
      upperDirection: active ? (index < model.targetIndex ? `${a} → ${b}` : `${b} → ${a}`) : null,
      lowerDirection: active ? (index < model.targetIndex ? `${b} → ${a}` : `${a} → ${b}`) : null,
      // The same two original reels run through every seam; an active seam holds
      // the repositioned co-axial original segment, an inactive one its untouched segment.
      upperReel: work.upper.id, lowerReel: work.lower.id,
      segment: active ? 'repositioned original segment on this seam' : 'untouched original segment on this seam'});
  }

  // Carry is upper thread moving toward D on each seam. Let f_i be the signed
  // net upper flow from hole i to hole i+1: +carry on a left seam (rightward
  // toward D), −carry on a right seam (leftward toward D). Lower thread runs
  // opposite. Hole k gains f_(k−1) from its left and loses f_k to its right, so
  // new_upper = orig + f_(k−1) − f_k; pass-through donors then net correctly.
  const signedFlow = seamIndex => {
    const carry = round4(carryBySeam.get(seamIndex) ?? 0);
    return seamIndex < model.targetIndex ? carry : -carry;
  };
  const holes = model.holes.map(hole => {
    const fLeft = hole.index === 0 ? 0 : signedFlow(hole.index - 1);
    const fRight = hole.index === seams.length ? 0 : signedFlow(hole.index);
    const reworkedUpper = round4(hole.originalUpper + fLeft - fRight);
    const reworkedLower = round4(hole.originalLower - fLeft + fRight);
    // givesUpper < 0 = the hole gave upper thread away; > 0 = it received some.
    const givesUpper = round4(reworkedUpper - hole.originalUpper);
    return {...hole, upper: reworkedUpper, lower: reworkedLower, givesUpper,
      conserved: Math.abs((reworkedUpper + reworkedLower) - (hole.originalUpper + hole.originalLower)) < 1e-9};
  });

  const netUpper = round4(holes.reduce((sum, hole) => sum + hole.upper, 0));
  const netLower = round4(holes.reduce((sum, hole) => sum + hole.lower, 0));
  const conservation = holes.map(hole => ({bay: hole.key, conserved: hole.conserved, reworkedUpper: hole.upper}));

  return {
    feasible,
    target: {bay: model.targetHole, depthGain: model.depthGain,
      originalDepth: holes[model.targetIndex].originalDepth, reworkedDepth: holes[model.targetIndex].depth,
      band: [holes[model.targetIndex].floor, holes[model.targetIndex].ceiling],
      upperNeeded: targetNeed, upperSupplied: round4(targetNeed - unmetTotal)},
    openSegment: model.indices.map(index => holes[index].key),
    sealedEnds: [holes[model.leftEnd].key, holes[model.rightEnd].key],
    perSeam: model.perSeam,
    holes: holes.map(({key, originalDepth, depth, floor, ceiling, originalUpper, upper,
      originalLower, lower, givesUpper, open}) => ({bay: key, originalDepth, reworkedDepth: depth,
      band: [floor, ceiling], originalUpper, reworkedUpper: upper, originalLower, reworkedLower: lower,
      givesUpper, open})),
    seams,
    // New cross-section lock at every original hole: same hole, same two reels,
    // re-seated depth and the band that proves it is captured in the material.
    crossSectionLocks: holes.map(hole => ({bay: hole.key, originalHole: true,
      originalDepth: hole.originalDepth, reworkedDepth: hole.depth,
      band: [hole.floor, hole.ceiling], inBand: hole.depth >= hole.floor - 1e-9 && hole.depth <= hole.ceiling + 1e-9,
      upperReel: work.upper.id, lowerReel: work.lower.id,
      moved: Math.abs(hole.depth - hole.originalDepth) > 1e-9})),
    reels: {upperId: work.upper.id, lowerId: work.lower.id},
    blocking,
    unmet: {left: left.unmet, right: right.unmet, total: unmetTotal},
    totals: {originalUpper: work.used.upper, reworkedUpper: netUpper,
      originalLower: work.used.lower, reworkedLower: netLower,
      preserved: netUpper === work.used.upper && netLower === work.used.lower},
    conservation,
    order: JSON.parse(JSON.stringify(order)),
  };
}

export function reworkReceipt(packet, order) {
  const plan = planRework(packet, order);
  if (!plan.feasible) {
    throw new Error(`The rework cannot pass the holes: ${plan.blocking.map(row =>
      `${row.seamName} needs ${row.needed} mm past it but passes ${row.carried} mm (${row.reason})`).join('; ') ||
      `short by ${plan.unmet.total} mm of upper thread`}`);
  }
  const work = baseline(packet);
  const faced = faceMaterial(work.piece, order.faceBand);
  return {version: 1, kind: 'rework', source: packet,
    material: {id: faced.id, title: faced.title, pitch: faced.pitch,
      bays: faced.bays.map(bay => [bay.key, bay.height, bay.floor, bay.ceiling])},
    order: JSON.parse(JSON.stringify(order)), plan,
    reels: {upperId: work.upper.id, lowerId: work.lower.id},
    used: {upper: plan.totals.reworkedUpper, lower: plan.totals.reworkedLower}};
}

export function verifyRework(receipt) {
  if (receipt?.version !== 1 || receipt.kind !== 'rework') throw new TypeError('Choose a Shuttle Trace rework receipt.');
  // The signed source must still replay exactly before any rework is trusted.
  verifyPacket(receipt.source);
  const replanned = planRework(receipt.source, receipt.order);
  if (!replanned.feasible) throw new Error('The recorded rework is not physically passable.');
  if (JSON.stringify(replanned.seams) !== JSON.stringify(receipt.plan.seams)) {
    throw new Error('The recorded thread moves differ from a physical re-plan.');
  }
  if (replanned.totals.reworkedUpper !== receipt.used.upper ||
      replanned.totals.reworkedLower !== receipt.used.lower) {
    throw new Error('The recorded net thread use differs from the physical re-plan.');
  }
  return replanned;
}

export function reworkLedger(receipt) {
  const plan = verifyRework(receipt);
  const head = ['bay', 'originalDepth', 'reworkedDepth', 'bandFloor', 'bandCeiling',
    'originalUpper', 'reworkedUpper', 'givesUpper', 'originalLower', 'reworkedLower'];
  const rows = plan.holes.map(hole => [hole.bay, hole.originalDepth, hole.reworkedDepth, ...hole.band,
    hole.originalUpper, hole.reworkedUpper, hole.givesUpper, hole.originalLower, hole.reworkedLower].join(','));
  const seamHead = 'seam,upperMm,upperDirection,lowerMm,lowerDirection,active,upperReel,lowerReel,segment';
  const seamRows = plan.seams.map(seam => [`${seam.between[0]}-${seam.between[1]}`, seam.upper,
    seam.upperDirection ?? '', seam.lower, seam.lowerDirection ?? '', seam.active,
    seam.upperReel, seam.lowerReel, seam.segment].join(','));
  return [[head.join(','), ...rows].join('\n'), '', [seamHead, ...seamRows].join('\n')].join('\n') + '\n';
}
