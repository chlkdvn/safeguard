import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server.js";
import { internal } from "./_generated/api.js";
import { encryptPayload } from "./lib/crypto.js";
import { MICROSOFT_SCOPES, microsoftConfig } from "./lib/graph.js";

const http = httpRouter();

const json = (payload, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });

http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async () => json({ ok: true, service: "safeguard" })),
});

/**
 * Microsoft OAuth redirect target. State + PKCE verifier were created by the
 * authenticated `microsoftGraph.beginOAuth` action; the state is single-use.
 */
http.route({
  path: "/microsoft/oauth/callback",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const siteUrl = process.env.SITE_URL || "http://localhost:5173";
    const back = (params) =>
      Response.redirect(`${siteUrl}/app/email-integration?${new URLSearchParams(params)}`, 302);

    const oauthError = url.searchParams.get("error");
    if (oauthError) {
      return back({
        microsoft: "error",
        reason: (url.searchParams.get("error_description") || oauthError).slice(0, 200),
      });
    }
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state) return back({ microsoft: "error", reason: "Missing code or state" });

    const stored = await ctx.runQuery(internal.microsoftGraph.getOAuthState, { state });
    if (!stored || stored.expiresAt < Date.now()) {
      return back({ microsoft: "error", reason: "Invalid or expired OAuth state" });
    }
    await ctx.runMutation(internal.microsoftGraph.consumeOAuthState, { stateId: stored._id });

    const cfg = microsoftConfig();
    if (!cfg.clientId || !cfg.clientSecret || !cfg.redirectUri) {
      return back({ microsoft: "error", reason: "Microsoft integration is not configured" });
    }
    const tokenResponse = await fetch(
      `https://login.microsoftonline.com/${cfg.tenantId}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          code,
          redirect_uri: cfg.redirectUri,
          grant_type: "authorization_code",
          code_verifier: stored.codeVerifier,
          scope: MICROSOFT_SCOPES,
        }),
      },
    );
    if (!tokenResponse.ok) {
      const text = await tokenResponse.text().catch(() => "");
      return back({
        microsoft: "error",
        reason: `Token exchange failed (${tokenResponse.status}) ${text.slice(0, 120)}`,
      });
    }
    const tokens = await tokenResponse.json();
    const profileResponse = await fetch(
      "https://graph.microsoft.com/v1.0/me?$select=id,mail,userPrincipalName,displayName",
      { headers: { Authorization: `Bearer ${tokens.access_token}` } },
    );
    const profile = profileResponse.ok ? await profileResponse.json() : {};
    const email = profile.mail || profile.userPrincipalName || "unknown@microsoft";
    const sealed = await encryptPayload({
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
    });
    const mailboxId = await ctx.runMutation(internal.microsoftGraph.saveMailbox, {
      organizationId: stored.organizationId,
      microsoftUserId: profile.id || email,
      email,
      tenantId: cfg.tenantId,
      tokensCiphertext: sealed.ciphertext,
      tokensIv: sealed.iv,
      tokensAuthTag: sealed.authTag,
      connectedBy: stored.userId,
    });

    // Change-notification subscription (needs a public HTTPS webhook URL).
    if (cfg.webhookUrl && cfg.clientState) {
      try {
        const subResponse = await fetch("https://graph.microsoft.com/v1.0/subscriptions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${tokens.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            changeType: "created",
            notificationUrl: cfg.webhookUrl,
            resource: "/me/messages",
            expirationDateTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            clientState: cfg.clientState,
          }),
        });
        if (subResponse.ok) {
          const subscription = await subResponse.json();
          await ctx.runMutation(internal.microsoftGraph.saveSubscription, {
            mailboxId,
            subscriptionId: subscription.id,
            subscriptionExpiresAt: Date.parse(subscription.expirationDateTime),
          });
        }
      } catch {
        // The cron renewal will create the subscription if this failed.
      }
    }
    return back({ microsoft: "connected" });
  }),
});

/**
 * Microsoft Graph change notifications.
 * - Subscription validation echoes the validationToken.
 * - Notifications must carry our secret clientState.
 * - The notification is only a pointer: the message is fetched from Graph in
 *   a scheduled action, and duplicates are de-duplicated by message id.
 */
http.route({
  path: "/microsoft/graph/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const validationToken = url.searchParams.get("validationToken");
    if (validationToken) {
      return new Response(validationToken, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    let payload;
    try {
      payload = await request.json();
    } catch {
      return json({ error: "invalid body" }, 400);
    }
    const notifications = Array.isArray(payload?.value) ? payload.value : [];
    const expectedState = process.env.MICROSOFT_CLIENT_STATE;
    if (!expectedState || notifications.some((n) => n.clientState !== expectedState)) {
      return json({ error: "invalid client state" }, 403);
    }
    let scheduled = 0;
    for (const notification of notifications) {
      if (notification.changeType !== "created") continue;
      if (notification.lifecycleEvent) continue;
      const messageId = notification.resourceData?.id;
      if (!messageId || !notification.subscriptionId) continue;
      const mailbox = await ctx.runQuery(internal.microsoftGraph.mailboxBySubscription, {
        subscriptionId: notification.subscriptionId,
      });
      if (!mailbox) continue;
      await ctx.scheduler.runAfter(0, internal.emailProcessing.processGraphMessage, {
        mailboxId: mailbox._id,
        graphMessageId: messageId,
      });
      scheduled++;
    }
    return json({ accepted: true, scheduled }, 202);
  }),
});

export default http;
