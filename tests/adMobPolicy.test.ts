import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareTestBanner,readPrivacyOptionsRequirement,IOS_DEMO_BANNER_ID,DEMO_REQUEST_OPTIONS,type TestAdDependencies} from '../src/adMobPolicy';
function fixture(overrides: Partial<TestAdDependencies> = {}) {
  const calls: string[] = [];
  const deps: TestAdDependencies = {
    gatherConsent: async()=>{calls.push('consent');return {canRequestAds:true,privacyOptionsRequired:true}},
    applyNativePrivacy:async()=>{calls.push('privacy');return true},
    configureRequests:async()=>{calls.push('configuration')},
    initialize:async()=>{calls.push('initialize')},...overrides};
  return {calls,deps};
}
const allowed={mode:'private-test',platform:'ios',optedIn:true,current:()=>true};
test('only demo banner after consent and native privacy in order',async()=>{
  const {calls,deps}=fixture();const r=await prepareTestBanner(allowed,deps);
  assert.deepEqual(calls,['consent','privacy','configuration','initialize']);
  assert.equal(r.unitId,IOS_DEMO_BANNER_ID);assert.equal(r.unitId,'ca-app-pub-3940256099942544/2934735716');assert.equal(r.privacyOptionsRequired,true);
  assert.deepEqual(DEMO_REQUEST_OPTIONS,{requestNonPersonalizedAdsOnly:true});
});
test('no requests without explicit opt-in, on other platforms, or in public/unknown modes',async()=>{
  for(const v of [{optedIn:false},{platform:'android'},{platform:'web'},{mode:'production'},{mode:'disabled'},{mode:'unknown'}]){
    const {calls,deps}=fixture();assert.equal((await prepareTestBanner({...allowed,...v},deps)).unitId,null);assert.deepEqual(calls,[]);
  }
});
test('UMP denial prevents initialization yet exposes required privacy options',async()=>{
  const {deps,calls}=fixture({gatherConsent:async()=>({canRequestAds:false,privacyOptionsRequired:true})});
  assert.deepEqual(await prepareTestBanner(allowed,deps),{unitId:null,privacyOptionsRequired:true,reason:'consent'});assert.deepEqual(calls,[]);
});
test('consent error does not fall back to previously cached consent',async()=>{
  const {deps,calls}=fixture({gatherConsent:async()=>{throw Error('offline')}});
  assert.equal((await prepareTestBanner(allowed,deps)).reason,'unavailable');assert.deepEqual(calls,[]);
});
test('missing native privacy confirmation blocks all ad initialization',async()=>{
  const {deps,calls}=fixture({applyNativePrivacy:async()=>false});
  assert.equal((await prepareTestBanner(allowed,deps)).reason,'privacy');assert.deepEqual(calls,['consent']);
});
test('configuration error prevents initialization',async()=>{
  const {deps,calls}=fixture({configureRequests:async()=>{throw Error('configuration failed')}});
  assert.equal((await prepareTestBanner(allowed,deps)).unitId,null);assert.deepEqual(calls,['consent','privacy']);
});
test('cancellation during consent stops native privacy and SDK startup',async()=>{
  let current=true;const {deps,calls}=fixture({gatherConsent:async()=>{current=false;return {canRequestAds:true,privacyOptionsRequired:false}}});
  assert.equal((await prepareTestBanner({...allowed,current:()=>current},deps)).reason,'cancelled');assert.deepEqual(calls,[]);
});
test('cancellation during initialization never returns a banner unit',async()=>{
  let current=true;const {deps}=fixture({initialize:async()=>{current=false}});
  assert.equal((await prepareTestBanner({...allowed,current:()=>current},deps)).unitId,null);
});

test('leaving while request configuration is pending prevents SDK initialization', async () => {
  let current = true;
  const {deps, calls} = fixture({configureRequests: async () => { current = false; }});
  const result = await prepareTestBanner({...allowed, current: () => current}, deps);
  assert.equal(result.reason, 'cancelled');
  assert.equal(result.unitId, null);
  assert.deepEqual(calls, ['consent', 'privacy']);
});

test('an SDK error after cancellation does not report an active-session failure', async () => {
  let current = true;
  const {deps} = fixture({gatherConsent: async () => {
    current = false;
    throw Error('consent screen closed');
  }});
  const result = await prepareTestBanner({...allowed, current: () => current}, deps);
  assert.equal(result.reason, 'cancelled');
  assert.equal(result.unitId, null);
});

test('a failed native privacy check after stopping is treated as cancellation', async () => {
  let current = true;
  const {deps, calls} = fixture({applyNativePrivacy: async () => {
    current = false;
    return false;
  }});
  const result = await prepareTestBanner({...allowed, current: () => current}, deps);
  assert.equal(result.reason, 'cancelled');
  assert.equal(result.unitId, null);
  assert.deepEqual(calls, ['consent']);
});

test('failed consent refresh leaves the privacy-options requirement unknown', async () => {
  const {deps, calls} = fixture({gatherConsent: async () => { throw Error('offline'); }});
  const result = await prepareTestBanner(allowed, deps);
  assert.deepEqual(result, {unitId: null, privacyOptionsRequired: null, reason: 'unavailable'});
  assert.deepEqual(calls, []);
});

test('an explicit not-required receipt can clear a previous privacy-options requirement', async () => {
  const {deps} = fixture({gatherConsent: async () => ({canRequestAds: false, privacyOptionsRequired: false})});
  const result = await prepareTestBanner(allowed, deps);
  assert.deepEqual(result, {unitId: null, privacyOptionsRequired: false, reason: 'consent'});
});

test('only explicit SDK statuses change the privacy-options requirement', () => {
  assert.equal(readPrivacyOptionsRequirement('REQUIRED'), true);
  assert.equal(readPrivacyOptionsRequirement('NOT_REQUIRED'), false);
  assert.equal(readPrivacyOptionsRequirement('UNKNOWN'), null);
  assert.equal(readPrivacyOptionsRequirement('UNRECOGNIZED'), null);
});
