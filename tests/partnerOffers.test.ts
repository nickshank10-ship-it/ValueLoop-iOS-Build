import assert from 'node:assert/strict';
import test from 'node:test';
import {eligibleOffers,offerDisclosure,PARTNER_RELEASE_APPROVED,PARTNER_OFFERS,type PartnerOffer} from '../src/partnerOffers';
const now=new Date('2026-12-23T00:00:00Z');
const offer:PartnerOffer={id:'test',channel:'affiliate',title:'Test placeholder',description:'Synthetic fixture only',url:'https://example.invalid/offer?publisher=example',approvedUrl:'https://example.invalid/offer?publisher=example',approved:true,start:'2026-12-01',end:'2027-01-01'};
test('production offer catalog is empty until verified partner configuration',() => {
 assert.equal(PARTNER_RELEASE_APPROVED, false);
 assert.deepEqual(PARTNER_OFFERS, []);
});
test('only active approved HTTPS placements qualify',()=>{
 assert.deepEqual(eligibleOffers([offer],now,true),[offer]);
 for(const changes of [{approved:false},{url:'http://example.invalid/'},{url:'https://example.invalid@evil.invalid/'},{url:'https://example.invalid:123/'},{end:'2026-12-23'},{start:'invalid'}]){
  assert.deepEqual(eligibleOffers([{...offer,...changes,approvedUrl:changes.url??offer.approvedUrl}],now,true),[]);
 }
});
test('distinct and clear sponsorship / affiliate disclosure',()=>{
 assert.match(offerDisclosure('affiliate'),/commission/);
 assert.equal(offerDisclosure('sponsor'),'Paid sponsorship');
});

test('a valid configured offer stays hidden until release approval', () => {
 assert.deepEqual(eligibleOffers([offer], now), []);
 assert.deepEqual(eligibleOffers([offer], now, false), []);
});
test('rechecking at tap time rejects an offer visible before expiry', () => {
 const visible = eligibleOffers([offer], now, true);
 assert.equal(visible.length, 1);
 assert.deepEqual(eligibleOffers(visible, new Date('2027-01-01T00:00:00Z'), true), []);
});

test('offer schedules use real UTC dates and end at midnight on the exclusive end date', () => {
 const scheduled = {...offer, start:'2028-02-29', end:'2028-03-01'};
 assert.deepEqual(eligibleOffers([scheduled], new Date('2028-02-28T23:59:59.999Z'), true), []);
 assert.deepEqual(eligibleOffers([scheduled], new Date('2028-02-29T00:00:00.000Z'), true), [scheduled]);
 assert.deepEqual(eligibleOffers([scheduled], new Date('2028-03-01T00:00:00.000Z'), true), []);
 for (const {check = '2028-02-29T12:00:00Z', ...dates} of [
  {start:'2028-02-31', end:'2028-03-05', check:'2028-03-03T12:00:00Z'},
  {start:'2028-02-29T00:00:00', end:'2028-03-01'},
  {end:'2028-02-30'},
 ]) {
  assert.deepEqual(eligibleOffers([{...scheduled, ...dates}], new Date(check), true), []);
 }
});

test('same-host path and query changes require separate destination approval', () => {
 for (const url of [
  'https://example.invalid/other?publisher=example',
  'https://example.invalid/offer?publisher=other',
  'https://example.invalid/offer?publisher=example#other',
 ]) {
  assert.deepEqual(eligibleOffers([{...offer, url}], now, true), []);
 }
});
