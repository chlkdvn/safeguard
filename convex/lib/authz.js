import { getAuthUserId } from "@convex-dev/auth/server";

/** Authenticated Convex Auth user id, or throw. */
export async function requireUser(ctx) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Not authenticated");
  return userId;
}

/** Membership lookup scoped to one organization (never trusts the client). */
export async function getMembership(ctx, userId, organizationId) {
  if (!organizationId) return null;
  return await ctx.db
    .query("memberships")
    .withIndex("by_user_organization", (q) =>
      q.eq("userId", userId).eq("organizationId", organizationId),
    )
    .unique();
}

/**
 * Verify the caller belongs to the organization and, when allowedRoles is
 * given, holds one of those roles. Every organization-scoped function calls
 * this before touching data.
 */
export async function requireMembership(ctx, organizationId, allowedRoles) {
  const userId = await requireUser(ctx);
  const membership = await getMembership(ctx, userId, organizationId);
  if (!membership) throw new Error("You are not a member of this organization");
  if (allowedRoles && !allowedRoles.includes(membership.role)) {
    throw new Error("Insufficient permissions for this action");
  }
  return { userId, membership, role: membership.role };
}

/** Append an audit event (audit logs are never updated or deleted). */
export async function writeAudit(ctx, {
  organizationId,
  actorId,
  actorName,
  eventType,
  targetType,
  targetId,
  metadata = {},
  outcome = "success",
}) {
  let name = actorName;
  if (!name && actorId) {
    const actor = await ctx.db.get(actorId);
    name = actor?.name ?? undefined;
  }
  return await ctx.db.insert("auditLogs", {
    organizationId,
    actorId: actorId ?? undefined,
    actorName: name,
    eventType,
    targetType,
    targetId: targetId ? String(targetId) : undefined,
    metadata,
    outcome,
    createdAt: Date.now(),
  });
}

/** Persistent in-app notification, optionally targeted at one user. */
export async function notify(ctx, {
  organizationId,
  userId,
  type,
  title,
  body,
  link,
}) {
  return await ctx.db.insert("notifications", {
    organizationId,
    userId: userId ?? undefined,
    type,
    title,
    body,
    link,
    read: false,
    createdAt: Date.now(),
  });
}

/** Default settings row, created with the organization. */
export async function createDefaultSettings(ctx, organizationId) {
  return await ctx.db.insert("organizationSettings", {
    organizationId,
    approvalsRequiredDefault: 2,
    requireSecondReviewerForBankChange: true,
    ownerOnlyBankVerification: true,
    emailNotificationsEnabled: false,
    updatedAt: Date.now(),
  });
}

/** Supplier bank-change cases still open for a supplier. */
export async function openBankChangeCasesFor(ctx, supplierId) {
  const cases = await ctx.db
    .query("bankChangeCases")
    .withIndex("by_supplier", (q) => q.eq("supplierId", supplierId))
    .collect();
  return cases.filter((c) => c.status === "open" || c.status === "under_investigation");
}
