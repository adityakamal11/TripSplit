// UPI ("Unified Payments Interface", India) helpers for the "Pay via UPI" button.
// A UPI ID (VPA) looks like "name@bank". A upi://pay link opens any UPI app (GPay, PhonePe,
// Paytm, BHIM...) with the payee, amount and note already filled in; the payer still confirms
// with their own PIN, so the app never touches money. The same link encoded as a QR code can be
// scanned from a laptop screen.

const UPI_RE = /^[a-z0-9][a-z0-9._-]{1,255}@[a-z][a-z0-9]{1,63}$/i;

/** Normalise and validate a UPI ID. Returns null for empty input, throws on a malformed one. */
export function parseUpiId(input: unknown): string | null {
  if (input === null || input === undefined) return null;
  const v = String(input).trim().toLowerCase();
  if (!v) return null;
  if (!UPI_RE.test(v)) throw new Error("That doesn't look like a UPI ID. It should look like name@bank, e.g. riya@okaxis.");
  return v;
}

export function isValidUpiId(input: string) {
  try {
    return parseUpiId(input) !== null;
  } catch {
    return false;
  }
}

/** Only INR can be paid over UPI. */
export function upiSupported(currency: string) {
  return currency === "INR";
}

/** Build a upi://pay link. `amount` is in paise. */
export function upiLink({ upiId, name, amount, note }: { upiId: string; name: string; amount: number; note: string }) {
  const params = new URLSearchParams({
    pa: upiId,
    pn: name.slice(0, 50),
    am: (amount / 100).toFixed(2),
    cu: "INR",
    tn: note
      .replace(/[^\p{L}\p{N} .,'&()-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 50),
  });
  // URLSearchParams encodes spaces as "+", which several UPI apps show literally, so use %20.
  // Keep "@" in the UPI ID literal, as UPI apps and bank QR codes do.
  return `upi://pay?${params.toString().replace(/\+/g, "%20").replace(/%40/g, "@")}`;
}
