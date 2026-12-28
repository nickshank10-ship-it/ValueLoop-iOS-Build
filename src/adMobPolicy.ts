/** ValueLoop private beta. Public ad unit must never be passed to the SDK in this branch. */
// Google's documented iOS fixed-size demo banner. Test impressions do not earn revenue.
export const IOS_DEMO_BANNER_ID = 'ca-app-pub-3940256099942544/2934735716';
// Explicit build-mode gate, not __DEV__: TestFlight ships release-mode JS.
export const AD_MODE = 'private-test' as const;
export type ConsentReceipt = { canRequestAds: boolean; privacyOptionsRequired: boolean | null };

export function readPrivacyOptionsRequirement(status: string): boolean | null {
  if (status === 'REQUIRED') return true;
  if (status === 'NOT_REQUIRED') return false;
  return null;
}
export type TestAdResult = {unitId: string | null; privacyOptionsRequired: boolean | null; reason: 'ready'|'not-allowed'|'cancelled'|'consent'|'privacy'|'unavailable'};
export interface TestAdDependencies {
  gatherConsent: () => Promise<ConsentReceipt>;
  applyNativePrivacy: () => Promise<boolean>;
  configureRequests: () => Promise<void>;
  initialize: () => Promise<unknown>;
}
export const DEMO_REQUEST_OPTIONS = Object.freeze({requestNonPersonalizedAdsOnly: true});

/** Explicit opt-in first, current UMP receipt, native privacy proof, request configuration, then initialize.
 * A revoked or closed session cannot continue through subsequent awaits. No stale-consent fallback.
 * Never references user records, targeting keys, or the live unit ID. */
export async function prepareTestBanner(input: {mode: string; platform: string; optedIn: boolean; current: () => boolean}, deps: TestAdDependencies): Promise<TestAdResult> {
  let required: boolean | null = null;
  const denied = (reason: TestAdResult['reason']): TestAdResult => ({unitId: null, privacyOptionsRequired: required, reason});
  if (input.mode !== 'private-test' || input.platform !== 'ios' || input.optedIn !== true) return denied('not-allowed');
  if (!input.current()) return denied('cancelled');
  try {
    const consent = await deps.gatherConsent();
    required = consent.privacyOptionsRequired;
    if (!input.current()) return denied('cancelled');
    if (consent.canRequestAds !== true) return denied('consent');
    const privacyApplied = await deps.applyNativePrivacy();
    if (!input.current()) return denied('cancelled');
    if (privacyApplied !== true) return denied('privacy');
    await deps.configureRequests();
    if (!input.current()) return denied('cancelled');
    await deps.initialize();
    if (!input.current()) return denied('cancelled');
    return {unitId: IOS_DEMO_BANNER_ID, privacyOptionsRequired: required, reason:'ready'};
  } catch { return denied(input.current() ? 'unavailable' : 'cancelled'); }
}
