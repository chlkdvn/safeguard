import { internalMutation, mutation, query } from "./_generated/server.js";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

/** Called by Convex Auth the first time it sees a username/password account. */
export const createUser = internalMutation({
  args: {
    method: v.object({
      name: v.literal("usernamePassword"),
      profile: v.object({}),
    }),
  },
  returns: v.id("users"),
  handler: async (ctx) => {
    return await ctx.db.insert("users", { createdAt: Date.now() });
  },
});

/** Current user profile plus every organization they belong to. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user) return null;
    const memberships = await ctx.db
      .query("memberships")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const organizations = await Promise.all(
      memberships.map(async (m) => {
        const org = await ctx.db.get(m.organizationId);
        return org ? { ...org, role: m.role, membershipId: m._id } : null;
      }),
    );
    return {
      _id: user._id,
      name: user.name ?? null,
      email: user.email ?? null,
      organizations: organizations.filter(Boolean),
    };
  },
});

export const updateProfile = mutation({
  args: { name: v.string(), email: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    if (!args.name.trim()) throw new Error("name is required");
    await ctx.db.patch(userId, {
      name: args.name.trim(),
      email: args.email?.trim().toLowerCase() || undefined,
    });
    return await ctx.db.get(userId);
  },
});
