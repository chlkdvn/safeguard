import {
  action, internalAction, internalMutation, internalQuery, mutation, query,
} from "./_generated/server.js";
import { internal } from "./_generated/api.js";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireMembership, notify, writeAudit } from "./lib/authz.js";
import { MANAGEMENT_ROLES } from "./lib/constants.js";
import {
  MICROSOFT_SCOPES, base64Url, getValidAccessToken, graphGet, graphRequest,
  microsoftConfig, missingMicrosoftConfig,
} from "./lib/graph.js";

function requireConfig(requireWebhook = false) {
  const missing = missingMicrosoftConfig(requireWebhook);
  if (missing.length > 0) {
    throw new Error(
      "Microsoft 365 integration is not configured yet. Ask your administrator to set: " +
        missing.join(", ") + " (Convex environment variables).",
    );
  }
  return microsoftConfig();
}

/** Connection status for the Email Integration page. */
export const status = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { role } = await requireMembership(ctx, args.organizationId);
    const mailboxes = await ctx.db
      .query("monitoredMailboxes")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    return {
      role,
      microsoftConfigured: missingMicrosoftConfig().length === 0,
      webhookConfigured: missingMicrosoftConfig(true).length === 0,
      aiConfigured: Boolean(process.env.GROQ_API_KEY),
      aiModel: process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile",
      bankingConfigured: Boolean(
        process.env.BANK_ENCRYPTION_KEY && process.env.BANK_FINGERPRINT_KEY,
      ),
      mailboxes: mailboxes.map((m) => ({
        _id: m._id,
        email: m.email,
        status: m.status,
        lastSyncAt: m.lastSyncAt ?? null,
        subscriptionExpiresAt: m.subscriptionExpiresAt ?? null,
        connectedAt: m.createdAt,
      })),
    };
  },
});

/**
 * Build the Microsoft authorization URL (authorization-code + PKCE).
 * Returns a URL the browser navigates to; the callback is an HTTP action.
 */
export const beginOAuth = action({
  args: { organizationId: v.id("organizations") },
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
    const cfg = requireConfig();
    const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
    const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge = base64Url(
      new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
    );
    await ctx.runMutation(internal.microsoftGraph.insertOAuthState, {
      state,
      organizationId: args.organizationId,
      userId,
      codeVerifier: verifier,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      response_type: "code",
      redirect_uri: cfg.redirectUri,
      response_mode: "query",
      scope: MICROSOFT_SCOPES,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      prompt: "select_account",
    });
    return `https://login.microsoftonline.com/${cfg.tenantId}/oauth2/v2.0/authorize?${params}`;
  },
});

export const insertOAuthState = internalMutation({
  args: {
    state: v.string(),
    organizationId: v.id("organizations"),
    userId: v.id("users"),
    codeVerifier: v.string(),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("oauthStates", args);
  },
});

export const getOAuthState = internalQuery({
  args: { state: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("oauthStates")
      .withIndex("by_state", (q) => q.eq("state", args.state))
      .unique();
  },
});

export const consumeOAuthState = internalMutation({
  args: { stateId: v.id("oauthStates") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.stateId);
  },
});

export const saveMailbox = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    microsoftUserId: v.string(),
    email: v.string(),
    tenantId: v.string(),
    tokensCiphertext: v.string(),
    tokensIv: v.string(),
    tokensAuthTag: v.string(),
    connectedBy: v.id("users"),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("monitoredMailboxes")
      .withIndex("by_provider_mailbox", (q) =>
        q.eq("provider", "microsoft").eq("microsoftUserId", args.microsoftUserId))
      .unique();
    let mailboxId;
    if (existing) {
      if (existing.organizationId !== args.organizationId) {
        throw new Error("This Microsoft mailbox is already connected to another organization");
      }
      mailboxId = existing._id;
      await ctx.db.patch(existing._id, {
        email: args.email,
        tenantId: args.tenantId,
        tokensCiphertext: args.tokensCiphertext,
        tokensIv: args.tokensIv,
        tokensAuthTag: args.tokensAuthTag,
        status: "connected",
        updatedAt: now,
      });
    } else {
      mailboxId = await ctx.db.insert("monitoredMailboxes", {
        organizationId: args.organizationId,
        provider: "microsoft",
        microsoftUserId: args.microsoftUserId,
        email: args.email,
        tenantId: args.tenantId,
        tokensCiphertext: args.tokensCiphertext,
        tokensIv: args.tokensIv,
        tokensAuthTag: args.tokensAuthTag,
        status: "connected",
        connectedBy: args.connectedBy,
        createdAt: now,
        updatedAt: now,
      });
    }
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: args.connectedBy,
      eventType: "MICROSOFT_ACCOUNT_CONNECTED",
      targetType: "monitoredMailbox",
      targetId: mailboxId,
      metadata: { email: args.email },
    });
    await notify(ctx, {
      organizationId: args.organizationId,
      type: "microsoft_connected",
      title: "Microsoft 365 mailbox connected",
      body: args.email,
      link: "/email-integration",
    });
    return mailboxId;
  },
});

export const saveTokens = internalMutation({
  args: {
    mailboxId: v.id("monitoredMailboxes"),
    ciphertext: v.string(),
    iv: v.string(),
    authTag: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.mailboxId, {
      tokensCiphertext: args.ciphertext,
      tokensIv: args.iv,
      tokensAuthTag: args.authTag,
      updatedAt: Date.now(),
    });
  },
});

export const saveSubscription = internalMutation({
  args: {
    mailboxId: v.id("monitoredMailboxes"),
    subscriptionId: v.optional(v.string()),
    subscriptionExpiresAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.mailboxId, {
      subscriptionId: args.subscriptionId,
      subscriptionExpiresAt: args.subscriptionExpiresAt,
      updatedAt: Date.now(),
    });
  },
});

export const markSync = internalMutation({
  args: { mailboxId: v.id("monitoredMailboxes") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.mailboxId, { lastSyncAt: Date.now(), updatedAt: Date.now() });
  },
});

export const markMailboxStatus = internalMutation({
  args: {
    mailboxId: v.id("monitoredMailboxes"),
    status: v.union(
      v.literal("connected"), v.literal("disconnected"),
      v.literal("expired"), v.literal("error"),
    ),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.mailboxId, { status: args.status, updatedAt: Date.now() });
    if (args.error) {
      const mailbox = await ctx.db.get(args.mailboxId);
      if (mailbox) {
        await writeAudit(ctx, {
          organizationId: mailbox.organizationId,
          eventType: "MICROSOFT_MAILBOX_ERROR",
          targetType: "monitoredMailbox",
          targetId: args.mailboxId,
          metadata: { error: args.error.slice(0, 300) },
          outcome: "failure",
        });
      }
    }
  },
});

export const disconnect = mutation({
  args: { organizationId: v.id("organizations"), mailboxId: v.id("monitoredMailboxes") },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, MANAGEMENT_ROLES);
    const mailbox = await ctx.db.get(args.mailboxId);
    if (!mailbox || mailbox.organizationId !== args.organizationId) {
      throw new Error("Mailbox not found in this organization");
    }
    await ctx.db.patch(args.mailboxId, {
      status: "disconnected",
      subscriptionId: undefined,
      subscriptionExpiresAt: undefined,
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "MICROSOFT_ACCOUNT_DISCONNECTED",
      targetType: "monitoredMailbox",
      targetId: args.mailboxId,
      metadata: { email: mailbox.email },
    });
    await notify(ctx, {
      organizationId: args.organizationId,
      type: "microsoft_disconnected",
      title: "Microsoft 365 mailbox disconnected",
      body: mailbox.email,
      link: "/email-integration",
    });
    return await ctx.db.get(args.mailboxId);
  },
});

export const mailboxById = internalQuery({
  args: { mailboxId: v.id("monitoredMailboxes") },
  handler: async (ctx, args) => await ctx.db.get(args.mailboxId),
});

export const mailboxBySubscription = internalQuery({
  args: { subscriptionId: v.string() },
  handler: async (ctx, args) => {
    const mailboxes = await ctx.db.query("monitoredMailboxes").collect();
    return mailboxes.find((m) => m.subscriptionId === args.subscriptionId) ?? null;
  },
});

export const connectedMailboxes = internalQuery({
  args: {},
  handler: async (ctx) => {
    const mailboxes = await ctx.db.query("monitoredMailboxes").collect();
    return mailboxes.filter((m) => m.status === "connected");
  },
});

export const messageRecorded = internalQuery({
  args: { organizationId: v.id("organizations"), graphMessageId: v.string() },
  handler: async (ctx, args) => {
    const record = await ctx.db
      .query("emailProcessingRecords")
      .withIndex("by_org_message", (q) =>
        q.eq("organizationId", args.organizationId).eq("graphMessageId", args.graphMessageId))
      .first();
    return Boolean(record);
  },
});

/** Keep Graph subscriptions alive; runs from cron. */
export const renewSubscriptions = internalAction({
  args: {},
  handler: async (ctx) => {
    if (missingMicrosoftConfig(true).length > 0) {
      return { skipped: "Microsoft integration not configured" };
    }
    const cfg = microsoftConfig();
    const mailboxes = await ctx.runQuery(internal.microsoftGraph.connectedMailboxes, {});
    const results = [];
    for (const mailbox of mailboxes) {
      try {
        const { accessToken, sealedTokens } = await getValidAccessToken(mailbox);
        if (sealedTokens) {
          await ctx.runMutation(internal.microsoftGraph.saveTokens, {
            mailboxId: mailbox._id, ...sealedTokens,
          });
        }
        const expiration = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        if (mailbox.subscriptionId) {
          const sub = await graphRequest(
            accessToken, "PATCH", `/subscriptions/${mailbox.subscriptionId}`,
            { expirationDateTime: expiration },
          );
          await ctx.runMutation(internal.microsoftGraph.saveSubscription, {
            mailboxId: mailbox._id,
            subscriptionId: sub.id,
            subscriptionExpiresAt: Date.parse(sub.expirationDateTime),
          });
          results.push({ mailbox: mailbox.email, renewed: true });
        } else {
          const sub = await graphRequest(accessToken, "POST", "/subscriptions", {
            changeType: "created",
            notificationUrl: cfg.webhookUrl,
            resource: "/me/messages",
            expirationDateTime: expiration,
            clientState: cfg.clientState,
          });
          await ctx.runMutation(internal.microsoftGraph.saveSubscription, {
            mailboxId: mailbox._id,
            subscriptionId: sub.id,
            subscriptionExpiresAt: Date.parse(sub.expirationDateTime),
          });
          results.push({ mailbox: mailbox.email, created: true });
        }
      } catch (error) {
        await ctx.runMutation(internal.microsoftGraph.markMailboxStatus, {
          mailboxId: mailbox._id,
          status: "error",
          error: String(error),
        });
        results.push({ mailbox: mailbox.email, error: String(error).slice(0, 200) });
      }
    }
    return results;
  },
});

/**
 * Fallback reconciliation: read recent messages directly so a missed webhook
 * cannot hide an email. Already-processed messages are skipped by id.
 */
export const reconcileMailboxes = internalAction({
  args: {},
  handler: async (ctx) => {
    const mailboxes = await ctx.runQuery(internal.microsoftGraph.connectedMailboxes, {});
    const results = [];
    for (const mailbox of mailboxes) {
      try {
        const { accessToken, sealedTokens } = await getValidAccessToken(mailbox);
        if (sealedTokens) {
          await ctx.runMutation(internal.microsoftGraph.saveTokens, {
            mailboxId: mailbox._id, ...sealedTokens,
          });
        }
        const data = await graphGet(
          accessToken,
          "/me/messages?$select=id,receivedDateTime&$top=25&$orderby=receivedDateTime desc",
        );
        let scheduled = 0;
        for (const message of data.value ?? []) {
          const recorded = await ctx.runQuery(internal.microsoftGraph.messageRecorded, {
            organizationId: mailbox.organizationId,
            graphMessageId: message.id,
          });
          if (recorded) continue;
          await ctx.scheduler.runAfter(0, internal.emailProcessing.processGraphMessage, {
            mailboxId: mailbox._id,
            graphMessageId: message.id,
          });
          scheduled++;
        }
        await ctx.runMutation(internal.microsoftGraph.markSync, { mailboxId: mailbox._id });
        results.push({ mailbox: mailbox.email, scheduled });
      } catch (error) {
        results.push({ mailbox: mailbox.email, error: String(error).slice(0, 200) });
      }
    }
    return results;
  },
});
