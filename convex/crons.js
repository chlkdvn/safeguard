import { cronJobs } from "convex/server";
import { internal } from "./_generated/api.js";

const crons = cronJobs();

// Keep Microsoft Graph subscriptions alive before they expire.
crons.daily(
  "renew microsoft graph subscriptions",
  { hourUTC: 3, minuteUTC: 0 },
  internal.microsoftGraph.renewSubscriptions,
);

// Fallback reconciliation so a missed webhook cannot hide an email.
crons.daily(
  "reconcile microsoft mailboxes",
  { hourUTC: 4, minuteUTC: 0 },
  internal.microsoftGraph.reconcileMailboxes,
);

export default crons;
