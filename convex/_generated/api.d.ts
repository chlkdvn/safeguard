/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as aiMonitor from "../aiMonitor.js";
import type * as auditLogs from "../auditLogs.js";
import type * as auth from "../auth.js";
import type * as bankChangeCases from "../bankChangeCases.js";
import type * as crons from "../crons.js";
import type * as dashboard from "../dashboard.js";
import type * as demo from "../demo.js";
import type * as emailProcessing from "../emailProcessing.js";
import type * as http from "../http.js";
import type * as invitations from "../invitations.js";
import type * as lib_authz from "../lib/authz.js";
import type * as lib_bankExtraction from "../lib/bankExtraction.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_graph from "../lib/graph.js";
import type * as lib_masking from "../lib/masking.js";
import type * as lib_payments from "../lib/payments.js";
import type * as lib_tokens from "../lib/tokens.js";
import type * as memberships from "../memberships.js";
import type * as microsoftGraph from "../microsoftGraph.js";
import type * as notifications from "../notifications.js";
import type * as organizations from "../organizations.js";
import type * as paymentRequests from "../paymentRequests.js";
import type * as securityAlerts from "../securityAlerts.js";
import type * as supplierBankAccounts from "../supplierBankAccounts.js";
import type * as suppliers from "../suppliers.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  aiMonitor: typeof aiMonitor;
  auditLogs: typeof auditLogs;
  auth: typeof auth;
  bankChangeCases: typeof bankChangeCases;
  crons: typeof crons;
  dashboard: typeof dashboard;
  demo: typeof demo;
  emailProcessing: typeof emailProcessing;
  http: typeof http;
  invitations: typeof invitations;
  "lib/authz": typeof lib_authz;
  "lib/bankExtraction": typeof lib_bankExtraction;
  "lib/constants": typeof lib_constants;
  "lib/crypto": typeof lib_crypto;
  "lib/graph": typeof lib_graph;
  "lib/masking": typeof lib_masking;
  "lib/payments": typeof lib_payments;
  "lib/tokens": typeof lib_tokens;
  memberships: typeof memberships;
  microsoftGraph: typeof microsoftGraph;
  notifications: typeof notifications;
  organizations: typeof organizations;
  paymentRequests: typeof paymentRequests;
  securityAlerts: typeof securityAlerts;
  supplierBankAccounts: typeof supplierBankAccounts;
  suppliers: typeof suppliers;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
};
