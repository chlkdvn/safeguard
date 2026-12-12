import { mutation, query } from "./_generated/server.js";
import { v } from "convex/values";
import { createDefaultSettings, requireMembership, requireUser, writeAudit } from "./lib/authz.js";
import { MANAGEMENT_ROLES } from "./lib/constants.js";

export const create = mutation({
  args: {
    name: v.string(),
    businessEmail: v.string(),
    country: v.string(),
    businessType: v.string(),
    companySize: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    if (!args.name.trim()) throw new Error("Company name is required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(args.businessEmail.trim())) {
      throw new Error("A valid business email is required");
    }
    const now = Date.now();
    const organizationId = await ctx.db.insert("organizations", {
      name: args.name.trim(),
      businessEmail: args.businessEmail.trim().toLowerCase(),
      country: args.country.trim() || "Nigeria",
      businessType: args.businessType.trim() || "General business",
      companySize: args.companySize?.trim() || undefined,
      isDemo: false,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("memberships", {
      organizationId,
      userId,
      role: "owner",
      createdAt: now,
    });
    await createDefaultSettings(ctx, organizationId);
    await writeAudit(ctx, {
      organizationId,
      actorId: userId,
      eventType: "ORGANIZATION_CREATED",
      targetType: "organization",
      targetId: organizationId,
      metadata: { name: args.name.trim() },
    });
    return organizationId;
  },
});

/** Organizations the signed-in user belongs to. */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const memberships = await ctx.db
      .query("memberships")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const orgs = await Promise.all(
      memberships.map(async (m) => {
        const org = await ctx.db.get(m.organizationId);
        return org ? { ...org, role: m.role } : null;
      }),
    );
    return orgs.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Organization profile + settings, scoped to a member. */
export const get = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { role } = await requireMembership(ctx, args.organizationId);
    const org = await ctx.db.get(args.organizationId);
    const settings = await ctx.db
      .query("organizationSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .unique();
    return { ...org, role, settings };
  },
});

export const updateProfile = mutation({
  args: {
    organizationId: v.id("organizations"),
    name: v.string(),
    businessEmail: v.string(),
    country: v.string(),
    businessType: v.string(),
    companySize: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, MANAGEMENT_ROLES);
    if (!args.name.trim()) throw new Error("Company name is required");
    await ctx.db.patch(args.organizationId, {
      name: args.name.trim(),
      businessEmail: args.businessEmail.trim().toLowerCase(),
      country: args.country.trim(),
      businessType: args.businessType.trim(),
      companySize: args.companySize?.trim() || undefined,
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "ORGANIZATION_PROFILE_UPDATED",
      targetType: "organization",
      targetId: args.organizationId,
      metadata: { name: args.name.trim() },
    });
    return await ctx.db.get(args.organizationId);
  },
});

export const updateSettings = mutation({
  args: {
    organizationId: v.id("organizations"),
    approvalsRequiredDefault: v.number(),
    requireSecondReviewerForBankChange: v.boolean(),
    ownerOnlyBankVerification: v.boolean(),
    emailNotificationsEnabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, ["owner"]);
    const settings = await ctx.db
      .query("organizationSettings")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .unique();
    if (!settings) throw new Error("Organization settings not found");
    if (args.approvalsRequiredDefault < 1 || args.approvalsRequiredDefault > 5) {
      throw new Error("Approvals required must be between 1 and 5");
    }
    await ctx.db.patch(settings._id, {
      approvalsRequiredDefault: Math.round(args.approvalsRequiredDefault),
      requireSecondReviewerForBankChange: args.requireSecondReviewerForBankChange,
      ownerOnlyBankVerification: args.ownerOnlyBankVerification,
      emailNotificationsEnabled: args.emailNotificationsEnabled,
      updatedBy: userId,
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "SECURITY_SETTINGS_CHANGED",
      targetType: "organizationSettings",
      targetId: settings._id,
      metadata: {
        approvalsRequiredDefault: args.approvalsRequiredDefault,
        requireSecondReviewerForBankChange: args.requireSecondReviewerForBankChange,
        ownerOnlyBankVerification: args.ownerOnlyBankVerification,
      },
    });
    return await ctx.db.get(settings._id);
  },
});
