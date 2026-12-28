import assert from 'node:assert/strict';
import test from 'node:test';
import {sellNet} from '../src/calc';
import {blankItem} from '../src/types';
import {resaleReport,conservativeTargetAsk,resaleReportToCsv} from '../src/proReports';
function item(id:string, fields:Partial<ReturnType<typeof blankItem>>={}) {
  return {...blankItem(id,'sell','2026-12-23T00:00:00Z'),title:id,paidPrice:50,listPrice:100,sellFeePct:10,sellShipping:5,sellOther:0,...fields};
}
test('resale reports keep projected proceeds, fees and break-even distinct',()=>{
  const r=resaleReport([item('A')]); assert.equal(r.totalList,100); assert.equal(r.totalNet,85); assert.equal(r.totalProfit,35); assert.equal(r.rows[0].breakEven,61.12);
});
test('excludes demo, archived, non-resale and incomplete records',()=>{
  const r=resaleReport([item('A'),item('B',{sellShipping:null}),item('C',{archived:true}),item('D',{demo:true}),item('E',{mode:'own'}),item('F',{sellFeePct:101})]);
  assert.equal(r.rows.length,1); assert.equal(r.incomplete,2);
});
test('losses are included and sorted; explicit zero values are valid',()=>{
  const r=resaleReport([item('A'),item('B',{listPrice:0,sellFeePct:0,sellShipping:0})]);
  assert.equal(r.rows[0].title,'B'); assert.equal(r.totalProfit,-15);
});
test('100 percent fees have no meaningful break-even sale price',()=>{
  assert.equal(resaleReport([item('A',{sellFeePct:100})]).rows[0].breakEven,null);
});


test('target asks are conservative and round safely to the next cent',()=>{
  assert.equal(conservativeTargetAsk(50,5,0,10,25),88.89);
  assert.equal(conservativeTargetAsk(0.01,0,0,99.99,0),100);
  assert.equal(conservativeTargetAsk(10,0,0,12.5,0),11.43);
  assert.equal(conservativeTargetAsk(0,0,0,0,0),0);
});
test('target planner excludes invalid or unrepresentable calculations',()=>{
  for(const args of [[10,0,0,100,1],[10,0,0,101,0],[0,-1,0,0,0],[10,0,0,NaN,0],[1,0,0,0,-1],[Number.MAX_SAFE_INTEGER/100,0,0,99.99,1]]){
    assert.equal(conservativeTargetAsk(...args as [number,number,number,number,number]),null);
  }
});
test('report target is an optional local scenario; no edits, false proceeds or demo figures',()=>{
  const rows=[item('A'),item('B',{listPrice:70}),item('C',{sellFeePct:100}),item('demo',{demo:true})];
  const before=JSON.stringify(rows);const r=resaleReport(rows,25);
  assert.equal(r.targetProfit,25);assert.equal(r.targetFeasible,2);assert.equal(r.targetMet,1);
  assert.equal(r.rows.find(x=>x.itemId==='A')?.versusTarget,11.11);assert.equal(r.rows.find(x=>x.itemId==='B')?.versusTarget,-18.89);
  assert.equal(r.rows.find(x=>x.itemId==='C')?.targetAsk,null);
  assert.equal(r.totalNet,resaleReport(rows).totalNet);assert.equal(JSON.stringify(rows),before);
  assert.equal(resaleReport(rows,-1).targetProfit,null);
});

test('projection export defaults to minimized fields and clearly labels forecasts',()=>{
  const input=[item('private-id',{title:'private title',serial:'SECRET SERIAL',notes:'PRIVATE NOTE',photo:'PRIVATE PHOTO'}),item('demo-id',{demo:true,title:'FAKE DEMO'}),item('incomplete',{sellShipping:null})];
  const csv=resaleReportToCsv(resaleReport(input,25));
  assert.equal(csv.split('\n').length,2);
  assert.match(csv,/PROJECTION - NOT A COMPLETED SALE,1,50,100,85,35,61.12,25,88.89,11.11/);
  assert.doesNotMatch(csv,/Item title|private-id|private title|SECRET SERIAL|PRIVATE NOTE|PRIVATE PHOTO|FAKE DEMO|incomplete/);
});
test('explicit title inclusion neutralizes formula and escapes CSV syntax',()=>{
  const r=resaleReport([item('x',{title:'  =HYPERLINK("https://invalid.example")'}),item('y',{title:'a,b "name"'}),item('z',{title:'\tplain'})]);
  const csv=resaleReportToCsv(r,true);
  assert.match(csv,/Item title/);
  assert.ok(csv.includes('"\x27  =HYPERLINK(""https://invalid.example"")"'));
  assert.ok(csv.includes('"a,b ""name"""'));
  assert.ok(csv.includes("\x27\tplain"));
});
test('projection export separates losses and leaves uncomputable targets empty',()=>{
  const r=resaleReport([item('x',{sellFeePct:100,listPrice:20})],10);
  const lines=resaleReportToCsv(r).split('\n');
  assert.equal(lines[1],'PROJECTION - NOT A COMPLETED SALE,1,50,20,-5,-55,,10,,,20,5,0,-275,No');
  assert.equal(resaleReportToCsv(resaleReport([])).split('\n').length,1);
});

test('selling cost breakdown matches per-listing fee rounding and excludes demo listings', () => {
  const report = resaleReport([
    item('One', {listPrice: 1.01, sellFeePct: 12.5, sellShipping: 0, sellOther: 0.25}),
    item('Two', {listPrice: 2.01, sellFeePct: 12.5, sellShipping: 0.40, sellOther: 0}),
    item('Demo', {demo: true}),
  ]);
  assert.equal(report.totalFees, 0.38);
  assert.equal(report.totalShipping, 0.40);
  assert.equal(report.totalOther, 0.25);
  assert.equal(report.totalNet, 1.99);
  const csv = resaleReportToCsv(report);
  assert.match(csv.split('\n')[0], /Projected marketplace fee USD,Recorded shipping USD,Recorded other selling costs USD,Projected profit margin percent,Projected profit target met$/);
  assert.ok(csv.split('\n').some(line => line.includes(',0.13,0,0.25,')));
  assert.ok(csv.split('\n').some(line => line.includes(',0.25,0.4,0,')));
});

test('portfolio margin uses aggregate profit and asking price while zero-price rows omit margin', () => {
  const report = resaleReport([
    item('small', {listPrice: 20, paidPrice: 10, sellFeePct: 0, sellShipping: 0}),
    item('large', {listPrice: 180, paidPrice: 180, sellFeePct: 0, sellShipping: 0}),
    item('zero', {listPrice: 0, paidPrice: 5, sellFeePct: 0, sellShipping: 0}),
  ]);
  assert.equal(report.totalMarginPct, 2.5);
  assert.equal(report.rows.find(row => row.itemId === 'small')?.marginPct, 50);
  assert.equal(report.rows.find(row => row.itemId === 'zero')?.marginPct, null);
  assert.equal(resaleReport([item('just-zero', {listPrice: 0})]).totalMarginPct, null);
  assert.ok(resaleReportToCsv(report).split('\n')[1].endsWith(',,'));
});

test('the listing and reseller report round exact half-cent fees upward', () => {
  const listing = item('half-cent', {listPrice: 0.20, sellFeePct: 72.5, paidPrice: 0, sellShipping: 0});
  const report = resaleReport([listing]);
  assert.equal(report.rows[0].fee, 0.15);
  assert.equal(report.totalNet, 0.05);
  assert.deepEqual(sellNet(0.20, 72.5, 0, 0, 0), {fee: 0.15, net: 0.05, profit: 0.05});
});

test('projected losses remain visible even when profitable listings offset them', () => {
  const report = resaleReport([
    item('profit'),
    item('loss', {listPrice: 40, sellFeePct: 0, sellShipping: 0}),
    item('break-even', {listPrice: 50, sellFeePct: 0, sellShipping: 0}),
    item('demo', {listPrice: 0, demo: true}),
    item('incomplete', {listPrice: 0, sellOther: null}),
  ]);
  assert.equal(report.totalProfit, 25);
  assert.equal(report.lossCount, 1);
  assert.equal(report.totalProjectedLoss, 10);
  assert.equal(resaleReport([]).totalProjectedLoss, 0);
});

test('profit target uses projected profit even if the conservative ask is higher', () => {
  const report = resaleReport([
    item('rounding', {paidPrice: 0, listPrice: 0.01, sellFeePct: 25, sellShipping: 0}),
  ], 0.01);
  assert.equal(report.rows[0].profit, 0.01);
  assert.equal(report.rows[0].targetAsk, 0.02);
  assert.equal(report.rows[0].versusTarget, -0.01);
  assert.equal(report.targetMet, 1);
});
test('a full marketplace fee still meets a zero target when all recorded costs are zero', () => {
  const listing = item('no-cost', {paidPrice: 0, sellShipping: 0, sellFeePct: 100});
  const report = resaleReport([listing], 0);
  assert.equal(report.rows[0].profit, 0);
  assert.equal(report.rows[0].breakEven, 0);
  assert.equal(report.rows[0].targetAsk, 0);
  assert.equal(report.targetFeasible, 1);
  assert.equal(report.targetMet, 1);
  assert.equal(resaleReport([listing], 0.01).rows[0].targetAsk, null);
});


test('each listing reports whether its projected profit meets the target', () => {
  const listings = [
    item('Rounded', {paidPrice: 0, listPrice: 0.01, sellFeePct: 25, sellShipping: 0}),
    item('Short', {paidPrice: 2, listPrice: 1, sellFeePct: 0, sellShipping: 0}),
  ];
  const report = resaleReport(listings, 0.01);
  assert.deepEqual(report.rows.map(row => [row.itemId, row.meetsTarget]), [['Short', false], ['Rounded', true]]);
  assert.equal(report.targetMet, 1);
  const [, belowTarget, atTarget] = resaleReportToCsv(report).split('\n');
  assert.ok(belowTarget.endsWith(',No'));
  assert.ok(atTarget.endsWith(',Yes'));
  const noTarget = resaleReport(listings);
  assert.ok(noTarget.rows.every(row => row.meetsTarget === null));
  assert.ok(resaleReportToCsv(noTarget).split('\n').slice(1).every(row => row.endsWith(',')));
});
