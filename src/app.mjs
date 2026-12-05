import {coupon} from './material.mjs';
import {labels, phases} from './crank.mjs';
import {start, step, phaseView} from './stitch.mjs';
import {inspect, issue, ledger, receive, verifyPacket} from './ticket.mjs';
import {pack, reopen, restore, save} from './session.mjs';
import {draw} from './draw.mjs';

const $ = id => document.getElementById(id);
const text = (id, value) => { $(id).textContent = value; };
const number = id => $(id).value.trim() === '' ? NaN : Number($(id).value);
let work = start();
let archive = [];
let selectedHole = -1;
let selectedReceipt = -1;

function status(message, error = false) {
  text('status', message);
  $('status').dataset.error = error;
}

function action(callback) {
  try { callback(); }
  catch (error) { status(error.message, true); }
}

function receipt() {
  const packet = archive[selectedReceipt];
  if (!packet) throw new Error('Select an issued coupon first.');
  return packet;
}

const download = (filename, data, type) => {
  const object = URL.createObjectURL(new Blob([data], {type}));
  const a = document.createElement('a');
  a.href = object;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(object), 3000);
};

function renderHoles() {
  $('holes').replaceChildren(...work.piece.bays.map((bay, index) => {
    const row = document.createElement('tr');
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = bay.key;
    control.setAttribute('aria-pressed', String(selectedHole === index));
    control.onclick = () => { selectedHole = index; renderHoles(); draw($('section'), work, index); };
    const observed = work.stitches[index];
    const labels = observed ? [observed.caught ? (observed.approved ? 'Seated' : 'Outside rule') : 'Missed loop',
      observed.depth === null ? '—' : `${observed.depth} mm`,
      observed.slack ? `${observed.slack} mm exposed` : observed.clearance === null ? '—' : `${observed.clearance} mm`,
      `${observed.upper} / ${observed.lower} mm`] : ['Pending', '—', '—', '—'];
    for (const value of [control, ...labels]) {
      const cell = document.createElement('td');
      cell.append(value);
      row.append(cell);
    }
    return row;
  }));
  const site = work.piece.bays[selectedHole];
  const observed = work.stitches[selectedHole];
  text('hole-info', site ? `${site.key} · x ${site.x} mm · band ${site.floor}–${site.ceiling} mm` +
    (observed ? ` · ${observed.reason}` : '') : 'Select a hole to inspect its original position and clearance band.');
}

function order() {
  return {upperLimit: number('upper-limit'), switchLimit: number('switch-limit')};
}

function renderOrder() {
  try {
    const result = inspect(work, order());
    text('check-results', result.ready ? 'Complete and within the current issuance limits.' : result.issues.join(' '));
  } catch (error) { text('check-results', error.message); }
}

function renderArchive() {
  $('archive').replaceChildren(new Option('Select a receipt',''), ...archive.map((packet,index) =>
    new Option(`${index + 1} · ${packet.material.title} · upper ${packet.used.upper} mm`, String(index))));
  $('archive').value = selectedReceipt >= 0 ? String(selectedReceipt) : '';
  for (const id of ['png','csv','receipt-file']) $(id).disabled = !archive[selectedReceipt];
}

function render() {
  const stage = phaseView(work);
  text('coupon-title', work.piece.title);
  text('coupon-meta', `${work.piece.bays.length} original holes · ${work.piece.pitch} mm pitch · ${work.switches} brake changes`);
  text('phase-chip', stage.hole ? `Hole ${stage.hole} · ${stage.needleInCloth ? 'needle in cloth' : 'needle clear'}` : 'Needle clear');
  text('next', work.phase ? `Phase ${phases.indexOf(work.phase) + 1} of ${phases.length}` : `${work.stitches.length} holes completed`);
  text('advance', stage.next);
  $('advance').disabled = !work.phase;
  $('feed').disabled = !work.phase;
  $('fit').disabled = !work.phase;
  text('upper', `${work.used.upper} / ${work.upper.capacity} mm`);
  text('lower', `${work.used.lower} / ${work.lower.capacity} mm`);
  $('bias').value = work.bias;
  $('hook').value = work.hookHeight;
  renderHoles();
  $('history').replaceChildren(...work.events.map((event,index) => {
    const li = document.createElement('li');
    li.textContent = event.type === 'fit' ? `Brake ${event.bias} mm · shuttle ${event.hookHeight} mm` : labels[event.type];
    if (index === work.events.length - 1) li.setAttribute('aria-current','step');
    return li;
  }));
  draw($('section'), work, selectedHole);
  renderOrder();
  renderArchive();
}

function move(type) {
  const now = work;
  work = step(work, type);
  const last = work.stitches.at(-1);
  status(work === now ? 'The brake and shuttle already have those settings.' :
    type.type === 'take-up' ? `${last.bay} · ${last.reason}` : '');
  render();
}

function setRestored(data) {
  work = data.work;
  archive = data.archive;
  selectedHole = -1;
  selectedReceipt = archive.length - 1;
  $('upper-limit').value = work.upper.capacity;
  $('switch-limit').value = 1;
  text('witness-result','');
  render();
}

$('advance').onclick = () => action(() => move({type: work.phase}));
$('feed').onclick = () => action(() => move({type: 'feed'}));
$('fit').onclick = () => action(() => move({type: 'fit', bias: number('bias'), hookHeight: number('hook')}));
$('new-piece').onsubmit = event => {
  event.preventDefault();
  action(() => {
    work = start(coupon($('card').value), {upper:number('upper-stock'),lower:number('lower-stock')});
    selectedHole = -1;
    $('upper-limit').value = work.upper.capacity;
    status('Coupon loaded at the first hole.');
    render();
  });
};
for (const id of ['upper-limit','switch-limit']) $(id).oninput = renderOrder;
$('issue').onclick = () => action(() => {
  const packet = issue(work, order());
  const previous = archive.findIndex(existing => JSON.stringify(existing) === JSON.stringify(packet));
  if (previous < 0) {
    if (archive.length === 48) throw new Error('The bench has reached its receipt capacity. Export it before starting a fresh bench.');
    archive = [...archive, packet];
  }
  selectedReceipt = previous < 0 ? archive.length - 1 : previous;
  text('witness-result','');
  status(`Issued coupon ${selectedReceipt + 1}.`);
  renderArchive();
});
$('archive').onchange = () => {
  const value = $('archive').value;
  selectedReceipt = value === '' ? -1 : Number(value);
  text('witness-result','');
  renderArchive();
};
$('witness').onsubmit = event => {
  event.preventDefault();
  action(() => {
    const observed = $('check-caught').value;
    const result = receive(receipt(), {bay: $('check-hole').value.trim().toUpperCase(), depth: number('check-depth'),
      upperId: $('check-upper').value.trim(), lowerId: $('check-lower').value.trim(),
      caught: observed === '' ? undefined : observed === 'yes'});
    text('witness-result', result.reason);
    $('witness-result').dataset.kind = result.status;
  });
};
$('png').onclick = () => action(() => {
  const canvas = document.createElement('canvas');
  canvas.width = $('section').width;
  canvas.height = $('section').height;
  draw(canvas, verifyPacket(receipt()));
  canvas.toBlob(blob => { if (blob) download('shuttle-trace-section.png',blob,'image/png'); });
});
$('csv').onclick = () => action(() => download('shuttle-trace-stitches.csv',ledger(receipt()),'text/csv'));
$('receipt-file').onclick = () => action(() => download('shuttle-trace-receipt.json',JSON.stringify(receipt(),null,2)+'\n','application/json'));
$('save').onclick = () => action(() => { save(localStorage,work,archive); status('Saved the bench and issued coupons.'); });
$('reopen').onclick = () => action(() => { setRestored(reopen(localStorage)); status('Restored the needle position and issued coupons.'); });
$('export-bench').onclick = () => action(() => download('shuttle-trace-bench.json',pack(work,archive),'application/json'));
$('import-bench').onchange = async () => {
  const file = $('import-bench').files[0];
  if (!file) return;
  try { setRestored(restore(await file.text())); status('Imported the bench and its verified issued coupons.'); }
  catch (error) { status(error.message,true); }
  finally { $('import-bench').value = ''; }
};
render();
