import assert from 'node:assert/strict';
import test from 'node:test';
import {MARKET_SNAPSHOT,inspectMarketSnapshot,formatIndexChange} from '../src/marketContext';

test('verified November CPI-U release preserves category data and fixed official source',()=>{
 const view=inspectMarketSnapshot(MARKET_SNAPSHOT,new Date('2026-12-24T12:00:00Z'));
 assert.ok(view);
 assert.equal(view.periodLabel,'November 2026');
 assert.equal(view.sourceUrl,'https://www.bls.gov/news.release/archives/cpi_12102026.htm');
 assert.equal(view.ageDays,14);
 assert.deepEqual(view.rows.map(r=>[r.monthlySA,r.annualNSA]),[[0.9,1.4],[-0.6,-1.9],[-0.1,1.1],[0.2,3.7],[-1.6,-4.9],[-0.1,3.8]]);
 assert.equal(view.needsRefresh,false);
});
test('dated snapshot stays labeled and needs a refresh after 45 days',()=>{
 const view=(iso:string)=>inspectMarketSnapshot(MARKET_SNAPSHOT,new Date(iso));
 assert.equal(view('2027-01-23T23:59:59Z')?.needsRefresh,false);
 assert.equal(view('2027-01-24T00:00:00Z')?.needsRefresh,true);
 assert.equal(view('2027-02-05T00:00:00Z')?.periodLabel,'November 2026');
 assert.equal(view('2026-12-09T23:59:59Z'),null);
 assert.equal(view('invalid'),null);
});
test('invalid dates, incomplete or reordered categories and invalid changes fail closed',()=>{
 const now=new Date('2027-03-01T00:00:00Z');
 for(const snapshot of [
  {...MARKET_SNAPSHOT,released:'2026-02-30'}, {...MARKET_SNAPSHOT,period:'2026-13'},
  {...MARKET_SNAPSHOT,released:'2026-11-30'}, {...MARKET_SNAPSHOT,rows:[]},
  {...MARKET_SNAPSHOT,rows:[...MARKET_SNAPSHOT.rows].reverse()},
  {...MARKET_SNAPSHOT,rows:MARKET_SNAPSHOT.rows.map(r=>({...r,monthlySA:NaN}))},
  {...MARKET_SNAPSHOT,rows:MARKET_SNAPSHOT.rows.map(r=>({...r,annualNSA:Infinity}))},
  {...MARKET_SNAPSHOT,rows:MARKET_SNAPSHOT.rows.map(r=>({...r,annualNSA:-100}))}
 ]) assert.equal(inspectMarketSnapshot(snapshot,now),null);
});
test('change formatting distinguishes positive, negative and zero without implying profit',()=>{
 assert.equal(formatIndexChange(1.4),'+1.4%');
 assert.equal(formatIndexChange(-0.6),'-0.6%');
 assert.equal(formatIndexChange(0),'0.0%');
 assert.equal(formatIndexChange(-0),'0.0%');
});
