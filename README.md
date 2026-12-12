# Safeguard

**Live app:** https://safeguard-mu-henna.vercel.app
**Repository:** https://github.com/chlkdvn/safeguard

Business Email Security and Payment Fraud Prevention SaaS. It protects companies
against supplier bank-account substitution fraud, Business Email Compromise
(BEC) and fraudulent payment instructions.

First release focus: **a fraudulent supplier bank-account change must never
become an approved payment.**

## Stack

- **Frontend:** React 19 + Vite, React Router, Lucide icons, custom CSS design system (`src/`)
- **Backend:** JavaScript Convex functions -- queries, mutations, actions, HTTP actions, crons (`convex/`)
- **Database:** Convex, with real-time subscriptions
- **Auth:** Convex Auth (username + password, Argon2id hashing by the auth component)
- **Microsoft 365:** Microsoft identity OAuth 2.0 (authorization code + PKCE) and Microsoft Graph
- **AI monitoring:** Groq chat completions -- advisory only

Convex project: **safeguard** (team `chilaka-divine`, dev deployment `shiny-skunk-330`).

## Run

```bash
npm install
npx convex dev        # backend watcher (or `npm run dev:convex`)
npm run dev           # frontend on http://localhost:5173
```

First run: sign up, complete onboarding, optionally load the demo workspace from
**Settings → Demo workspace**.

## Project structure

```
convex/                 Convex backend (JavaScript)
  schema.js             All tables, relations and indexes
  auth.js / http.js     Convex Auth + Microsoft OAuth/webhook HTTP routes
  organizations.js      Multi-tenant workspaces, settings
  memberships.js        Roles and members
  invitations.js        Token-hashed employee invitations
  suppliers.js          Supplier registry + verified bank details
  supplierBankAccounts.js  AES-GCM encrypted bank accounts (actions)
  bankChangeCases.js    Verification cases, two-reviewer confirmation
  paymentRequests.js    Payment workflow, holds, approvals
  securityAlerts.js     Alert center
  emailProcessing.js    Email pipeline: extract -> AI -> detect -> case/alert/hold
  aiMonitor.js          Groq AI analysis (advisory only)
  microsoftGraph.js     OAuth, Graph calls, subscriptions, reconciliation
  demo.js               Synthetic demo workspace
  lib/                  Pure helpers: extraction, crypto, masking, authz, payments
src/                    React + Vite frontend
  pages/                Home, auth, onboarding, 9 dashboard pages
  components/           Layout (sidebar/header), UI primitives
```

## Deploying

The frontend is deployed on Vercel and the backend is hosted by Convex.

- **Vercel:** Vite SPA. Set `VITE_CONVEX_URL` in the project's environment
  variables (the only frontend env var); `vercel.json` rewrites all routes to
  `index.html` for React Router.
- **Convex:** `npx convex deploy` (production deployment) after configuring
  backend env vars listed above.
- The current Vercel deployment points at the development Convex deployment
  (`shiny-skunk-330`) until a production deployment is created.

## Environment variables

`.env.example` documents everything. Only `VITE_CONVEX_URL` is allowed in the
frontend. All secrets are set on the Convex deployment:

```bash
npx convex env set BANK_ENCRYPTION_KEY "$(openssl rand -hex 32)"
npx convex env set BANK_FINGERPRINT_KEY "$(openssl rand -hex 32)"
npx convex env set GROQ_API_KEY <key>          # optional, AI monitoring
npx convex env set GROQ_MODEL openai/gpt-oss-120b
npx convex env set MICROSOFT_CLIENT_ID <id>    # Microsoft integration
npx convex env set MICROSOFT_CLIENT_SECRET <secret>
npx convex env set MICROSOFT_TENANT_ID common
npx convex env set MICROSOFT_REDIRECT_URI https://<deployment>.convex.site/microsoft/oauth/callback
npx convex env set MICROSOFT_WEBHOOK_URL https://<deployment>.convex.site/microsoft/graph/webhook
npx convex env set MICROSOFT_CLIENT_STATE "$(openssl rand -hex 24)"
npx convex env set SITE_URL http://localhost:5173
```

## Security architecture

- **Multi-tenant isolation:** every organization-scoped query/mutation calls
  `requireMembership(ctx, organizationId, roles)` -- the client-supplied
  organization id is never trusted without a membership check.
- **Roles:** owner, admin, finance_manager, accountant, viewer, enforced on the
  backend (`convex/lib/constants.js`).
- **Banking data:** AES-256-GCM encryption for full account numbers/IBANs, with
  keyed HMAC-SHA256 fingerprints for comparison and duplicate detection. Only
  masked values and fingerprints reach the client. Keys stay in Convex env vars.
- **Bank-change workflow:** an email proposing different bank details creates a
  case + alert, sets the supplier to `bank_under_review`, and puts payments on
  hold. Confirmation requires independent verification notes and (by default)
  two distinct reviewers; the owner can be made the sole confirmer.
- **Payments:** submitters can never approve their own request; approvals are
  distinct users; holds clear only when the bank account is verified and no
  bank-change case is open; revising a payment deletes prior approvals.
- **Audit:** append-only `auditLogs` -- there is no mutation to edit or delete them.

## Microsoft 365 integration

Real OAuth + Graph code lives in `convex/microsoftGraph.js`, `convex/http.js`
and `convex/lib/graph.js`: PKCE, single-use state validation, encrypted refresh
tokens, subscription creation/renewal, webhook `clientState` validation,
duplicate-notification prevention and a daily reconciliation fallback.

**Current limitation:** this deployment has no Microsoft app credentials, so
the "Connect Microsoft 365" flow is disabled and email monitoring is inactive.
Configure the environment variables above (and an Azure app registration with
delegated `Mail.Read`, `User.Read`, `offline_access`) to enable it. The app says
this explicitly rather than pretending.

## AI email monitoring (Groq)

`convex/aiMonitor.js` sends one email at a time to Groq and asks for a
structured verdict (classification, risk level, candidate bank details,
signals). It is advisory: AI can escalate an email to manual review, but it can
never mark an email safe or promote bank details. Deterministic extraction
(`convex/lib/bankExtraction.js`) and human reviewers make the decision. The
API key is backend-only.

## Test fixtures vs real mail

`Email Integration → Test fixture email` runs the real pipeline on a synthetic
email, stored with `source: "test_fixture"`. Graph mail is stored with
`source: "microsoft_graph"`. They are always labelled separately in the UI.

## Demo mode

Settings → Demo workspace creates a separate organization
("Demo Company (Synthetic)", `isDemo: true`) with synthetic suppliers, a
bank-change case, alerts and payment approvals. Demo records never mix with a
customer's workspace.

## Tests

```bash
npm test
```

21 Vitest tests (convex-test + edge-runtime) cover extraction/IBAN validation,
bank-detail comparison, supplier matching, organization isolation, payment
holds and two-person approval, webhook validation, OAuth state rejection,
AES-GCM roundtrip, keyed fingerprints and masking.

## Key rotation / backup

`BANK_ENCRYPTION_KEY` and `BANK_FINGERPRINT_KEY` are required for every encrypted
record. Back them up in a secrets manager. Rotating the encryption key requires
re-encrypting stored bank-account payloads first; rotating the fingerprint key
invalidates stored fingerprints and requires recomputing them from decrypted
values. Do not rotate either key without a migration plan.

## Known limitations

- Microsoft integration requires credentials and a public HTTPS webhook; until
  then only test fixtures drive email detection.
- Transactional email is not configured: invitations are shared as copyable links.
- Bank-transfer execution is out of scope; Safeguard clears a payment internally.
- Above the Convex Free plan limits -- the deployment warns; check usage before production.
