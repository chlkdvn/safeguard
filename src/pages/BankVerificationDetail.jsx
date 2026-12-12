import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle, ArrowLeft, ArrowRight, Bot, Mail, ShieldCheck, UserCheck,
} from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { SeverityBadge, Spinner, StatusBadge, useToast } from "../components/UI.jsx";
import { can, REVIEWERS } from "../lib/roles.js";
import { cleanError, dateTime } from "../lib/format.js";

export default function BankVerificationDetail() {
  const { caseId } = useParams();
  const { orgId } = useOrg();
  const data = useQuery(api.bankChangeCases.get, { organizationId: orgId, caseId });
  const assign = useMutation(api.bankChangeCases.assign);
  const requestVerification = useMutation(api.bankChangeCases.requestVerification);
  const confirm = useMutation(api.bankChangeCases.confirm);
  const reject = useMutation(api.bankChangeCases.reject);
  const suspendSupplier = useMutation(api.bankChangeCases.suspendSupplier);
  const toast = useToast();

  const [method, setMethod] = useState("Call to number on file");
  const [notes, setNotes] = useState("");
  const [rejectNotes, setRejectNotes] = useState("");
  const [requestNote, setRequestNote] = useState("");

  if (!data) return <Spinner label="Loading case…" />;
  const reviewer = can(data.role, REVIEWERS);
  const isClosed = data.status === "confirmed" || data.status === "rejected";

  const run = async (fn, success) => {
    try {
      const result = await fn();
      toast(typeof success === "function" ? success(result) : success);
    } catch (error) {
      toast(cleanError(error), "error");
    }
  };

  return (
    <div className="page">
      <Link to="/app/bank-verification" className="back-link"><ArrowLeft size={14} /> All cases</Link>
      <header className="page-head">
        <div>
          <h1>Bank change · {data.supplierName}</h1>
          <p>Detected {dateTime(data.createdAt)} · confidence {data.confidence}/100</p>
        </div>
        <StatusBadge status={data.status} />
      </header>

      <div className="detail-grid">
        <section className="card">
          <div className="card-head"><h3><AlertTriangle size={16} /> Detected bank change</h3></div>
          <p className="muted">{data.detectionReason}</p>
          <div className="bank-compare">
            <div className="compare-side trusted">
              <span className="compare-label">Verified on file</span>
              {data.previousAccount ? (
                <>
                  <strong>{data.previousAccount.bankName}</strong>
                  <span className="mono">{data.previousAccount.accountNumberMasked}</span>
                  <span>{data.previousAccount.accountHolder}</span>
                  {data.previousAccount.swift && <span className="mono">{data.previousAccount.swift}</span>}
                  <span className="muted">Verified {dateTime(data.previousAccount.verifiedAt)}</span>
                </>
              ) : <span className="muted">No verified account on file.</span>}
            </div>
            <ArrowRight size={20} className="compare-arrow" />
            <div className="compare-side proposed">
              <span className="compare-label">Proposed by email</span>
              <strong>{data.proposed.bankName || "Unknown bank"}</strong>
              <span className="mono">{data.proposed.accountMasked}</span>
              {data.proposed.ibanMasked && <span className="mono">{data.proposed.ibanMasked}</span>}
              {data.proposed.swift && <span className="mono">{data.proposed.swift}</span>}
              <span>{data.proposed.accountHolder || "No account holder detected"}</span>
            </div>
          </div>
          {data.reviewers.length > 0 && (
            <div className="reviewer-strip">
              <UserCheck size={15} />
              {data.reviewers.length} reviewer{data.reviewers.length === 1 ? "" : "s"} recorded
              ({data.reviewerNames.join(", ")})
              {data.settings?.requireSecondReviewerForBankChange && data.reviewers.length < 2 && (
                <span className="muted"> · one more distinct reviewer required</span>
              )}
            </div>
          )}
          {data.resolutionNotes && (
            <div className="info-box">
              <strong>Resolution:</strong> {data.resolutionNotes}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h3><Mail size={16} /> Source email</h3></div>
          {data.sourceEmail ? (
            <>
              <div className="email-meta">
                <strong>{data.sourceEmail.subject}</strong>
                <span>From {data.sourceEmail.sender} · {dateTime(data.sourceEmail.receivedAt)}</span>
                <span className={`pill ${data.sourceEmail.source === "microsoft_graph" ? "green" : "gray"}`}>
                  {data.sourceEmail.source === "microsoft_graph" ? "Microsoft Graph" : "Test fixture (synthetic)"}
                </span>
              </div>
              <pre className="email-body">{data.sourceEmail.bodyText}</pre>
              {data.sourceEmail.aiAnalysis?.available && (
                <div className="ai-panel">
                  <div className="ai-head"><Bot size={15} /> AI analysis (advisory only)</div>
                  {data.sourceEmail.aiAnalysis.error ? (
                    <p className="muted">AI error: {data.sourceEmail.aiAnalysis.error}</p>
                  ) : (
                    <>
                      <p>
                        Risk: <strong>{data.sourceEmail.aiAnalysis.riskLevel}</strong> ·
                        Classification: {data.sourceEmail.aiAnalysis.classification}
                      </p>
                      {data.sourceEmail.aiAnalysis.summary && <p>{data.sourceEmail.aiAnalysis.summary}</p>}
                      {(data.sourceEmail.aiAnalysis.signals ?? []).length > 0 && (
                        <ul>{(data.sourceEmail.aiAnalysis.signals ?? []).map((s, i) => <li key={i}>{s}</li>)}</ul>
                      )}
                    </>
                  )}
                  <small>AI never approves or clears bank details; a human reviewer does.</small>
                </div>
              )}
            </>
          ) : <p className="muted">No source email linked to this case.</p>}
        </section>

        <section className="card">
          <div className="card-head"><h3>Related alerts</h3></div>
          {data.alerts.length === 0 ? <p className="muted pad">No alerts linked.</p> : (
            <ul className="simple-list">
              {data.alerts.map((a) => (
                <li key={a._id}>
                  <div className="simple-link static">
                    <div>
                      <strong>{a.title}</strong>
                      <span>{a.recommendedAction}</span>
                    </div>
                    <div className="stack-end">
                      <SeverityBadge severity={a.severity} />
                      <StatusBadge status={a.status} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {reviewer && !isClosed && (
          <section className="card">
            <div className="card-head"><h3><ShieldCheck size={16} /> Reviewer actions</h3></div>
            {data.settings?.ownerOnlyBankVerification && data.role !== "owner" && (
              <div className="info-box warning">
                This organization requires the owner to confirm bank changes.
              </div>
            )}
            <div className="action-row">
              <button className="btn" onClick={() => run(() => assign({ organizationId: orgId, caseId }), "Case assigned to you.")}>
                Assign to me
              </button>
            </div>

            <div className="action-block">
              <h4>Request independent supplier verification</h4>
              <input className="input" placeholder="What must be verified, and how?" value={requestNote} onChange={(e) => setRequestNote(e.target.value)} />
              <button className="btn" onClick={() => run(
                () => requestVerification({ organizationId: orgId, caseId, note: requestNote }),
                "Verification requested.",
              )}>Request verification</button>
            </div>

            <div className="action-block confirm-block">
              <h4><UserCheck size={15} /> Confirm new bank details (after independent verification)</h4>
              <p className="muted">
                Never use contact details from the suspect email. Confirm with the supplier through
                a channel you already had.
              </p>
              <label className="field"><span>Verification method</span>
                <select value={method} onChange={(e) => setMethod(e.target.value)}>
                  {["Call to number on file", "Video call with known contact", "Visit to supplier office", "Signed bank letter"].map((m) => <option key={m}>{m}</option>)}
                </select>
              </label>
              <label className="field"><span>What did you verify and with whom?</span>
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
              <button className="btn primary" onClick={() => run(
                () => confirm({ organizationId: orgId, caseId, verificationMethod: method, verificationNotes: notes }),
                (result) => result?.pendingSecondReviewer
                  ? "Review recorded. A second distinct reviewer must confirm."
                  : "Bank change confirmed after independent verification.",
              )}>Confirm bank details</button>
            </div>

            <div className="action-block danger-block">
              <h4>Reject the change</h4>
              <textarea rows={2} className="input" placeholder="Why is this change not legitimate?" value={rejectNotes} onChange={(e) => setRejectNotes(e.target.value)} />
              <button className="btn danger" onClick={() => run(
                () => reject({ organizationId: orgId, caseId, resolutionNotes: rejectNotes }),
                "Bank change rejected.",
              )}>Reject bank change</button>
            </div>

            <div className="action-block danger-block">
              <h4>Suspend supplier</h4>
              <button className="btn danger" onClick={() => {
                const why = window.prompt("Reason for suspending the supplier:");
                if (why) run(() => suspendSupplier({ organizationId: orgId, caseId, notes: why }), "Supplier suspended.");
              }}>Suspend supplier</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
