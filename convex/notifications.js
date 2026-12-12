import { mutation, query } from "./_generated/server.js";
import { v } from "convex/values";
import { requireMembership } from "./lib/authz.js";

/** Notifications for the caller: org-wide ones plus personal ones. */
export const listMine = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId);
    const all = await ctx.db
      .query("notifications")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    return all
      .filter((n) => !n.userId || n.userId === userId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 50);
  },
});

export const markRead = mutation({
  args: { organizationId: v.id("organizations"), notificationId: v.id("notifications") },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId);
    const notification = await ctx.db.get(args.notificationId);
    if (!notification || notification.organizationId !== args.organizationId) {
      throw new Error("Notification not found");
    }
    if (notification.userId && notification.userId !== userId) {
      throw new Error("Notification belongs to another user");
    }
    await ctx.db.patch(args.notificationId, { read: true });
    return true;
  },
});

export const markAllRead = mutation({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId);
    const all = await ctx.db
      .query("notifications")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    let count = 0;
    for (const n of all) {
      if (!n.read && (!n.userId || n.userId === userId)) {
        await ctx.db.patch(n._id, { read: true });
        count++;
      }
    }
    return count;
  },
});
