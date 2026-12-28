import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeState, defaults, finishPendingPurge, pendingPurgeState, type NativeState, type PurgeOperations } from '../src/storage';
import { blankItem, type LedgerEntry } from '../src/types';

const item = {...blankItem('item-1','own','2026-12-22T00:00:00.000Z'), title:'Camera', photo:'vl:955badbe-1234-4cde-9abc-0123456789ab.jpg', paidPrice:0};
const ledger: LedgerEntry = {id:'ledger-1',itemId:item.id,title:'Loss',kind:'resale',status:'confirmed',amount:-12.25,date:'2026-12-22',note:'',demo:false};
const valid = {...defaults(), items:[item], ledger:[ledger], reminders:true};

test('fresh installation starts with empty inventory and disabled beta gates', () => {
  assert.deepEqual(decodeState(null), defaults());
  assert.equal(defaults().reminders,false);
  assert.equal(defaults().flags.photoAnalysis,false);
});
test('valid saved records round-trip without altering financial values or evidence', () => {
  assert.deepEqual(decodeState(JSON.stringify(valid)),valid);
});
test('malformed, truncated and unsupported saved states fail closed', () => {
  for(const raw of ['', 'null', '{"version":1', '[]', '{"version":2,"items":[],"ledger":[]}', '{"version":1,"items":null,"ledger":[]}'])
    assert.throws(()=>decodeState(raw),/No records have been overwritten/);
});
test('malformed nested real inventory is never silently discarded', () => {
  for(const bad of [null,{...item,make:null},{...item,photo:'file:///private/elsewhere.jpg'},{...item,comps:[null]},{...item,evidence:[{kind:'receipt'}]},{...item,mode:'unknown'},{...item,paidPrice:'500'},{...item,sellFeePct:101},{...item,demo:undefined}])
    assert.throws(()=>decodeState(JSON.stringify({...valid,items:[bad]})),/No records have been overwritten/);
});
test('malformed ledger records cannot corrupt totals or be silently discarded', () => {
  for(const bad of [null,{...ledger,kind:'arbitrary'},{...ledger,status:'bogus'},{...ledger,amount:'12'},{...ledger,kind:'refund',amount:-4},{...ledger,amount:null}])
    assert.throws(()=>decodeState(JSON.stringify({...valid,ledger:[bad]})),/No records have been overwritten/);
});
test('duplicate real record IDs and invalid reminder preference fail closed', () => {
  for(const state of [{...valid,items:[item,item]},{...valid,ledger:[ledger,ledger]},{...valid,reminders:'false'}])
    assert.throws(()=>decodeState(JSON.stringify(state)),/No records have been overwritten/);
});
test('explicit demo records are removed; legacy comparable basis remains optional', () => {
  const legacy={...item,comps:[{id:'comp',source:'User input',url:'',seenOn:'2026-12-22',price:30,kind:'used'}]};
  const loaded=decodeState(JSON.stringify({...valid,items:[legacy,{demo:true}],ledger:[ledger,{demo:true}],flags:{photoAnalysis:true,captureLimit:true}}));
  assert.deepEqual(loaded.items,[legacy]);
  assert.deepEqual(loaded.ledger,[ledger]);
  assert.equal(loaded.flags.photoAnalysis,false);
  assert.equal(loaded.flags.captureLimit,false);
});

test('legacy state without a purge marker remains readable; inconsistent markers fail closed', () => {
  const legacy={...valid} as Partial<typeof valid>;
  delete legacy.purgePending;
  assert.equal(decodeState(JSON.stringify(legacy)).purgePending,false);
  for(const bad of [{...valid,purgePending:true},{...defaults(),purgePending:'true'},{...defaults(),purgePending:true,reminders:true}])
    assert.throws(()=>decodeState(JSON.stringify(bad)),/No records have been overwritten/);
});


test('normal launch never deletes evidence or reminders', async () => {
  const forbidden=async()=>{throw new Error('cleanup must not run')};
  const ops:PurgeOperations={persist:forbidden,eraseEvidence:forbidden,cancelReminders:forbidden};
  assert.equal(await finishPendingPurge(valid,ops),valid);
});
test('confirmed deletion marker persists after restart and clears only after evidence and reminder cleanup', async () => {
  let persisted:NativeState=pendingPurgeState();
  const actions:string[]=[];
  const marker=decodeState(JSON.stringify(persisted));
  assert.equal(marker.purgePending,true);
  const result=await finishPendingPurge(marker,{
    persist:async state=>{actions.push('persist');persisted=state},
    eraseEvidence:async()=>{actions.push('photos')},
    cancelReminders:async()=>{actions.push('reminders')},
  });
  assert.equal(actions.at(-1),'persist');
  assert.deepEqual(new Set(actions),new Set(['photos','reminders','persist']));
  assert.deepEqual(result,defaults());
  assert.equal(persisted.purgePending,false);
});
test('failed native cleanup retains the durable marker and resumes on next launch', async () => {
  let persisted=pendingPurgeState(), attempts=0, notifications=0;
  const ops:PurgeOperations={
    persist:async state=>{persisted=state},
    eraseEvidence:async()=>{if(++attempts===1)throw Error('filesystem failure')},
    cancelReminders:async()=>{notifications++},
  };
  await assert.rejects(finishPendingPurge(persisted,ops),/cleanup is incomplete/);
  assert.equal(persisted.purgePending,true);
  assert.equal(notifications,1);
  await finishPendingPurge(decodeState(JSON.stringify(persisted)),ops);
  assert.equal(persisted.purgePending,false);
  assert.equal(attempts,2);
  assert.equal(notifications,2);
});
test('final storage failure cannot discard deletion intent; retry completes it', async () => {
  let persisted=pendingPurgeState(), writes=0;
  const ops:PurgeOperations={
    persist:async state=>{if(++writes===1)throw Error('disk full');persisted=state},
    eraseEvidence:async()=>{},
    cancelReminders:async()=>{},
  };
  await assert.rejects(finishPendingPurge(persisted,ops),/could not be finalized/);
  assert.equal(persisted.purgePending,true);
  await finishPendingPurge(decodeState(JSON.stringify(persisted)),ops);
  assert.equal(persisted.purgePending,false);
});
test('a contradictory deletion marker cannot call native deletion operations', async () => {
  const forbidden=async()=>{throw new Error('must not run')};
  await assert.rejects(finishPendingPurge({...valid,purgePending:true},{
    persist:forbidden,eraseEvidence:forbidden,cancelReminders:forbidden,
  }),/No records have been overwritten/);
});
