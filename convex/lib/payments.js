import { openBankChangeCasesFor } from "./authz.js";

export async function verifiedAccountsFor(ctx, supplierId) {
  const accounts = await ctx.db
    .query("supplierBankAccounts")
    .withIndex("by_supplier", (q) => q.eq("supplierId", supplierId))
    .collect();
  return accounts.filter((a) => a.status === "verified");
}

/** Reasons a payment must stay on hold right now. */
export async function computeHolds(ctx, payment) {
  const supplier = await ctx.db.get(payment.supplierId);
  const reasons = [];
  const accounts = await verifiedAccountsFor(ctx, payment.supplierId);
  const match = accounts.find((a) => a.accountFingerprint === payment.requestedBankFingerprint);
  if (!match) reasons.push("Requested bank account is not verified for this supplier");
  const cases = await openBankChangeCasesFor(ctx, payment.supplierId);
  if (cases.length > 0) reasons.push("Unresolved supplier bank-change case");
  if (supplier?.status === "suspended") reasons.push("Supplier is suspended");
  if (supplier?.status === "bank_under_review") reasons.push("Supplier bank details are under review");
  return { reasons, bankAccountId: match?._id ?? null };
}

/**
 * Recompute holds / approval status from source data. Called after approvals,
 * bank-change resolution and supplier changes, so statuses are never stale.
 */
export async function refreshPaymentStatus(ctx, paymentId) {
  const payment = await ctx.db.get(paymentId);
  if (!payment) return null;
  if (["approved", "rejected", "cancelled", "draft"].includes(payment.status)) {
    return payment;
  }
  const { reasons, bankAccountId } = await computeHolds(ctx, payment);
  const approvals = await ctx.db
    .query("paymentApprovals")
    .withIndex("by_payment", (q) => q.eq("paymentRequestId", paymentId))
    .collect();
  const approvedUsers = new Set(
    approvals.filter((a) => a.decision === "approved").map((a) => a.userId),
  );
  const now = Date.now();
  const status = reasons.length
    ? "on_hold"
    : approvedUsers.size >= payment.approvalsRequired
      ? "approved"
      : "pending_approval";
  await ctx.db.patch(paymentId, {
    holdReasons: reasons,
    bankVerified: Boolean(bankAccountId),
    bankAccountId: bankAccountId ?? undefined,
    status,
    updatedAt: now,
    ...(status === "approved" && !payment.approvedAt ? { approvedAt: now } : {}),
  });
  return await ctx.db.get(paymentId);
}

/** Refresh every open payment for a supplier (e.g. after a case resolves). */
export async function refreshSupplierPayments(ctx, supplierId) {
  const payments = await ctx.db
    .query("paymentRequests")
    .withIndex("by_supplier", (q) => q.eq("supplierId", supplierId))
    .collect();
  for (const payment of payments) {
    if (["pending_approval", "under_review", "on_hold"].includes(payment.status)) {
      await refreshPaymentStatus(ctx, payment._id);
    }
  }
}
