import {coupon} from './material.mjs';
import {labels, loopAperture, moveCrank, needleInCloth, phases} from './crank.mjs';
import {biases, hook, hookHeights, payout, seat} from './thread.mjs';

function spool(name, amount, defaults) {
  const allowed = typeof amount === 'number' && Number.isInteger(amount * 4) && 0 < amount && amount <= 500;
  if (!allowed) throw new RangeError('Use 0.25–500 mm of thread on each reel.');
  const id = name ?? defaults;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,24}$/.test(id)) throw new TypeError('Name each original thread reel.');
  return Object.freeze({id, capacity: amount});
}

export function start(piece = coupon(), options = {}) {
  const upper = spool(options.upperId, options.upper ?? 50, 'upper-cobalt');
  const lower = spool(options.lowerId, options.lower ?? 50, 'bobbin-copper');
  const bias = options.bias ?? -2;
  const hookHeight = options.hookHeight ?? 1;
  if (!biases.includes(bias) || !hookHeights.includes(hookHeight) || upper.id === lower.id) {
    throw new RangeError('Choose distinct reels and real brake and shuttle settings.');
  }
  return {piece, upper, lower, bias, hookHeight, phase: 'lower', index: 0, switches: 0,
    used: {upper: 0, lower: 0}, events: [], stitches: [], pierce: null,
    settings: {upper: upper.capacity, lower: lower.capacity, upperId: upper.id, lowerId: lower.id, bias, hookHeight}};
}

export function step(work, action) {
  if (!action || typeof action !== 'object') throw new TypeError('Choose a handwheel or fitting action.');
  const bay = work.piece.bays[work.index];
  if (!bay) throw new Error('This coupon has already cleared the needle.');
  let next = {...work};
  if (action.type === 'fit') {
    if (work.phase !== 'lower') throw new Error('Finish this needle cycle before changing the brake or shuttle.');
    const {bias = work.bias, hookHeight = work.hookHeight} = action;
    if (!biases.includes(bias) || !hookHeights.includes(hookHeight)) throw new RangeError('Choose real fitting values.');
    if (bias === work.bias && hookHeight === work.hookHeight) return work;
    next = {...next, bias, hookHeight, switches: work.switches + Number(work.index > 0 && bias !== work.bias)};
  } else {
    next.phase = moveCrank(work.phase, action.type);
    if (action.type === 'lower') next.pierce = {bay: bay.key, x: bay.x, hole: work.index, bias: work.bias, hookHeight: work.hookHeight};
    if (action.type === 'shuttle') next.pierce = {...work.pierce, ...hook(loopAperture(work.phase), work.hookHeight)};
    if (action.type === 'take-up') {
      const strands = payout(work.piece.pitch, bay.height, work.pierce.bias);
      const used = {upper: work.used.upper + strands.upper, lower: work.used.lower + strands.lower};
      if (used.upper > work.upper.capacity || used.lower > work.lower.capacity) throw new Error('One of the original reels has insufficient thread for this stitch.');
      const measured = seat(bay, work.piece.pitch, strands, work.pierce.caught);
      const stitched = {...work.pierce, ...measured, height: bay.height, floor: bay.floor, ceiling: bay.ceiling,
        upperId: work.upper.id, lowerId: work.lower.id, upper: strands.upper, lower: strands.lower,
        upperStart: work.used.upper, lowerStart: work.used.lower, upperEnd: used.upper, lowerEnd: used.lower};
      next = {...next, stitches: [...work.stitches, stitched], used};
    }
    if (action.type === 'feed') {
      next.index += 1;
      next.pierce = null;
      if (next.index === work.piece.bays.length) next.phase = null;
    }
  }
  return {...next, events: [...work.events, action.type === 'fit' ? {type: 'fit', bias: next.bias, hookHeight: next.hookHeight} : {type: action.type}]};
}

export function replay(piece, settings, events) {
  if (!Array.isArray(events) || events.length > 300) throw new TypeError('Use a valid list of actual handwheel actions.');
  return events.reduce(step, start(piece, settings));
}

export function phaseView(work) {
  return {next: work.phase ? labels[work.phase] : 'Coupon complete', needleInCloth: needleInCloth(work.phase),
    opening: loopAperture(work.phase), hole: work.piece.bays[work.index]?.key ?? null};
}

export function sewHole(work) {
  if (work.phase !== 'lower') throw new Error('Start a full cycle at the parked needle.');
  return phases.reduce((state, type) => step(state, {type}), work);
}
