// Independent public-domain BLS statistics, not observations from ValueLoop users.
// Verify each replacement against the archived release, Table 2, before bundling.
export const MARKET_CATEGORIES = [
  'Household furnishings and supplies',
  'Furniture and bedding',
  'Appliances',
  'Tools, hardware and supplies',
  'Used cars and trucks',
  'Apparel',
] as const;
export type MarketCategory = typeof MARKET_CATEGORIES[number];
export type MarketRow = Readonly<{category: MarketCategory; monthlySA: number; annualNSA: number}>;
export type MarketSnapshot = Readonly<{
  period: string;
  released: string;
  rows: readonly MarketRow[];
}>;

export const MARKET_SNAPSHOT: MarketSnapshot = {
  period: '2026-11',
  released: '2026-12-10',
  rows: [
    {category: 'Household furnishings and supplies', monthlySA: 0.9, annualNSA: 1.4},
    {category: 'Furniture and bedding', monthlySA: -0.6, annualNSA: -1.9},
    {category: 'Appliances', monthlySA: -0.1, annualNSA: 1.1},
    {category: 'Tools, hardware and supplies', monthlySA: 0.2, annualNSA: 3.7},
    {category: 'Used cars and trucks', monthlySA: -1.6, annualNSA: -4.9},
    {category: 'Apparel', monthlySA: -0.1, annualNSA: 3.8},
  ],
};

const MS_DAY = 86_400_000;
// Conservative display reminder, not a promise of the BLS publication schedule.
const REVIEW_AFTER_DAYS = 45;
function exactDate(day: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const ms = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? ms : null;
}
function validChange(value: number): boolean {
  // A percent change in a positive price index must exceed -100%.
  return Number.isFinite(value) && value > -100;
}
export function inspectMarketSnapshot(snapshot: MarketSnapshot, now: Date) {
  const released = exactDate(snapshot.released);
  const period = exactDate(snapshot.period + '-01');
  const today = now.getTime();
  if (released === null || period === null || !Number.isFinite(today) ||
      snapshot.released.slice(0,7) <= snapshot.period || released > today ||
      snapshot.rows.length !== MARKET_CATEGORIES.length ||
      snapshot.rows.some((r,i) => r.category !== MARKET_CATEGORIES[i] ||
        !validChange(r.monthlySA) || !validChange(r.annualNSA))) return null;
  const [year,month,day] = snapshot.released.split('-');
  return {
    periodLabel: new Intl.DateTimeFormat('en-US', {month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(period)),
    sourceUrl: `https://www.bls.gov/news.release/archives/cpi_${month}${day}${year}.htm`,
    ageDays: Math.floor((today - released) / MS_DAY),
    needsRefresh: today - released >= REVIEW_AFTER_DAYS * MS_DAY,
    rows: snapshot.rows,
  };
}
export function formatIndexChange(value: number): string {
  return (value > 0 ? '+' : '') + (Object.is(value, -0) ? 0 : value).toFixed(1) + '%';
}
