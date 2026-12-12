import { action, internalMutation, query } from "./_generated/server.js";
import { internal } from "./_generated/api.js";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { notify, requireMembership, writeAudit } from "./lib/authz.js";
import { MANAGEMENT_ROLES } from "./lib/constants.js";
import { maskAccount, maskIban } from "./lib/masking.js";
import { encryptPayload, fingerprintValue } from "./lib/crypto.js";
import { normalizeAccount } from "./lib/bankExtraction.js";

/** Masked banking info for one supplier (full numbers never leave the server). */
export const listForSupplier = query({
  args: { organizationId: v.id("organizations"), supplierId: v.id("suppliers") },
  handler: async (ctx, args) => {
    await requireMembership(ctx, args.organizationId);
    const accounts = await ctx.db
      .query("supplierBankAccounts")
      .withIndex("by_supplier", (q) => q.eq("supplierId", args.supplierId))
      .collect();
    return accounts
      .filter((a) => a.organizationId === args.organizationId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((a) => ({
        _id: a._id,
        bankName: a.bankName,
        accountHolder: a.accountHolder,
        accountNumberMasked: a.accountNumberMasked,
        ibanMasked: a.ibanMasked,
        swift: a.swift,
        status: a.status,
        isPrimary: a.isPrimary,
        verifiedAt: a.verifiedAt,
        verificationMethod: a.verificationMethod,
        createdAt: a.createdAt,
      }));
  },
});

/**
 * Register the supplier's independently verified bank details. This is an
 * action so the account number is encrypted with WebCrypto before it ever
 * reaches the database.
 */
export const registerTrustedBank = action({
  args: {
    organizationId: v.id("organizations"),
    supplierId: v.id("suppliers"),
    bankName: v.string(),
    accountNumber: v.string(),
    iban: v.optional(v.string()),
    swift: v.optional(v.string()),
    accountHolder: v.string(),
    verificationMethod: v.string(),
    verificationNotes: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const membership = await ctx.runQuery(internal.memberships.membershipForUser, {
      organizationId: args.organizationId,
      userId,
    });
    if (!membership || !MANAGEMENT_ROLES.includes(membership.role)) {
      throw new Error("Insufficient permissions for this action");
    }
    const supplier = await ctx.runQuery(internal.suppliers.getInternal, {
      organizationId: args.organizationId,
      supplierId: args.supplierId,
    });
    if (!supplier) throw new Error("Supplier not found in this organization");
    if (!args.bankName.trim() || !args.accountHolder.trim()) {
      throw new Error("Bank name and account holder are required");
    }
    if (!args.verificationMethod.trim() || !args.verificationNotes.trim()) {
      throw new Error("Independent verification method and notes are required");
    }
    const normalized = normalizeAccount(args.accountNumber);
    if (normalized.length < 8) throw new Error("Account number looks too short");

    const accountFingerprint = await fingerprintValue(normalized);
    const ibanFingerprint = args.iban
      ? await fingerprintValue(normalizeAccount(args.iban))
      : undefined;
    const sealed = await encryptPayload({
      accountNumber: args.accountNumber.trim(),
      iban: args.iban?.trim() ?? "",
    });

    return await ctx.runMutation(internal.supplierBankAccounts.insertTrustedAccount, {
      organizationId: args.organizationId,
      supplierId: args.supplierId,
      bankName: args.bankName.trim(),
      accountHolder: args.accountHolder.trim(),
      accountNumberMasked: maskAccount(normalized),
      ibanMasked: args.iban ? maskIban(args.iban) : undefined,
      swift: args.swift?.trim().toUpperCase() || undefined,
      accountFingerprint,
      ibanFingerprint,
      ...sealed,
      verificationMethod: args.verificationMethod.trim(),
      verificationNotes: args.verificationNotes.trim(),
      actorId: userId,
    });
  },
});

export const insertTrustedAccount = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    supplierId: v.id("suppliers"),
    bankName: v.string(),
    accountHolder: v.string(),
    accountNumberMasked: v.string(),
    ibanMasked: v.optional(v.string()),
    swift: v.optional(v.string()),
    accountFingerprint: v.string(),
    ibanFingerprint: v.optional(v.string()),
    ciphertext: v.string(),
    iv: v.string(),
    authTag: v.string(),
    verificationMethod: v.string(),
    verificationNotes: v.string(),
    actorId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const supplier = await ctx.db.get(args.supplierId);
    if (!supplier || supplier.organizationId !== args.organizationId) {
      throw new Error("Supplier not found in this organization");
    }
    const existing = await ctx.db
      .query("supplierBankAccounts")
      .withIndex("by_supplier", (q) => q.eq("supplierId", args.supplierId))
      .collect();
    if (existing.some((a) => a.accountFingerprint === args.accountFingerprint && a.status !== "rejected")) {
      throw new Error("These bank details are already registered for this supplier");
    }
    const now = Date.now();
    for (const account of existing) {
      if (account.isPrimary) {
        await ctx.db.patch(account._id, { isPrimary: false, updatedAt: now });
      }
    }
    const id = await ctx.db.insert("supplierBankAccounts", {
      organizationId: args.organizationId,
      supplierId: args.supplierId,
      bankName: args.bankName,
      accountHolder: args.accountHolder,
      accountNumberMasked: args.accountNumberMasked,
      ibanMasked: args.ibanMasked,
      swift: args.swift,
      accountFingerprint: args.accountFingerprint,
      ibanFingerprint: args.ibanFingerprint,
      ciphertext: args.ciphertext,
      iv: args.iv,
      authTag: args.authTag,
      status: "verified",
      isPrimary: true,
      verifiedBy: args.actorId,
      verifiedAt: now,
      verificationMethod: args.verificationMethod,
      verificationNotes: args.verificationNotes,
      createdBy: args.actorId,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(args.supplierId, {
      status: "verified",
      updatedAt: now,
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: args.actorId,
      eventType: "SUPPLIER_BANK_REGISTERED",
      targetType: "supplierBankAccount",
      targetId: id,
      metadata: {
        supplierId: args.supplierId,
        bankName: args.bankName,
        accountMasked: args.accountNumberMasked,
      },
    });
    await notify(ctx, {
      organizationId: args.organizationId,
      type: "supplier_verified",
      title: `Verified bank details registered for ${supplier.name}`,
      body: `${args.bankName} · ${args.accountNumberMasked}`,
      link: `/suppliers/${args.supplierId}`,
    });
    return id;
  },
});
