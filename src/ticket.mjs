import {material, spec} from './material.mjs';
import {replay} from './stitch.mjs';

export function inspect(work, order = {}) {
  const upperLimit = order.upperLimit ?? work.upper.capacity;
  const switchLimit = order.switchLimit ?? 1;
  if (!Number.isFinite(upperLimit) || upperLimit <= 0 || !Number.isInteger(switchLimit) || switchLimit < 0) {
    throw new RangeError('Set a positive upper reel limit and whole brake-change count.');
  }
  const issues = [];
  if (work.phase !== null) issues.push('The actual coupon still has holes to complete.');
  for (const row of work.stitches) {
    if (!row.caught) issues.push(`${row.bay}: missed the loop.`);
    else if (row.slack > 0) issues.push(`${row.bay}: ${row.slack} mm of thread exposed on the ${row.slackFace} face.`);
    else if (!row.approved) issues.push(`${row.bay}: the lock lies outside its clearance band.`);
  }
  if (work.used.upper > upperLimit) issues.push('The upper reel allowance was exceeded.');
  if (work.switches > switchLimit) issues.push('The brake-change allowance was exceeded.');
  return {ready: issues.length === 0, issues, upperLimit, switchLimit};
}

export function issue(work, order) {
  const state = inspect(work, order);
  if (!state.ready) throw new Error(state.issues.join(' '));
  return {version: 1, material: spec(work.piece), settings: {...work.settings},
    events: work.events.map(event => ({...event})), order: {upperLimit: state.upperLimit, switchLimit: state.switchLimit},
    stitches: work.stitches.map(row => ({...row})), used: {...work.used}, switches: work.switches};
}

const evidenceKeys = ['bay', 'x', 'hole', 'bias', 'hookHeight', 'caught', 'reason', 'freeDepth', 'depth',
  'slack', 'slackFace', 'clearance', 'approved', 'height', 'floor', 'ceiling', 'upperId', 'lowerId',
  'upper', 'lower', 'upperStart', 'lowerStart', 'upperEnd', 'lowerEnd'];

export function verifyPacket(packet) {
  if (packet?.version !== 1) throw new TypeError('Choose a Shuttle Trace receipt.');
  const work = replay(material(packet.material), packet.settings, packet.events);
  const state = inspect(work, packet.order);
  if (!state.ready || !Array.isArray(packet.stitches) || packet.stitches.length !== work.stitches.length ||
      work.switches !== packet.switches || work.used.upper !== packet.used?.upper || work.used.lower !== packet.used?.lower ||
      work.stitches.some((row, i) => evidenceKeys.some(key => row[key] !== packet.stitches[i]?.[key]))) {
    throw new Error('The recorded holes, thread use or order differ from the physical replay.');
  }
  return work;
}

export function receive(packet, actual = {}) {
  const work = verifyPacket(packet);
  const row = work.stitches.find(stitch => stitch.bay === actual.bay);
  if (!actual.bay || !actual.upperId || !actual.lowerId || actual.caught === undefined || !Number.isFinite(actual.depth)) {
    return {status: 'waiting', reason: 'Measure one real hole, its lock depth and both original reels.'};
  }
  if (!row || actual.depth !== row.depth || actual.caught !== row.caught ||
      actual.upperId !== row.upperId || actual.lowerId !== row.lowerId) {
    return {status: 'rejected', reason: 'The independent hole observation differs from the issued piece.'};
  }
  return {status: 'accepted', reason: `${row.bay}: ${row.depth} mm below the upper face, both original lines locked.`};
}

export function ledger(packet) {
  verifyPacket(packet);
  const fields = ['bay', 'x', 'height', 'floor', 'ceiling', 'bias', 'hookHeight', 'caught', 'depth',
    'slack', 'clearance', 'upperId', 'upperStart', 'upperEnd', 'lowerId', 'lowerStart', 'lowerEnd'];
  return [fields.join(','), ...packet.stitches.map(row => fields.map(key => row[key] ?? '').join(','))].join('\n') + '\n';
}
