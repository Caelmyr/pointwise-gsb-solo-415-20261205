import assert from 'node:assert/strict';
import test from 'node:test';
import {coupon, material, spec} from '../src/material.mjs';
import {loopAperture, moveCrank, needleInCloth, phases} from '../src/crank.mjs';
import {hook, payout, seat} from '../src/thread.mjs';
import {replay, sewHole, start, step} from '../src/stitch.mjs';
import {inspect, issue, ledger, receive, verifyPacket} from '../src/ticket.mjs';
import {pack, reopen, restore, save} from '../src/session.mjs';

function seam(switchAfter, piece = coupon(), options = {}) {
  let work = start(piece,options);
  for (let index = 0; index < piece.bays.length; index++) {
    if (index === switchAfter) work = step(work,{type:'fit',bias:2});
    work = sewHole(work);
  }
  return work;
}

const measure = {bay:'D',depth:1,caught:true,upperId:'upper-cobalt',lowerId:'bobbin-copper'};

test('material | original hole positions follow pitch and retain each physical band', () => {
  const piece = coupon();
  assert.deepEqual(piece.bays.map(row=>[row.key,row.x]), [['A',3],['B',6],['C',9],['D',12],['E',15],['F',18]]);
  assert.deepEqual([piece.bays[3].floor,piece.bays[3].ceiling],[0.75,3.5]);
});
test('material | one raised clearance band changes only the D lower depth bound', () => {
  const standard = spec(coupon()).bays;
  const modified = spec(coupon('raised-band')).bays;
  assert.deepEqual(modified.filter((_,i)=>i!==3),standard.filter((_,i)=>i!==3));
  assert.deepEqual(modified[3],['D',4,1.25,3.5]);
});
test('material | a duplicate original hole is invalid even with different thickness', () => {
  assert.throws(()=>material({id:'new',title:'example',pitch:3,bays:[['Q',4,1,3],['Q',1,0,1]]}),/unique/);
});
test('material | a clearance band extending outside the specimen is invalid', () => {
  assert.throws(()=>material({id:'new',title:'example',pitch:3,bays:[['Q',1,0,2]]}),/clearance/);
});
test('material | quarter-unit specimen retains original metadata on round trip', () => {
  const card = {id:'new',title:'Quarter stock',pitch:2.75,bays:[['Q',1.25,0.25,0.75],['R',3,0,2.5]]};
  assert.deepEqual(spec(material(card)),card);
  assert.equal(material(card).bays[1].x,5.5);
});

test('crank | needle can feed only after the whole capture and lift sequence', () => {
  assert.throws(()=>moveCrank('raise-loop','feed'),/handwheel/);
  assert.equal(moveCrank('feed','feed'),'lower');
});
test('crank | shuttle before loop creation cannot consume an action', () => {
  assert.throws(()=>moveCrank('raise-loop','shuttle'),/Raise the thread loop/);
  assert.equal(loopAperture('raise-loop'),null);
});
test('crank | a real opening is available at the shuttle phase', () => {
  assert.deepEqual(loopAperture('shuttle'),{bottom:0,top:2});
});
test('crank | the needle clears before feed and not at the shuttle', () => {
  assert.equal(needleInCloth('shuttle'),true);
  assert.equal(needleInCloth('feed'),false);
});
test('crank | five real actions return the wheel to the same phase', () => {
  assert.equal(phases.reduce(moveCrank,'lower'),'lower');
  assert.equal(loopAperture('lower'),null);
});

test('thread | shuttle touching the opening edge never captures the loop', () => {
  const opening = loopAperture('shuttle');
  assert.equal(hook(opening,2).caught,false);
  assert.equal(hook(opening,2).reason,'Shuttle touched the loop edge');
  assert.equal(hook(opening,1).caught,true);
});
test('thread | missing open loop and passing outside yield distinct evidence', () => {
  assert.equal(hook(null,1).reason,'No open loop');
  assert.equal(hook(loopAperture('shuttle'),2.5).reason,'Shuttle passed outside the loop');
});
test('thread | brake splits the actual length while preserving the two-line total', () => {
  assert.deepEqual(payout(3,4,-2),{upper:5,lower:9});
  assert.deepEqual(payout(3,4,2),{upper:9,lower:5});
});
test('thread | a lock pulled to the top retains measurable exposed slack', () => {
  const row = seat(coupon('thin-stock').bays[0],3,payout(3,1,-2),true);
  assert.deepEqual([row.freeDepth,row.depth,row.slack,row.slackFace,row.approved],[-0.5,0,1,'top',false]);
});
test('thread | loss of capture leaves the hole with no supported lock depth', () => {
  const row = seat(coupon().bays[0],3,payout(3,4,-2),false);
  assert.equal(row.depth,null);
  assert.equal(row.approved,false);
});

test('stitch | same surface pitch gives two real lock depths and distinct reel usage', () => {
  const stock = seam(4);
  const clearance = seam(3);
  assert.deepEqual(stock.stitches.map(row=>row.depth),[1,1,1,1,3,3]);
  assert.deepEqual(clearance.stitches.map(row=>row.depth),[1,1,1,3,3,3]);
  assert.deepEqual([stock.used,clearance.used],[{upper:38,lower:46},{upper:42,lower:42}]);
  assert.deepEqual(stock.stitches.map(row=>row.x),clearance.stitches.map(row=>row.x));
});
test('stitch | early drive leaves the material and its aperture in the same phase', () => {
  const work = step(start(),{type:'lower'});
  assert.throws(()=>step(work,{type:'feed'}),/handwheel/);
  assert.equal(work.index,0);
  assert.equal(work.events.length,1);
});
test('stitch | same payout and original holes can conceal a missed D lock', () => {
  let work = start();
  for (let i=0;i<6;i++) {
    if (i===3) work=step(work,{type:'fit',hookHeight:2});
    if (i===4) work=step(work,{type:'fit',bias:2,hookHeight:1});
    work=sewHole(work);
  }
  assert.deepEqual(work.used,seam(4).used);
  assert.deepEqual(work.stitches.map(row=>row.x),seam(4).stitches.map(row=>row.x));
  assert.equal(work.stitches[3].caught,false);
});
test('stitch | reaching a reel limit leaves the pending take-up unchanged', () => {
  let work = start(coupon(),{upper:4});
  for (const type of phases.slice(0,3)) work=step(work,{type});
  assert.throws(()=>step(work,{type:'take-up'}),/insufficient/);
  assert.deepEqual(work.used,{upper:0,lower:0});
  assert.equal(work.phase,'take-up');
});
test('stitch | stored actions replay the actual physical phase and active needle', () => {
  const work = step(sewHole(start()),{type:'lower'});
  const restored = replay(work.piece,work.settings,work.events);
  assert.deepEqual(restored.pierce,work.pierce);
  assert.equal(restored.phase,'raise-loop');
  assert.equal(restored.index,1);
});

test('ticket | the raised D band refuses the low route despite correct reel total', () => {
  assert.match(inspect(seam(4,coupon('raised-band')),{upperLimit:38}).issues.join(' '), /D: the lock lies outside/);
  assert.equal(inspect(seam(3,coupon('raised-band')),{upperLimit:42}).ready,true);
});
test('ticket | even payout seats every lock at the middle but only C and D qualify', () => {
  const work = seam(6,coupon(),{bias:0});
  assert.deepEqual(work.stitches.map(row=>row.depth),[2,2,2,2,2,2]);
  assert.deepEqual(work.stitches.filter(row=>row.approved).map(row=>row.bay),['C','D']);
  assert.deepEqual(work.used,{upper:42,lower:42});
  assert.equal(inspect(work).ready,false);
});
test('ticket | physical and order allowances are independent', () => {
  const work = seam(3);
  assert.match(inspect(work,{upperLimit:38,switchLimit:0}).issues.join(' '),/reel allowance.*brake-change/);
  assert.equal(inspect(work,{upperLimit:42,switchLimit:1}).ready,true);
});
test('ticket | no issue until the last sewn hole clears the needle', () => {
  let work = start(coupon('thin-stock'),{bias:0});
  for (const type of phases.slice(0,4)) work=step(work,{type});
  assert.throws(()=>issue(work),/still has holes/);
  assert.equal(inspect(step(work,{type:'feed'})).ready,true);
});
test('ticket | same-material receipt rejects substituted depth or reel identity', () => {
  const ticket = issue(seam(4));
  assert.equal(receive(ticket,{}).status,'waiting');
  assert.equal(receive(ticket,{...measure,depth:3}).status,'rejected');
  assert.equal(receive(ticket,{...measure,lowerId:'other'}).status,'rejected');
  assert.equal(receive(ticket,measure).status,'accepted');
});
test('ticket | replay detects a changed single lock despite equal total and hole counts', () => {
  const ticket = issue(seam(4));
  const rows = ledger(ticket).trimEnd().split('\n');
  assert.equal(rows.length,7);
  ticket.stitches[3].depth = 3;
  assert.throws(()=>verifyPacket(ticket),/physical replay/);
});

test('session | reopening preserves a frozen issued seam beside a partially lowered needle', () => {
  const ticket = issue(seam(4));
  const issuedBytes = ledger(ticket);
  const work = step(start(coupon('raised-band')),{type:'lower'});
  const restored = restore(pack(work,[ticket]));
  assert.equal(restored.work.phase,'raise-loop');
  assert.equal(restored.work.piece.id,'raised-band');
  assert.equal(ledger(restored.archive[0]),issuedBytes);
});
test('session | an exported coupon reenters through exact physical replay', () => {
  const done = seam(3);
  const restored = restore(pack(done,[issue(done)]));
  assert.deepEqual(restored.work.stitches,done.stitches);
  assert.deepEqual(verifyPacket(restored.archive[0]).used,done.used);
});
test('session | corrupt issued evidence never reopens as a good bench', () => {
  const doc = JSON.parse(pack(start(),[issue(seam(4))]));
  doc.archive[0].stitches[2].caught = false;
  assert.throws(()=>restore(JSON.stringify(doc)),/physical replay/);
});
test('session | local save can be restored on a separate state instance', () => {
  const map=new Map();
  const storage={setItem:(name,value)=>map.set(name,value),getItem:name=>map.get(name)};
  assert.throws(()=>reopen(storage),/No workbench/);
  const work = step(start(),{type:'lower'});
  save(storage,work,[]);
  assert.deepEqual(reopen(storage).work,work);
});
test('session | clicking fittings later never rewrites an archived lock', () => {
  const done=seam(4);
  const ticket=issue(done);
  const active=step(start(),{type:'fit',bias:2,hookHeight:1.5});
  const restored=restore(pack(active,[ticket]));
  assert.equal(restored.work.bias,2);
  assert.equal(restored.archive[0].stitches[3].depth,1);
  assert.equal(restored.archive[0].stitches[3].hookHeight,1);
});
