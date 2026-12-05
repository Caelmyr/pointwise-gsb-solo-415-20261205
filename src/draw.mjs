import {phaseView} from './stitch.mjs';

const bright = '#0d7490';
const copper = '#b54424';

function path(ctx, points, stroke, width) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.stroke();
}

export function draw(canvas, work, selected = -1) {
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const top = 108;
  const scale = 20;
  const count = work.piece.bays.length;
  const slot = (width - 130) / count;
  const x = i => 72 + (i + .5) * slot;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#f8f5ed';
  ctx.fillRect(0, 0, width, height);
  ctx.font = '15px system-ui';
  ctx.fillStyle = '#32464d';
  ctx.fillText('UPPER FACE', 26, 34);
  ctx.fillText('CROSS SECTION · mm below upper face', 26, height - 23);
  for (let i = 0; i < count; i++) {
    const bay = work.piece.bays[i];
    const left = x(i) - slot * .5;
    const materialHeight = bay.height * scale;
    ctx.fillStyle = '#eed8a6';
    ctx.fillRect(left, top, slot, materialHeight / 2);
    ctx.fillStyle = '#d7ad7a';
    ctx.fillRect(left, top + materialHeight / 2, slot, materialHeight / 2);
    ctx.fillStyle = 'rgba(30, 118, 97, 0.24)';
    ctx.fillRect(left + 5, top + bay.floor * scale, slot - 10, (bay.ceiling - bay.floor) * scale);
    ctx.strokeStyle = '#aa865b';
    ctx.setLineDash([2, 4]);
    path(ctx, [[left, top - 10], [left, top + materialHeight]], '#a17e54', 1);
    ctx.setLineDash([]);
    if (selected === i || work.index === i) {
      ctx.strokeStyle = selected === i ? '#195966' : '#a56c38';
      ctx.lineWidth = 2;
      ctx.strokeRect(left + 2, top - 2, slot - 4, materialHeight + 4);
    }
    ctx.fillStyle = '#35424c';
    ctx.font = 'bold 19px system-ui';
    ctx.fillText(bay.key, x(i) - 6, top + materialHeight + 38);
    const row = work.stitches[i];
    const feet = Math.min(13, slot * .2);
    if (row) {
      const bottom = top + materialHeight;
      // Draw the two material strands from their own faces to the common lock.
      if (row.caught) {
        const lock = top + row.depth * scale;
        path(ctx, [[left, top - 3], [x(i) - feet, top - 3], [x(i), lock], [x(i) + feet, top - 3], [left + slot, top - 3]], bright, 3);
        path(ctx, [[left, bottom + 3], [x(i) - feet, bottom + 3], [x(i), lock], [x(i) + feet, bottom + 3], [left + slot, bottom + 3]], copper, 3);
        ctx.fillStyle = row.approved ? '#144c43' : '#88271d';
        ctx.beginPath();
        ctx.arc(x(i), lock, 4, 0, 2 * Math.PI);
        ctx.fill();
        if (row.slack) {
          const side = row.slackFace === 'top' ? -1 : 1;
          const face = side < 0 ? top : bottom;
          path(ctx, [[x(i) - 6, face], [x(i) - 6, face + side * row.slack * scale / 2],
            [x(i) + 6, face + side * row.slack * scale / 2], [x(i) + 6, face]], side < 0 ? copper : bright, 3);
        }
      } else {
        path(ctx, [[left, top - 3], [left + slot, top - 3]], bright, 3);
        path(ctx, [[left, bottom + 3], [left + slot, bottom + 3]], copper, 3);
        path(ctx, [[x(i), top], [x(i), bottom]], '#8a392c', 1);
      }
    }
  }
  if (work.index < count) {
    const site = x(work.index);
    const status = phaseView(work);
    path(ctx, [[site, 50], [site, top + (status.needleInCloth ? 49 : -10)]], '#35424c', 5);
    if (status.opening) {
      ctx.beginPath();
      ctx.ellipse(site + 12, top + 31, 13, 16, 0, 0, Math.PI * 2);
      ctx.strokeStyle = bright;
      ctx.lineWidth = 2;
      ctx.stroke();
      const flyY = top + 47 - work.hookHeight * 16;
      path(ctx, [[site + 28, flyY], [site + (work.phase === 'take-up' ? 3 : 40), flyY]], copper, 4);
    }
  }
}
