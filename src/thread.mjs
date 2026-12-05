export const biases = Object.freeze([-2, 0, 2]);
export const hookHeights = Object.freeze([0, 0.5, 1, 1.5, 2, 2.5]);

export function hook(phaseOpening, height) {
  if (!hookHeights.includes(height)) throw new RangeError('Select a real shuttle height.');
  if (!phaseOpening) return {caught: false, reason: 'No open loop'};
  const {bottom, top} = phaseOpening;
  if (height === bottom || height === top) return {caught: false, reason: 'Shuttle touched the loop edge'};
  if (height < bottom || height > top) return {caught: false, reason: 'Shuttle passed outside the loop'};
  return {caught: true, reason: 'Shuttle passed through the loop'};
}

export function payout(pitch, height, bias) {
  if (!biases.includes(bias)) throw new RangeError('Choose one of the three brake settings.');
  const base = pitch + height;
  if (base + bias <= 0 || base - bias <= 0) throw new RangeError('The selected brake cannot pay out both lines on this coupon.');
  return {upper: base + bias, lower: base - bias};
}

export function seat(bay, pitch, strands, caught) {
  if (!caught) return {freeDepth: null, depth: null, slack: null, slackFace: null, clearance: null, approved: false};
  const freeDepth = (strands.upper - pitch) / 2;
  const depth = Math.min(bay.height, Math.max(0, freeDepth));
  const slack = 2 * Math.abs(freeDepth - depth);
  const slackFace = freeDepth < 0 ? 'top' : freeDepth > bay.height ? 'bottom' : null;
  const clearance = Math.min(depth - bay.floor, bay.ceiling - depth);
  return {freeDepth, depth, slack, slackFace, clearance, approved: slack === 0 && clearance >= 0};
}
