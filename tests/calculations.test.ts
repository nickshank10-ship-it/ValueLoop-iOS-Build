import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buyComparison,compRange,sellNet,ledgerTotals,evidencePercent,itemsToCsv,upcomingDeadlines,parseAmount,listingDraft} from '../src/calc';
import {blankItem,type Comp,type LedgerEntry} from '../src/types';
const comp=(price:number,kind:'used'|'new'='used'):Comp=>({id:String(price),source:'test',url:'',price,kind,seenOn:'2026-12-20'});
test('comparables use only the selected condition and median',()=>{assert.deepEqual(compRange([comp(100),comp(300),comp(200),comp(900,'new')],'used'),{count:3,low:100,high:300,median:200});assert.equal(compRange([],'used').median,null)});
test('buy comparisons require three matching comps',()=>{assert.equal(buyComparison(400,20,10,[comp(500),comp(520)],'used').differenceFromMedian,null);assert.equal(buyComparison(400,20,10,[comp(500),comp(520),comp(480)],'used').differenceFromMedian,70)});
test('sell net and profit use entered costs; loss remains negative',()=>{assert.deepEqual(sellNet(520,13,18,0,380),{fee:67.6,net:434.4,profit:54.4});assert.equal(sellNet(10,10,15,0,50).profit,-56);assert.equal(sellNet(520,13,18,0,null).profit,null)});
test('confirmed proceeds and opportunities are separate',()=>{const e=(kind:LedgerEntry['kind'],status:LedgerEntry['status'],amount:number):LedgerEntry=>({id:String(amount),demo:false,itemId:'',title:'',kind,status,amount,date:'',note:''});const r=ledgerTotals([e('saving','confirmed',45),e('refund','confirmed',64),e('resale','confirmed',-10),e('resale','opportunity',54.4)]);assert.equal(r.confirmed.total,99);assert.equal(r.opportunity.total,54.4)});
test('deadlines sorted and exclude refunded and archived items',()=>{const a={...blankItem('a','own',''),title:'A',returnBy:'2026-12-28',returnStatus:'open' as const};const b={...blankItem('b','own',''),title:'B',warrantyUntil:'2026-12-22'};const c={...a,id:'c',returnStatus:'refunded' as const};const d={...b,id:'d',archived:true};assert.deepEqual(upcomingDeadlines([a,b,c,d],'2026-12-20').map(x=>[x.title,x.days]),[['B',2],['A',8]])});
test('evidence and export quoting; spreadsheet formula protection',()=>{const i={...blankItem('a','own',''),title:'TV, 55"',make:'M',model:'X',paidPrice:500,purchaseDate:'2026-01-01',notes:'=CMD()'};assert.equal(evidencePercent(i),50);assert.ok(itemsToCsv([i]).includes('"TV, 55"""'));assert.ok(itemsToCsv([i]).includes("'=CMD()"))});
test('amount parsing rejects negative, nonfinite, blank; preserves zero',()=>{for(const x of ['-1','Infinity','NaN',' '])assert.equal(parseAmount(x),null);assert.equal(parseAmount('0'),0);assert.equal(parseAmount('$1,200.25'),1200.25)});
test('listing template never invents a price or identity',()=>{const i={...blankItem('x','sell',''),title:'Chair'};const v=listingDraft(i);assert.ok(v.title.startsWith('Chair'));assert.ok(!v.body.includes('Asking'))});
test('asking and reported sold ranges are isolated, including legacy records',()=>{
 const comps:Comp[]=[comp(100),{...comp(112),basis:'asking'},{...comp(200),basis:'sold'},{...comp(250),basis:'sold'},{...comp(300),basis:'sold'},{...comp(500,'new'),basis:'sold'}];
 assert.deepEqual(compRange(comps,'used','asking'),{count:2,low:100,high:112,median:106});
 assert.deepEqual(compRange(comps,'used','sold'),{count:3,low:200,high:300,median:250});
 assert.equal(buyComparison(150,0,0,comps,'used','asking').differenceFromMedian,null);
 assert.equal(buyComparison(150,0,0,comps,'used','sold').differenceFromMedian,100);
});
test('CSV exports four explicitly labelled comparison buckets without merging prices',()=>{
 const item={...blankItem('x','own',''),comps:[comp(100),{...comp(900),basis:'sold' as const},{...comp(400,'new'),basis:'asking' as const},{...comp(800,'new'),basis:'sold' as const}]};
 const [header,row]=itemsToCsv([item]).split('\n').map(l=>l.split(','));
 assert.equal(header.length,row.length);
 const get=(name:string)=>row[header.indexOf(name)];
 assert.equal(get('Used asking median'),'100');
 assert.equal(get('Used reported sold median'),'900');
 assert.equal(get('New asking median'),'400');
 assert.equal(get('New reported sold median'),'800');
});
test('strict currency parsing rejects nondecimal and malformed values; supports resale loss',()=>{
 for(const value of ['0xFF','3e2','12,00','1 2','2.001','9999999999999999999','-$3'])assert.equal(parseAmount(value),null);
 assert.equal(parseAmount('-$3.25',true),-3.25);
 assert.equal(parseAmount('.50'),.5);
 assert.equal(parseAmount('  $1,000.01  '),1000.01);
});
test('invalid or negative comparable prices do not contaminate results',()=>{
 assert.deepEqual(compRange([comp(100),comp(-1),comp(Infinity),comp(NaN)],'used'),{count:1,low:100,high:100,median:100});
});
