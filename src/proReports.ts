import type { Item } from './types';
import {round2,csvCell,marketplaceFee} from './calc';

export interface ResaleRow {
  itemId: string;
  title: string;
  cost: number;
  list: number;
  net: number;
  profit: number;
  marginPct: number | null;
  fee: number;
  shipping: number;
  other: number;
  breakEven: number | null;
  /** Conservative asking price, rounded up to a cent before any fee rounding. */
  targetAsk: number | null;
  /** Current asking price minus the conservative target asking price. */
  versusTarget: number | null;
  meetsTarget: boolean | null;
}
export interface ResaleReport {
  rows: ResaleRow[];
  incomplete: number;
  totalCost: number;
  totalList: number;
  totalNet: number;
  totalProfit: number;
  totalMarginPct: number | null;
  lossCount: number;
  totalProjectedLoss: number;
  totalFees: number;
  totalShipping: number;
  totalOther: number;
  targetProfit: number | null;
  targetFeasible: number;
  targetMet: number;
}
/** Profit as a share of asking price. A zero asking price has no margin. */
function projectedMargin(profit: number, askingPrice: number): number | null {
  return askingPrice > 0 ? round2(profit / askingPrice * 100) : null;
}
function validAmount(n: number | null): n is number {
  return n !== null && Number.isFinite(n) && n >= 0 && Number.isSafeInteger(Math.round(n*100));
}
/** Compute a conservative target price from recorded costs, fee and requested profit.
 * Integer cents/basis points avoid floating-point boundary errors. The model rounds
 * the asking price UP before the marketplace rounds fees; it can exceed an exact
 * fee-rounded minimum by a cent. No invented costs, no pricing advice guarantee.
 */
export function conservativeTargetAsk(cost: number, shipping: number, other: number, feePct: number, targetProfit: number): number | null {
  if (![cost, shipping, other, feePct, targetProfit].every(validAmount) || feePct > 100) return null;
  const cents = (value: number) => BigInt(Math.round(value * 100));
  const required = cents(cost) + cents(shipping) + cents(other) + cents(targetProfit);
  if (required === BigInt(0)) return 0;
  const divisor = BigInt(10000) - cents(feePct);
  if (divisor <= BigInt(0)) return null;
  const numerator = required * BigInt(10000);
  const roundedUp = (numerator + divisor - BigInt(1)) / divisor;
  if (roundedUp > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(roundedUp)/100;
}

/** Only active, non-demo resale listings with an explicitly complete cost model.
 * Asking-price projections are never recorded as real proceeds or savings.
 */
export function resaleReport(items: readonly Item[], requestedTarget: number | null = null): ResaleReport {
  const targetProfit = validAmount(requestedTarget) ? requestedTarget : null;
  const report: ResaleReport = {rows: [], incomplete: 0, totalCost:0,totalList:0,totalNet:0,totalProfit:0,totalMarginPct:null,lossCount:0,totalProjectedLoss:0,totalFees:0,totalShipping:0,totalOther:0,targetProfit,targetFeasible:0,targetMet:0};
  for (const item of items) {
    if (item.archived || item.demo || item.mode !== 'sell') continue;
    const {paidPrice, listPrice, sellFeePct, sellShipping, sellOther} = item;
    if (!validAmount(paidPrice) || !validAmount(listPrice) || !validAmount(sellFeePct) ||
      !validAmount(sellShipping) || !validAmount(sellOther) || sellFeePct > 100) {
      report.incomplete++; continue;
    }
    const fee=marketplaceFee(listPrice, sellFeePct);
    const net=round2(listPrice-fee-sellShipping-sellOther);
    const profit=round2(net-paidPrice);
    const breakEven=conservativeTargetAsk(paidPrice,sellShipping,sellOther,sellFeePct,0);
    const targetAsk=targetProfit===null?null:conservativeTargetAsk(paidPrice,sellShipping,sellOther,sellFeePct,targetProfit);
    const versusTarget=targetAsk===null?null:round2(listPrice-targetAsk);
    if (targetAsk !== null) report.targetFeasible++;
    const meetsTarget = targetProfit === null ? null : profit >= targetProfit;
    if (meetsTarget) report.targetMet++;
    report.rows.push({itemId:item.id,title:item.title,cost:paidPrice,list:listPrice,net,profit,marginPct:projectedMargin(profit,listPrice),fee,shipping:sellShipping,other:sellOther,breakEven,targetAsk,versusTarget,meetsTarget});
    if (profit < 0) {
      report.lossCount++;
      report.totalProjectedLoss = round2(report.totalProjectedLoss - profit);
    }
    report.totalFees = round2(report.totalFees + fee);
    report.totalShipping = round2(report.totalShipping + sellShipping);
    report.totalOther = round2(report.totalOther + sellOther);
    report.totalCost=round2(report.totalCost+paidPrice); report.totalList=round2(report.totalList+listPrice);
    report.totalNet=round2(report.totalNet+net); report.totalProfit=round2(report.totalProfit+profit);
  }
  report.totalMarginPct = projectedMargin(report.totalProfit, report.totalList);
  report.rows.sort((a,b)=>a.profit-b.profit);
  return report;
}

/** User-initiated projection export; no record identifiers, serials, photos,
 * notes or evidence. Item titles are withheld by default. */
export function resaleReportToCsv(report: ResaleReport, includeTitles = false): string {
  const header = ['Type', 'Listing number', ...(includeTitles ? ['Item title'] : []),
    'Recorded item cost USD', 'Asking price USD', 'Projected net USD',
    'Projected profit or loss USD', 'Conservative break-even USD',
    'Desired profit per item USD', 'Conservative target ask USD', 'Room above target USD',
    'Projected marketplace fee USD', 'Recorded shipping USD', 'Recorded other selling costs USD', 'Projected profit margin percent', 'Projected profit target met'];
  const rows = report.rows.map((row, index) => [
    'PROJECTION - NOT A COMPLETED SALE', index+1, ...(includeTitles ? [row.title] : []),
    row.cost, row.list, row.net, row.profit, row.breakEven,
    report.targetProfit, row.targetAsk, row.versusTarget, row.fee, row.shipping, row.other, row.marginPct,
    row.meetsTarget === null ? null : row.meetsTarget ? 'Yes' : 'No',
  ].map(csvCell).join(','));
  return [header.map(csvCell).join(','), ...rows].join('\n');
}
