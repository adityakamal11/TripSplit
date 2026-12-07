import { describe, expect, it } from "vitest";
import { isValidUpiId, parseUpiId, upiLink, upiSupported } from "@/lib/upi";

describe("UPI helpers", () => {
  it("normalises and validates UPI IDs", () => {
    expect(parseUpiId(" Riya.S@OkAxis ")).toBe("riya.s@okaxis");
    expect(parseUpiId("")).toBeNull();
    expect(parseUpiId(null)).toBeNull();
    for (const bad of ["riya", "@okaxis", "riya@", "ri ya@okaxis", "riya@ok axis", "riya@@okaxis", "r@1bank"]) {
      expect(isValidUpiId(bad), bad).toBe(false);
    }
    expect(isValidUpiId("9876543210@ybl")).toBe(true);
  });

  it("builds a upi://pay link with amount in rupees and a clean note", () => {
    const link = upiLink({ upiId: "riya@okaxis", name: "Riya Sharma", amount: 123456, note: "TripSplit Goa #2 🏖️" });
    expect(link.startsWith("upi://pay?")).toBe(true);
    const p = new URLSearchParams(link.slice("upi://pay?".length));
    expect(p.get("pa")).toBe("riya@okaxis");
    expect(p.get("pn")).toBe("Riya Sharma");
    expect(p.get("am")).toBe("1234.56");
    expect(p.get("cu")).toBe("INR");
    expect(p.get("tn")).toBe("TripSplit Goa 2");
    expect(link).not.toContain("+");
    expect(link).toContain("pa=riya@okaxis");
  });

  it("only offers UPI for INR trips", () => {
    expect(upiSupported("INR")).toBe(true);
    expect(upiSupported("USD")).toBe(false);
  });
});
