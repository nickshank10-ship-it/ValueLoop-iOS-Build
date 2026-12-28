import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Alert,Image,KeyboardAvoidingView,Linking,Modal,Platform,Pressable,ScrollView,Share,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {blankItem,CATEGORIES,ROOMS,CONDITIONS,RETURN_STATUSES,type Item,type Mode,type Comp,type LedgerEntry,type LedgerKind,type LedgerStatus,type CompKind,type CompBasis,type EvidenceKind} from './src/types';
import {resaleReport} from './src/proReports';
import {MARKET_SNAPSHOT,inspectMarketSnapshot,formatIndexChange} from './src/marketContext';
import TestAdPanel from './src/TestAdPanel';
import {eligibleOffers,offerDisclosure,PARTNER_OFFERS} from './src/partnerOffers';
import {money,parseAmount,buyComparison,sellNet,ledgerTotals,evidencePercent,upcomingDeadlines,searchLinks,searchQuery,listingDraft,compRange} from './src/calc';
import {id,defaults,loadState,saveState,localDate,validDate,imageUri,selectPhoto,erasePhotos,reminderPermission,scheduleReminders,pendingPurgeState,completeLocalPurge,exportItems,exportLedger,exportReport,exportResaleProjection,type NativeState} from './src/native';

const C={ink:'#102238',muted:'#61717B',bg:'#F3F5F0',white:'#FFFFFF',green:'#087F5B',mint:'#D9F5E7',line:'#DDE4E0',danger:'#B33838',navy:'#0E1A2B'};
type Tab='Today'|'Inventory'|'Ledger'|'More';
const modes:Mode[]=['buy','own','sell'];
const labels:Record<Mode,string>={buy:'Buy',own:'Own',sell:'Sell'};
function Button({title,onPress,secondary=false,disabled=false}:{title:string;onPress:()=>void;secondary?:boolean;disabled?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityState={{disabled}} onPress={onPress} disabled={disabled} style={({pressed})=>[s.button,secondary&&s.buttonSecondary,pressed&&{opacity:.75},disabled&&{opacity:.5}]}><Text style={[s.buttonText,secondary&&{color:C.green}]}>{title}</Text></Pressable>
}
function Choice<T extends string>({values,value,onChange,labels:ls}:{values:readonly T[];value:T;onChange:(v:T)=>void;labels?:Partial<Record<T,string>>}){
 return <View style={s.wrap}>{values.map(v=><Pressable key={v} accessibilityRole="button" accessibilityState={{selected:v===value}} onPress={()=>onChange(v)} style={[s.chip,v===value&&s.chipOn]}><Text style={[s.chipText,v===value&&{color:C.green,fontWeight:'700'}]}>{ls?.[v]??v}</Text></Pressable>)}</View>
}
function Field({label,value,onChange,placeholder,number=false,signed=false,multiline=false}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string;number?:boolean;signed?:boolean;multiline?:boolean}){
 return <View style={s.field}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor="#82908B" style={[s.input,multiline&&{minHeight:100,textAlignVertical:'top'}]} value={value} onChangeText={onChange} keyboardType={signed?'numbers-and-punctuation':number?'decimal-pad':'default'} multiline={multiline} autoCorrect={!number}/></View>
}
function Section({title,children}:{title:string;children:React.ReactNode}){return <View style={s.section}><Text style={s.sectionTitle}>{title}</Text>{children}</View>}
function Empty({title,body}:{title:string;body:string}){return <View style={s.empty}><Text style={s.sectionTitle}>{title}</Text><Text style={s.body}>{body}</Text></View>}
function Metric({label,value,sub}:{label:string;value:string;sub?:string}){return <View style={s.metric}><Text style={s.label}>{label}</Text><Text style={s.value}>{value}</Text>{sub?<Text style={s.small}>{sub}</Text>:null}</View>}
function Header({heading,subtitle}:{heading:string;subtitle:string}){return <View style={s.header}><View style={s.brand}><View style={s.mark}><Text style={s.markText}>✓</Text></View><Text style={s.brandName}>ValueLoop</Text></View><Text style={s.heading}>{heading}</Text><Text style={s.body}>{subtitle}</Text></View>}
function ItemRow({item,onPress}:{item:Item;onPress:()=>void}){
 return <Pressable accessibilityRole="button" onPress={onPress} style={s.itemRow}>{item.photo?<Image source={{uri:imageUri(item.photo)}} style={s.thumb}/>:<View style={s.thumbPlaceholder}><Text style={{fontSize:23,color:C.green}}>◇</Text></View>}<View style={{flex:1}}><Text style={s.itemName} numberOfLines={2}>{item.title||'Untitled'}</Text><Text style={s.small}>{labels[item.mode]} · {item.category} · {item.room}</Text></View><View style={{alignItems:'flex-end'}}><Text style={s.itemName}>{money(item.paidPrice??item.askingPrice??item.listPrice)}</Text><Text style={s.small}>{evidencePercent(item)}% evidence</Text></View></Pressable>
}

function Main(){
 const [state,setState]=useState<NativeState>(defaults());
 const [loaded,setLoaded]=useState(false),[loadError,setLoadError]=useState('');
 const [tab,setTab]=useState<Tab>('Today'),[editing,setEditing]=useState<Item|null>(null),[ledgerOpen,setLedgerOpen]=useState(false);
 const [query,setQuery]=useState(''),[filter,setFilter]=useState<'All'|Mode|'Archived'>('All');
 const [busy,setBusy]=useState(false),[purging,setPurging]=useState(false),[plans,setPlans]=useState(false),[privacy,setPrivacy]=useState(false),[pro,setPro]=useState(false),[market,setMarket]=useState(false);
 const locking=useRef(false),last=useRef(state);
 useEffect(()=>{loadState().then(v=>{last.current=v;setState(v);setLoaded(true)}).catch(e=>{setLoadError(e.message);setLoaded(true)})},[]);
 const commit=async(recipe:(v:NativeState)=>NativeState)=>{
  if(locking.current||loadError||last.current.purgePending)return false;
  locking.current=true;setBusy(true);
  try{const next=recipe(last.current);await saveState(next);last.current=next;setState(next);
   return true}
  catch{Alert.alert('Could not save','Please check device storage and try again before making further changes.');return false}
  finally{locking.current=false;setBusy(false)}
 };
 const deleteAll=async()=>{
  if(locking.current||loadError||last.current.purgePending)return;
  locking.current=true;setBusy(true);setPurging(true);
  try{
   const pending=pendingPurgeState();
   // Do not begin native deletion unless the user's confirmed intent is saved.
   await saveState(pending);last.current=pending;setState(pending);
   const cleared=await completeLocalPurge(pending);last.current=cleared;setState(cleared);
   Alert.alert('Local data deleted','Inventory records, local photos and scheduled reminders were cleared. Copies you shared elsewhere were not affected.');
  }catch(e){
   if(last.current.purgePending)setLoadError(e instanceof Error?e.message:'Deletion incomplete. Try again to finish cleanup.');
   else Alert.alert('Could not start deletion','Your deletion request could not be saved. Check device storage and try again.');
  }finally{locking.current=false;setBusy(false);setPurging(false)}
 };
 const capture=(mode:Mode)=>{if(!locking.current)setEditing(blankItem(id(),mode,new Date().toISOString()))};
 const openItem=(item:Item)=>{if(!locking.current)setEditing(item)};
 const partnerOffers=eligibleOffers(PARTNER_OFFERS,new Date());
 const live=state.items.filter(i=>!i.archived),totals=ledgerTotals(state.ledger),deadlines=upcomingDeadlines(live,localDate(),60);
 const sync=async(items:Item[],enabled:boolean)=>{try{await scheduleReminders(items,enabled)}catch{Alert.alert('Reminder update failed','Your records are saved. Open Settings and toggle reminders to try again.')}};
 const saveItem=async(item:Item)=>{
  const prior=last.current.items.find(x=>x.id===item.id);
  const ok=await commit(v=>({...v,items:prior?v.items.map(i=>i.id===item.id?item:i):[item,...v.items]}));
  if(ok){
   setEditing(null);
   if(prior){const retained=new Set([item.photo,...item.evidence.map(e=>e.image)]);await erasePhotos([prior.photo,...prior.evidence.map(e=>e.image)].filter(x=>!retained.has(x)));}
   await sync(last.current.items,last.current.reminders);
  }
  return ok;
 };
 const remove=(item:Item)=>Alert.alert('Delete item?','The item and its photos will be removed. Its ledger records remain available.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:async()=>{if(await commit(v=>({...v,items:v.items.filter(i=>i.id!==item.id)}))){setEditing(null);await erasePhotos([item.photo,...item.evidence.map(e=>e.image)]);await sync(last.current.items,last.current.reminders)}}}]);
 const guarded=async(fn:()=>Promise<unknown>)=>{try{await fn()}catch(e){Alert.alert('Try again',e instanceof Error?e.message:'The operation could not finish.')}};
 if(!loaded)return <SafeAreaView style={s.center}><ActivityIndicator color={C.green}/><Text style={s.body}>Opening your inventory…</Text></SafeAreaView>;
 if(loadError)return <SafeAreaView style={s.center}><Text style={s.heading}>Storage unavailable</Text><Text style={s.body}>{loadError}</Text><Button title="Try again" onPress={()=>{setLoaded(false);loadState().then(v=>{last.current=v;setState(v);setLoadError('')}).catch(e=>setLoadError(e.message)).finally(()=>setLoaded(true))}}/></SafeAreaView>;
 if(purging||state.purgePending)return <SafeAreaView style={s.center}><ActivityIndicator color={C.green}/><Text accessibilityRole="alert" style={s.heading}>Deleting local data…</Text><Text style={s.body}>Finishing your confirmed deletion before allowing new records.</Text></SafeAreaView>;
 return <SafeAreaView style={s.root} edges={['top','left','right','bottom']}><StatusBar style="dark"/>
 <ScrollView style={{flex:1}} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
 {tab==='Today'&&<>
  <Header heading="Make every purchase count." subtitle="Know what to pay. Protect what you own. Sell with confidence."/>
  <View style={s.hero}><Text style={s.heroLabel}>CONFIRMED VALUE RECOVERED</Text><Text style={s.heroNumber}>{money(totals.confirmed.total)}</Text><Text style={s.heroSub}>Only amounts you record as confirmed.</Text><View style={s.heroLine}/><Text style={s.heroSub}>Potential opportunities: {money(totals.opportunity.total)}</Text></View>
  <View style={s.row}><Metric label="Items tracked" value={String(live.length)}/><Metric label="Recorded spend" value={money(live.filter(i=>i.mode!=='buy').reduce((sum,i)=>sum+(i.paidPrice??0),0))}/></View>
  <Section title="Start with an item"><View style={s.row}>{modes.map(mode=><Pressable accessibilityRole="button" key={mode} onPress={()=>capture(mode)} style={s.mode}><Text style={s.modeIcon}>{mode==='buy'?'↘':mode==='own'?'◇':'↗'}</Text><Text style={s.itemName}>{labels[mode]}</Text><Text style={s.small}>{mode==='buy'?'Compare':mode==='own'?'Protect':'Calculate'}</Text></Pressable>)}</View></Section>
  <Section title="Reseller workspace"><Text style={s.body}>Preview projected net proceeds, profit and break-even prices across your resale listings.</Text><Button secondary title="Open reseller report" onPress={()=>setPro(true)}/></Section>
  <Section title="Upcoming deadlines">{deadlines.length?deadlines.slice(0,8).map(d=><Pressable accessibilityRole="button" style={s.itemRow} key={d.id} onPress={()=>{const i=live.find(x=>x.id===d.itemId);if(i)openItem(i)}}><View style={{flex:1}}><Text style={s.itemName}>{d.title}</Text><Text style={s.small}>{d.kind==='return'?'Return':'Warranty'} · {d.date}</Text></View><Text style={{color:d.days<4?C.danger:C.green,fontWeight:'700'}}>{d.days===0?'Today':d.days+' days'}</Text></Pressable>):<Empty title="You're all caught up" body="Add return and warranty dates to get a clear countdown."/>}</Section>
  <Section title="Recent items">{live.length?live.slice(0,5).map(i=><ItemRow item={i} key={i.id} onPress={()=>openItem(i)}/>):<Empty title="Your inventory starts here" body="Capture something you own, or enter it manually."/>}</Section>
 </>}
 {tab==='Inventory'&&<>
  <Header heading="Your inventory" subtitle="All belongings, deals, and resale projects in one place."/>
  <Button title="+ Add an item" onPress={()=>capture('own')}/>
  <Field label="Search" value={query} onChange={setQuery} placeholder="Name, model, room, category"/>
  <Choice values={['All','buy','own','sell','Archived'] as const} value={filter} onChange={setFilter} labels={{buy:'Buy',own:'Own',sell:'Sell'}}/>
  {state.items.filter(i=>(filter==='Archived'?i.archived:!i.archived&&(filter==='All'||i.mode===filter))&&[i.title,i.make,i.model,i.category,i.room].join(' ').toLowerCase().includes(query.toLowerCase())).map(i=><ItemRow key={i.id} item={i} onPress={()=>openItem(i)}/>)}
  {!state.items.length&&<Empty title="Nothing recorded yet" body="Your personal inventory is private to this device."/>}
 </>}
 {tab==='Ledger'&&<>
  <Header heading="Your savings ledger" subtitle="Record actual refunds, savings and net resale results. Estimates stay separate."/>
  <View style={s.row}><Metric label="Confirmed" value={money(totals.confirmed.total)}/><Metric label="Opportunity" value={money(totals.opportunity.total)}/></View>
  <Button title="+ Record an amount" onPress={()=>{if(!locking.current)setLedgerOpen(true)}}/>
  {state.ledger.length?state.ledger.map(e=><View style={s.itemRow} key={e.id}><View style={{flex:1}}><Text style={s.itemName}>{e.title}</Text><Text style={s.small}>{e.kind} · {e.status} · {e.date}</Text></View><Text style={s.itemName}>{money(e.amount)}</Text><Pressable accessibilityLabel={'Delete ledger entry '+e.title} onPress={()=>Alert.alert('Delete entry?','This removes the amount from your ledger.',[{text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>void commit(v=>({...v,ledger:v.ledger.filter(x=>x.id!==e.id)}))}])}><Text style={s.danger}>×</Text></Pressable></View>):<Empty title="No entries yet" body="Record money you actually recovered or an opportunity you're tracking."/>}
  <Button secondary title="Export ledger CSV" onPress={()=>void guarded(()=>exportLedger(state.ledger))}/>
 </>}
 {tab==='More'&&<>
  <Header heading="Make it yours" subtitle="Manage privacy, reminders, and your data."/>
  <Section title="Reminders"><View style={s.itemRow}><View style={{flex:1}}><Text style={s.itemName}>Local notifications</Text><Text style={s.small}>Remind me one day before deadlines.</Text></View><Switch accessibilityLabel="Local notifications" value={state.reminders} disabled={busy} onValueChange={async(enabled)=>{try{if(enabled&&!await reminderPermission()){Alert.alert('Permission declined','You can still see deadlines in Today.');return}if(await commit(v=>({...v,reminders:enabled})))await sync(last.current.items,enabled)}catch{Alert.alert('Could not enable reminders','Try again in Settings.')}}}/></View></Section>
  <Section title="Export your records"><Text style={s.body}>Choose an export and use the native share sheet. Documents can contain sensitive ownership information.</Text><Button secondary title="Inventory spreadsheet (CSV)" onPress={()=>void guarded(()=>exportItems(state.items))}/><Button secondary title="Inventory documentation (PDF)" onPress={()=>void guarded(()=>exportReport(state.items))}/></Section>
  <Section title="Membership"><Text style={s.itemName}>Free beta</Text><Text style={s.body}>All working tools are available during internal testing. Purchases are disabled; optional demo advertising is for testing only.</Text><Button secondary title="Open reseller report (free beta)" onPress={()=>setPro(true)}/><Button secondary title="Consumer price trends (free beta)" onPress={()=>setMarket(true)}/><Button secondary title="Preview proposed plans" onPress={()=>setPlans(true)}/></Section>
  {partnerOffers.length>0&&<Section title="Partner offers">{partnerOffers.map(offer=><View key={offer.id} style={s.section}><Text style={s.small}>{offerDisclosure(offer.channel)}</Text><Text style={s.itemName}>{offer.title}</Text><Text style={s.body}>{offer.description}</Text><Button secondary title="Visit partner website" onPress={()=>void guarded(async()=>{
   const [currentOffer] = eligibleOffers([offer], new Date());
   if (!currentOffer) throw new Error('This partner offer is no longer available.');
   await Linking.openURL(currentOffer.url);
  })}/></View>)}</Section>}
  <Section title="Privacy & support"><Button secondary title="Privacy and beta limitations" onPress={()=>setPrivacy(true)}/><Button secondary title="Share app concept" onPress={()=>void guarded(()=>Share.share({message:'ValueLoop helps me compare purchases, organize belongings, and calculate resale proceeds. Internal beta in development.'}))}/></Section>
  <Section title="Delete all local data"><Text style={s.body}>This removes your inventory, ledger, app-owned evidence photos and local reminders. Export first if needed. Files shared or saved elsewhere are not removed.</Text><Pressable accessibilityRole="button" disabled={busy} onPress={()=>Alert.alert('Delete all records?','This cannot be undone.',[{text:'Cancel',style:'cancel'},{text:'Delete all',style:'destructive',onPress:()=>void deleteAll()}])}><Text style={s.danger}>Delete all local data</Text></Pressable></Section>
 </>}
 <TestAdPanel active={tab==='More'}/>
 </ScrollView>
 <View style={s.tabBar}>{(['Today','Inventory','Ledger','More'] as Tab[]).map((t,i)=><Pressable key={t} accessibilityRole="tab" accessibilityState={{selected:t===tab}} onPress={()=>{if(!locking.current)setTab(t)}} disabled={busy} style={s.tab}><Text style={[s.tabIcon,t===tab&&{color:C.green}]}>{['⌂','▤','$','•••'][i]}</Text><Text style={[s.tabLabel,t===tab&&{color:C.green,fontWeight:'800'}]}>{t}</Text></Pressable>)}</View>
 {editing&&<ItemEditor key={editing.id} item={editing} busy={busy} onClose={()=>setEditing(null)} onSave={saveItem} onDelete={state.items.some(x=>x.id===editing.id)?()=>remove(editing):undefined}/>}
 {ledgerOpen&&<LedgerEditor onClose={()=>setLedgerOpen(false)} onSave={async e=>{if(await commit(v=>({...v,ledger:[e,...v.ledger]})))setLedgerOpen(false)}} busy={busy}/>}
 <InfoModal open={pro} title="Reseller report" onClose={()=>setPro(false)}>{pro?<ResellerReport items={state.items}/>:null}</InfoModal>
 <InfoModal open={market} title="Consumer price trends" onClose={()=>setMarket(false)}>{market?<MarketContext/>:null}</InfoModal>
 <InfoModal open={plans} title="Proposed plans" onClose={()=>setPlans(false)}><Text style={s.body}>No purchases, charges, subscription entitlements, live ads, or affiliate tracking are enabled in this beta.</Text><Metric label="Plus (proposed)" value="$7.99/mo" sub="$59.99/year · future AI analysis and advanced tools"/><Metric label="Household (proposed)" value="$12.99/mo" sub="$99.99/year · future private household features"/><Text style={s.body}>The reseller report and dated consumer price trends are free beta previews; a one-time purchase option is proposed. Credit packs and partner licensing are planned. Manual entry and export remain free. Prices may change before release.</Text></InfoModal>
 <InfoModal open={privacy} title="Privacy & beta" onClose={()=>setPrivacy(false)}><Text style={s.body}>Your inventory, evidence photos and ledger are stored locally by ValueLoop. Your device's backup settings may include app data. No ValueLoop account, usage analytics or AI upload is included. Optional Google demo advertising in More requires an explicit opt-in and a current consent check. Google may process network or device details and ad-related diagnostics; no inventory records are supplied. No tracking authorization is requested. If you open a marketplace link, that site's own privacy practices apply. If you share a file, the destination you select receives it. Uninstalling may delete your local data. Export before removing the app.</Text><Text style={s.body}>Item market comparisons are user-entered; no live verification is performed. The separate consumer price trends preview uses bundled public BLS statistics, not your records or a live feed. Reports support documentation but are not appraisals or coverage determinations. Future cloud sync and paid plans require separate consent and secure configuration.</Text></InfoModal>
 </SafeAreaView>
}
function MarketContext(){
 const view=inspectMarketSnapshot(MARKET_SNAPSHOT,new Date());
 if(!view)return <Empty title="Snapshot unavailable" body="A verified dated release could not be displayed. Check the device date or use the official BLS website."/>;
 return <>
 <Text style={s.body}>Bundled snapshot · {view.periodLabel} · Released {MARKET_SNAPSHOT.released}.</Text>
 <Text style={s.heading}>U.S. price context</Text>
 <Text style={s.body}>Consumer Price Index for All Urban Consumers (CPI-U), U.S. city average. Percentage change for broad spending categories, not your inventory prices, resale values, demand or forecasts.</Text>
 {view.needsRefresh&&<Text accessibilityRole="alert" style={s.danger}>Older snapshot: check the source for a newer release. This preview does not update automatically.</Text>}
 {view.rows.map(r=><Section key={r.category} title={r.category}><View style={s.row}><Metric label="One month (seasonally adjusted)" value={formatIndexChange(r.monthlySA)}/><Metric label="One year (not seasonally adjusted)" value={formatIndexChange(r.annualNSA)}/></View></Section>)}
 <Text style={s.small}>Source: U.S. Bureau of Labor Statistics, {view.periodLabel} CPI-U, Table 2. No connection to your personal records. No BLS endorsement implied.</Text>
 <Text style={s.body}>Viewing this snapshot works offline. Opening the source leaves ValueLoop and uses your browser.</Text>
 <Button secondary title="Open original BLS release" onPress={()=>Linking.openURL(view.sourceUrl).catch(()=>Alert.alert('Unable to open source'))}/>
 </>;
}
function ResellerReport({items}:{items:Item[]}){
 const [goal,setGoal]=useState('');
 const [includeTitles,setIncludeTitles]=useState(false),[sharing,setSharing]=useState(false);
 const sharingLock=useRef(false);
 const target=parseAmount(goal);
 const report=resaleReport(items,target);
 const shareProjection=async()=>{
  if(sharingLock.current||!report.rows.length||(goal.trim()&&target===null))return;
  sharingLock.current=true;setSharing(true);
  try{await exportResaleProjection(report,includeTitles)}
  catch{Alert.alert('Could not share','The projection could not be exported. Please try again.')}
  finally{sharingLock.current=false;setSharing(false)}
 };
 return <><Text style={s.body}>Pro feature preview · Free during beta. Projections use your recorded asking price, fees, shipping and costs. Not completed sales.</Text>
 <View style={s.row}><Metric label="Projected listing total" value={money(report.totalList)}/><Metric label="Projected net" value={money(report.totalNet)}/></View>
 <View style={s.row}><Metric label="Recorded item cost" value={money(report.totalCost)}/><Metric label="Projected profit / loss" value={money(report.totalProfit)}/></View>
 {report.totalMarginPct!==null&&<Text style={s.body}>Projected margin {report.totalMarginPct}% of total asking price</Text>}
 {report.lossCount>0&&<Text style={s.body}>{report.lossCount} {report.lossCount===1?'listing is':'listings are'} projected to lose money, totaling {money(report.totalProjectedLoss)} in projected losses.</Text>}
 <Section title="Projected selling costs"><Text style={s.body}>Marketplace fees {money(report.totalFees)}</Text><Text style={s.body}>Shipping {money(report.totalShipping)}</Text><Text style={s.body}>Other selling costs {money(report.totalOther)}</Text></Section>
 <View style={s.section}><Text style={s.sectionTitle}>Profit target planner</Text><Text style={s.body}>Enter your desired profit per item. ValueLoop calculates a conservative asking price using each listing’s recorded costs and fees, rounded up to a cent. This is a planning estimate, not a market price.</Text><Field label="Target profit per item ($)" value={goal} onChange={setGoal} placeholder="Optional, e.g. 25" number/>{goal.trim()&&target===null?<Text style={s.danger}>Enter a valid non-negative amount (up to two decimal places).</Text>:null}{target!==null&&<Text style={s.body}>{report.targetMet} of {report.rows.length} complete listings are projected to meet the profit target. {report.rows.length-report.targetFeasible} have no calculable target at their recorded fee or amount.</Text>}</View>
 <Section title="Export projection CSV"><Text style={s.body}>Share financial estimates using the native share sheet. Item names are excluded unless you choose to include them. Separate serial, photo, note, receipt and record ID fields are omitted. Titles and amounts can contain private information; choose the recipient carefully.</Text><View style={s.itemRow}><Text style={[s.itemName,{flex:1}]}>Include item titles</Text><Switch accessibilityLabel="Include item titles in projection export" value={includeTitles} disabled={sharing} onValueChange={setIncludeTitles}/></View><Button secondary title={sharing?'Preparing projection…':'Share projection (CSV)'} disabled={sharing||!report.rows.length||Boolean(goal.trim()&&target===null)} onPress={()=>void shareProjection()}/></Section>
 <Text style={s.small}>{report.incomplete} resale listings excluded because costs, fee percentage or listing price are missing or invalid. Enter zero explicitly when no cost applies.</Text>
 {report.rows.length?report.rows.map((r,index)=><View key={r.itemId} style={s.itemRow}><View style={{flex:1}}><Text style={s.itemName}>{index+1}. {r.title||'Untitled'}</Text><Text style={s.small}>Net {money(r.net)} · Break-even {r.breakEven===null?'not feasible':money(r.breakEven)}{r.marginPct!==null?` · Margin ${r.marginPct}%`:''}</Text>{r.meetsTarget!==null&&<Text style={s.small}>{r.meetsTarget?'Profit target met at current ask.':'Projected profit is below target.'}</Text>}{target!==null&&<Text style={s.small}>{r.targetAsk===null||r.versusTarget===null?'Target price not calculable':`Target ask ${money(r.targetAsk)} · ${r.versusTarget>=0?`${money(r.versusTarget)} discount room`:`${money(-r.versusTarget)} below conservative ask`}`}</Text>}</View><Text style={[s.itemName,{color:r.profit<0?C.danger:C.green}]}>{money(r.profit)}</Text></View>):<Empty title="No complete resale listings" body="Add a Sell item with price paid, listing price, fee, shipping and other costs."/>}
 </>;
}
function InfoModal({open,title,onClose,children}:{open:boolean;title:string;onClose:()=>void;children:React.ReactNode}){
 return <Modal visible={open} animationType="slide" onRequestClose={onClose}><SafeAreaView style={s.root}><ScrollView contentContainerStyle={s.content}><Text style={s.heading}>{title}</Text>{children}<Button title="Done" onPress={onClose}/></ScrollView></SafeAreaView></Modal>
}
const amountKeys=['askingPrice','paidPrice','buyShipping','buyFees','listPrice','sellFeePct','sellShipping','sellOther'] as const;
type AmountKey=typeof amountKeys[number];
function ItemEditor({item,busy,onClose,onSave,onDelete}:{item:Item;busy:boolean;onClose:()=>void;onSave:(i:Item)=>Promise<boolean>;onDelete?:()=>void}){
 const [d,setD]=useState(item); const [amounts,setAmounts]=useState<Record<AmountKey,string>>(()=>Object.fromEntries(amountKeys.map(k=>[k,item[k]===null?'':String(item[k])])) as Record<AmountKey,string>);
 const [source,setSource]=useState(''),[url,setUrl]=useState(''),[cp,setCp]=useState(''),[kind,setKind]=useState<CompKind>('used'),[basis,setBasis]=useState<CompBasis>('asking'),[compareKind,setCompareKind]=useState<CompKind>('used'),[compareBasis,setCompareBasis]=useState<CompBasis>('asking'),[error,setError]=useState(''),[photoBusy,setPhotoBusy]=useState(false);
 const added=useRef<string[]>([]),saved=useRef(false),active=useRef(true);
 useEffect(()=>()=>{active.current=false;if(!saved.current)void erasePhotos(added.current)},[]);
 const pick=async(camera:boolean,evidence?:EvidenceKind)=>{
  if(photoBusy)return;setPhotoBusy(true);
  try{const ref=await selectPhoto(camera);if(!ref)return;if(!active.current){await erasePhotos([ref]);return}added.current.push(ref);
   if(evidence)setD(v=>({...v,evidence:[...v.evidence,{id:id(),kind:evidence,label:evidence==='receipt'?'Receipt photo':'Supporting photo',image:ref,addedAt:new Date().toISOString()}]}));else setD(v=>({...v,photo:ref}));
  }catch(e){Alert.alert('Photo unavailable',e instanceof Error?e.message:'Try again.')}finally{if(active.current)setPhotoBusy(false)}
 };
 const field=(title:string,k:'title'|'make'|'model'|'serial'|'store'|'notes'|'purchaseDate'|'returnBy'|'warrantyUntil'|'draftTitle'|'draftBody',placeholder?:string,multi=false)=><Field label={title} value={d[k]} onChange={v=>setD(p=>({...p,[k]:v}))} placeholder={placeholder} multiline={multi}/>;
 const af=(title:string,k:AmountKey)=><Field label={title} number value={amounts[k]} onChange={v=>setAmounts(p=>({...p,[k]:v}))} placeholder="0.00"/>;
 const parsed=Object.fromEntries(amountKeys.map(k=>[k,parseAmount(amounts[k])])) as Pick<Item,AmountKey>;
 const calcItem={...d,...parsed};
 const comps=d.comps;
 const buy=buyComparison(parsed.askingPrice,parsed.buyShipping,parsed.buyFees,comps,compareKind,compareBasis),sell=sellNet(parsed.listPrice,parsed.sellFeePct,parsed.sellShipping,parsed.sellOther,parsed.paidPrice);
 const rg=compRange(comps,compareKind,compareBasis);
 const addComp=()=>{const price=parseAmount(cp);if(!source.trim()||price===null){setError('Enter a source and valid nonnegative price.');return}if(url.trim()&&!/^https?:\/\//i.test(url.trim())){setError('Use an http or https source URL.');return}const comp:Comp={id:id(),source:source.trim(),url:url.trim(),price,kind,basis,seenOn:localDate()};setD(v=>({...v,comps:[...v.comps,comp]}));setSource('');setUrl('');setCp('');setError('')};
 const submit=async()=>{
  setError('');
  if(!d.title.trim()){setError('An item name is required.');return}
  if(amountKeys.some(k=>amounts[k].trim()!==''&&parsed[k]===null)){setError('Prices and costs must be valid nonnegative numbers.');return}
  if((parsed.sellFeePct??0)>100){setError('Selling fee must be between 0 and 100%.');return}
  if(![d.purchaseDate,d.returnBy,d.warrantyUntil].every(validDate)){setError('Use valid calendar dates in YYYY-MM-DD format.');return}
  const retained=new Set([d.photo,...d.evidence.map(e=>e.image)]);
  await erasePhotos(added.current.filter(x=>!retained.has(x)));
  // Keep newly copied refs if save succeeds; failed storage writes leave editor open for retry.
  saved.current=true;
  if(!await onSave({...calcItem,title:d.title.trim(),updatedAt:new Date().toISOString()}))saved.current=false;
 };
 const close=()=>{if(photoBusy||busy)return;Alert.alert('Discard changes?','Unsaved changes will be lost.',[{text:'Keep editing',style:'cancel'},{text:'Discard',style:'destructive',onPress:()=>{saved.current=false;onClose()}}])};
 return <Modal visible animationType="slide" onRequestClose={close}><SafeAreaView style={s.root}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><View style={s.editorTop}><Pressable accessibilityRole="button" onPress={close}><Text style={s.greenText}>Cancel</Text></Pressable><Text style={s.itemName}>Item details</Text><Pressable accessibilityRole="button" onPress={()=>void submit()} disabled={busy||photoBusy}><Text style={s.greenText}>{busy?'Saving…':'Save'}</Text></Pressable></View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
 <Choice values={modes} value={d.mode} labels={labels} onChange={mode=>setD(v=>({...v,mode}))}/>
 <Section title="Capture"><View style={s.capturePhoto}>{d.photo?<Image source={{uri:imageUri(d.photo)}} style={s.fullImage}/>:<Text style={s.body}>Add a photo or enter item details manually.</Text>}</View><View style={s.row}><View style={{flex:1}}><Button secondary title="Take photo" disabled={photoBusy} onPress={()=>void pick(true)}/></View><View style={{flex:1}}><Button secondary title="Choose photo" disabled={photoBusy} onPress={()=>void pick(false)}/></View></View><Text style={s.small}>AI identification is not connected in this beta. Photos remain on this device.</Text></Section>
 <Section title="Identity">{field('Name','title','e.g. Sony camera')}{field('Make','make')}{field('Model','model')}{field('Serial number','serial')}<Text style={s.label}>Category</Text><Choice values={CATEGORIES} value={d.category as typeof CATEGORIES[number]} onChange={category=>setD(v=>({...v,category}))}/><Text style={s.label}>Room</Text><Choice values={ROOMS} value={d.room as typeof ROOMS[number]} onChange={room=>setD(v=>({...v,room}))}/><Text style={s.label}>Condition</Text><Choice values={CONDITIONS.map(c=>c.value)} value={d.condition} labels={Object.fromEntries(CONDITIONS.map(c=>[c.value,c.label]))} onChange={condition=>setD(v=>({...v,condition}))}/>{field('Notes','notes',undefined,true)}</Section>
 <Section title="Purchase & protection">{field('Store','store')}{af('Price paid ($)','paidPrice')}{field('Purchase date','purchaseDate','YYYY-MM-DD')}{field('Return deadline','returnBy','YYYY-MM-DD')}<Choice values={RETURN_STATUSES.map(x=>x.value)} value={d.returnStatus} labels={Object.fromEntries(RETURN_STATUSES.map(x=>[x.value,x.label]))} onChange={returnStatus=>setD(v=>({...v,returnStatus}))}/>{field('Warranty expiration','warrantyUntil','YYYY-MM-DD')}</Section>
 <Section title="Evidence"><Text style={s.body}>Completeness: {evidencePercent(calcItem)}%. This is a checklist, not a coverage or value determination.</Text><Button secondary disabled={photoBusy} title="+ Photograph receipt" onPress={()=>void pick(true,'receipt')}/><Button secondary disabled={photoBusy} title="+ Choose receipt photo" onPress={()=>void pick(false,'receipt')}/>{d.evidence.map(e=><View style={s.itemRow} key={e.id}><Image source={{uri:imageUri(e.image)}} style={s.thumb}/><View style={{flex:1}}><Text style={s.itemName}>{e.label}</Text><Text style={s.small}>{e.addedAt.slice(0,10)}</Text></View><Pressable accessibilityLabel="Remove evidence" onPress={()=>setD(v=>({...v,evidence:v.evidence.filter(x=>x.id!==e.id)}))}><Text style={s.danger}>Remove</Text></Pressable></View>)}</Section>
 <Section title="Market comparables"><Text style={s.body}>Research outside the app, then enter comparable prices and source. Asking prices and reported sold prices stay separate. None are independently verified.</Text>{searchQuery(d)?searchLinks(searchQuery(d)).map(link=><Pressable key={link.label} accessibilityRole="link" onPress={()=>Linking.openURL(link.url).catch(()=>Alert.alert('Unable to open link'))}><Text style={s.greenText}>{link.label} ↗</Text></Pressable>):null}<Field label="Source" value={source} onChange={setSource} placeholder="e.g. marketplace listing"/><Field label="Source URL (optional)" value={url} onChange={setUrl}/><Field label="Comparable price ($)" value={cp} onChange={setCp} number/><Choice values={['new','used'] as const} value={kind} onChange={setKind}/><Choice values={['asking','sold'] as const} value={basis} labels={{asking:'Asking price',sold:'Reported sold'}} onChange={setBasis}/><Button secondary title="Add comparable" onPress={addComp}/>{(d.comps as Comp[]).map(c=><View style={s.itemRow} key={c.id}><View style={{flex:1}}><Text style={s.itemName}>{c.source}</Text><Text style={s.small}>{c.kind} · {c.basis??'asking'} · {c.seenOn}</Text></View><Text style={s.itemName}>{money(c.price)}</Text><Pressable accessibilityLabel="Remove comparable" onPress={()=>setD(v=>({...v,comps:v.comps.filter(x=>x.id!==c.id)}))}><Text style={s.danger}>×</Text></Pressable></View>)}
 <Text style={s.label}>Comparison basis</Text><Choice values={['new','used'] as const} value={compareKind} onChange={setCompareKind}/><Choice values={['asking','sold'] as const} value={compareBasis} labels={{asking:'Asking',sold:'Reported sold'}} onChange={setCompareBasis}/><Metric label={rg.count+' comparable(s) entered'} value={rg.count?money(rg.low)+' – '+money(rg.high):'—'} sub={rg.count?'Median '+money(rg.median):'No reliable range without comparable data.'}/></Section>
 <Section title="Buy calculator">{af('Asking price ($)','askingPrice')}{af('Shipping ($)','buyShipping')}{af('Other fees ($)','buyFees')}<Metric label="Total acquisition cost" value={money(buy.totalCost)}/><Metric label="Difference vs. selected comparable median" value={money(buy.differenceFromMedian)} sub={buy.differenceFromMedian===null?'At least 3 comparable prices and an asking price are needed.':'Positive means cost is below selected median. Not a recommendation.'}/></Section>
 <Section title="Sell calculator">{af('Listing price ($)','listPrice')}{af('Marketplace fee (%)','sellFeePct')}{af('Shipping ($)','sellShipping')}{af('Other selling costs ($)','sellOther')}<View style={s.row}><Metric label="Estimated net" value={(parsed.sellFeePct??0)>100?'—':money(sell.net)}/><Metric label="Profit / loss" value={(parsed.sellFeePct??0)>100?'—':money(sell.profit)}/></View><Text style={s.small}>Estimates assume your inputs and do not represent completed sales.</Text><Button secondary title="Generate listing draft" onPress={()=>{const draft=listingDraft(calcItem);setD(v=>({...v,draftTitle:draft.title,draftBody:draft.body}))}}/>{field('Listing title','draftTitle')}{field('Listing description','draftBody',undefined,true)}<Button secondary title="Share edited draft" onPress={()=>{if(!d.draftTitle.trim()&&!d.draftBody.trim())return Alert.alert('Create a draft first');Share.share({message:d.draftTitle+'\n\n'+d.draftBody}).catch(()=>Alert.alert('Unable to share'))}}/></Section>
 {!!error&&<Text accessibilityRole="alert" style={s.danger}>{error}</Text>}
 <Button title={busy?'Saving…':'Save item'} disabled={busy||photoBusy} onPress={()=>void submit()}/>
 {onDelete&&<><Button secondary title={d.archived?'Restore item':'Archive item'} onPress={()=>setD(v=>({...v,archived:!v.archived}))}/><Text style={s.small}>Save the item to apply archive changes.</Text><Pressable accessibilityRole="button" disabled={busy||photoBusy} onPress={onDelete}><Text style={s.danger}>Delete item</Text></Pressable></>}
 </ScrollView></KeyboardAvoidingView></SafeAreaView></Modal>
}
function LedgerEditor({onClose,onSave,busy}:{onClose:()=>void;onSave:(e:LedgerEntry)=>Promise<void>;busy:boolean}){
 const [title,setTitle]=useState(''),[amount,setAmount]=useState(''),[kind,setKind]=useState<LedgerKind>('saving'),[status,setStatus]=useState<LedgerStatus>('confirmed'),[note,setNote]=useState(''),[error,setError]=useState('');
 return <Modal visible animationType="slide" onRequestClose={onClose}><SafeAreaView style={s.root}><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"><Text style={s.heading}>Record value</Text><Field label="Description" value={title} onChange={setTitle}/><Choice values={['saving','refund','resale'] as const} value={kind} onChange={setKind}/><Choice values={['confirmed','opportunity'] as const} value={status} onChange={setStatus}/><Field label="Amount ($)" value={amount} onChange={setAmount} number signed={kind==='resale'}/><Field label="Notes" value={note} onChange={setNote} multiline/><Text style={s.body}>Use confirmed only when the amount has actually been realized. For resale, enter net profit or loss rather than total sales.</Text>{!!error&&<Text style={s.danger}>{error}</Text>}<Button title="Save entry" disabled={busy} onPress={()=>{const n=parseAmount(amount,kind==='resale');if(!title.trim()||n===null){setError('Provide a name and valid amount. Only resale may record a loss.');return}void onSave({id:id(),demo:false,itemId:'',title:title.trim(),kind,status,amount:n,date:localDate(),note})}}/><Button secondary title="Cancel" onPress={onClose}/></ScrollView></SafeAreaView></Modal>
}
export default function App(){return <SafeAreaProvider><Main/></SafeAreaProvider>}

const s=StyleSheet.create({
 root:{flex:1,backgroundColor:C.bg},center:{flex:1,backgroundColor:C.bg,alignItems:'center',justifyContent:'center',gap:16,padding:24},
 content:{padding:20,paddingBottom:32,gap:18},header:{gap:8},brand:{flexDirection:'row',alignItems:'center',gap:8,marginBottom:6},mark:{width:34,height:34,borderRadius:11,backgroundColor:C.navy,alignItems:'center',justifyContent:'center'},markText:{fontSize:24,fontWeight:'800',color:'#69E0AD'},brandName:{fontSize:19,fontWeight:'800',color:C.ink,letterSpacing:-.5},
 heading:{fontSize:32,fontWeight:'800',color:C.ink,letterSpacing:-1.15,lineHeight:38},body:{fontSize:15,lineHeight:22,color:C.muted},small:{fontSize:12,lineHeight:17,color:C.muted},label:{fontSize:12,fontWeight:'700',color:C.muted},hero:{backgroundColor:C.navy,borderRadius:23,padding:23,gap:9},heroLabel:{color:'#B6CBCD',fontSize:11,fontWeight:'800',letterSpacing:1},heroNumber:{fontSize:44,fontWeight:'800',color:'#72E9B3',letterSpacing:-1.4},heroSub:{color:'#D2DEDA',fontSize:13,lineHeight:19},heroLine:{height:1,backgroundColor:'#2F4350',marginVertical:5},
 row:{flexDirection:'row',gap:10,alignItems:'stretch'},wrap:{flexDirection:'row',flexWrap:'wrap',gap:7},section:{gap:12},sectionTitle:{color:C.ink,fontSize:20,fontWeight:'800',letterSpacing:-.45},metric:{flex:1,backgroundColor:C.white,borderRadius:15,padding:14,borderWidth:1,borderColor:C.line,gap:6},value:{fontSize:23,fontWeight:'800',color:C.ink,letterSpacing:-.7},mode:{flex:1,backgroundColor:C.white,borderColor:C.line,borderWidth:1,borderRadius:17,padding:13,gap:4},modeIcon:{fontSize:25,color:C.green,fontWeight:'800'},
 itemRow:{flexDirection:'row',alignItems:'center',gap:11,backgroundColor:C.white,borderRadius:14,borderWidth:1,borderColor:C.line,padding:12},itemName:{fontSize:15,fontWeight:'700',color:C.ink},thumb:{width:50,height:50,borderRadius:11,backgroundColor:C.mint},thumbPlaceholder:{width:50,height:50,borderRadius:11,backgroundColor:C.mint,alignItems:'center',justifyContent:'center'},
 empty:{backgroundColor:C.white,padding:20,borderRadius:15,borderWidth:1,borderColor:C.line,gap:6},button:{minHeight:48,borderRadius:13,backgroundColor:C.green,justifyContent:'center',alignItems:'center',paddingHorizontal:14,paddingVertical:12},buttonSecondary:{backgroundColor:C.mint},buttonText:{fontSize:15,fontWeight:'800',color:C.white,textAlign:'center'},greenText:{color:C.green,fontSize:15,fontWeight:'700',paddingVertical:4},danger:{color:C.danger,fontWeight:'700',fontSize:15,padding:4},field:{gap:7},input:{paddingHorizontal:12,paddingVertical:13,minHeight:48,borderRadius:10,borderColor:C.line,borderWidth:1,backgroundColor:C.white,color:C.ink,fontSize:16},
 chip:{paddingVertical:8,paddingHorizontal:13,borderRadius:20,borderWidth:1,borderColor:C.line,backgroundColor:C.white},chipOn:{backgroundColor:C.mint,borderColor:C.green},chipText:{fontSize:13,color:C.muted},tabBar:{flexDirection:'row',backgroundColor:C.white,borderTopColor:C.line,borderTopWidth:1,paddingVertical:8,paddingHorizontal:8},tab:{flex:1,alignItems:'center',justifyContent:'center',minHeight:49,gap:2},tabIcon:{fontSize:22,color:C.muted,fontWeight:'800'},tabLabel:{fontSize:11,color:C.muted},editorTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:20,paddingVertical:12,borderBottomColor:C.line,borderBottomWidth:1},capturePhoto:{height:170,borderRadius:15,backgroundColor:C.mint,alignItems:'center',justifyContent:'center',overflow:'hidden',padding:10},fullImage:{width:'100%',height:'100%',resizeMode:'contain'}
});
