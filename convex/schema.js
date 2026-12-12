import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const role = v.union(
  v.literal("owner"),
  v.literal("admin"),
  v.literal("finance_manager"),
  v.literal("accountant"),
  v.literal("viewer"),
);

const supplierStatus = v.union(
  v.literal("unverified"),
  v.literal("pending_verification"),
  v.literal("verified"),
  v.literal("suspended"),
  v.literal("bank_under_review"),
);

const paymentStatus = v.union(
  v.literal("draft"),
  v.literal("pending_approval"),
  v.literal("under_review"),
  v.literal("on_hold"),
  v.literal("rejected"),
  v.literal("approved"),
  v.literal("cancelled"),
);

const alertSeverity = v.union(v.literal("critical"), v.literal("warning"), v.literal("info"));
const alertStatus = v.union(
  v.literal("new"), v.literal("investigating"), v.literal("resolved"), v.literal("dismissed"),
);

export default defineSchema({
  // Application profile for a Convex Auth account (the auth component owns
  // credentials and sessions; this row holds our own data).
  users: defineTable({
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    createdAt: v.optional(v.number()),
  }),

  organizations: defineTable({
    name: v.string(),
    businessEmail: v.string(),
    country: v.string(),
    businessType: v.string(),
    companySize: v.optional(v.string()),
    isDemo: v.boolean(),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  }),

  memberships: defineTable({
    organizationId: v.id("organizations"),
    userId: v.id("users"),
    role,
    invitedBy: v.optional(v.id("users")),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_organization", ["organizationId"])
    .index("by_user_organization", ["userId", "organizationId"]),

  invitations: defineTable({
    organizationId: v.id("organizations"),
    email: v.string(),
    role,
    tokenHash: v.string(),
    status: v.union(
      v.literal("pending"), v.literal("accepted"), v.literal("revoked"), v.literal("expired"),
    ),
    invitedBy: v.id("users"),
    acceptedBy: v.optional(v.id("users")),
    expiresAt: v.number(),
    createdAt: v.number(),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_organization", ["organizationId"])
    .index("by_email", ["email"]),

  suppliers: defineTable({
    organizationId: v.id("organizations"),
    name: v.string(),
    nameKey: v.string(),
    emailAddresses: v.array(v.string()),
    country: v.string(),
    currency: v.string(),
    status: supplierStatus,
    notes: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization", ["organizationId"])
    .index("by_org_nameKey", ["organizationId", "nameKey"]),

  supplierBankAccounts: defineTable({
    organizationId: v.id("organizations"),
    supplierId: v.id("suppliers"),
    bankName: v.string(),
    accountHolder: v.string(),
    accountNumberMasked: v.string(),
    ibanMasked: v.optional(v.string()),
    swift: v.optional(v.string()),
    // Keyed HMAC-SHA256 fingerprints for comparison without decryption.
    accountFingerprint: v.string(),
    ibanFingerprint: v.optional(v.string()),
    // AES-256-GCM encrypted { accountNumber, iban } payload.
    ciphertext: v.string(),
    iv: v.string(),
    authTag: v.string(),
    status: v.union(
      v.literal("pending"), v.literal("verified"), v.literal("rejected"), v.literal("superseded"),
    ),
    isPrimary: v.boolean(),
    verifiedBy: v.optional(v.id("users")),
    verifiedAt: v.optional(v.number()),
    verificationMethod: v.optional(v.string()),
    verificationNotes: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_supplier", ["supplierId"])
    .index("by_organization", ["organizationId"])
    .index("by_org_fingerprint", ["organizationId", "accountFingerprint"]),

  bankChangeCases: defineTable({
    organizationId: v.id("organizations"),
    supplierId: v.id("suppliers"),
    sourceEmailId: v.optional(v.id("emailProcessingRecords")),
    previousBankAccountId: v.optional(v.id("supplierBankAccounts")),
    proposed: v.object({
      bankName: v.string(),
      accountHolder: v.string(),
      accountMasked: v.string(),
      ibanMasked: v.string(),
      swift: v.string(),
      accountFingerprint: v.string(),
      ibanFingerprint: v.string(),
    }),
    // Encrypted full proposed details, promoted to trusted only after review.
    proposedCiphertext: v.string(),
    proposedIv: v.string(),
    proposedAuthTag: v.string(),
    detectionReason: v.string(),
    confidence: v.number(),
    status: v.union(
      v.literal("open"),
      v.literal("under_investigation"),
      v.literal("confirmed"),
      v.literal("rejected"),
      v.literal("suspended"),
    ),
    assignedTo: v.optional(v.id("users")),
    reviewers: v.array(v.id("users")),
    resolutionNotes: v.optional(v.string()),
    resolvedBy: v.optional(v.id("users")),
    resolvedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization", ["organizationId"])
    .index("by_org_status", ["organizationId", "status"])
    .index("by_supplier", ["supplierId"]),

  monitoredMailboxes: defineTable({
    organizationId: v.id("organizations"),
    provider: v.literal("microsoft"),
    microsoftUserId: v.string(),
    email: v.string(),
    tenantId: v.string(),
    tokensCiphertext: v.string(),
    tokensIv: v.string(),
    tokensAuthTag: v.string(),
    status: v.union(
      v.literal("connected"), v.literal("disconnected"), v.literal("expired"), v.literal("error"),
    ),
    lastSyncAt: v.optional(v.number()),
    subscriptionId: v.optional(v.string()),
    subscriptionExpiresAt: v.optional(v.number()),
    connectedBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization", ["organizationId"])
    .index("by_provider_mailbox", ["provider", "microsoftUserId"]),

  emailProcessingRecords: defineTable({
    organizationId: v.id("organizations"),
    mailboxId: v.optional(v.id("monitoredMailboxes")),
    source: v.union(v.literal("microsoft_graph"), v.literal("test_fixture")),
    graphMessageId: v.optional(v.string()),
    internetMessageId: v.optional(v.string()),
    subject: v.string(),
    sender: v.string(),
    receivedAt: v.number(),
    bodyText: v.string(),
    supplierId: v.optional(v.id("suppliers")),
    extraction: v.optional(v.any()),
    aiAnalysis: v.optional(v.any()),
    status: v.union(
      v.literal("pending"),
      v.literal("processed"),
      v.literal("flagged"),
      v.literal("manual_review"),
      v.literal("ignored"),
      v.literal("error"),
    ),
    caseId: v.optional(v.id("bankChangeCases")),
    alertId: v.optional(v.id("securityAlerts")),
    error: v.optional(v.string()),
    processedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_organization", ["organizationId"])
    .index("by_org_message", ["organizationId", "graphMessageId"])
    .index("by_org_received", ["organizationId", "receivedAt"]),

  securityAlerts: defineTable({
    organizationId: v.id("organizations"),
    title: v.string(),
    category: v.string(),
    severity: alertSeverity,
    supplierId: v.optional(v.id("suppliers")),
    emailId: v.optional(v.id("emailProcessingRecords")),
    paymentRequestId: v.optional(v.id("paymentRequests")),
    caseId: v.optional(v.id("bankChangeCases")),
    description: v.string(),
    recommendedAction: v.string(),
    status: alertStatus,
    assignedTo: v.optional(v.id("users")),
    resolutionNotes: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_organization", ["organizationId"])
    .index("by_org_status", ["organizationId", "status"])
    .index("by_org_created", ["organizationId", "createdAt"]),

  paymentRequests: defineTable({
    organizationId: v.id("organizations"),
    supplierId: v.id("suppliers"),
    invoiceNumber: v.string(),
    amount: v.string(),
    currency: v.string(),
    description: v.optional(v.string()),
    requestedBankMasked: v.string(),
    requestedBankFingerprint: v.string(),
    bankAccountId: v.optional(v.id("supplierBankAccounts")),
    bankVerified: v.boolean(),
    dueDate: v.optional(v.string()),
    status: paymentStatus,
    holdReasons: v.array(v.string()),
    submittedBy: v.id("users"),
    approvalsRequired: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
    approvedAt: v.optional(v.number()),
    rejectedAt: v.optional(v.number()),
    rejectReason: v.optional(v.string()),
  })
    .index("by_organization", ["organizationId"])
    .index("by_org_status", ["organizationId", "status"])
    .index("by_supplier", ["supplierId"]),

  paymentApprovals: defineTable({
    organizationId: v.id("organizations"),
    paymentRequestId: v.id("paymentRequests"),
    userId: v.id("users"),
    decision: v.union(v.literal("approved"), v.literal("rejected")),
    comment: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_payment", ["paymentRequestId"])
    .index("by_organization", ["organizationId"]),

  auditLogs: defineTable({
    organizationId: v.id("organizations"),
    actorId: v.optional(v.id("users")),
    actorName: v.optional(v.string()),
    eventType: v.string(),
    targetType: v.optional(v.string()),
    targetId: v.optional(v.string()),
    metadata: v.any(),
    outcome: v.union(v.literal("success"), v.literal("failure")),
    createdAt: v.number(),
  })
    .index("by_organization", ["organizationId"])
    .index("by_org_created", ["organizationId", "createdAt"]),

  notifications: defineTable({
    organizationId: v.id("organizations"),
    userId: v.optional(v.id("users")),
    type: v.string(),
    title: v.string(),
    body: v.optional(v.string()),
    link: v.optional(v.string()),
    read: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_organization", ["organizationId"])
    .index("by_user", ["userId"]),

  organizationSettings: defineTable({
    organizationId: v.id("organizations"),
    approvalsRequiredDefault: v.number(),
    requireSecondReviewerForBankChange: v.boolean(),
    ownerOnlyBankVerification: v.boolean(),
    emailNotificationsEnabled: v.boolean(),
    updatedBy: v.optional(v.id("users")),
    updatedAt: v.number(),
  }).index("by_organization", ["organizationId"]),

  oauthStates: defineTable({
    state: v.string(),
    organizationId: v.id("organizations"),
    userId: v.id("users"),
    codeVerifier: v.string(),
    expiresAt: v.number(),
  }).index("by_state", ["state"]),
});
