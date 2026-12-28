export type Mode = "buy" | "own" | "sell";
export type Condition = "new" | "like-new" | "good" | "fair" | "parts";
export type ReturnStatus = "none" | "open" | "requested" | "refunded" | "closed";
export type CompKind = "new" | "used";
export type CompBasis = "asking" | "sold";
export type EvidenceKind = "receipt" | "warranty" | "photo" | "other";
export type LedgerKind = "saving" | "refund" | "resale";
export type LedgerStatus = "confirmed" | "opportunity";

export interface Comp {
  id: string;
  source: string;
  url: string;
  price: number;
  kind: CompKind;
  /** Missing in early beta records; treat those as asking, never sold. */
  basis?: CompBasis;
  seenOn: string;
}

export interface Evidence {
  id: string;
  kind: EvidenceKind;
  label: string;
  image: string;
  addedAt: string;
}

export interface Item {
  id: string;
  demo: boolean;
  mode: Mode;
  archived: boolean;
  title: string;
  make: string;
  model: string;
  category: string;
  room: string;
  store: string;
  photo: string;
  condition: Condition;
  serial: string;
  notes: string;
  askingPrice: number | null;
  paidPrice: number | null;
  purchaseDate: string;
  returnBy: string;
  returnStatus: ReturnStatus;
  warrantyUntil: string;
  buyShipping: number | null;
  buyFees: number | null;
  listPrice: number | null;
  sellFeePct: number | null;
  sellShipping: number | null;
  sellOther: number | null;
  draftTitle: string;
  draftBody: string;
  comps: Comp[];
  evidence: Evidence[];
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntry {
  id: string;
  demo: boolean;
  itemId: string;
  title: string;
  kind: LedgerKind;
  status: LedgerStatus;
  amount: number;
  date: string;
  note: string;
}

export interface Invite {
  id: string;
  name: string;
  contact: string;
}

export interface Flags {
  photoAnalysis: boolean;
  captureLimit: boolean;
  householdPreview: boolean;
  referralCard: boolean;
  resellerPreview: boolean;
  partnerLeadOptIn: boolean;
}

export interface AppState {
  version: 1;
  onboarded: boolean;
  demoMode: boolean;
  photoConsent: boolean;
  items: Item[];
  ledger: LedgerEntry[];
  captureLog: string[];
  household: Invite[];
  referralCode: string;
  shareIncludeSavings: boolean;
  shareIncludeCount: boolean;
  dismissedAlerts: string[];
  flags: Flags;
}

export const CATEGORIES = [
  "Electronics",
  "Appliances",
  "Furniture",
  "Tools",
  "Sports & outdoors",
  "Clothing & accessories",
  "Jewelry & watches",
  "Instruments",
  "Collectibles",
  "Other",
] as const;

export const ROOMS = [
  "Living room",
  "Kitchen",
  "Bedroom",
  "Office",
  "Garage",
  "Bathroom",
  "Storage",
  "Other",
] as const;

export const CONDITIONS: { value: Condition; label: string }[] = [
  { value: "new", label: "New" },
  { value: "like-new", label: "Like new" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "parts", label: "For parts" },
];

export const RETURN_STATUSES: { value: ReturnStatus; label: string }[] = [
  { value: "none", label: "No return planned" },
  { value: "open", label: "Return window open" },
  { value: "requested", label: "Return requested" },
  { value: "refunded", label: "Refunded" },
  { value: "closed", label: "Window closed" },
];

export const FREE_CAPTURES_PER_MONTH = 5;

export function blankItem(id: string, mode: Mode, now: string): Item {
  return {
    id,
    demo: false,
    mode,
    archived: false,
    title: "",
    make: "",
    model: "",
    category: "Other",
    room: "Other",
    store: "",
    photo: "",
    condition: "good",
    serial: "",
    notes: "",
    askingPrice: null,
    paidPrice: null,
    purchaseDate: "",
    returnBy: "",
    returnStatus: "none",
    warrantyUntil: "",
    buyShipping: null,
    buyFees: null,
    listPrice: null,
    sellFeePct: null,
    sellShipping: null,
    sellOther: null,
    draftTitle: "",
    draftBody: "",
    comps: [],
    evidence: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function initialState(): AppState {
  return {
    version: 1,
    onboarded: false,
    demoMode: false,
    photoConsent: false,
    items: [],
    ledger: [],
    captureLog: [],
    household: [],
    referralCode: "",
    shareIncludeSavings: false,
    shareIncludeCount: false,
    dismissedAlerts: [],
    flags: {
      photoAnalysis: true,
      captureLimit: true,
      householdPreview: true,
      referralCard: true,
      resellerPreview: false,
      partnerLeadOptIn: false,
    },
  };
}
