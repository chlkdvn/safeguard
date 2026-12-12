// Demonstration workspace: clearly-labelled synthetic data in its OWN
// organization, never mixed with a customer's live records.
import { action, internalMutation, internalQuery } from "./_generated/server.js";
import { internal } from "./_generated/api.js";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { encryptPayload, fingerprintValue } from "./lib/crypto.js";
import { maskAccount } from "./lib/masking.js";
import { normalizeAccount } from "./lib/bankExtraction.js";

const sealed = v.object({
  ciphertext: v.string(),
  iv: v.string(),
  authTag: v.string(),
  fingerprint: v.string(),
  masked: v.string(),
});

export const findDemoOrgForUser = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const memberships = await ctx.db
      .query("memberships")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    for (const membership of memberships) {
      const org = await ctx.db.get(membership.organizationId);
      if (org?.isDemo) return org;
    }
    return null;
  },
});

export const loadDemoWorkspace = action({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const existing = await ctx.runQuery(internal.demo.findDemoOrgForUser, { userId });
    if (existing) return { organizationId: existing._id, existing: true };

    const seal = async (account) => {
      const normalized = normalizeAccount(account);
      return {
        ...(await encryptPayload({ accountNumber: account, iban: "" })),
        fingerprint: await fingerprintValue(normalized),
        masked: maskAccount(normalized),
      };
    };
    const abc = await seal("0123456789");
    const global = await seal("2012345678");
    const proposed = await seal("3099887766");

    const organizationId = await ctx.runMutation(internal.demo.insertDemoWorkspace, {
      userId,
      abc,
      global,
      proposed: { ...proposed, ibanFingerprint: "", ibanMasked: "" },
    });
    return { organizationId, existing: false };
  },
});

export const insertDemoWorkspace = internalMutation({
  args: {
    userId: v.id("users"),
    abc: sealed,
    global: sealed,
    proposed: sealed.extend({ ibanFingerprint: v.string(), ibanMasked: v.string() }),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const MIN = 60 * 1000;
    const orgId = await ctx.db.insert("organizations", {
      name: "Demo Company (Synthetic)",
      businessEmail: "demo@safeguard.example",
      country: "Nigeria",
      businessType: "Importer / Trading (demo)",
      companySize: "11-50",
      isDemo: true,
      createdBy: args.userId,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("memberships", {
      organizationId: orgId, userId: args.userId, role: "owner", createdAt: now,
    });
    const finance = await ctx.db.insert("users", {
      name: "Demo Finance Manager", createdAt: now,
    });
    const accountant = await ctx.db.insert("users", {
      name: "Demo Accountant", createdAt: now,
    });
    await ctx.db.insert("memberships", {
      organizationId: orgId, userId: finance, role: "finance_manager", createdAt: now,
    });
    await ctx.db.insert("memberships", {
      organizationId: orgId, userId: accountant, role: "accountant", createdAt: now,
    });
    await ctx.db.insert("organizationSettings", {
      organizationId: orgId,
      approvalsRequiredDefault: 2,
      requireSecondReviewerForBankChange: true,
      ownerOnlyBankVerification: false,
      emailNotificationsEnabled: false,
      updatedAt: now,
    });

    const abcSupplier = await ctx.db.insert("suppliers", {
      organizationId: orgId,
      name: "ABC International Ltd",
      nameKey: "abc international ltd",
      emailAddresses: ["accounts@abc-international.example"],
      country: "Nigeria",
      currency: "USD",
      status: "bank_under_review",
      notes: "Demo supplier. Synthetic data only.",
      createdBy: args.userId,
      createdAt: now - 40 * MIN,
      updatedAt: now - 25 * MIN,
    });
    const globalSupplier = await ctx.db.insert("suppliers", {
      organizationId: orgId,
      name: "Global Resources Ltd",
      nameKey: "global resources ltd",
      emailAddresses: ["payments@global-resources.example"],
      country: "Nigeria",
      currency: "USD",
      status: "verified",
      notes: "Demo supplier. Synthetic data only.",
      createdBy: args.userId,
      createdAt: now - 6 * 24 * 60 * MIN,
      updatedAt: now - 6 * 24 * 60 * MIN,
    });
    await ctx.db.insert("suppliers", {
      organizationId: orgId,
      name: "Tech Solutions Ltd",
      nameKey: "tech solutions ltd",
      emailAddresses: ["billing@tech-solutions.example"],
      country: "Nigeria",
      currency: "NGN",
      status: "unverified",
      notes: "Demo supplier. Synthetic data only.",
      createdBy: args.userId,
      createdAt: now - 3 * 24 * 60 * MIN,
      updatedAt: now - 3 * 24 * 60 * MIN,
    });

    const abcAccount = await ctx.db.insert("supplierBankAccounts", {
      organizationId: orgId,
      supplierId: abcSupplier,
      bankName: "GTBank",
      accountHolder: "ABC International Ltd",
      accountNumberMasked: args.abc.masked,
      swift: "GTBINGLA",
      accountFingerprint: args.abc.fingerprint,
      ciphertext: args.abc.ciphertext,
      iv: args.abc.iv,
      authTag: args.abc.authTag,
      status: "verified",
      isPrimary: true,
      verifiedBy: args.userId,
      verifiedAt: now - 6 * 24 * 60 * MIN,
      verificationMethod: "Call to number on file",
      verificationNotes: "Demo: spoke to the supplier's finance desk.",
      createdBy: args.userId,
      createdAt: now - 6 * 24 * 60 * MIN,
      updatedAt: now - 6 * 24 * 60 * MIN,
    });
    const globalAccount = await ctx.db.insert("supplierBankAccounts", {
      organizationId: orgId,
      supplierId: globalSupplier,
      bankName: "Zenith Bank",
      accountHolder: "Global Resources Ltd",
      accountNumberMasked: args.global.masked,
      swift: "ZEIBNGLA",
      accountFingerprint: args.global.fingerprint,
      ciphertext: args.global.ciphertext,
      iv: args.global.iv,
      authTag: args.global.authTag,
      status: "verified",
      isPrimary: true,
      verifiedBy: args.userId,
      verifiedAt: now - 5 * 24 * 60 * MIN,
      verificationMethod: "Visit to supplier office",
      verificationNotes: "Demo: bank letter collected from the supplier.",
      createdBy: args.userId,
      createdAt: now - 5 * 24 * 60 * MIN,
      updatedAt: now - 5 * 24 * 60 * MIN,
    });

    const emailBody =
      "Dear Accounts Team,\n\nPlease note that we have changed our banking details. " +
      "Kindly send all future payments to the new account below.\n\n" +
      "Bank: First Bank\nAccount Name: ABC International Ltd\nAccount Number: 3099887766\n\n" +
      "Best regards,\nABC International Ltd";
    const emailId = await ctx.db.insert("emailProcessingRecords", {
      organizationId: orgId,
      source: "test_fixture",
      subject: "Updated banking details for ABC International Ltd",
      sender: "accounts@abc-international.example",
      receivedAt: now - 25 * MIN,
      bodyText: emailBody,
      supplierId: abcSupplier,
      extraction: {
        confidence: 72, hasBankDetails: true, hasPaymentLanguage: true,
        hasChangeLanguage: true, bankName: "First Bank", accountNumber: "3099887766",
        iban: "", swift: "", accountHolder: "ABC International Ltd",
        ambiguous: false, signals: ["account_number_pattern", "bank_name", "change_language"],
      },
      status: "flagged",
      createdAt: now - 25 * MIN,
    });

    const caseId = await ctx.db.insert("bankChangeCases", {
      organizationId: orgId,
      supplierId: abcSupplier,
      sourceEmailId: emailId,
      previousBankAccountId: abcAccount,
      proposed: {
        bankName: "First Bank",
        accountHolder: "ABC International Ltd",
        accountMasked: args.proposed.masked,
        ibanMasked: args.proposed.ibanMasked,
        swift: "",
        accountFingerprint: args.proposed.fingerprint,
        ibanFingerprint: args.proposed.ibanFingerprint,
      },
      proposedCiphertext: args.proposed.ciphertext,
      proposedIv: args.proposed.iv,
      proposedAuthTag: args.proposed.authTag,
      detectionReason:
        `Proposed account ${args.proposed.masked} does not match any verified account for this supplier.`,
      confidence: 72,
      status: "open",
      reviewers: [],
      createdAt: now - 25 * MIN,
      updatedAt: now - 25 * MIN,
    });

    const alertId = await ctx.db.insert("securityAlerts", {
      organizationId: orgId,
      title: "Supplier bank account changed",
      category: "supplier_bank_changed",
      severity: "critical",
      supplierId: abcSupplier,
      emailId,
      caseId,
      description:
        `Proposed account ${args.proposed.masked} (First Bank) differs from ABC International Ltd's ` +
        `verified account ${args.abc.masked} (GTBank). Synthetic demo alert.`,
      recommendedAction:
        "Do not pay the new account. Contact the supplier on the number already on file, then confirm or reject the change.",
      status: "investigating",
      createdAt: now - 25 * MIN,
      updatedAt: now - 20 * MIN,
    });
    await ctx.db.patch(emailId, { caseId, alertId });

    const pendingPayment = await ctx.db.insert("paymentRequests", {
      organizationId: orgId,
      supplierId: globalSupplier,
      invoiceNumber: "INV-2026-1201",
      amount: "85000",
      currency: "USD",
      description: "Demo pending payment",
      requestedBankMasked: args.global.masked,
      requestedBankFingerprint: args.global.fingerprint,
      bankAccountId: globalAccount,
      bankVerified: true,
      status: "pending_approval",
      holdReasons: [],
      submittedBy: accountant,
      approvalsRequired: 2,
      createdAt: now - 3 * 60 * MIN,
      updatedAt: now - 60 * MIN,
    });
    await ctx.db.insert("paymentApprovals", {
      organizationId: orgId,
      paymentRequestId: pendingPayment,
      userId: finance,
      decision: "approved",
      comment: "Invoice matches the purchase order.",
      createdAt: now - 60 * MIN,
    });

    const approvedPayment = await ctx.db.insert("paymentRequests", {
      organizationId: orgId,
      supplierId: globalSupplier,
      invoiceNumber: "INV-2026-1198",
      amount: "12500",
      currency: "USD",
      description: "Demo completed approval",
      requestedBankMasked: args.global.masked,
      requestedBankFingerprint: args.global.fingerprint,
      bankAccountId: globalAccount,
      bankVerified: true,
      status: "approved",
      holdReasons: [],
      submittedBy: accountant,
      approvalsRequired: 2,
      createdAt: now - 3 * 60 * MIN,
      updatedAt: now - 2 * 60 * MIN,
      approvedAt: now - 2 * 60 * MIN,
    });
    await ctx.db.insert("paymentApprovals", {
      organizationId: orgId, paymentRequestId: approvedPayment,
      userId: finance, decision: "approved", createdAt: now - 150 * MIN,
    });
    await ctx.db.insert("paymentApprovals", {
      organizationId: orgId, paymentRequestId: approvedPayment,
      userId: args.userId, decision: "approved", createdAt: now - 2 * 60 * MIN,
    });

    await ctx.db.insert("paymentRequests", {
      organizationId: orgId,
      supplierId: abcSupplier,
      invoiceNumber: "INV-2026-1187",
      amount: "420000",
      currency: "USD",
      description: "Demo: the $420k bank-change lure",
      requestedBankMasked: args.proposed.masked,
      requestedBankFingerprint: args.proposed.fingerprint,
      bankVerified: false,
      status: "on_hold",
      holdReasons: [
        "Requested bank account is not verified for this supplier",
        "Unresolved supplier bank-change case",
      ],
      submittedBy: accountant,
      approvalsRequired: 2,
      createdAt: now - 12 * MIN,
      updatedAt: now - 12 * MIN,
    });

    const auditEvents = [
      ["ORGANIZATION_CREATED", args.userId, undefined, "Demo organization created", now - 45 * MIN],
      ["SUPPLIER_REGISTERED", args.userId, "supplier", "ABC International Ltd", now - 40 * MIN],
      ["SUPPLIER_BANK_REGISTERED", args.userId, "supplierBankAccount", "GTBank · demo", now - 35 * MIN],
      ["EMAIL_PROCESSED", undefined, "emailProcessingRecord", "Supplier bank account changed (demo)", now - 25 * MIN],
      ["BANK_CHANGE_DETECTED", undefined, "bankChangeCase", "Verification required", now - 25 * MIN],
      ["PAYMENT_REQUEST_CREATED", accountant, "paymentRequest", "USD 420,000 · ABC International Ltd", now - 12 * MIN],
      ["PAYMENT_APPROVAL_RECORDED", finance, "paymentRequest", "USD 85,000 · 1/2 approvals", now - 60 * MIN],
      ["PAYMENT_APPROVED", args.userId, "paymentRequest", "USD 12,500 · Global Resources Ltd", now - 120 * MIN],
    ];
    for (const [eventType, actorId, targetType, detail, at] of auditEvents) {
      await ctx.db.insert("auditLogs", {
        organizationId: orgId,
        actorId: actorId ?? undefined,
        actorName: actorId
          ? (actorId === args.userId ? undefined : actorId === finance ? "Demo Finance Manager" : "Demo Accountant")
          : "SafeGuard email monitor",
        eventType,
        targetType: targetType ?? undefined,
        targetId: undefined,
        metadata: { demo: true, detail },
        outcome: "success",
        createdAt: at,
      });
    }
    await ctx.db.insert("notifications", {
      organizationId: orgId,
      type: "bank_change_detected",
      title: "Bank change detected for ABC International Ltd",
      body: `${args.proposed.masked} -- verification required before any payment.`,
      link: "/bank-verification",
      read: false,
      createdAt: now - 25 * MIN,
    });
    await ctx.db.insert("notifications", {
      organizationId: orgId,
      type: "payment_approval_requested",
      title: "Payment USD 85,000 needs approval",
      body: "Global Resources Ltd · invoice INV-2026-1201",
      link: "/payments",
      read: false,
      createdAt: now - 60 * MIN,
    });

    return orgId;
  },
});
