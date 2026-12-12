// Microsoft Graph / identity helpers shared by actions and HTTP actions.
// Tokens are only ever decrypted inside the Convex backend.

import { decryptPayload, encryptPayload } from "./crypto.js";

export const GRAPH_BASE = "https://graph.microsoft.com/v1.0";
export const MICROSOFT_SCOPES = "offline_access openid profile User.Read Mail.Read";

export const MICROSOFT_CONFIG_KEYS = [
  "MICROSOFT_CLIENT_ID",
  "MICROSOFT_CLIENT_SECRET",
  "MICROSOFT_TENANT_ID",
  "MICROSOFT_REDIRECT_URI",
  "MICROSOFT_WEBHOOK_URL",
  "MICROSOFT_CLIENT_STATE",
];

export function microsoftConfig() {
  return {
    clientId: process.env.MICROSOFT_CLIENT_ID,
    clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
    tenantId: process.env.MICROSOFT_TENANT_ID || "common",
    redirectUri: process.env.MICROSOFT_REDIRECT_URI,
    webhookUrl: process.env.MICROSOFT_WEBHOOK_URL,
    clientState: process.env.MICROSOFT_CLIENT_STATE,
  };
}

export function missingMicrosoftConfig(requireWebhook = false) {
  const cfg = microsoftConfig();
  const required = ["clientId", "clientSecret", "redirectUri"];
  if (requireWebhook) required.push("webhookUrl", "clientState");
  return required.filter((key) => !cfg[key]);
}

export function base64Url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Decrypt mailbox tokens, refreshing them with Microsoft when expired. */
export async function getValidAccessToken(mailbox) {
  const tokens = await decryptPayload({
    ciphertext: mailbox.tokensCiphertext,
    iv: mailbox.tokensIv,
    authTag: mailbox.tokensAuthTag,
  });
  if (tokens.expiresAt && tokens.expiresAt > Date.now() + 60_000) {
    return { accessToken: tokens.accessToken, sealedTokens: null };
  }
  const cfg = microsoftConfig();
  if (!cfg.clientId || !cfg.clientSecret || !tokens.refreshToken) {
    throw new Error("Microsoft token expired and cannot be refreshed (missing credentials or refresh token)");
  }
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: "refresh_token",
    refresh_token: tokens.refreshToken,
    scope: MICROSOFT_SCOPES,
  });
  const response = await fetch(
    `https://login.microsoftonline.com/${cfg.tenantId}/oauth2/v2.0/token`,
    { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body },
  );
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Microsoft token refresh failed (${response.status}): ${text.slice(0, 200)}`);
  }
  const data = await response.json();
  const updated = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || tokens.refreshToken,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return { accessToken: updated.accessToken, sealedTokens: await encryptPayload(updated) };
}

export async function graphGet(accessToken, path) {
  const response = await fetch(`${GRAPH_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Microsoft Graph ${response.status}: ${text.slice(0, 300)}`);
  }
  return await response.json();
}

export async function graphRequest(accessToken, method, path, body) {
  const response = await fetch(`${GRAPH_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text().catch(() => "");
  if (!response.ok) {
    throw new Error(`Microsoft Graph ${method} ${path} failed (${response.status}): ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

/** Plain text from an HTML email body. */
export function stripHtml(html) {
  return String(html ?? "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
