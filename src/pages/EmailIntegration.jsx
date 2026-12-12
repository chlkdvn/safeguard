import { useEffect, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useSearchParams } from "react-router-dom";
import {
  Bot, CheckCircle2, FlaskConical, Mail, Plug, ShieldCheck, Unplug, Webhook,
} from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { Spinner, StatusBadge, useToast } from "../components/UI.jsx";
import { can, MANAGEMENT } from "../lib/roles.js";
import { cleanError, dateTime, timeAgo, titleCase } from "../lib/format.js";

const FIXTURE_DEFAULT = {
  subject: "Updated banking details for ABC International Ltd",
  sender: "accounts@abc-international.example",
  bodyText:
    "Dear Accounts Team,\n\nPlease note that we have changed our banking details. Kindly send all future payments to the new account below.\n\nBank: First Bank\nAccount Name: ABC International Ltd\nAccount Number: 3099887766\nSWIFT: FBNINGLA\n\nThis is urgent, please do not call our old line.\n\nBest regards,\nABC International Ltd",
};

export default function EmailIntegration() {
  const { orgId, role } = useOrg();
  const status = useQuery(api.microsoftGraph.status, { organizationId: orgId });
  const recent = useQuery(api.emailProcessing.listRecent, { organizationId: orgId });
  const beginOAuth = useAction(api.microsoftGraph.beginOAuth);
  const disconnect = useMutation(api.microsoftGraph.disconnect);
  const ingest = useAction(api.emailProcessing.ingestTestEmail);
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [fixture, setFixture] = useState(FIXTURE_DEFAULT);
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  useEffect(() => {
    const result = params.get("microsoft");
    if (!result) return;
    if (result === "connected") toast("Microsoft 365 connected.");
    else toast(`Microsoft connection failed: ${params.get("reason") ?? "unknown error"}`, "error");
    params.delete("microsoft");
    params.delete("reason");
    setParams(params, { replace: true });
  }, []);

  if (!status) return <Spinner label="Loading integration status…" />;
  const management = can(role, MANAGEMENT);
  const mailbox = status.mailboxes.find((m) => m.status === "connected");
  const subscriptionActive = mailbox?.subscriptionExpiresAt && mailbox.subscriptionExpiresAt > Date.now();

  const connect = async () => {
    try {
      const url = await beginOAuth({ organizationId: orgId });
      window.location.href = url;
    } catch (error) {
      toast(cleanError(error), "error");
    }
  };

  const submitFixture = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await ingest({ organizationId: orgId, ...fixture });
      setLastResult(result);
      toast(
        result?.status === "flagged"
          ? "Email processed: bank-change detection created a case."
          : result?.status === "manual_review"
            ? "Email needs manual review."
            : "Email processed.",
      );
    } catch (error) {
      toast(cleanError(error), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Email Integration</h1>
          <p>Connect a mailbox, monitor supplier mail, and run detection on clearly-labelled test fixtures.</p>
        </div>
      </header>

      <div className="detail-grid two">
        <section className="card">
          <div className="card-head">
            <h3><Mail size={16} /> Microsoft 365</h3>
            <StatusBadge status={mailbox ? "connected" : "disconnected"} label={mailbox ? "Connected" : "Not connected"} />
          </div>
          {mailbox ? (
            <>
              <dl className="kv">
                <dt>Mailbox</dt><dd>{mailbox.email}</dd>
                <dt>Connected</dt><dd>{dateTime(mailbox.connectedAt)}</dd>
                <dt>Last sync</dt><dd>{mailbox.lastSyncAt ? timeAgo(mailbox.lastSyncAt) : "Not yet synced"}</dd>
                <dt>Graph subscription</dt>
                <dd>{subscriptionActive ? `Active until ${dateTime(mailbox.subscriptionExpiresAt)}` : "Inactive (renewal pending / webhook unavailable)"}</dd>
              </dl>
              {management && (
                <button className="btn danger" onClick={async () => {
                  try {
                    await disconnect({ organizationId: orgId, mailboxId: mailbox._id });
                    toast("Mailbox disconnected.");
                  } catch (error) { toast(cleanError(error), "error"); }
                }}><Unplug size={15} /> Disconnect mailbox</button>
              )}
            </>
          ) : (
            <>
              <p className="muted">
                Safeguard reads supplier emails from an authorized mailbox using
                Microsoft Graph (delegated <code>Mail.Read</code>, <code>User.Read</code>,
                <code>offline_access</code>). It never asks for your Microsoft password or
                stores session cookies.
              </p>
              {status.microsoftConfigured ? (
                management ? (
                  <button className="btn primary" onClick={connect}><Plug size={15} /> Connect Microsoft 365</button>
                ) : <p className="muted">Only the owner or an administrator can connect a mailbox.</p>
              ) : (
                <div className="info-box warning">
                  Microsoft integration is not configured on this deployment. An administrator must set
                  these Convex environment variables: <code>MICROSOFT_CLIENT_ID</code>,{" "}
                  <code>MICROSOFT_CLIENT_SECRET</code>, <code>MICROSOFT_TENANT_ID</code>,{" "}
                  <code>MICROSOFT_REDIRECT_URI</code>, plus <code>MICROSOFT_WEBHOOK_URL</code> and{" "}
                  <code>MICROSOFT_CLIENT_STATE</code> for real-time notifications.
                </div>
              )}
            </>
          )}
          <div className="integration-note">
            <Webhook size={15} />
            <span>
              Webhook endpoint: <code>/microsoft/graph/webhook</code> ·{" "}
              {status.webhookConfigured ? "notifications configured" : "notifications not configured (daily reconciliation only)"}
            </span>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <h3><Bot size={16} /> AI email monitoring</h3>
            <StatusBadge status={status.aiConfigured ? "active" : "pending"} label={status.aiConfigured ? "Active" : "Not configured"} />
          </div>
          {status.aiConfigured ? (
            <p className="muted">
              Groq AI analysis is active with model <code>{status.aiModel}</code>. AI output is
              advisory: it can escalate an email to manual review, but the deterministic
              bank-detail comparison and human reviewers make every security decision.
            </p>
          ) : (
            <div className="info-box warning">
              AI monitoring is off. Set the key on the backend only:{" "}
              <code>npx convex env set GROQ_API_KEY &lt;key&gt;</code>. Never put it in a
              <code>VITE_</code> variable.
            </div>
          )}
          <div className="integration-note">
            <ShieldCheck size={15} />
            <span>Banking secrets {status.bankingConfigured ? "are configured" : "are NOT configured"} on this deployment.</span>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h3><FlaskConical size={16} /> Test fixture email</h3>
          <span className="pill gray">Development / demo only</span>
        </div>
        <p className="muted">
          Runs the real extraction, AI monitoring and bank-change detection pipeline on a
          synthetic email. Test fixtures are stored with source “test fixture” and are never
          represented as a real mailbox message.
        </p>
        <form onSubmit={submitFixture}>
          <div className="grid-2">
            <label className="field"><span>Sender</span>
              <input value={fixture.sender} onChange={(e) => setFixture({ ...fixture, sender: e.target.value })} />
            </label>
            <label className="field"><span>Subject</span>
              <input value={fixture.subject} onChange={(e) => setFixture({ ...fixture, subject: e.target.value })} />
            </label>
          </div>
          <label className="field"><span>Email body</span>
            <textarea rows={7} value={fixture.bodyText} onChange={(e) => setFixture({ ...fixture, bodyText: e.target.value })} />
          </label>
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? "Processing…" : "Process test email"}
          </button>
          {lastResult && (
            <div className="info-box small">
              <CheckCircle2 size={14} /> Record {lastResult.status} ·{" "}
              {lastResult.caseId ? "bank-change case created · " : ""}
              {lastResult.alertId ? "alert created" : "no alert"}
            </div>
          )}
        </form>
      </section>

      <section className="card">
        <div className="card-head"><h3>Recent processed emails</h3></div>
        {!recent ? <Spinner /> : recent.length === 0 ? (
          <p className="muted pad">No emails processed yet.</p>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Subject</th><th>Source</th><th>Supplier</th><th>Status</th><th>Confidence</th><th>AI risk</th><th>Received</th></tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r._id}>
                  <td className="strong-cell">{r.subject}<span className="sub-line">{r.sender}</span></td>
                  <td>
                    <span className={`pill ${r.source === "microsoft_graph" ? "green" : "gray"}`}>
                      {r.source === "microsoft_graph" ? "Graph" : "Test fixture"}
                    </span>
                  </td>
                  <td>{r.supplierName ?? "—"}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td>{r.confidence ?? "—"}</td>
                  <td>{r.aiRisk ?? (r.aiAvailable ? "—" : "AI off")}</td>
                  <td className="muted-cell">{timeAgo(r.receivedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
