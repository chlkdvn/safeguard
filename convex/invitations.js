import { action, internalMutation, mutation, query } from "./_generated/server.js";
import { internal } from "./_generated/api.js";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireMembership, requireUser, writeAudit } from "./lib/authz.js";
import { MANAGEMENT_ROLES } from "./lib/constants.js";
import { randomToken, sha256Hex } from "./lib/tokens.js";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Creates an invite in an action so the token can use secure randomness. */
export const create = action({
  args: {
    organizationId: v.id("organizations"),
    email: v.string(),
    role: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const membership = await ctx.runQuery(internal.memberships.membershipForUser, {
      organizationId: args.organizationId,
      userId,
    });
    if (!membership || !MANAGEMENT_ROLES.includes(membership.role)) {
      throw new Error("Insufficient permissions for this action");
    }
    const email = args.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("A valid email is required");
    if (!["admin", "finance_manager", "accountant", "viewer"].includes(args.role)) {
      throw new Error("Invalid invitation role");
    }
    if (args.role === "admin" && membership.role !== "owner") {
      throw new Error("Only the owner can invite administrators");
    }

    const token = randomToken();
    const tokenHash = await sha256Hex(token);
    const invitationId = await ctx.runMutation(internal.invitations.insertInvitation, {
      organizationId: args.organizationId,
      email,
      role: args.role,
      tokenHash,
      invitedBy: userId,
      expiresAt: Date.now() + INVITE_TTL_MS,
    });
    return { invitationId, token };
  },
});

export const insertInvitation = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    email: v.string(),
    role: v.string(),
    tokenHash: v.string(),
    invitedBy: v.id("users"),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("invitations")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .collect();
    const pending = existing.find(
      (i) => i.organizationId === args.organizationId && i.status === "pending",
    );
    if (pending) throw new Error("An invitation for this email is already pending");
    const id = await ctx.db.insert("invitations", {
      organizationId: args.organizationId,
      email: args.email,
      role: args.role,
      tokenHash: args.tokenHash,
      status: "pending",
      invitedBy: args.invitedBy,
      expiresAt: args.expiresAt,
      createdAt: Date.now(),
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: args.invitedBy,
      eventType: "EMPLOYEE_INVITED",
      targetType: "invitation",
      targetId: id,
      metadata: { email: args.email, role: args.role },
    });
    return id;
  },
});

/** Public preview of an invite link (org name, role, target email). */
export const preview = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const tokenHash = await sha256Hex(args.token);
    const invitation = await ctx.db
      .query("invitations")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!invitation) return null;
    const org = await ctx.db.get(invitation.organizationId);
    return {
      organizationName: org?.name ?? "Unknown company",
      role: invitation.role,
      email: invitation.email,
      status: invitation.status,
      expired: invitation.expiresAt < Date.now(),
    };
  },
});

export const accept = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const tokenHash = await sha256Hex(args.token);
    const invitation = await ctx.db
      .query("invitations")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
      .unique();
    if (!invitation) throw new Error("Invalid invitation link");
    if (invitation.status !== "pending") throw new Error("This invitation is no longer valid");
    if (invitation.expiresAt < Date.now()) {
      await ctx.db.patch(invitation._id, { status: "expired" });
      throw new Error("This invitation has expired");
    }
    const user = await ctx.db.get(userId);
    if (user?.email && user.email !== invitation.email) {
      throw new Error(`This invitation was sent to ${invitation.email}`);
    }
    const existing = await ctx.db
      .query("memberships")
      .withIndex("by_user_organization", (q) =>
        q.eq("userId", userId).eq("organizationId", invitation.organizationId))
      .unique();
    if (existing) throw new Error("You are already a member of this organization");

    await ctx.db.insert("memberships", {
      organizationId: invitation.organizationId,
      userId,
      role: invitation.role,
      invitedBy: invitation.invitedBy,
      createdAt: Date.now(),
    });
    await ctx.db.patch(invitation._id, { status: "accepted", acceptedBy: userId });
    await writeAudit(ctx, {
      organizationId: invitation.organizationId,
      actorId: userId,
      eventType: "INVITATION_ACCEPTED",
      targetType: "invitation",
      targetId: invitation._id,
      metadata: { role: invitation.role },
    });
    return invitation.organizationId;
  },
});

export const listPending = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMembership(ctx, args.organizationId, MANAGEMENT_ROLES);
    const invitations = await ctx.db
      .query("invitations")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    return invitations
      .filter((i) => i.status === "pending")
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const revoke = mutation({
  args: { organizationId: v.id("organizations"), invitationId: v.id("invitations") },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, MANAGEMENT_ROLES);
    const invitation = await ctx.db.get(args.invitationId);
    if (!invitation || invitation.organizationId !== args.organizationId) {
      throw new Error("Invitation not found in this organization");
    }
    await ctx.db.patch(args.invitationId, { status: "revoked" });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "INVITATION_REVOKED",
      targetType: "invitation",
      targetId: args.invitationId,
      metadata: { email: invitation.email },
    });
    return true;
  },
});
