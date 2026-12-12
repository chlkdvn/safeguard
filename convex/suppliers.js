import { internalQuery, mutation, query } from "./_generated/server.js";
import { v } from "convex/values";
import { requireMembership, writeAudit } from "./lib/authz.js";
import { MANAGEMENT_ROLES } from "./lib/constants.js";

const supplierFields = {
  name: v.string(),
  emailAddresses: v.array(v.string()),
  country: v.string(),
  currency: v.string(),
  notes: v.optional(v.string()),
};

function validateSupplier(args) {
  if (!args.name.trim()) throw new Error("Supplier name is required");
  const emails = args.emailAddresses.map((e) => e.trim().toLowerCase()).filter(Boolean);
  for (const email of emails) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error(`Invalid supplier email address: ${email}`);
    }
  }
  return { ...args, name: args.name.trim(), emailAddresses: [...new Set(emails)] };
}

export const list = query({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args) => {
    await requireMembership(ctx, args.organizationId);
    const suppliers = await ctx.db
      .query("suppliers")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    return suppliers.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Internal lookup used by actions; callers must already be authorized. */
export const getInternal = internalQuery({
  args: { organizationId: v.id("organizations"), supplierId: v.id("suppliers") },
  handler: async (ctx, args) => {
    const supplier = await ctx.db.get(args.supplierId);
    if (!supplier || supplier.organizationId !== args.organizationId) return null;
    return supplier;
  },
});

/** Full supplier detail: profile, banking history, cases, payments, alerts. */
export const get = query({
  args: { organizationId: v.id("organizations"), supplierId: v.id("suppliers") },
  handler: async (ctx, args) => {
    const { role } = await requireMembership(ctx, args.organizationId);
    const supplier = await ctx.db.get(args.supplierId);
    if (!supplier || supplier.organizationId !== args.organizationId) {
      throw new Error("Supplier not found in this organization");
    }
    const bankAccounts = await ctx.db
      .query("supplierBankAccounts")
      .withIndex("by_supplier", (q) => q.eq("supplierId", args.supplierId))
      .collect();
    const cases = await ctx.db
      .query("bankChangeCases")
      .withIndex("by_supplier", (q) => q.eq("supplierId", args.supplierId))
      .collect();
    const payments = await ctx.db
      .query("paymentRequests")
      .withIndex("by_supplier", (q) => q.eq("supplierId", args.supplierId))
      .collect();
    const alerts = await ctx.db
      .query("securityAlerts")
      .withIndex("by_organization", (q) => q.eq("organizationId", args.organizationId))
      .collect();
    return {
      ...supplier,
      role,
      bankAccounts: bankAccounts
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((a) => ({
          _id: a._id,
          bankName: a.bankName,
          accountHolder: a.accountHolder,
          accountNumberMasked: a.accountNumberMasked,
          ibanMasked: a.ibanMasked,
          swift: a.swift,
          status: a.status,
          isPrimary: a.isPrimary,
          verifiedAt: a.verifiedAt,
          verificationMethod: a.verificationMethod,
          createdAt: a.createdAt,
        })),
      cases: cases
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((c) => ({
          _id: c._id,
          status: c.status,
          detectionReason: c.detectionReason,
          confidence: c.confidence,
          proposed: {
            bankName: c.proposed.bankName,
            accountMasked: c.proposed.accountMasked,
            ibanMasked: c.proposed.ibanMasked,
            swift: c.proposed.swift,
            accountHolder: c.proposed.accountHolder,
          },
          createdAt: c.createdAt,
        })),
      payments: payments
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((p) => ({
          _id: p._id,
          amount: p.amount,
          currency: p.currency,
          invoiceNumber: p.invoiceNumber,
          status: p.status,
          createdAt: p.createdAt,
        })),
      alerts: alerts.filter((a) => a.supplierId === args.supplierId),
    };
  },
});

export const create = mutation({
  args: { organizationId: v.id("organizations"), ...supplierFields },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, MANAGEMENT_ROLES);
    const clean = validateSupplier(args);
    const existing = await ctx.db
      .query("suppliers")
      .withIndex("by_org_nameKey", (q) =>
        q.eq("organizationId", args.organizationId).eq("nameKey", clean.name.toLowerCase()))
      .unique();
    if (existing) throw new Error(`Supplier already exists: ${clean.name}`);
    const now = Date.now();
    const id = await ctx.db.insert("suppliers", {
      organizationId: args.organizationId,
      name: clean.name,
      nameKey: clean.name.toLowerCase(),
      emailAddresses: clean.emailAddresses,
      country: clean.country.trim() || "Nigeria",
      currency: clean.currency.trim().toUpperCase() || "NGN",
      status: "unverified",
      notes: clean.notes?.trim() || undefined,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "SUPPLIER_REGISTERED",
      targetType: "supplier",
      targetId: id,
      metadata: { name: clean.name },
    });
    return id;
  },
});

export const update = mutation({
  args: {
    organizationId: v.id("organizations"),
    supplierId: v.id("suppliers"),
    ...supplierFields,
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, MANAGEMENT_ROLES);
    const supplier = await ctx.db.get(args.supplierId);
    if (!supplier || supplier.organizationId !== args.organizationId) {
      throw new Error("Supplier not found in this organization");
    }
    const clean = validateSupplier(args);
    await ctx.db.patch(args.supplierId, {
      name: clean.name,
      nameKey: clean.name.toLowerCase(),
      emailAddresses: clean.emailAddresses,
      country: clean.country.trim(),
      currency: clean.currency.trim().toUpperCase(),
      notes: clean.notes?.trim() || undefined,
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: "SUPPLIER_UPDATED",
      targetType: "supplier",
      targetId: args.supplierId,
      metadata: { name: clean.name },
    });
    return await ctx.db.get(args.supplierId);
  },
});

export const setStatus = mutation({
  args: {
    organizationId: v.id("organizations"),
    supplierId: v.id("suppliers"),
    status: v.union(v.literal("suspended"), v.literal("verified"), v.literal("unverified")),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = await requireMembership(ctx, args.organizationId, MANAGEMENT_ROLES);
    const supplier = await ctx.db.get(args.supplierId);
    if (!supplier || supplier.organizationId !== args.organizationId) {
      throw new Error("Supplier not found in this organization");
    }
    if (args.status === "verified") {
      const verified = await ctx.db
        .query("supplierBankAccounts")
        .withIndex("by_supplier", (q) => q.eq("supplierId", args.supplierId))
        .collect();
      if (!verified.some((a) => a.status === "verified" && a.isPrimary)) {
        throw new Error("Cannot verify a supplier without a verified primary bank account");
      }
    }
    await ctx.db.patch(args.supplierId, { status: args.status, updatedAt: Date.now() });
    await writeAudit(ctx, {
      organizationId: args.organizationId,
      actorId: userId,
      eventType: args.status === "suspended" ? "SUPPLIER_SUSPENDED" : "SUPPLIER_STATUS_CHANGED",
      targetType: "supplier",
      targetId: args.supplierId,
      metadata: { status: args.status, reason: args.reason ?? "" },
    });
    return await ctx.db.get(args.supplierId);
  },
});
