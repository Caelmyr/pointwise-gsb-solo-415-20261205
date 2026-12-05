export const phases = Object.freeze(['lower', 'raise-loop', 'shuttle', 'take-up', 'feed']);
export const labels = Object.freeze({lower: 'Lower needle', 'raise-loop': 'Raise the thread loop',
  shuttle: 'Pass the shuttle', 'take-up': 'Seat the stitch and lift', feed: 'Feed one hole'});

export function moveCrank(phase, requested) {
  const index = phases.indexOf(phase);
  if (index < 0 || phase !== requested) throw new Error(`At this handwheel position, ${labels[phase] || 'the coupon is finished'}.`);
  return phases[(index + 1) % phases.length];
}

export function loopPresent(phase) {
  return phase === 'shuttle' || phase === 'take-up';
}

export function needleInCloth(phase) {
  return phase === 'raise-loop' || loopPresent(phase);
}

export function loopAperture(phase) {
  return loopPresent(phase) ? Object.freeze({bottom: 0, top: 2}) : null;
}
