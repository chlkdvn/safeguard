import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "vitest";
import schema from "./schema.js";
import { modules } from "./test.setup.js";
import { getMembership } from "./lib/authz.js";
import { refreshPaymentStatus } from "./lib/payments.js";
import { decryptPayload, encryptPayload, fingerprintValue } from "./lib/crypto.js";
import { maskAccount } from "./lib/masking.js";

async function seedOrg(t, name) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", { name: `${name} owner`, createdAt: now });
    const orgId = await ctx.db.insert("organizations", {
      name, businessEmail: `${name.toLowerCase()}@example.com`, country: "Nigeria",
      businessType: "Trading", isDemo: false, createdBy: userId,
      createdAt: now, updatedAt: now,
    });
    await ctx.db.insert("memberships", {
      organizationId: orgId, userId, role: "owner", createdAt: now,
    });
    return { userId, orgId };
  });
}

async function seedSupplierWithAccount(t, orgId, userId) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const supplierId = await ctx.db.insert("suppliers", {
      organizationId: orgId, name: "ABC International Ltd", nameKey: "abc international ltd",
      emailAddresses: ["accounts@abc.example"], country: "Nigeria", currency: "USD",
      status: "verified", createdBy: userId, createdAt: now, updatedAt: now,
    });
    const accountId = await ctx.db.insert("supplierBankAccounts", {
      organizationId: orgId, supplierId, bankName: "GTBank",
      accountHolder: "ABC International Ltd", accountNumberMasked: maskAccount("0123456789"),
      accountFingerprint: "fp-verified", ciphertext: "c", iv: "i", authTag: "t",
      status: "verified", isPrimary: true, createdBy: userId,
      createdAt: now, updatedAt: now,
    });
    return { supplierId, accountId };
  });
}

async function seedPayment(t, { orgId, supplierId, submittedBy, fingerprint = "fp-verified", approvalsRequired = 2 }) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("paymentRequests", {
      organizationId: orgId, supplierId, invoiceNumber: "INV-1", amount: "420000",
      currency: "USD", requestedBankMasked: "•••• 7766",
      requestedBankFingerprint: fingerprint, bankVerified: false,
      status: "pending_approval", holdReasons: [], submittedBy,
      approvalsRequired, createdAt: now, updatedAt: now,
    });
  });
}

describe("organization isolation", () => {
  test("a member of one organization has no membership in another", async () => {
    const t = convexTest(schema, modules);
    const a = await seedOrg(t, "Alpha");
    const b = await seedOrg(t, "Beta");
    await t.run(async (ctx) => {
      expect(await getMembership(ctx, a.userId, a.orgId)).not.toBeNull();
      expect(await getMembership(ctx, a.userId, b.orgId)).toBeNull();
      expect(await getMembership(ctx, b.userId, a.orgId)).toBeNull();
    });
  });
});

describe("payment holds and approvals", () => {
  test("unverified bank account keeps the payment on hold", async () => {
    const t = convexTest(schema, modules);
    const { userId, orgId } = await seedOrg(t, "Alpha");
    const { supplierId } = await seedSupplierWithAccount(t, orgId, userId);
    const paymentId = await seedPayment(t, {
      orgId, supplierId, submittedBy: userId, fingerprint: "fp-unknown",
    });
    const payment = await t.run(async (ctx) => refreshPaymentStatus(ctx, paymentId));
    expect(payment.status).toBe("on_hold");
    expect(payment.holdReasons.join(" ")).toMatch(/not verified/i);
  });

  test("open bank-change case keeps the payment on hold even with verified account", async () => {
    const t = convexTest(schema, modules);
    const { userId, orgId } = await seedOrg(t, "Alpha");
    const { supplierId } = await seedSupplierWithAccount(t, orgId, userId);
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("bankChangeCases", {
        organizationId: orgId, supplierId,
        proposed: {
          bankName: "First Bank", accountHolder: "ABC", accountMasked: "•••• 7766",
          ibanMasked: "", swift: "", accountFingerprint: "fp-new", ibanFingerprint: "",
        },
        proposedCiphertext: "c", proposedIv: "i", proposedAuthTag: "t",
        detectionReason: "changed", confidence: 80, status: "open", reviewers: [],
        createdAt: now, updatedAt: now,
      });
    });
    const paymentId = await seedPayment(t, { orgId, supplierId, submittedBy: userId });
    const payment = await t.run(async (ctx) => refreshPaymentStatus(ctx, paymentId));
    expect(payment.status).toBe("on_hold");
    expect(payment.holdReasons.join(" ")).toMatch(/bank-change case/i);
  });

  test("one approval is not enough, two distinct approvals clear it", async () => {
    const t = convexTest(schema, modules);
    const { userId, orgId } = await seedOrg(t, "Alpha");
    const { supplierId } = await seedSupplierWithAccount(t, orgId, userId);
    const paymentId = await seedPayment(t, { orgId, supplierId, submittedBy: userId });
    const approverA = await t.run((ctx) => ctx.db.insert("users", { name: "Approver A" }));
    const approverB = await t.run((ctx) => ctx.db.insert("users", { name: "Approver B" }));

    let payment = await t.run(async (ctx) => {
      await ctx.db.insert("paymentApprovals", {
        organizationId: orgId, paymentRequestId: paymentId, userId: approverA,
        decision: "approved", createdAt: Date.now(),
      });
      return await refreshPaymentStatus(ctx, paymentId);
    });
    expect(payment.status).toBe("pending_approval");

    payment = await t.run(async (ctx) => {
      await ctx.db.insert("paymentApprovals", {
        organizationId: orgId, paymentRequestId: paymentId, userId: approverB,
        decision: "approved", createdAt: Date.now(),
      });
      return await refreshPaymentStatus(ctx, paymentId);
    });
    expect(payment.status).toBe("approved");
    expect(payment.approvedAt).toBeTruthy();
  });

  test("suspended supplier keeps payments on hold", async () => {
    const t = convexTest(schema, modules);
    const { userId, orgId } = await seedOrg(t, "Alpha");
    const { supplierId } = await seedSupplierWithAccount(t, orgId, userId);
    await t.run(async (ctx) => {
      await ctx.db.patch(supplierId, { status: "suspended" });
    });
    const paymentId = await seedPayment(t, { orgId, supplierId, submittedBy: userId });
    const payment = await t.run(async (ctx) => refreshPaymentStatus(ctx, paymentId));
    expect(payment.status).toBe("on_hold");
    expect(payment.holdReasons.join(" ")).toMatch(/suspended/i);
  });
});

describe("Microsoft webhook validation", () => {
  test("echoes the validation token", async () => {
    const t = convexTest(schema, modules);
    const response = await t.fetch("/microsoft/graph/webhook?validationToken=abc123", { method: "POST" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("abc123");
  });

  test("rejects notifications with an invalid client state", async () => {
    const t = convexTest(schema, modules);
    const response = await t.fetch("/microsoft/graph/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: [{ clientState: "forged", changeType: "created" }] }),
    });
    expect(response.status).toBe(403);
  });

  test("OAuth callback rejects an unknown state", async () => {
    const t = convexTest(schema, modules);
    const response = await t.fetch("/microsoft/oauth/callback?code=x&state=unknown", { method: "GET" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toMatch(/microsoft=error/);
  });
});

describe("sensitive data protection", () => {
  test("AES-256-GCM roundtrip and keyed fingerprints", async () => {
    vi.stubEnv("BANK_ENCRYPTION_KEY", "a".repeat(64));
    vi.stubEnv("BANK_FINGERPRINT_KEY", "b".repeat(64));
    try {
      const payload = { accountNumber: "0123456789", iban: "" };
      const sealed = await encryptPayload(payload);
      expect(sealed.ciphertext).not.toContain("0123456789");
      expect(await decryptPayload(sealed)).toEqual(payload);

      const fp1 = await fingerprintValue("0123456789");
      const fp2 = await fingerprintValue("0123456789");
      const fp3 = await fingerprintValue("9876543210");
      expect(fp1).toBe(fp2);
      expect(fp1).not.toBe(fp3);
      expect(fp1).toHaveLength(64);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("account numbers are masked for display", () => {
    expect(maskAccount("0123456789")).toBe("•••• •••• 6789");
    expect(maskAccount("0123456789")).not.toContain("012345");
  });
});
