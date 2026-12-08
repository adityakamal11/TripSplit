// Shared domain types used by both the server and the client.
// All money is stored as integer minor units (e.g. paise / cents) to avoid floating point errors.

export const CATEGORIES = ["stay", "food", "transport", "activities", "shopping", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const TRAVEL_MODES = ["car", "bus", "train", "flight", "bike", "walk", "ferry", "other"] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];

export type Role = "admin" | "member";
export type SplitType = "equal" | "exact";
export type ExpenseKind = "expense" | "settlement";

export interface Trip {
  id: string;
  code: string;
  name: string;
  origin: string;
  destination: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  currency: string;
  timezone: string;
  status: "active" | "closed";
  isDemo: boolean;
  closedAt: string | null;
  version: number;
  createdAt: string;
  budget: number | null; // minor units, optional
}

export interface Member {
  id: string;
  name: string;
  role: Role;
  color: string;
  joinedAt: string; // ISO timestamp, recorded by the server when the person joins
  leftAt: string | null; // ISO timestamp; not charged for expenses dated after this day
  upiId: string | null; // optional UPI ID (name@bank) so others can "Pay via UPI"
  createdAt: string;
}

export interface Stop {
  id: string;
  name: string;
  position: number;
  arriveAt: string | null; // local "YYYY-MM-DDTHH:mm"
  departAt: string | null;
  notes: string;
  modeToNext: TravelMode | null; // mode of travel from this stop to the next one
  lat: number | null;
  lng: number | null;
  version: number;
  updatedAt: string;
}

export interface Participant {
  memberId: string;
  amount: number | null; // minor units; only used for "exact" splits
}

/** Set when an expense was entered in another currency (see lib/fx.ts). */
export interface ExpenseFx {
  currency: string; // e.g. "USD"
  amount: number; // original amount, minor units of `currency`
  rate: string; // trip currency per 1 unit of `currency`, decimal string (max 8 decimals)
  source: string; // where the rate came from, or "manual"
  rateDate: string | null; // day the fetched rate is for
  shares: Record<string, number> | null; // original exact amounts per member (exact splits only)
}

export interface Expense {
  id: string;
  title: string;
  amount: number; // minor units of the TRIP currency, > 0 (converted if entered in another currency)
  fx: ExpenseFx | null;
  category: Category;
  spentOn: string; // YYYY-MM-DD (trip-local day)
  paidBy: string; // member id
  splitType: SplitType;
  participants: Participant[];
  kind: ExpenseKind; // "settlement" = a repayment between two members
  isPlanned: boolean; // fixed cost known in advance (hotel booking, tickets...)
  notes: string;
  createdBy: string | null;
  createdAt: string;
  version: number;
}

export interface Activity {
  id: number;
  memberId: string | null;
  message: string;
  createdAt: string;
}

export interface TripState {
  trip: Trip;
  members: Member[];
  stops: Stop[];
  expenses: Expense[];
  activity: Activity[];
  me: string | null; // member id of the caller, if their token is valid
  demoTokens?: Record<string, string>; // only for demo trips: lets evaluators "view as" anyone
}
