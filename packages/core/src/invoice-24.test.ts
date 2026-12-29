import { describe, expect, it } from "vitest";
import { computeInvoiceTotals, invoiceLineInputSchema, TAX_RATES } from "./invoice.ts";
import { kennzahlenAusJournal } from "./journal-kennzahlen.ts";
import { invoicePosting, revenueTaxCode, vatRate } from "./posting.ts";
import { TAX_TREATMENTS } from "./treatment.ts";

const position = (taxRate: 780 | 550, unitPrice = 100_000) => ({ quantity: 1000, unitPrice, taxRate });

describe("§ 24 UStG bei Ausgangsrechnungen", () => {
  it("erlaubt 7,8 % und 5,5 % an einer Position und lehnt andere eigene Sätze ab", () => {
    expect(TAX_RATES).toEqual([1900, 700, 0, 780, 550]);
    for (const taxRate of [780, 550]) {
      const input = { description: "Holz", quantity: 1000, unit: "Stk.", unitPrice: 100_000, taxRate };
      expect(invoiceLineInputSchema.safeParse(input).success).toBe(true);
    }
    const zuWenig = { description: "Holz", quantity: 1000, unit: "Stk.", unitPrice: 100_000, taxRate: 1600 };
    expect(invoiceLineInputSchema.safeParse(zuWenig).success).toBe(false);
  });

  it("postet 7,8 % auf die 19-%-Konten und 5,5 % auf die 7-%-Konten, je mit eigenem Steuerschlüssel", () => {
    const totals = computeInvoiceTotals([position(780), position(550)]);
    const lines = invoicePosting(totals, "SKR03", "soll", "regulaer");
    expect(lines).toEqual([
      { account: "1400", debit: 213_300, credit: 0, taxCode: null },
      { account: "8400", debit: 0, credit: 100_000, taxCode: "USt78" },
      { account: "1776", debit: 0, credit: 7_800, taxCode: "USt78" },
      { account: "8300", debit: 0, credit: 100_000, taxCode: "USt55" },
      { account: "1771", debit: 0, credit: 5_500, taxCode: "USt55" },
    ]);
    expect(lines.reduce((sum, line) => sum + line.debit, 0)).toBe(lines.reduce((sum, line) => sum + line.credit, 0));
  });

  it("ordnet 7,8 % der 19-%- und 5,5 % der 7-%-Konto zu", () => {
    expect(revenueTaxCode(780, "regulaer")).toBe("USt78");
    expect(revenueTaxCode(550, "regulaer")).toBe("USt55");
    expect(vatRate(780)).toBe(1900);
    expect(vatRate(550)).toBe(700);
  });

  it("meldet die Sätze in Kz 81 bzw. 86 mit der richtigen Steuer", () => {
    const totals = computeInvoiceTotals([position(780), position(550)]);
    const lines = invoicePosting(totals, "SKR03", "soll", "regulaer");
    expect(kennzahlenAusJournal("SKR03", "soll", [lines])).toMatchObject({
      kz81: 100_000,
      tax81: 7_800,
      kz86: 100_000,
      tax86: 5_500,
    });
  });

  it("lässt die reguläre Behandlung beide Sätze zu", () => {
    expect(TAX_TREATMENTS.regulaer.rates).toEqual(expect.arrayContaining([780, 550]));
  });
});
