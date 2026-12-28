/** Direct sponsorship and affiliate placement inventory. No advertising SDK,
 * remote requests, tracking ID, device ID, user data or item inputs.
 * Entries can be added only after real contract and destination verification.
 */
export interface PartnerOffer {
 id: string;
 channel: 'sponsor'|'affiliate';
 title: string;
 description: string;
 url: string;
 // Exact destination recorded when the campaign is approved.
 approvedUrl: string;
 approved: boolean;
 // UTC calendar dates in YYYY-MM-DD format. The end date is exclusive.
 start: string;
 end: string;
}
export const PARTNER_RELEASE_APPROVED = false;
export const PARTNER_OFFERS: readonly PartnerOffer[] = [];
export function eligibleOffers(offers:readonly PartnerOffer[], now:Date, releaseApproved: boolean = PARTNER_RELEASE_APPROVED): PartnerOffer[] {
 if (releaseApproved !== true) return [];
 const time=now.getTime();
 if(!Number.isFinite(time))return [];
 return offers.filter(offer=>{
  if(offer.approved !== true||!['sponsor','affiliate'].includes(offer.channel)||!offer.title.trim()||!offer.description.trim())return false;
  const start=parseOfferDate(offer.start),end=parseOfferDate(offer.end);
  if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||time<start||time>=end)return false;
  try {
   if (offer.url !== offer.approvedUrl) return false;
   const url=new URL(offer.url);
   return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&Boolean(url.hostname);
  }catch{return false;}
 });
}
function parseOfferDate(value: string): number {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
 const time = Date.parse(value);
 if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) return NaN;
 return time;
}

export function offerDisclosure(channel:PartnerOffer['channel']) {
 return channel==='affiliate'?'Affiliate offer · ValueLoop may earn a commission':'Paid sponsorship';
}
