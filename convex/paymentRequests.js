import { action, internalMutation, mutation, query } from "./_generated/server.js";
import { internal } from "./_generated/api.js";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  notify, requireMembership, writeAudit,
} from "./lib/authz.js";
import {
  APPROVER_ROLES, MANAGEMENT_ROLES, PAYMENT_CREATOR_ROLES,
} from "./lib/constants.js";
import { refreshPaymentStatus } from "./lib/payments.js";
import { maskAccount } from "./lib/masking.js";
import { fingerprintValue } from "./lib/crypto.js";
import { normalizeAccount } from "./lib/bankExtraction.js";

/**
 * Submit a payment request. The requested bank account is fingerprinted in
 * this action and only the masked value + HMAC reach the database.
 */
export const submit = action({
  args: {
    organizationId: v.id("organizations"),
    supplierId: v.id("suppliers"),
    invoiceNumber: v.string(),
    amount: v.string(),
    currency: v.string(),
    description: v.optional(v.string()),
    requestedBankAccount: v.string(),
    dueDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const membership = await ctx.runQuery(internal.memberships.membershipForUser, {
      organizationId: args.organizationId,
      userId,
    });
    if (!membership || !PAYMENT_CREATOR_ROLES.includes(membership.role)) {
      throw new Error("Insufficient permissions for this action");
    }
    const supplier = await ctx.runQuery(internal.suppliers.getInternal, {
      organizationId: args.organizationId,
      supplierId: args.supplierId,
    });
    if (!supplier) throw new Error("Supplier not found in this organization");
    if (supplier.status === "suspended") throw new Error("Supplier is suspended");
    if (!args.invoiceNumber.trim()) throw new Error("Invoice number is required");
    const amount = Number(args.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("A valid positive amount is required");
    if (!/^[A-Za-z]{3}$/.test(args.currency)) throw new Error("Currency must be a 3-letter code");
    const normalizedBank = normalizeAccount(args.requestedBankAccount);
    if (normalizedBank.length < 8) throw new Error("Requested bank account looks too short");

    const fingerprint = await fingerprintValue(normalizedBank);
    return await ctx.runMutation(internal.paymentRequests.insertRequest, {
      organizationId: args.organizationId,
      supplierId: args.supplierId,
      invoiceNumber: args.invoiceNumber.trim(),
      amount: String(amount),
      currency: args.currency.toUpperCase(),
      description: args.description?.trim() || undefined,
      requestedBankMasked: maskAccount(normalizedBank),
      requestedBankFingerprint: fingerprint,
      dueDate: args.dueDate?.trim() || undefined,
      submittedBy: userId,
    });
  },
});

export const insertRequest = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    supplierId: v.id("suppliers"),
    invoiceNumber: v.string(),
    amount: v.string(),
    currency: v.string(),
    description: v.optional(v.string()),
    requestedBankMasked: v.string(),
    requestedBankFingerprint: v.string(),
    dueDate: v.optional(v.string()),
    submittedBy: v.id("users"),
  },
  handler: async (ctx, args) => {
    const supplier = await ctx.db.get(args.supplierId);
    if (!supplier || supplier.organizationId !== args.organizationId) {
      throw new Error("Supplier not found in this organization");
    }
    const settings = await ctx.db
      .query("organizationSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .unique();
    const approvalsRequired = settings?.approvalsRequiredDefault ?? 2;
    const now = Date.now();
    const id = await ctx.db.insert("paymentRequests", {
      organizationId: args.organizationId,
      supplierId: args.supplierId,
      invoiceNumber: args.invoiceNumber,
      amount: args.amount,
      currency: args.currency,
      description: args.description,
      requestedBankMasked: args.requestedBankMasked,
      requestedBankFingerprint: args.requestedBankFingerprint,
      bankVerified: false,
      dueDate: args.dueDate,
      status: "pending_approval",
      holdReasons: [],
      submittedBy: args.submittedBy,
      approvalsRequired,
      createdAt: now,
      updatedAt: now,
    });
    await refreshPaymentStatus(ctx, id);
    const payment = await ctx.db.get(id);
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: args.submittedBy,
      eventType: "PAYMENT_REQUEST_CREATED",
      targetType: "paymentRequest",
      targetId: id,
      metadata: {
        supplierId: args.supplierId,
        amount: args.amount,
        currency: args.currency,
        status: payment.status,
        holdReasons: payment.holdReasons,
      },
    });
    await notify(ctx, {
      organizationId: args.organizationId,
      type: "payment_approval_requested",
      title: `Payment ${args.currency} ${Number(args.amount).toLocaleString()} needs approval`,
      body: `${supplier.name} · invoice ${args.invoiceNumber}`,
      link: "/payments",
    });
    return id;
  },
});

export const list = query({
  args: {
    organizationId: v.id("organizations"),
    status: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireMembership(ctx, args.organizationId);
    const payments = args.status
      ? await ctx.db
          .query("paymentRequests")
          .withIndex("by_org_status", (q) =>
            q.eq("organizationId", args.organizationId).eq("status", args.status))
          .collect()
      : await ctx.db
          .query("paymentRequests")
          .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
          .collect();
    return await Promise.all(
      payments.sort((a, b) => b.createdAt - a.createdAt).map(async (p) => {
        const supplier = await ctx.db.get(p.supplierId);
        const submitter = await ctx.db.get(p.submittedBy);
        const approvals = await ctx.db
          .query("paymentApprovals")
          .withIndex("by_payment", (q) => q.eq("paymentRequestId", p._id))
          .collect();
        return {
          _id: p._id,
          supplierId: p.supplierId,
          invoiceNumber: p.invoiceNumber,
          amount: p.amount,
          currency: p.currency,
          requestedBankMasked: p.requestedBankMasked,
          bankVerified: p.bankVerified,
          dueDate: p.dueDate,
          status: p.status,
          holdReasons: p.holdReasons,
          approvalsRequired: p.approvalsRequired,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
          supplierName: supplier?.name ?? "Unknown supplier",
          submittedByName: submitter?.name ?? "Unknown",
          approvedCount: new Set(
            approvals.filter((a) => a.decision === "approved").map((a) => a.userId),
          ).size,
        };
      }),
    );
  },
});

export const get = query({
  args: { organizationId: v.id("organizations"), paymentId: v.id("paymentRequests") },
  handler: async (ctx, args) => {
    const { role, userId } = await requireMembership(ctx, args.organizationId);
    const payment = await ctx.db.get(args.paymentId);
    if (!payment || payment.organizationId !== args.organizationId) {
      throw new Error("Payment request not found in this organization");
    }
    const supplier = await ctx.db.get(payment.supplierId);
    const submitter = await ctx.db.get(payment.submittedBy);
    const approvals = await ctx.db
      .query("paymentApprovals")
      .withIndex("by_payment", (q) => q.eq("paymentRequestId", args.paymentId))
      .collect();
    const approvalDetails = await Promise.all(
      approvals.sort((a, b) => a.createdAt - b.createdAt).map(async (a) => {
        const user = await ctx.db.get(a.userId);
        return { ...a, userName: user?.name ?? "Unknown" };
      }),
    );
    const { requestedBankFingerprint: _omitFingerprint, ...paymentSafe } = payment;
    return {
      ...paymentSafe,
      role,
      currentUserId: userId,
      supplierName: supplier?.name ?? "Unknown supplier",
      supplierStatus: supplier?.status,
      submittedByName: submitter?.name ?? "Unknown",
      approvals: approvalDetails,
    };
  },
});

export const approve = mutation({
  args: {
    organizationId: v.id("organizations"),
    paymentId: v.id("paymentRequests"),
    comment: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId, role } = await requireMembership(
      ctx, args.organizationId, APPROVER_ROLES,
    );
    const payment = await ctx.db.get(args.paymentId);
    if (!payment || payment.organizationId !== args.organizationId) {
      throw new Error("Payment request not found in this organization");
    }
    if (["approved", "rejected", "cancelled"].includes(payment.status)) {
      throw new Error(`Payment is already ${payment.status}`);
    }
    if (payment.submittedBy === userId) {
      throw new Error("You cannot approve your own payment request");
    }
    const existing = await ctx.db
      .query("paymentApprovals")
      .withIndex("by_payment", (q) => q.eq("paymentRequestId", args.paymentId))
      .collect();
    if (existing.some((a) => a.userId === userId && a.decision === "approved")) {
      throw new Error("You have already approved this payment");
    }
    await ctx.db.insert("paymentApprovals", {
      organizationId: args.organizationId,
      paymentRequestId: args.paymentId,
      userId,
      decision: "approved",
      comment: args.comment?.trim() || undefined,
      createdAt: Date.now(),
    });
    const updated = await refreshPaymentStatus(ctx, args.paymentId);
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: updated.status === "approved" ? "PAYMENT_APPROVED" : "PAYMENT_APPROVAL_RECORDED",
      targetType: "paymentRequest",
      targetId: args.paymentId,
      metadata: { role, status: updated.status, approvalsRequired: payment.approvalsRequired },
    });
    if (updated.status === "approved") {
      await notify(ctx, {
        organizationId: args.organizationId,
        userId: payment.submittedBy,
        type: "payment_approved",
        title: `Payment ${payment.currency} ${Number(payment.amount).toLocaleString()} approved`,
        body: "Cleared for payment execution by your finance team.",
        link: "/payments",
      });
    }
    return updated;
  },
});

export const reject = mutation({
  args: {
    organizationId: v.id("organizations"),
    paymentId: v.id("paymentRequests"),
    reason: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, role } = await requireMembership(
      ctx, args.organizationId, [...APPROVER_ROLES, "accountant"],
    );
    const payment = await ctx.db.get(args.paymentId);
    if (!payment || payment.organizationId !== args.organizationId) {
      throw new Error("Payment request not found in this organization");
    }
    if (["approved", "rejected", "cancelled"].includes(payment.status)) {
      throw new Error(`Payment is already ${payment.status}`);
    }
    if (payment.submittedBy === userId && role !== "owner") {
      throw new Error("You cannot reject your own payment request");
    }
    if (!args.reason.trim()) throw new Error("A rejection reason is required");
    await ctx.db.insert("paymentApprovals", {
      organizationId: args.organizationId,
      paymentRequestId: args.paymentId,
      userId,
      decision: "rejected",
      comment: args.reason.trim(),
      createdAt: Date.now(),
    });
    await ctx.db.patch(args.paymentId, {
      status: "rejected",
      rejectReason: args.reason.trim(),
      rejectedAt: Date.now(),
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "PAYMENT_REJECTED",
      targetType: "paymentRequest",
      targetId: args.paymentId,
      metadata: { reason: args.reason.trim() },
    });
    await notify(ctx, {
      organizationId: args.organizationId,
      userId: payment.submittedBy,
      type: "payment_rejected",
      title: `Payment ${payment.currency} ${Number(payment.amount).toLocaleString()} rejected`,
      body: args.reason.trim(),
      link: "/payments",
    });
    return await ctx.db.get(args.paymentId);
  },
});

export const cancel = mutation({
  args: { organizationId: v.id("organizations"), paymentId: v.id("paymentRequests") },
  handler: async (ctx, args) => {
    const { userId, role } = await requireMembership(ctx, args.organizationId);
    const payment = await ctx.db.get(args.paymentId);
    if (!payment || payment.organizationId !== args.organizationId) {
      throw new Error("Payment request not found in this organization");
    }
    if (payment.status === "cancelled") throw new Error("Payment is already cancelled");
    if (payment.status === "approved" && role !== "owner") {
      throw new Error("Only the owner can cancel an approved payment");
    }
    if (payment.submittedBy !== userId && !MANAGEMENT_ROLES.includes(role)) {
      throw new Error("Only the submitter or management can cancel this payment");
    }
    await ctx.db.patch(args.paymentId, { status: "cancelled", updatedAt: Date.now() });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "PAYMENT_CANCELLED",
      targetType: "paymentRequest",
      targetId: args.paymentId,
      metadata: { previousStatus: payment.status },
    });
    return await ctx.db.get(args.paymentId);
  },
});

/** Revising a payment invalidates every previous approval. */
export const revise = mutation({
  args: {
    organizationId: v.id("organizations"),
    paymentId: v.id("paymentRequests"),
    amount: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId, role } = await requireMembership(
      ctx, args.organizationId, [...PAYMENT_CREATOR_ROLES, "owner"],
    );
    const payment = await ctx.db.get(args.paymentId);
    if (!payment || payment.organizationId !== args.organizationId) {
      throw new Error("Payment request not found in this organization");
    }
    if (payment.submittedBy !== userId && !MANAGEMENT_ROLES.includes(role)) {
      throw new Error("Only the submitter or management can revise this payment");
    }
    const amount = Number(args.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("A valid amount is required");

    const approvals = await ctx.db
      .query("paymentApprovals")
      .withIndex("by_payment", (q) => q.eq("paymentRequestId", args.paymentId))
      .collect();
    for (const approval of approvals) await ctx.db.delete(approval._id);
    await ctx.db.patch(args.paymentId, {
      amount: String(amount),
      description: args.description?.trim() || undefined,
      dueDate: args.dueDate?.trim() || undefined,
      status: "pending_approval",
      approvedAt: undefined,
      updatedAt: Date.now(),
    });
    await refreshPaymentStatus(ctx, args.paymentId);
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "PAYMENT_REVISED_APPROVALS_INVALIDATED",
      targetType: "paymentRequest",
      targetId: args.paymentId,
      metadata: { invalidatedApprovals: approvals.length, newAmount: String(amount) },
    });
    return await ctx.db.get(args.paymentId);
  },
});

export const markUnderReview = mutation({
  args: { organizationId: v.id("organizations"), paymentId: v.id("paymentRequests") },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, APPROVER_ROLES);
    const payment = await ctx.db.get(args.paymentId);
    if (!payment || payment.organizationId !== args.organizationId) {
      throw new Error("Payment request not found in this organization");
    }
    if (!["pending_approval", "on_hold"].includes(payment.status)) {
      throw new Error(`Payment is ${payment.status}`);
    }
    await ctx.db.patch(args.paymentId, { status: "under_review", updatedAt: Date.now() });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "PAYMENT_UNDER_REVIEW",
      targetType: "paymentRequest",
      targetId: args.paymentId,
    });
    return await ctx.db.get(args.paymentId);
  },
});
