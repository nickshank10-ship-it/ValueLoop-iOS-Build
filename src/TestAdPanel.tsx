import React, {useEffect, useRef, useState} from 'react';
import {AppState, Platform, Pressable, StyleSheet, Text, View} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import {AD_MODE,DEMO_REQUEST_OPTIONS,prepareTestBanner,readPrivacyOptionsRequirement} from './adMobPolicy';
import type * as AdsSDK from 'react-native-google-mobile-ads';

type SDK = typeof AdsSDK;
type NativePrivacy = {prepareTestAdsPrivacy():Promise<boolean>};
let initialization: Promise<unknown> | undefined;
function initializeOnce(sdk:SDK) {
  if(!initialization) initialization=sdk.default().initialize().catch((error:unknown)=>{initialization=undefined;throw error});
  return initialization;
}

/** No SDK import or ad request on app startup. Only a deliberately opted-in iOS
 * tester on More can exercise the Google demo unit; leaving the screen removes it. */
export default function TestAdPanel({active}:{active:boolean}) {
  const [banner,setBanner]=useState<{unitId:string; generation:number}|null>(null);
  const [sdk,setSdk]=useState<SDK|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('Test ads are off.');
  const [required,setRequired]=useState(false);
  const generation=useRef(0),running=useRef(false),mounted=useRef(false),visible=useRef(active);
  visible.current=active;
  const stop=()=>{generation.current++;setBanner(null);setMessage('Test ads are off.');};
  useEffect(()=>{mounted.current=true;const sub=AppState.addEventListener('change',state=>{if(state==='background')stop()});return()=>{mounted.current=false;generation.current++;sub.remove()}},[]);
  useEffect(()=>{if(!active)stop()},[active]);
  const openSdk=async()=>{
    const bridge=requireOptionalNativeModule<NativePrivacy>('ValueLoopCommerce');
    if(!bridge?.prepareTestAdsPrivacy) throw Error('Native privacy bridge not installed');
    const ads=await import('react-native-google-mobile-ads');
    return {bridge,ads};
  };
  const start=async()=>{
    if(!visible.current||running.current||AppState.currentState!=='active'||Platform.OS!=='ios'||AD_MODE!=='private-test')return;
    const token=++generation.current;
    const current=()=>mounted.current&&visible.current&&generation.current===token&&AppState.currentState!=='background';
    running.current=true;setBusy(true);setBanner(null);setMessage('Checking Google ad privacy…');
    try {
      const {bridge,ads}=await openSdk();
      const result=await prepareTestBanner({mode:AD_MODE,platform:Platform.OS,optedIn:true,current},{
        gatherConsent:async()=>{const c=await ads.AdsConsent.gatherConsent();return {canRequestAds:c.canRequestAds,privacyOptionsRequired:readPrivacyOptionsRequirement(c.privacyOptionsRequirementStatus)}},
        applyNativePrivacy:()=>bridge.prepareTestAdsPrivacy(),
        configureRequests:async()=>{await ads.default().setRequestConfiguration({maxAdContentRating:ads.MaxAdContentRating.G})},
        initialize:()=>initializeOnce(ads),
      });
      if(current()){
        if (result.privacyOptionsRequired !== null) setRequired(result.privacyOptionsRequired);
        if(result.unitId){setSdk(ads);setBanner({unitId:result.unitId,generation:token});setMessage('Requesting the Google demo banner…');}
        else setMessage(result.reason==='consent'?'Consent does not permit ad requests. No banner loaded.':'Test banner unavailable. No live ads requested.');
      }
    } catch {if(current())setMessage('Test integration unavailable in this build. No live ads requested.');}
    finally{running.current=false;if(mounted.current)setBusy(false)}
  };
  const privacyOptions=async()=>{
    if(running.current||!visible.current||AppState.currentState!=='active'||Platform.OS!=='ios'||AD_MODE!=='private-test')return;
    stop();const token=generation.current;
    const current=()=>mounted.current&&visible.current&&generation.current===token;
    running.current=true;setBusy(true);
    try{
      // getConsentInfo reads the last UMP state; do not initialize or request an ad.
      const {ads}=await openSdk();if(!current())return;
      const info=await ads.AdsConsent.getConsentInfo();if(!current())return;
      const requirement = readPrivacyOptionsRequirement(info.privacyOptionsRequirementStatus);
      if (requirement === true) {
        setRequired(true);
        const updated = await ads.AdsConsent.showPrivacyOptionsForm();
        if (current()) {
          const updatedRequirement = readPrivacyOptionsRequirement(updated.privacyOptionsRequirementStatus);
          if (updatedRequirement !== null) setRequired(updatedRequirement);
          setMessage('Privacy choices updated. Test ads remain off.');
        }
      } else if (requirement === false) {
        setRequired(false);
        setMessage('No Google privacy options form is currently available. Test ads remain off.');
      } else {
        setMessage('Google privacy options status is unavailable. Test ads remain off.');
      }
    }catch{if(current())setMessage('Privacy form unavailable. Test ads remain off.');}
    finally{running.current=false;if(mounted.current)setBusy(false)}
  };
  if(!active||Platform.OS!=='ios'||AD_MODE!=='private-test')return null;
  const Banner=sdk?.BannerAd;
  const isCurrentBanner=(token:number)=>mounted.current&&visible.current&&generation.current===token&&AppState.currentState!=='background';
  return <View style={styles.card}>
    <Text style={styles.title}>Optional test advertising</Text>
    <Text style={styles.body}>Only a Google demo ad is available. If you choose to try it, Google may receive network, device, diagnostic and advertising-interaction information under its privacy terms. Your item records, photos and search terms are not sent to Google by this feature. No personalized ad requests or tracking permission prompt. You can stop the banner at any time; the SDK may retain consent or diagnostic information.</Text>
    <Text accessibilityRole="alert" style={styles.body}>{message}</Text>
    {banner&&Banner&&sdk?<View style={styles.banner}><Banner key={banner.generation} unitId={banner.unitId} size={sdk.BannerAdSize.BANNER} requestOptions={DEMO_REQUEST_OPTIONS} onAdLoaded={()=>{
      if(isCurrentBanner(banner.generation))setMessage('Google demo banner loaded. No revenue.');
    }} onAdFailedToLoad={()=>{
      if(!isCurrentBanner(banner.generation))return;
      generation.current++;
      setBanner(null);
      setMessage('Demo ad unavailable. No live ad requested.');
    }}/></View>:null}
    <Pressable accessibilityRole="button" accessibilityState={{disabled:busy||!!banner}} disabled={busy||!!banner} onPress={()=>void start()} style={[styles.button,(busy||banner)&&styles.disabled]}><Text style={styles.buttonText}>Opt in and try demo ad</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={stop} style={styles.secondary}><Text style={styles.link}>Stop test ad</Text></Pressable>
    <Pressable accessibilityRole="button" accessibilityState={{disabled:busy}} disabled={busy} onPress={()=>void privacyOptions()} style={styles.secondary}><Text style={styles.link}>{required?'Review required Google privacy choices':'Google ad privacy options'}</Text></Pressable>
  </View>;
}
const styles=StyleSheet.create({card:{backgroundColor:'#FFF',borderRadius:16,padding:16,gap:10},title:{fontSize:17,fontWeight:'700',color:'#102238'},body:{fontSize:14,lineHeight:21,color:'#61717B'},banner:{alignItems:'center',overflow:'hidden'},button:{padding:12,borderRadius:12,alignItems:'center',backgroundColor:'#087F5B'},buttonText:{color:'#FFF',fontWeight:'700'},disabled:{opacity:.45},secondary:{padding:10,alignItems:'center'},link:{color:'#087F5B',fontWeight:'700'}});
