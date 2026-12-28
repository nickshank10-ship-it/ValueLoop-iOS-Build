import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FS from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { randomUUID } from 'expo-crypto';
import { type Item, type LedgerEntry } from './types';
import { decodeState, finishPendingPurge, type NativeState } from './storage';
export { defaults, pendingPurgeState, type NativeState } from './storage';
import { itemsToCsv, ledgerToCsv, upcomingDeadlines, evidencePercent, money } from './calc';
import { evidencePath, serialTaskQueue } from './deviceSafety';
import { resaleReportToCsv, type ResaleReport } from './proReports';
export const id = () => randomUUID();
const KEY = '@valueloop/native-v1';
export async function loadState():Promise<NativeState>{
 const state=decodeState(await AsyncStorage.getItem(KEY));
 return completeLocalPurge(state);
}
export async function saveState(s:NativeState){ await AsyncStorage.setItem(KEY,JSON.stringify({...s,demoMode:false})); }
export const localDate=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export const validDate=(s:string)=>!s || /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export const imageUri=(ref:string)=>evidencePath(FS.documentDirectory,ref)??'';
export async function selectPhoto(camera:boolean):Promise<string|null>{
 if(camera){
  const p=await ImagePicker.requestCameraPermissionsAsync();
  if(!p.granted) throw Error('Camera permission was denied. Choose a library photo or enter details manually.');
 }
 const options:ImagePicker.ImagePickerOptions={mediaTypes:['images'],quality:0.7,allowsEditing:false,exif:false};
 const result=camera?await ImagePicker.launchCameraAsync(options):await ImagePicker.launchImageLibraryAsync(options);
 if(result.canceled||!result.assets[0])return null;
 if(!FS.documentDirectory)throw Error('Device storage is unavailable.');
 const folder=FS.documentDirectory+'valueloop/';
 await FS.makeDirectoryAsync(folder,{intermediates:true});
 const uri=result.assets[0].uri;
 const ext=(uri.split('.').pop()??'jpg').toLowerCase().split('?')[0];
 const extSafe=/^(jpeg|jpg|png|heic|heif|webp)$/.test(ext)?ext:'jpg';
 const name=id()+'.'+extSafe;
 await FS.copyAsync({from:uri,to:folder+name});
 return 'vl:'+name;
}
export async function erasePhotos(refs:string[]){
 for(const ref of new Set(refs)){
  const path=evidencePath(FS.documentDirectory,ref);
  if(path)try{await FS.deleteAsync(path,{idempotent:true})}catch{}
 }
}
/** Only remove the dedicated ValueLoop evidence directory. */
export async function eraseAllPhotos(){
 if(!FS.documentDirectory)throw Error('Device storage is unavailable.');
 await FS.deleteAsync(FS.documentDirectory+'valueloop/',{idempotent:true});
}
export async function reminderPermission(){const p=await Notifications.requestPermissionsAsync();return p.granted;}
const enqueueReminderUpdate=serialTaskQueue();
export function scheduleReminders(items:Item[],enabled:boolean){
 return enqueueReminderUpdate(async()=>{
 await Notifications.cancelAllScheduledNotificationsAsync();
 if(!enabled)return;
 const today=localDate();
 const upcoming=upcomingDeadlines(items,today,366);
 for(const d of upcoming.slice(0,50)){
  const [y,m,day]=d.date.split('-').map(Number);
  const when=new Date(y,m-1,day,9,0);
  when.setDate(when.getDate()-1);
  if(when.getTime()<=Date.now()) when.setTime(Date.now()+60000);
  await Notifications.scheduleNotificationAsync({content:{title:d.kind==='return'?'Return deadline':'Warranty deadline',body:'A saved item has an upcoming deadline. Open ValueLoop for details.',data:{itemId:d.itemId}},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:when}});
 }
 });
}
/** Resume a confirmed purge from its durable marker, including after app restart. */
export function completeLocalPurge(state:NativeState){
 return finishPendingPurge(state,{persist:saveState,eraseEvidence:eraseAllPhotos,cancelReminders:()=>scheduleReminders([],false)});
}
const escapeHtml=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export async function shareFile(filename:string,data:string,mimeType:string){
 if(!FS.cacheDirectory)throw Error('Export unavailable.');
 if(!await Sharing.isAvailableAsync())throw Error('Sharing is not available on this device.');
 const uri=FS.cacheDirectory+filename;
 try{await FS.writeAsStringAsync(uri,data,{encoding:FS.EncodingType.UTF8});await Sharing.shareAsync(uri,{mimeType,dialogTitle:'Share your ValueLoop export'});}finally{await FS.deleteAsync(uri,{idempotent:true}).catch(()=>{});}
}
export const exportItems=(items:Item[])=>shareFile('ValueLoop-Inventory.csv',itemsToCsv(items),'text/csv');
export const exportResaleProjection=(report:ResaleReport,includeTitles:boolean)=>shareFile('ValueLoop-Resale-Projection-'+id()+'.csv',resaleReportToCsv(report,includeTitles),'text/csv');
export const exportLedger=(entries:LedgerEntry[])=>shareFile('ValueLoop-Ledger.csv',ledgerToCsv(entries),'text/csv');
export async function exportReport(items:Item[]){
 const rows=await Promise.all(items.map(async i=>{
  let photo='';
  const path=evidencePath(FS.documentDirectory,i.photo);
  if(path&&/\.(png|jpe?g|webp)$/i.test(i.photo))try{
   const b64=await FS.readAsStringAsync(path,{encoding:FS.EncodingType.Base64});
   const f=i.photo.endsWith('.png')?'png':i.photo.endsWith('.webp')?'webp':'jpeg';photo='<img src="data:image/'+f+';base64,'+b64+'"/>';
  }catch{}
  return '<section>'+photo+'<h2>'+escapeHtml(i.title)+'</h2><p>'+escapeHtml(i.category)+' · '+escapeHtml(i.room)+'</p><p>Make/model: '+escapeHtml(i.make+' '+i.model)+'<br>Serial: '+escapeHtml(i.serial||'Not recorded')+'<br>Paid: '+escapeHtml(money(i.paidPrice))+' · Purchased '+escapeHtml(i.purchaseDate||'Not recorded')+'<br>Evidence completeness: '+evidencePercent(i)+'%<br>Receipts on file: '+i.evidence.filter(e=>e.kind==='receipt').length+'</p><p>'+escapeHtml(i.notes)+'</p></section>';
 }));
 const html='<html><meta charset="utf-8"><style>body{font-family:Arial;padding:25px;color:#132238}h1{font-size:28px}section{border-top:1px solid #ddd;padding:14px 0;page-break-inside:avoid}img{max-width:180px;max-height:130px;float:right;margin-left:12px}p{font-size:12px;line-height:1.6}</style><h1>ValueLoop | Inventory record</h1><p>Prepared '+localDate()+'. User-entered records for documentation only. Not an appraisal or insurance coverage determination.</p>'+rows.join('')+'</html>';
 if(!await Sharing.isAvailableAsync())throw Error('Sharing unavailable.');
 const file=await Print.printToFileAsync({html});
 try{await Sharing.shareAsync(file.uri,{mimeType:'application/pdf',dialogTitle:'Share inventory report'});}finally{await FS.deleteAsync(file.uri,{idempotent:true}).catch(()=>{});}
}
