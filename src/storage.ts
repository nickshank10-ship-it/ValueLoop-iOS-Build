import { initialState, type AppState, type Comp, type Evidence, type Item, type LedgerEntry } from './types';
import { evidencePath } from './deviceSafety';

export type NativeState = AppState & { reminders: boolean; purgePending: boolean };
export const defaults = (): NativeState => ({
  ...initialState(), reminders: false, purgePending: false,
  flags: {...initialState().flags, photoAnalysis: false, captureLimit: false},
});

const badData = () => new Error('Saved records could not be read safely. No records have been overwritten. Try again before making changes.');
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string';
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
const choice = (v: unknown, choices: readonly string[]) => text(v) && choices.includes(v);
const amount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && Number.isSafeInteger(Math.round(v * 100));
const nonnegative = (v: unknown) => amount(v) && v >= 0;
const strings = (v: Record<string, unknown>, names: readonly string[]) => names.every(k => text(v[k]));
const photo = (v: unknown) => v === '' || evidencePath('file:///local/', v) !== null;

function validComp(v: unknown): v is Comp {
  return object(v) && strings(v, ['id','source','url','seenOn']) && nonnegative(v.price)
    && choice(v.kind, ['new','used']) && (v.basis === undefined || choice(v.basis, ['asking','sold']));
}
function validEvidence(v: unknown): v is Evidence {
  return object(v) && strings(v, ['id','label','addedAt']) && choice(v.kind,['receipt','warranty','photo','other'])
    && v.image !== '' && photo(v.image);
}
function validItem(v: unknown): v is Item {
  return object(v) && bool(v.demo) && bool(v.archived)
    && strings(v,['id','title','make','model','category','room','store','serial','notes','purchaseDate','returnBy','warrantyUntil','draftTitle','draftBody','createdAt','updatedAt'])
    && !!v.id && photo(v.photo)
    && choice(v.mode,['buy','own','sell']) && choice(v.condition,['new','like-new','good','fair','parts'])
    && choice(v.returnStatus,['none','open','requested','refunded','closed'])
    && ['askingPrice','paidPrice','buyShipping','buyFees','listPrice','sellFeePct','sellShipping','sellOther'].every(k => v[k] === null || nonnegative(v[k]))
    && (v.sellFeePct === null || (typeof v.sellFeePct === 'number' && v.sellFeePct <= 100))
    && Array.isArray(v.comps) && v.comps.every(validComp)
    && Array.isArray(v.evidence) && v.evidence.every(validEvidence);
}
function validLedger(v: unknown): v is LedgerEntry {
  return object(v) && bool(v.demo) && strings(v,['id','itemId','title','date','note']) && !!v.id
    && choice(v.kind,['saving','refund','resale']) && choice(v.status,['confirmed','opportunity'])
    && amount(v.amount) && (v.kind === 'resale' || v.amount >= 0);
}
function uniqueIds(records: {id:string}[]) {
  return new Set(records.map(r => r.id)).size === records.length;
}

/** Fail closed: never replace unreadable user records with an empty inventory. */
export function decodeState(raw: string | null): NativeState {
  if (raw === null) return defaults();
  let saved: unknown;
  try { saved = JSON.parse(raw); } catch { throw badData(); }
  if (!object(saved) || saved.version !== 1 || !Array.isArray(saved.items) || !Array.isArray(saved.ledger)) throw badData();
  // Only explicitly demo-marked records can be ignored. Malformed real records must be preserved on disk.
  const items: unknown[] = saved.items.filter(v => !(object(v) && v.demo === true));
  const ledger: unknown[] = saved.ledger.filter(v => !(object(v) && v.demo === true));
  if (!items.every(validItem) || !ledger.every(validLedger) || !uniqueIds(items) || !uniqueIds(ledger)) throw badData();
  if (saved.reminders !== undefined && !bool(saved.reminders)) throw badData();
  if (saved.purgePending !== undefined && !bool(saved.purgePending)) throw badData();
  // A corrupt or inconsistent marker must never trigger deletion of valid records.
  if (saved.purgePending === true && (saved.items.length || saved.ledger.length || saved.reminders === true)) throw badData();
  // Preserve the existing state shape and any known legacy fields, but never enable dormant beta services.
  return {...defaults(), ...saved, items, ledger, demoMode:false,
    reminders:saved.reminders === true, purgePending:saved.purgePending === true,
    flags:{...defaults().flags, ...(object(saved.flags) ? saved.flags : {}), photoAnalysis:false, captureLimit:false},
  } as NativeState;
}

/** Save the user's explicit deletion intent before changing any native resource. */
export const pendingPurgeState = (): NativeState => ({...defaults(),purgePending:true});

export interface PurgeOperations {
  persist: (state: NativeState) => Promise<void>;
  eraseEvidence: () => Promise<void>;
  cancelReminders: () => Promise<void>;
}

/**
 * Complete a durably recorded full-data deletion. The marker stays set if either
 * native cleanup or the final write fails. Retrying is safe; no new records can
 * be accepted until cleanup completes. A normal load never triggers this purge.
 */
export async function finishPendingPurge(state: NativeState, ops: PurgeOperations): Promise<NativeState> {
  if (!state.purgePending) return state;
  if (state.items.length || state.ledger.length || state.reminders) throw badData();
  const results = await Promise.allSettled([
    Promise.resolve().then(ops.eraseEvidence),
    Promise.resolve().then(ops.cancelReminders),
  ]);
  if (results.some(result => result.status === 'rejected')) {
    throw new Error('Your deletion request is saved, but local photo or reminder cleanup is incomplete. Try again to finish deleting before adding records.');
  }
  const cleared = defaults();
  try { await ops.persist(cleared); }
  catch { throw new Error('Your deletion request is saved, but cleanup could not be finalized. Try again before adding records.'); }
  return cleared;
}
