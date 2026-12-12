import { query } from "./_generated/server.js";
import { v } from "convex/values";
import { requireMembership } from "./lib/authz.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Counts per day for the last 7 days (oldest first) -- real data, no mock. */
function sparkline(items, dateOf, days = 7) {
  const buckets = new Array(days).fill(0);
  const start = Date.now() - days * DAY_MS;
  for (const item of items) {
    const ts = dateOf(item);
    if (!ts || ts < start) continue;
    const index = Math.min(days - 1, Math.floor((ts - start) / DAY_MS));
    buckets[index] += 1;
  }
  return buckets;
}

export const overview = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { role } = await requireMembership(ctx, args.organizationId);
    const [suppliers, accounts, cases, alerts, payments, mailboxes, logs, memberships] =
      await Promise.all([
        ctx.db.query("suppliers").withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId)).collect(),
        ctx.db.query("supplierBankAccounts").withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId)).collect(),
        ctx.db.query("bankChangeCases").withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId)).collect(),
        ctx.db.query("securityAlerts").withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId)).collect(),
        ctx.db.query("paymentRequests").withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId)).collect(),
        ctx.db.query("monitoredMailboxes").withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId)).collect(),
        ctx.db.query("auditLogs").withIndex("by_org_created", (q) => q.eq("organizationId", args.organizationId)).order("desc").take(8),
        ctx.db.query("memberships").withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId)).collect(),
      ]);

    const activeAlerts = alerts.filter((a) => a.status === "new" || a.status === "investigating");
    const pendingCases = cases.filter((c) => c.status === "open" || c.status === "under_investigation");
    const awaitingPayments = payments.filter((p) =>
      ["pending_approval", "under_review", "on_hold"].includes(p.status));
    const verifiedAccounts = accounts.filter((a) => a.status === "verified");
    const connectedMailbox = mailboxes.find((m) => m.status === "connected") ?? null;

    const supplierById = new Map(suppliers.map((s) => [s._id, s]));
    const userNames = new Map();
    for (const membership of memberships) {
      const user = await ctx.db.get(membership.userId);
      if (user) userNames.set(membership.userId, user.name ?? "Unnamed user");
    }

    const recentAlerts = await Promise.all(
      alerts.sort((a, b) => b.createdAt - a.createdAt).slice(0, 6).map(async (a) => ({
        _id: a._id,
        title: a.title,
        severity: a.severity,
        status: a.status,
        supplierName: a.supplierId ? supplierById.get(a.supplierId)?.name ?? null : null,
        createdAt: a.createdAt,
      })),
    );

    return {
      role,
      stats: {
        totalSuppliers: suppliers.length,
        verifiedSuppliers: suppliers.filter((s) => s.status === "verified").length,
        pendingVerifications: pendingCases.length + accounts.filter((a) => a.status === "pending").length,
        activeAlerts: activeAlerts.length,
        awaitingApprovals: awaitingPayments.length,
        approvedPayments: payments.filter((p) => p.status === "approved").length,
      },
      sparklines: {
        suppliers: sparkline(suppliers, (s) => s.createdAt),
        verifiedSuppliers: sparkline(verifiedAccounts, (a) => a.createdAt),
        pendingVerifications: sparkline(pendingCases, (c) => c.createdAt),
        activeAlerts: sparkline(activeAlerts, (a) => a.createdAt),
      },
      security: {
        microsoftConnected: Boolean(connectedMailbox),
        mailboxEmail: connectedMailbox?.email ?? null,
        emailMonitoringActive: Boolean(connectedMailbox?.subscriptionId),
        pendingVerificationCases: pendingCases.length,
        highRiskAlerts: activeAlerts.filter((a) => a.severity === "critical").length,
        bankAccountsVerified: verifiedAccounts.length,
      },
      recentAlerts,
      recentActivity: logs.map((l) => ({
        _id: l._id,
        eventType: l.eventType,
        actorName: l.actorName ?? "System",
        createdAt: l.createdAt,
        metadata: l.metadata,
      })),
      memberCount: memberships.length,
      userNames: Object.fromEntries(userNames),
    };
  },
});
