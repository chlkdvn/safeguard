import {
  action, internalAction, internalMutation, internalQuery, query,
} from "./_generated/server.js";
import { internal } from "./_generated/api.js";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  extractBankDetails, matchSupplierBySender, matchSupplierText, normalizeAccount,
} from "./lib/bankExtraction.js";
import { maskAccount, maskIban } from "./lib/masking.js";
import { encryptPayload, fingerprintValue } from "./lib/crypto.js";
import { refreshSupplierPayments } from "./lib/payments.js";
import { notify, requireMembership, writeAudit } from "./lib/authz.js";
import { analyzeEmailWithAi } from "./aiMonitor.js";
import { getValidAccessToken, graphGet, stripHtml } from "./lib/graph.js";

const MAX_BODY = 50_000;
const ALLOWED_INGEST_ROLES = ["owner", "admin", "finance_manager", "accountant"];

/**
 * Ingest a TEST FIXTURE email (clearly labelled, never mixed with Graph mail).
 * Runs the real extraction + AI monitoring + bank-change detection pipeline.
 */
export const ingestTestEmail = action({
  args: {
    organizationId: v.id("organizations"),
    subject: v.string(),
    sender: v.string(),
    bodyText: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const membership = await ctx.runQuery(internal.memberships.membershipForUser, {
      organizationId: args.organizationId,
      userId,
    });
    if (!membership || !ALLOWED_INGEST_ROLES.includes(membership.role)) {
      throw new Error("Insufficient permissions for this action");
    }
    if (!args.subject.trim() || !args.sender.trim() || !args.bodyText.trim()) {
      throw new Error("Subject, sender and body are required");
    }
    if (args.bodyText.length > MAX_BODY) throw new Error("Email body is too long");
    return await processIncomingEmail(ctx, {
      organizationId: args.organizationId,
      source: "test_fixture",
      subject: args.subject.trim().slice(0, 500),
      sender: args.sender.trim().slice(0, 320),
      bodyText: args.bodyText,
      receivedAt: Date.now(),
    });
  },
});

/** Entry point from the Microsoft Graph webhook / reconciliation. */
export const processGraphMessage = internalAction({
  args: { mailboxId: v.id("monitoredMailboxes"), graphMessageId: v.string() },
  handler: async (ctx, args) => {
    const mailbox = await ctx.runQuery(internal.microsoftGraph.mailboxById, {
      mailboxId: args.mailboxId,
    });
    if (!mailbox || mailbox.status !== "connected") return { skipped: "mailbox not connected" };
    const token = await getValidAccessToken(mailbox);
    if (token.sealedTokens) {
      await ctx.runMutation(internal.microsoftGraph.saveTokens, {
        mailboxId: mailbox._id, ...token.sealedTokens,
      });
    }
    const message = await graphGet(
      token.accessToken,
      `/me/messages/${encodeURIComponent(args.graphMessageId)}` +
        `?$select=id,internetMessageId,subject,from,receivedDateTime,body`,
    );
    const bodyText = stripHtml(message.body?.content ?? "").slice(0, MAX_BODY);
    const sender = message.from?.emailAddress?.address ?? "unknown@unknown";
    const result = await processIncomingEmail(ctx, {
      organizationId: mailbox.organizationId,
      source: "microsoft_graph",
      mailboxId: mailbox._id,
      graphMessageId: message.id,
      internetMessageId: message.internetMessageId,
      subject: (message.subject ?? "(no subject)").slice(0, 500),
      sender: sender.slice(0, 320),
      bodyText,
      receivedAt: message.receivedDateTime ? Date.parse(message.receivedDateTime) : Date.now(),
    });
    await ctx.runMutation(internal.microsoftGraph.markSync, { mailboxId: mailbox._id });
    return result;
  },
});

/** Shared pipeline used by both fixture ingestion and Graph mail. */
async function processIncomingEmail(ctx, params) {
  const recordId = await ctx.runMutation(internal.emailProcessing.insertRecord, params);
  if (!recordId) return { deduplicated: true };
  try {
    const extraction = extractBankDetails(`${params.subject}\n${params.bodyText}`);
    const ai = await analyzeEmailWithAi({
      subject: params.subject,
      sender: params.sender,
      bodyText: params.bodyText,
    });

    const canonical = extraction.accountNumber
      ? normalizeAccount(extraction.accountNumber)
      : extraction.iban
        ? normalizeAccount(extraction.iban)
        : "";
    const accountFingerprint = canonical ? await fingerprintValue(canonical) : "";
    const ibanFingerprint = extraction.iban
      ? await fingerprintValue(normalizeAccount(extraction.iban))
      : "";

    let aiAccountMasked;
    let aiAccountFingerprint;
    const aiAccount = ai?.bankDetails?.accountNumber;
    if (aiAccount && normalizeAccount(aiAccount).length >= 8) {
      aiAccountFingerprint = await fingerprintValue(normalizeAccount(aiAccount));
      aiAccountMasked = maskAccount(normalizeAccount(aiAccount));
    }

    const sealed = extraction.hasBankDetails
      ? await encryptPayload({
          accountNumber: extraction.accountNumber,
          iban: extraction.iban,
        })
      : undefined;

    await ctx.runMutation(internal.emailProcessing.applyDetection, {
      recordId,
      extraction,
      ai,
      accountFingerprint,
      ibanFingerprint,
      aiAccountMasked,
      aiAccountFingerprint,
      sealed,
    });
    return await ctx.runQuery(internal.emailProcessing.getRecordInternal, { recordId });
  } catch (error) {
    await ctx.runMutation(internal.emailProcessing.markError, {
      recordId,
      error: String(error).slice(0, 500),
    });
    throw error;
  }
}

export const insertRecord = internalMutation({
  args: {
    organizationId: v.id("organizations"),
    source: v.union(v.literal("microsoft_graph"), v.literal("test_fixture")),
    mailboxId: v.optional(v.id("monitoredMailboxes")),
    graphMessageId: v.optional(v.string()),
    internetMessageId: v.optional(v.string()),
    subject: v.string(),
    sender: v.string(),
    bodyText: v.string(),
    receivedAt: v.number(),
  },
  handler: async (ctx, args) => {
    if (args.graphMessageId) {
      const existing = await ctx.db
        .query("emailProcessingRecords")
        .withIndex("by_org_message", (q) =>
          q.eq("organizationId", args.organizationId).eq("graphMessageId", args.graphMessageId))
        .first();
      if (existing) return null; // webhook retry / duplicate notification
    }
    const suppliers = await ctx.db
      .query("suppliers")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    let supplierId;
    const bySender = matchSupplierBySender(args.sender, suppliers);
    if (bySender) {
      supplierId = bySender._id;
    } else {
      const matches = matchSupplierText(`${args.subject}\n${args.bodyText}`, suppliers);
      if (matches.length === 1) supplierId = matches[0].supplier._id;
    }
    return await ctx.db.insert("emailProcessingRecords", {
      organizationId: args.organizationId,
      mailboxId: args.mailboxId,
      source: args.source,
      graphMessageId: args.graphMessageId,
      internetMessageId: args.internetMessageId,
      subject: args.subject,
      sender: args.sender,
      receivedAt: args.receivedAt,
      bodyText: args.bodyText,
      supplierId,
      status: "pending",
      createdAt: Date.now(),
    });
  },
});

export const markError = internalMutation({
  args: { recordId: v.id("emailProcessingRecords"), error: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.recordId, {
      status: "error", error: args.error, processedAt: Date.now(),
    });
  },
});

export const getRecordInternal = internalQuery({
  args: { recordId: v.id("emailProcessingRecords") },
  handler: async (ctx, args) => {
    const record = await ctx.db.get(args.recordId);
    if (!record) return null;
    return {
      recordId: record._id,
      status: record.status,
      caseId: record.caseId ?? null,
      alertId: record.alertId ?? null,
      supplierId: record.supplierId ?? null,
    };
  },
});

/**
 * Deterministic detection over one processed email. Creates cases, alerts,
 * notifications and payment holds. AI can escalate to manual review but can
 * never mark an email safe or promote bank details.
 */
export const applyDetection = internalMutation({
  args: {
    recordId: v.id("emailProcessingRecords"),
    extraction: v.any(),
    ai: v.any(),
    accountFingerprint: v.string(),
    ibanFingerprint: v.string(),
    aiAccountMasked: v.optional(v.string()),
    aiAccountFingerprint: v.optional(v.string()),
    sealed: v.optional(v.object({
      ciphertext: v.string(), iv: v.string(), authTag: v.string(),
    })),
  },
  handler: async (ctx, args) => {
    const record = await ctx.db.get(args.recordId);
    if (!record) throw new Error("Email record not found");
    if (record.status !== "pending") return { recordId: record._id, status: record.status };
    const { organizationId } = record;
    const extraction = args.extraction ?? {};
    const ai = args.ai ?? {};
    const now = Date.now();

    const aiAvailable = Boolean(ai.available && !ai.error);
    const aiHigh = aiAvailable && (ai.riskLevel === "high" || ai.riskLevel === "critical");
    const aiSuspicious = aiAvailable &&
      (aiHigh || ai.classification === "bank_change" || ai.classification === "suspicious");

    let status = "processed";
    let alertId;
    let caseId;

    const createAlert = async (fields) => {
      alertId = await ctx.db.insert("securityAlerts", {
        organizationId,
        status: "new",
        createdAt: now,
        updatedAt: now,
        ...fields,
      });
      return alertId;
    };
    const audit = async (metadata) => {
      await writeAudit(ctx, {
        organizationId,
        actorId: undefined,
        actorName: "SafeGuard email monitor",
        eventType: "EMAIL_PROCESSED",
        targetType: "emailProcessingRecord",
        targetId: record._id,
        metadata,
      });
    };

    if (!record.supplierId) {
      if (extraction.hasPaymentLanguage || aiSuspicious) {
        status = "flagged";
        await createAlert({
          title: "Payment instructions from an unknown supplier",
          category: "unknown_supplier_payment",
          severity: aiHigh ? "critical" : "warning",
          emailId: record._id,
          description:
            `Email from ${record.sender} (${record.subject}) contains payment language ` +
            "but matches no supplier on file." +
            (aiAvailable && ai.summary ? ` AI: ${ai.summary}` : ""),
          recommendedAction:
            "Register the supplier with verified bank details before any payment, or confirm the sender is legitimate.",
        });
      }
      await ctx.db.patch(record._id, {
        extraction, aiAnalysis: ai, status, alertId, processedAt: now,
      });
      await audit({ supplierMatched: false, status, aiRisk: ai.riskLevel ?? "n/a" });
      return { recordId: record._id, status, alertId: alertId ?? null, caseId: null };
    }

    const supplier = await ctx.db.get(record.supplierId);
    const verifiedAccounts = (await ctx.db
      .query("supplierBankAccounts")
      .withIndex("by_supplier", (q) => q.eq("supplierId", record.supplierId))
      .collect()).filter((a) => a.status === "verified");

    const matchedAccount = verifiedAccounts.find(
      (a) =>
        (args.accountFingerprint && a.accountFingerprint === args.accountFingerprint) ||
        (args.ibanFingerprint && a.ibanFingerprint === args.ibanFingerprint),
    );
    const primary = verifiedAccounts.find((a) => a.isPrimary) ?? verifiedAccounts[0] ?? null;

    const aiDisagrees =
      Boolean(args.aiAccountFingerprint) &&
      Boolean(args.accountFingerprint) &&
      args.aiAccountFingerprint !== args.accountFingerprint;

    const aiFoundAccountOnly =
      Boolean(args.aiAccountFingerprint) && !args.accountFingerprint;

    // --- no extractable bank details -----------------------------------
    if (!extraction.hasBankDetails) {
      const possibleChange =
        (extraction.hasChangeLanguage && extraction.hasPaymentLanguage) ||
        aiSuspicious ||
        aiFoundAccountOnly;
      if (possibleChange) {
        status = "manual_review";
        await createAlert({
          title: "Possible bank change without extractable details",
          category: "low_confidence_extraction",
          severity: "warning",
          supplierId: record.supplierId,
          emailId: record._id,
          description:
            "The email talks about payment/bank changes but no account details could be " +
            "extracted deterministically." +
            (aiFoundAccountOnly ? ` AI suggests account ${args.aiAccountMasked}.` : "") +
            (aiAvailable && ai.summary ? ` AI: ${ai.summary}` : ""),
          recommendedAction:
            "Review the original email manually and contact the supplier on a known number before acting.",
        });
      }
      await ctx.db.patch(record._id, {
        extraction, aiAnalysis: ai, status, alertId, processedAt: now,
      });
      await audit({
        supplierId: record.supplierId, status,
        bankDetailsExtracted: false, aiRisk: ai.riskLevel ?? "n/a",
      });
      return { recordId: record._id, status, alertId: alertId ?? null, caseId: null };
    }

    // --- bank details present and matched a verified account ------------
    if (matchedAccount) {
      const bankNameDiffers =
        extraction.bankName &&
        matchedAccount.bankName &&
        extraction.bankName.trim().toLowerCase() !== matchedAccount.bankName.trim().toLowerCase();
      const swiftDiffers =
        extraction.swift && matchedAccount.swift && extraction.swift !== matchedAccount.swift;
      if (bankNameDiffers || swiftDiffers) {
        status = "flagged";
        await createAlert({
          title: "Bank name/SWIFT differs from verified account",
          category: "bank_identity_mismatch",
          severity: "warning",
          supplierId: record.supplierId,
          emailId: record._id,
          description:
            `Account number matches the verified account for ${supplier?.name}, but ` +
            `${bankNameDiffers ? `bank name (“${extraction.bankName}” vs “${matchedAccount.bankName}”) ` : ""}` +
            `${swiftDiffers ? `SWIFT (“${extraction.swift}” vs “${matchedAccount.swift}”) ` : ""}` +
            "differs. This can indicate a spoofed supplier email.",
          recommendedAction:
            "Confirm with the supplier through a known channel that the email is genuine.",
        });
      } else if (aiHigh) {
        status = "manual_review";
        await createAlert({
          title: "AI flagged a supplier email using a verified account",
          category: "ai_suspicious",
          severity: "warning",
          supplierId: record.supplierId,
          emailId: record._id,
          description:
            `Account matches verified details, but AI rated this email ${ai.riskLevel}. ` +
            (ai.summary ? `AI: ${ai.summary}` : ""),
          recommendedAction: "Review manually; AI is advisory and cannot block or clear payments.",
        });
      }
      await ctx.db.patch(record._id, {
        extraction, aiAnalysis: ai, status, alertId, processedAt: now,
      });
      await audit({
        supplierId: record.supplierId, status, matchedVerifiedAccount: true,
        aiRisk: ai.riskLevel ?? "n/a",
      });
      return { recordId: record._id, status, alertId: alertId ?? null, caseId: null };
    }

    // --- bank details differ from everything verified -------------------
    const accountMasked = extraction.accountNumber
      ? maskAccount(extraction.accountNumber)
      : maskIban(extraction.iban);
    const ibanMasked = extraction.iban ? maskIban(extraction.iban) : "";
    const proposedBankName = extraction.bankName || ai?.bankDetails?.bankName || "";
    const proposedHolder = extraction.accountHolder || ai?.bankDetails?.accountHolder || "";

    if (!args.sealed) {
      throw new Error("Missing encrypted payload for proposed bank details");
    }

    const lowConfidence = extraction.confidence < 30 || extraction.ambiguous || aiDisagrees;
    const hasTrustedAccount = Boolean(primary);
    const detectionReason = hasTrustedAccount
      ? `Proposed account ${accountMasked} does not match any verified account for this supplier.`
      : "Supplier has no verified bank account on file; email supplied new bank details.";
    const severity = lowConfidence ? "warning" : "critical";

    caseId = await ctx.db.insert("bankChangeCases", {
      organizationId,
      supplierId: record.supplierId,
      sourceEmailId: record._id,
      previousBankAccountId: primary?._id,
      proposed: {
        bankName: proposedBankName,
        accountHolder: proposedHolder,
        accountMasked,
        ibanMasked,
        swift: extraction.swift || "",
        accountFingerprint: args.accountFingerprint,
        ibanFingerprint: args.ibanFingerprint,
      },
      proposedCiphertext: args.sealed.ciphertext,
      proposedIv: args.sealed.iv,
      proposedAuthTag: args.sealed.authTag,
      detectionReason,
      confidence: extraction.confidence,
      status: "open",
      reviewers: [],
      createdAt: now,
      updatedAt: now,
    });

    await createAlert({
      title: hasTrustedAccount
        ? "Supplier bank account changed"
        : "Bank details received for unverified supplier",
      category: hasTrustedAccount ? "supplier_bank_changed" : "unverified_supplier_bank",
      severity,
      supplierId: record.supplierId,
      emailId: record._id,
      caseId,
      description:
        `${detectionReason} ` +
        (primary ? `Previous: ${primary.bankName} · ${primary.accountNumberMasked}. ` : "") +
        `New: ${proposedBankName || "unknown bank"} · ${accountMasked}. ` +
        `Confidence ${extraction.confidence}/100.` +
        (aiDisagrees
          ? ` AI extracted a different account (${args.aiAccountMasked}) -- manual review required.`
          : "") +
        (aiAvailable && ai.summary ? ` AI: ${ai.summary}` : ""),
      recommendedAction:
        "Do not pay the new account. Contact the supplier on a number already on file, " +
        "then confirm or reject the change in Bank Verification.",
    });

    if (supplier) {
      if (hasTrustedAccount && !lowConfidence && supplier.status !== "suspended") {
        await ctx.db.patch(record.supplierId, { status: "bank_under_review", updatedAt: now });
      } else if (!hasTrustedAccount && supplier.status === "unverified") {
        await ctx.db.patch(record.supplierId, { status: "pending_verification", updatedAt: now });
      }
    }
    await refreshSupplierPayments(ctx, record.supplierId);

    status = "flagged";
    await ctx.db.patch(record._id, {
      extraction, aiAnalysis: ai, status, alertId, caseId, processedAt: now,
    });
    await notify(ctx, {
      organizationId,
      type: "bank_change_detected",
      title: severity === "critical"
        ? `Bank change detected for ${supplier?.name ?? "supplier"}`
        : `Uncertain bank details for ${supplier?.name ?? "supplier"}`,
      body: `${accountMasked} -- verification required before any payment.`,
      link: "/bank-verification",
    });
    await audit({
      supplierId: record.supplierId, status, caseId, alertId,
      accountMasked, confidence: extraction.confidence, severity,
      aiRisk: ai.riskLevel ?? "n/a",
    });
    return { recordId: record._id, status, alertId, caseId };
  },
});

/** Recent processed mail for the Email Integration screen. */
export const listRecent = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    const { role } = await requireMembership(ctx, args.organizationId);
    const records = await ctx.db
      .query("emailProcessingRecords")
      .withIndex("by_org_received", (q) => q.eq("organizationId", args.organizationId))
      .order("desc")
      .take(25);
    return await Promise.all(records.map(async (r) => {
      const supplier = r.supplierId ? await ctx.db.get(r.supplierId) : null;
      return {
        _id: r._id,
        subject: r.subject,
        sender: r.sender,
        source: r.source,
        status: r.status,
        receivedAt: r.receivedAt,
        supplierName: supplier?.name ?? null,
        confidence: r.extraction?.confidence ?? null,
        aiRisk: r.aiAnalysis?.riskLevel ?? null,
        aiAvailable: Boolean(r.aiAnalysis?.available),
        caseId: r.caseId ?? null,
        alertId: r.alertId ?? null,
        role,
      };
    }));
  },
});
