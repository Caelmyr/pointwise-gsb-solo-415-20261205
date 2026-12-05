const bays = [
  ['A', 4, 0.75, 1.25], ['B', 4, 0.75, 1.25],
  ['C', 4, 0.5, 3.25], ['D', 4, 0.75, 3.5],
  ['E', 4, 2.75, 3.25], ['F', 4, 2.75, 3.25],
];

export const cards = Object.freeze(['training', 'raised-band', 'thin-stock']);
const quarter = (value, min, max) => Number.isInteger(value * 4) && typeof value === 'number' && min <= value && value <= max;

export function material({id, title, pitch, bays: readings} = {}) {
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(id || '') || typeof title !== 'string' || !title.trim() || title.length > 65 ||
      !quarter(pitch, 1, 9) || !Array.isArray(readings) || !readings.length || readings.length > 12) {
    throw new TypeError('Use a named coupon, 1–12 holes and a real pitch of 1–9 mm in quarter steps.');
  }
  const labels = new Set();
  return Object.freeze({id, title, pitch, bays: Object.freeze(readings.map(([key, height, floor, ceiling], index) => {
    if (!/^[A-Z0-9]{1,4}$/.test(key || '') || labels.has(key) || !quarter(height, 0.5, 8) ||
        !quarter(floor, 0, height) || !quarter(ceiling, floor, height)) {
      throw new RangeError('Each original hole needs a unique name, thickness and a clearance band inside its material.');
    }
    labels.add(key);
    return Object.freeze({key, index, x: (index + 1) * pitch, height, floor, ceiling});
  }))});
}

export function coupon(id = 'training') {
  switch (id) {
    case 'training': return material({id, title: 'Six-hole teaching seam', pitch: 3, bays});
    case 'raised-band': return material({id, title: 'Raised clearance band', pitch: 3,
      bays: bays.map(row => row[0] === 'D' ? ['D', 4, 1.25, 3.5] : row)});
    case 'thin-stock': return material({id, title: 'Thin laminate', pitch: 3, bays: [['T', 1, 0, 1]]});
    default: throw new RangeError('Select a known coupon.');
  }
}

export function spec(coupon) {
  return {id: coupon.id, title: coupon.title, pitch: coupon.pitch,
    bays: coupon.bays.map(({key, height, floor, ceiling}) => [key, height, floor, ceiling])};
}
