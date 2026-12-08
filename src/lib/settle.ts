// Debt simplification: turn net balances into the minimum number of payments.
//
// Finding the true minimum is NP-hard in general, but trip groups are small. The minimum number
// of transfers equals (number of non-zero balances) - (maximum number of disjoint groups whose
// balances sum to zero), because a zero-sum group of size k can always be settled with k-1 payments.
// For up to EXACT_LIMIT people with non-zero balances we find that partition exactly with a
// bitmask DP; above that we fall back to the classic greedy "largest debtor pays largest creditor".
// Circular debts (A->B->C->A) disappear automatically since only net balances are used.

export interface Transfer {
  from: string;
  to: string;
  amount: number; // minor units
}

const EXACT_LIMIT = 18;

interface Entry {
  id: string;
  net: number;
}

function cmpEntry(a: Entry, b: Entry) {
  return Math.abs(b.net) - Math.abs(a.net) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Greedy settlement of a group whose balances sum to zero. Produces at most n-1 transfers. */
function greedy(entries: Entry[]): Transfer[] {
  const creditors = entries
    .filter((e) => e.net > 0)
    .map((e) => ({ ...e }))
    .sort(cmpEntry);
  const debtors = entries
    .filter((e) => e.net < 0)
    .map((e) => ({ ...e }))
    .sort(cmpEntry);
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amount = Math.min(-d.net, c.net);
    if (amount > 0) out.push({ from: d.id, to: c.id, amount });
    d.net += amount;
    c.net -= amount;
    if (d.net === 0) i++;
    if (c.net === 0) j++;
  }
  return out;
}

/** Split entries into the maximum number of zero-sum groups (exact, bitmask DP). */
function zeroSumGroups(entries: Entry[]): Entry[][] {
  const n = entries.length;
  const size = 1 << n;
  const sum = new Float64Array(size);
  const dp = new Int16Array(size);
  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    const idx = 31 - Math.clz32(low);
    sum[mask] = sum[mask ^ low] + entries[idx].net;
  }
  for (let mask = 1; mask < size; mask++) {
    let best = 0;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        const v = dp[mask ^ (1 << i)];
        if (v > best) best = v;
      }
    }
    dp[mask] = best + (sum[mask] === 0 ? 1 : 0);
  }
  // Reconstruct: walk from the full set, removing one element at a time along an optimal path.
  // Elements removed between two consecutive zero-sum masks form one zero-sum group.
  const groups: Entry[][] = [];
  let mask = size - 1;
  let current: Entry[] = [];
  while (mask) {
    const gain = sum[mask] === 0 ? 1 : 0;
    let chosen = -1;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i) && dp[mask ^ (1 << i)] + gain === dp[mask]) {
        chosen = i;
        break;
      }
    }
    current.push(entries[chosen]);
    mask ^= 1 << chosen;
    if (sum[mask] === 0) {
      groups.push(current);
      current = [];
    }
  }
  if (current.length) groups.push(current);
  return groups;
}

/**
 * Compute a minimal list of transfers that settles all balances.
 * `balances` maps member id -> net (positive = is owed, negative = owes). Must sum to zero.
 */
export function settle(balances: { memberId: string; net: number }[]): Transfer[] {
  const entries: Entry[] = balances
    .filter((b) => b.net !== 0)
    .map((b) => ({ id: b.memberId, net: b.net }))
    .sort(cmpEntry);
  if (entries.length === 0) return [];
  const total = entries.reduce((s, e) => s + e.net, 0);
  if (total !== 0) throw new Error(`Balances do not sum to zero (off by ${total}).`);
  const groups = entries.length <= EXACT_LIMIT ? zeroSumGroups(entries) : [entries];
  const transfers = groups.flatMap((g) => greedy(g));
  return transfers.sort((a, b) => b.amount - a.amount || (a.from < b.from ? -1 : 1));
}
