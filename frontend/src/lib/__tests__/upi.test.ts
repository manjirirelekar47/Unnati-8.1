import { describe, expect, it } from "vitest";
import { buildUpiPaymentUri, isValidUpiId } from "../upi";

describe("NPCI UPI payment URI helper", () => {
  it("validates UPI handles cleanly", () => {
    expect(isValidUpiId("member.a@upi")).toBe(true);
    expect(isValidUpiId("  anita.shg@okaxis  ")).toBe(true);
    expect(isValidUpiId("invalid-no-at")).toBe(false);
    expect(isValidUpiId("@upi")).toBe(false);
    expect(isValidUpiId("member@")).toBe(false);
    expect(isValidUpiId("bad space@upi")).toBe(false);
    expect(isValidUpiId("")).toBe(false);
  });

  it("builds a standard NPCI UPI deep-link with trimmed VPA, 2-decimal INR amount, and default note", () => {
    const uri = buildUpiPaymentUri({
      upiId: "  member.a@upi ",
      payeeName: "Member A (Demo)",
      amount: "2450",
      orderId: "ORD-2026-101",
    });

    expect(uri).toBe(
      "upi://pay?pa=member.a%40upi&pn=Member%20A%20(Demo)&am=2450.00&cu=INR&tn=UNNATI%20Payout%20ORD-2026-101"
    );
  });

  it("supports custom notes and rejects invalid UPI IDs or non-positive amounts", () => {
    const custom = buildUpiPaymentUri({
      upiId: "checker.demo@okicici",
      payeeName: "Quality Checker",
      amount: 200.5,
      orderId: "ORD-2026-101",
      note: "QC Inspection Fee",
    });
    expect(custom).toBe(
      "upi://pay?pa=checker.demo%40okicici&pn=Quality%20Checker&am=200.50&cu=INR&tn=QC%20Inspection%20Fee"
    );

    expect(
      buildUpiPaymentUri({
        upiId: "no-at-symbol",
        payeeName: "Member A",
        amount: 500,
        orderId: "ORD-1",
      })
    ).toBeNull();

    expect(
      buildUpiPaymentUri({
        upiId: "member@upi",
        payeeName: "Member A",
        amount: 0,
        orderId: "ORD-1",
      })
    ).toBeNull();
  });
});
