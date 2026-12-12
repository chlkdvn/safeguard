import { internalQuery, mutation, query } from "./_generated/server.js";
import { v } from "convex/values";
import { getMembership, requireMembership, writeAudit } from "./lib/authz.js";
import { ALL_ROLES, MANAGEMENT_ROLES } from "./lib/constants.js";

/** Internal helper so actions can authorize without trusting the client. */
export const membershipForUser = internalQuery({
  args: { organizationId: v.id("organizations"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const membership = await getMembership(ctx, args.userId, args.organizationId);
    if (!membership) return null;
    return { _id: membership._id, role: membership.role };
  },
});

/** Members of one organization with their profile names. */
export const listMembers = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMembership(ctx, args.organizationId);
    const memberships = await ctx.db
      .query("memberships")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    return await Promise.all(
      memberships.map(async (m) => {
        const user = await ctx.db.get(m.userId);
        return {
          _id: m._id,
          userId: m.userId,
          role: m.role,
          name: user?.name ?? "Unnamed user",
          email: user?.email ?? null,
          joinedAt: m.createdAt,
        };
      }),
    );
  },
});

export const updateRole = mutation({
  args: {
    organizationId: v.id("organizations"),
    membershipId: v.id("memberships"),
    role: v.string(),
  },
  handler: async (ctx, args) => {
    const { userId, role: callerRole } = await requireMembership(
      ctx, args.organizationId, MANAGEMENT_ROLES,
    );
    if (!ALL_ROLES.includes(args.role)) throw new Error("Invalid role");
    const target = await ctx.db.get(args.membershipId);
    if (!target || target.organizationId !== args.organizationId) {
      throw new Error("Membership not found in this organization");
    }
    // Only an owner can grant or change the owner role.
    if ((args.role === "owner" || target.role === "owner") && callerRole !== "owner") {
      throw new Error("Only the owner can manage the owner role");
    }
    if (target.userId === userId && args.role !== "owner" && callerRole === "owner") {
      const owners = (await ctx.db
        .query("memberships")
        .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
        .collect()).filter((m) => m.role === "owner");
      if (owners.length <= 1) throw new Error("The organization must keep at least one owner");
    }
    await ctx.db.patch(args.membershipId, { role: args.role });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "MEMBER_ROLE_CHANGED",
      targetType: "membership",
      targetId: args.membershipId,
      metadata: { from: target.role, to: args.role },
    });
    return await ctx.db.get(args.membershipId);
  },
});

export const removeMember = mutation({
  args: { organizationId: v.id("organizations"), membershipId: v.id("memberships") },
  handler: async (ctx, args) => {
    const { userId, role: callerRole } = await requireMembership(
      ctx, args.organizationId, MANAGEMENT_ROLES,
    );
    const target = await ctx.db.get(args.membershipId);
    if (!target || target.organizationId !== args.organizationId) {
      throw new Error("Membership not found in this organization");
    }
    if (target.role === "owner" && callerRole !== "owner") {
      throw new Error("Only the owner can remove an owner");
    }
    if (target.role === "owner") {
      const owners = (await ctx.db
        .query("memberships")
        .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
        .collect()).filter((m) => m.role === "owner");
      if (owners.length <= 1) throw new Error("The organization must keep at least one owner");
    }
    await ctx.db.delete(args.membershipId);
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "MEMBER_REMOVED",
      targetType: "membership",
      targetId: args.membershipId,
      metadata: { removedUserId: target.userId, role: target.role },
    });
    return true;
  },
});
