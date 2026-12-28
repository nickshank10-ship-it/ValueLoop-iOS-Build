import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evidencePath, serialTaskQueue } from '../src/deviceSafety';

test('only generated evidence names resolve to the dedicated directory', () => {
  const root = 'file:///private/Documents/';
  const name = '955badbe-1234-4cde-9abc-0123456789ab.jpg';
  assert.equal(evidencePath(root, 'vl:'+name), root+'valueloop/'+name);
  assert.equal(evidencePath(root.slice(0,-1), 'vl:'+name), root+'valueloop/'+name);
  for (const invalid of ['vl:../other.jpg','vl:%2e%2e%2fsecret.png','vl:/tmp/photo.jpg','vl:'+name+'/../../secret','vl:'+name+'?query','vl:'+name+'\n','https://example.test/receipt.jpg','file:///other/photo.jpg','data:image/jpeg;base64,x','',null,{},'vl:fake.jpg']) {
    assert.equal(evidencePath(root, invalid),null);
  }
  assert.equal(evidencePath(null,'vl:'+name),null);
});

test('queued reminder replacements never overlap; later disable wins', async () => {
  const enqueue=serialTaskQueue();
  const timeline:string[]=[];
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve});
  let pending:string[]=[];
  const first=enqueue(async()=>{timeline.push('enable:start');pending=[];await gate;pending.push('deadline');timeline.push('enable:end')});
  const second=enqueue(async()=>{timeline.push('disable');pending=[]});
  await Promise.resolve();
  assert.deepEqual(timeline,['enable:start']);
  release();
  await Promise.all([first,second]);
  assert.deepEqual(timeline,['enable:start','enable:end','disable']);
  assert.deepEqual(pending,[]);
});

test('failed reminder replacement does not block a later update', async () => {
  const enqueue=serialTaskQueue();
  const failed=enqueue(async()=>{throw new Error('native scheduler failed')});
  const retry=enqueue(async()=>42);
  await assert.rejects(failed,/native scheduler failed/);
  assert.equal(await retry,42);
});
