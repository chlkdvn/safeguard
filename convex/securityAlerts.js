import { mutation, query } from "./_generated/server.js";
import { v } from "convex/values";
import { requireMembership, writeAudit } from "./lib/authz.js";
import { BANK_REVIEWER_ROLES, MANAGEMENT_ROLES } from "./lib/constants.js";

export const list = query({
  args: { organizationId: v.id("organizations"), status: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireMembership(ctx, args.organizationId);
    const alerts = await ctx.db
      .query("securityAlerts")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    const filtered = args.status ? alerts.filter((a) => a.status === args.status) : alerts;
    return await Promise.all(
      filtered.sort((a, b) => b.createdAt - a.createdAt).map(async (a) => {
        const supplier = a.supplierId ? await ctx.db.get(a.supplierId) : null;
        const assignee = a.assignedTo ? await ctx.db.get(a.assignedTo) : null;
        return {
          ...a,
          supplierName: supplier?.name ?? null,
          assignedToName: assignee?.name ?? null,
        };
      }),
    );
  },
});

export const get = query({
  args: { organizationId: v.id("organizations"), alertId: v.id("securityAlerts") },
  handler: async (ctx, args) => {
    const { role } = await requireMembership(ctx, args.organizationId);
    const alert = await ctx.db.get(args.alertId);
    if (!alert || alert.organizationId !== args.organizationId) {
      throw new Error("Alert not found in this organization");
    }
    const supplier = alert.supplierId ? await ctx.db.get(alert.supplierId) : null;
    const assignee = alert.assignedTo ? await ctx.db.get(alert.assignedTo) : null;
    return {
      ...alert,
      role,
      supplierName: supplier?.name ?? null,
      assignedToName: assignee?.name ?? null,
    };
  },
});

export const assign = mutation({
  args: {
    organizationId: v.id("organizations"),
    alertId: v.id("securityAlerts"),
    assigneeId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, BANK_REVIEWER_ROLES);
    const alert = await ctx.db.get(args.alertId);
    if (!alert || alert.organizationId !== args.organizationId) {
      throw new Error("Alert not found in this organization");
    }
    await ctx.db.patch(args.alertId, {
      assignedTo: args.assigneeId ?? userId,
      status: alert.status === "new" ? "investigating" : alert.status,
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "ALERT_ASSIGNED",
      targetType: "securityAlert",
      targetId: args.alertId,
      metadata: { assigneeId: args.assigneeId ?? userId },
    });
    return await ctx.db.get(args.alertId);
  },
});

export const setStatus = mutation({
  args: {
    organizationId: v.id("organizations"),
    alertId: v.id("securityAlerts"),
    status: v.union(
      v.literal("investigating"), v.literal("resolved"), v.literal("dismissed"),
    ),
    resolutionNotes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId, role } = await requireMembership(ctx, args.organizationId);
    const alert = await ctx.db.get(args.alertId);
    if (!alert || alert.organizationId !== args.organizationId) {
      throw new Error("Alert not found in this organization");
    }
    if (args.status === "dismissed") {
      if (!MANAGEMENT_ROLES.includes(role)) throw new Error("Only management can dismiss alerts");
      if (!args.resolutionNotes?.trim()) throw new Error("Dismissal notes are required");
    }
    if (args.status === "resolved") {
      if (!BANK_REVIEWER_ROLES.includes(role)) {
        throw new Error("Insufficient permissions to resolve alerts");
      }
      if (!args.resolutionNotes?.trim()) throw new Error("Resolution notes are required");
    }
    await ctx.db.patch(args.alertId, {
      status: args.status,
      resolutionNotes: args.resolutionNotes?.trim() || alert.resolutionNotes,
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: `ALERT_${args.status.toUpperCase()}`,
      targetType: "securityAlert",
      targetId: args.alertId,
      metadata: { notes: args.resolutionNotes?.trim() ?? "" },
    });
    return await ctx.db.get(args.alertId);
  },
});
