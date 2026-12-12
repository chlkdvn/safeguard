import { mutation, query } from "./_generated/server.js";
import { v } from "convex/values";
import { notify, requireMembership, writeAudit } from "./lib/authz.js";
import { BANK_REVIEWER_ROLES } from "./lib/constants.js";
import { refreshSupplierPayments } from "./lib/payments.js";

async function getCase(ctx, organizationId, caseId) {
  const bankCase = await ctx.db.get(caseId);
  if (!bankCase || bankCase.organizationId !== organizationId) {
    throw new Error("Bank change case not found in this organization");
  }
  return bankCase;
}

async function reviewerNames(ctx, ids) {
  return await Promise.all(ids.map(async (id) => {
    const user = await ctx.db.get(id);
    return user?.name ?? "Unknown reviewer";
  }));
}

export const list = query({
  args: { organizationId: v.id("organizations"), status: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireMembership(ctx, args.organizationId);
    const cases = await ctx.db
      .query("bankChangeCases")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    const filtered = args.status ? cases.filter((c) => c.status === args.status) : cases;
    return await Promise.all(
      filtered.sort((a, b) => b.createdAt - a.createdAt).map(async (c) => {
        const supplier = await ctx.db.get(c.supplierId);
        const assigned = c.assignedTo ? await ctx.db.get(c.assignedTo) : null;
        return {
          _id: c._id,
          supplierId: c.supplierId,
          status: c.status,
          detectionReason: c.detectionReason,
          confidence: c.confidence,
          proposed: {
            bankName: c.proposed.bankName,
            accountMasked: c.proposed.accountMasked,
            ibanMasked: c.proposed.ibanMasked,
            swift: c.proposed.swift,
            accountHolder: c.proposed.accountHolder,
          },
          reviewers: c.reviewers,
          createdAt: c.createdAt,
          supplierName: supplier?.name ?? "Unknown supplier",
          supplierStatus: supplier?.status,
          assignedToName: assigned?.name ?? null,
          reviewerNames: await reviewerNames(ctx, c.reviewers),
        };
      }),
    );
  },
});

export const get = query({
  args: { organizationId: v.id("organizations"), caseId: v.id("bankChangeCases") },
  handler: async (ctx, args) => {
    const { role, userId } = await requireMembership(ctx, args.organizationId);
    const bankCase = await getCase(ctx, args.organizationId, args.caseId);
    const supplier = await ctx.db.get(bankCase.supplierId);
    const previousAccount = bankCase.previousBankAccountId
      ? await ctx.db.get(bankCase.previousBankAccountId)
      : null;
    const sourceEmail = bankCase.sourceEmailId
      ? await ctx.db.get(bankCase.sourceEmailId)
      : null;
    const alerts = await ctx.db
      .query("securityAlerts")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    const settings = await ctx.db
      .query("organizationSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .unique();
    return {
      _id: bankCase._id,
      supplierId: bankCase.supplierId,
      status: bankCase.status,
      detectionReason: bankCase.detectionReason,
      confidence: bankCase.confidence,
      reviewers: bankCase.reviewers,
      assignedTo: bankCase.assignedTo,
      resolutionNotes: bankCase.resolutionNotes,
      resolvedAt: bankCase.resolvedAt,
      createdAt: bankCase.createdAt,
      updatedAt: bankCase.updatedAt,
      proposed: {
        bankName: bankCase.proposed.bankName,
        accountHolder: bankCase.proposed.accountHolder,
        accountMasked: bankCase.proposed.accountMasked,
        ibanMasked: bankCase.proposed.ibanMasked,
        swift: bankCase.proposed.swift,
      },
      role,
      currentUserId: userId,
      supplierName: supplier?.name ?? "Unknown supplier",
      supplierStatus: supplier?.status,
      previousAccount: previousAccount ? {
        bankName: previousAccount.bankName,
        accountHolder: previousAccount.accountHolder,
        accountNumberMasked: previousAccount.accountNumberMasked,
        ibanMasked: previousAccount.ibanMasked,
        swift: previousAccount.swift,
        verifiedAt: previousAccount.verifiedAt,
      } : null,
      sourceEmail: sourceEmail ? {
        subject: sourceEmail.subject,
        sender: sourceEmail.sender,
        receivedAt: sourceEmail.receivedAt,
        source: sourceEmail.source,
        bodyText: sourceEmail.bodyText,
        aiAnalysis: sourceEmail.aiAnalysis,
      } : null,
      alerts: alerts.filter((a) => a.caseId === args.caseId),
      reviewerNames: await reviewerNames(ctx, bankCase.reviewers),
      settings,
    };
  },
});

export const assign = mutation({
  args: {
    organizationId: v.id("organizations"),
    caseId: v.id("bankChangeCases"),
    assigneeId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, BANK_REVIEWER_ROLES);
    const bankCase = await getCase(ctx, args.organizationId, args.caseId);
    if (bankCase.status === "confirmed" || bankCase.status === "rejected") {
      throw new Error(`Case is already ${bankCase.status}`);
    }
    await ctx.db.patch(args.caseId, {
      assignedTo: args.assigneeId ?? userId,
      status: "under_investigation",
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "BANK_CHANGE_CASE_ASSIGNED",
      targetType: "bankChangeCase",
      targetId: args.caseId,
      metadata: { assigneeId: args.assigneeId ?? userId },
    });
    return await ctx.db.get(args.caseId);
  },
});

export const requestVerification = mutation({
  args: {
    organizationId: v.id("organizations"),
    caseId: v.id("bankChangeCases"),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, BANK_REVIEWER_ROLES);
    const bankCase = await getCase(ctx, args.organizationId, args.caseId);
    if (!args.note.trim()) throw new Error("Describe what needs independent verification");
    await ctx.db.patch(args.caseId, {
      status: "under_investigation",
      updatedAt: Date.now(),
    });
    await notify(ctx, {
      organizationId: args.organizationId,
      type: "supplier_verification_requested",
      title: "Independent supplier verification requested",
      body: args.note.trim(),
      link: "/bank-verification",
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "BANK_VERIFICATION_REQUESTED",
      targetType: "bankChangeCase",
      targetId: args.caseId,
      metadata: { note: args.note.trim(), supplierId: bankCase.supplierId },
    });
    return await ctx.db.get(args.caseId);
  },
});

/**
 * A reviewer records independent verification. When the org requires two
 * reviewers, the first call only records the review; the second distinct
 * reviewer finishes the case and promotes the new bank details.
 */
export const confirm = mutation({
  args: {
    organizationId: v.id("organizations"),
    caseId: v.id("bankChangeCases"),
    verificationMethod: v.string(),
    verificationNotes: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, role } = await requireMembership(
      ctx, args.organizationId, BANK_REVIEWER_ROLES,
    );
    const bankCase = await getCase(ctx, args.organizationId, args.caseId);
    if (bankCase.status === "confirmed" || bankCase.status === "rejected") {
      throw new Error(`Case is already ${bankCase.status}`);
    }
    if (!args.verificationMethod.trim() || !args.verificationNotes.trim()) {
      throw new Error("Verification method and notes are required");
    }
    const settings = await ctx.db
      .query("organizationSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .unique();
    if (settings?.ownerOnlyBankVerification && role !== "owner") {
      throw new Error("Only the owner can confirm bank changes for this organization");
    }
    if (bankCase.reviewers.includes(userId)) {
      throw new Error("You already recorded a review; a second, different reviewer is required");
    }
    const reviewers = [...bankCase.reviewers, userId];
    const needsSecond = settings?.requireSecondReviewerForBankChange ?? true;
    if (needsSecond && reviewers.length < 2) {
      await ctx.db.patch(args.caseId, {
        reviewers,
        status: "under_investigation",
        updatedAt: Date.now(),
      });
      await writeAudit(ctx, {
        organizationId: args.organizationId,
        actorId: userId,
        eventType: "BANK_CHANGE_REVIEW_RECORDED",
        targetType: "bankChangeCase",
        targetId: args.caseId,
        metadata: {
          verificationMethod: args.verificationMethod.trim(),
          secondReviewerRequired: true,
        },
      });
      return { ...(await ctx.db.get(args.caseId)), pendingSecondReviewer: true };
    }

    const supplier = await ctx.db.get(bankCase.supplierId);
    const now = Date.now();
    // Supersede the previous primary account.
    if (bankCase.previousBankAccountId) {
      await ctx.db.patch(bankCase.previousBankAccountId, {
        isPrimary: false,
        status: "superseded",
        updatedAt: now,
      });
    }
    const newAccountId = await ctx.db.insert("supplierBankAccounts", {
      organizationId: args.organizationId,
      supplierId: bankCase.supplierId,
      bankName: bankCase.proposed.bankName || "Unknown bank",
      accountHolder: bankCase.proposed.accountHolder || supplier?.name || "Unknown holder",
      accountNumberMasked: bankCase.proposed.accountMasked,
      ibanMasked: bankCase.proposed.ibanMasked || undefined,
      swift: bankCase.proposed.swift || undefined,
      accountFingerprint: bankCase.proposed.accountFingerprint,
      ibanFingerprint: bankCase.proposed.ibanFingerprint || undefined,
      ciphertext: bankCase.proposedCiphertext,
      iv: bankCase.proposedIv,
      authTag: bankCase.proposedAuthTag,
      status: "verified",
      isPrimary: true,
      verifiedBy: userId,
      verifiedAt: now,
      verificationMethod: args.verificationMethod.trim(),
      verificationNotes: args.verificationNotes.trim(),
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    });
    if (supplier) {
      await ctx.db.patch(bankCase.supplierId, { status: "verified", updatedAt: now });
    }
    await ctx.db.patch(args.caseId, {
      reviewers,
      status: "confirmed",
      resolvedBy: userId,
      resolvedAt: now,
      resolutionNotes: `${args.verificationMethod.trim()}: ${args.verificationNotes.trim()}`,
      updatedAt: now,
    });
    // Close related alerts.
    const alerts = await ctx.db
      .query("securityAlerts")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    for (const alert of alerts.filter((a) => a.caseId === args.caseId)) {
      await ctx.db.patch(alert._id, {
        status: "resolved",
        resolutionNotes: `Bank details confirmed after independent verification (${newAccountId}).`,
        updatedAt: now,
      });
    }
    await refreshSupplierPayments(ctx, bankCase.supplierId);
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "BANK_CHANGE_CONFIRMED",
      targetType: "bankChangeCase",
      targetId: args.caseId,
      metadata: {
        supplierId: bankCase.supplierId,
        newBankAccountId: newAccountId,
        reviewers,
        verificationMethod: args.verificationMethod.trim(),
      },
    });
    await notify(ctx, {
      organizationId: args.organizationId,
      type: "supplier_verification_completed",
      title: `Bank details confirmed for ${supplier?.name ?? "supplier"}`,
      body: `${bankCase.proposed.bankName} · ${bankCase.proposed.accountMasked}`,
      link: `/suppliers/${bankCase.supplierId}`,
    });
    return { ...(await ctx.db.get(args.caseId)), pendingSecondReviewer: false };
  },
});

export const reject = mutation({
  args: {
    organizationId: v.id("organizations"),
    caseId: v.id("bankChangeCases"),
    resolutionNotes: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, BANK_REVIEWER_ROLES);
    const bankCase = await getCase(ctx, args.organizationId, args.caseId);
    if (bankCase.status === "confirmed" || bankCase.status === "rejected") {
      throw new Error(`Case is already ${bankCase.status}`);
    }
    if (!args.resolutionNotes.trim()) throw new Error("Resolution notes are required");
    const now = Date.now();
    await ctx.db.patch(args.caseId, {
      status: "rejected",
      resolvedBy: userId,
      resolvedAt: now,
      resolutionNotes: args.resolutionNotes.trim(),
      updatedAt: now,
    });
    const supplier = await ctx.db.get(bankCase.supplierId);
    if (supplier && supplier.status === "bank_under_review") {
      const verified = await ctx.db
        .query("supplierBankAccounts")
        .withIndex("by_supplier", (q) => q.eq("supplierId", bankCase.supplierId))
        .collect();
      await ctx.db.patch(bankCase.supplierId, {
        status: verified.some((a) => a.status === "verified") ? "verified" : "unverified",
        updatedAt: now,
      });
    }
    const alerts = await ctx.db
      .query("securityAlerts")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    for (const alert of alerts.filter((a) => a.caseId === args.caseId)) {
      await ctx.db.patch(alert._id, {
        status: "resolved",
        resolutionNotes: `Bank change rejected: ${args.resolutionNotes.trim()}`,
        updatedAt: now,
      });
    }
    await refreshSupplierPayments(ctx, bankCase.supplierId);
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "BANK_CHANGE_REJECTED",
      targetType: "bankChangeCase",
      targetId: args.caseId,
      metadata: { notes: args.resolutionNotes.trim(), supplierId: bankCase.supplierId },
    });
    return await ctx.db.get(args.caseId);
  },
});

export const suspendSupplier = mutation({
  args: {
    organizationId: v.id("organizations"),
    caseId: v.id("bankChangeCases"),
    notes: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, BANK_REVIEWER_ROLES);
    const bankCase = await getCase(ctx, args.organizationId, args.caseId);
    if (!args.notes.trim()) throw new Error("Notes are required");
    const now = Date.now();
    await ctx.db.patch(bankCase.supplierId, { status: "suspended", updatedAt: now });
    await ctx.db.patch(args.caseId, {
      status: "suspended",
      resolvedBy: userId,
      resolvedAt: now,
      resolutionNotes: args.notes.trim(),
      updatedAt: now,
    });
    await refreshSupplierPayments(ctx, bankCase.supplierId);
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "SUPPLIER_SUSPENDED_FROM_CASE",
      targetType: "bankChangeCase",
      targetId: args.caseId,
      metadata: { notes: args.notes.trim(), supplierId: bankCase.supplierId },
    });
    return await ctx.db.get(args.caseId);
  },
});
