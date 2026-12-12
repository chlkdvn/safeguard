import { describe, expect, test } from "vitest";
import {
  compareBankDetails, extractBankDetails, isValidIban, matchSupplierBySender,
  normalizeAccount,
} from "./lib/bankExtraction.js";

const BANK_CHANGE_EMAIL = `Dear Accounts Team,

Please note that we have changed our banking details. Kindly send future payments to:
Bank: First Bank
Account Name: ABC International Ltd
Account Number: 3099887766
SWIFT: FBNINGLA

Best regards,
ABC International Ltd`;

describe("extractBankDetails", () => {
  test("extracts account number, bank, holder and SWIFT from a bank-change email", () => {
    const result = extractBankDetails(BANK_CHANGE_EMAIL);
    expect(result.hasBankDetails).toBe(true);
    expect(result.accountNumber).toBe("3099887766");
    expect(result.bankName).toMatch(/First Bank/i);
    expect(result.accountHolder).toMatch(/ABC International/i);
    expect(result.swift).toBe("FBNINGLA");
    expect(result.hasChangeLanguage).toBe(true);
    expect(result.hasPaymentLanguage).toBe(true);
    expect(result.confidence).toBeGreaterThan(50);
    expect(result.ambiguous).toBe(false);
  });

  test("validates IBAN checksums and extracts a spaced IBAN", () => {
    expect(isValidIban("GB82 WEST 1234 5698 7654 32")).toBe(true);
    expect(isValidIban("GB00 WEST 1234 5698 7654 32")).toBe(false);
    const result = extractBankDetails("Our new account: GB82 WEST 1234 5698 7654 32 at HSBC");
    expect(result.iban).toBe("GB82WEST12345698765432");
    expect(result.signals).toContain("valid_iban");
  });

  test("two different account numbers are ambiguous with reduced confidence", () => {
    const result = extractBankDetails(
      "Account Number: 1111222233 ... and for other transfers Account Number: 9999888877",
    );
    expect(result.ambiguous).toBe(true);
    expect(result.accountCandidates.length).toBe(2);
    expect(result.signals).toContain("ambiguous_multiple_accounts");
  });

  test("bank-change language without numbers does not invent bank details", () => {
    const result = extractBankDetails(
      "We changed our bank account. Please contact us for the new details before paying.",
    );
    expect(result.hasBankDetails).toBe(false);
    expect(result.hasChangeLanguage).toBe(true);
    expect(result.confidence).toBeLessThan(30);
  });
});

describe("compareBankDetails", () => {
  const trusted = {
    bankName: "GTBank", accountNumber: "0123456789", iban: "",
    swift: "GTBINGLA", accountHolder: "ABC International Ltd",
  };

  test("same account produces no change", () => {
    const result = compareBankDetails(trusted, {
      ...trusted, accountNumber: "0123 456 789",
    });
    expect(result.changed).toBe(false);
  });

  test("different account number produces a change", () => {
    const result = compareBankDetails(trusted, { ...trusted, accountNumber: "3099887766" });
    expect(result.changed).toBe(true);
    expect(result.changes.map((c) => c.field)).toContain("accountNumber");
  });

  test("different IBAN produces a change", () => {
    const result = compareBankDetails(
      { ...trusted, iban: "GB82WEST12345698765432" },
      { ...trusted, iban: "DE89370400440532013000" },
    );
    expect(result.changes.map((c) => c.field)).toContain("iban");
  });

  test("different SWIFT produces a change", () => {
    const result = compareBankDetails(trusted, { ...trusted, swift: "NEWBANKXXX" });
    expect(result.changes.map((c) => c.field)).toContain("swift");
  });
});

describe("supplier matching", () => {
  const suppliers = [
    { name: "ABC International Ltd", emailAddresses: ["accounts@abc.com"] },
    { name: "Global Resources Ltd", emailAddresses: [] },
  ];

  test("matches by sender email, not display name", () => {
    expect(matchSupplierBySender("accounts@abc.com", suppliers)?.name).toBe("ABC International Ltd");
  });

  test("unrecognized sender does not become a trusted supplier", () => {
    expect(matchSupplierBySender("attacker@evil.example", suppliers)).toBeNull();
  });

  test("normalizes account separators", () => {
    expect(normalizeAccount("0123-456 789")).toBe("0123456789");
  });
});
