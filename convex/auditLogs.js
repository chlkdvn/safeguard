import { query } from "./_generated/server.js";
import { v } from "convex/values";
import { requireMembership } from "./lib/authz.js";
import { AUDIT_VIEWER_ROLES } from "./lib/constants.js";

/**
 * Read-only audit trail. There is deliberately no mutation to edit or delete
 * audit rows: append-only by construction.
 */
export const list = query({
  args: {
    organizationId: v.id("organizations"),
    eventType: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireMembership(ctx, args.organizationId, AUDIT_VIEWER_ROLES);
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
    let logs = await ctx.db
      .query("auditLogs")
      .withIndex("by_org_created", (q) => q.eq("organizationId", args.organizationId))
      .order("desc")
      .take(limit);
    if (args.eventType) logs = logs.filter((l) => l.eventType === args.eventType);
    return logs;
  },
});

/** Distinct event types for the filter dropdown (management only). */
export const eventTypes = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMembership(ctx, args.organizationId, AUDIT_VIEWER_ROLES);
    const logs = await ctx.db
      .query("auditLogs")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    return [...new Set(logs.map((l) => l.eventType))].sort();
  },
});
