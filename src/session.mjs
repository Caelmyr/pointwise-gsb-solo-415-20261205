import {material, spec} from './material.mjs';
import {replay} from './stitch.mjs';
import {verifyPacket} from './ticket.mjs';

export function pack(work, archive = []) {
  return JSON.stringify({version: 1, material: spec(work.piece), settings: work.settings,
    events: work.events, archive}, null, 2) + '\n';
}

export function restore(text) {
  const doc = JSON.parse(text);
  if (doc?.version !== 1 || !Array.isArray(doc.archive) || doc.archive.length > 48) throw new TypeError('Load a valid saved workbench.');
  const work = replay(material(doc.material), doc.settings, doc.events);
  for (const packet of doc.archive) verifyPacket(packet);
  return {work, archive: doc.archive};
}

const key = 'shuttle-trace/workbench-v1';
export const save = (storage, work, archive) => storage.setItem(key, pack(work, archive));
export function reopen(storage) {
  const text = storage.getItem(key);
  if (!text) throw new Error('No workbench has been saved here.');
  return restore(text);
}
