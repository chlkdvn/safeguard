import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import {
  AlertTriangle, ArrowLeft, CheckCircle2, CircleSlash, Clock, Lock, Pencil, XCircle,
} from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { Spinner, StatusBadge, useToast } from "../components/UI.jsx";
import { can, APPROVERS } from "../lib/roles.js";
import { cleanError, dateTime, money } from "../lib/format.js";

export default function PaymentDetail() {
  const { paymentId } = useParams();
  const { orgId } = useOrg();
  const data = useQuery(api.paymentRequests.get, { organizationId: orgId, paymentId });
  const approve = useMutation(api.paymentRequests.approve);
  const reject = useMutation(api.paymentRequests.reject);
  const cancel = useMutation(api.paymentRequests.cancel);
  const revise = useMutation(api.paymentRequests.revise);
  const markUnderReview = useMutation(api.paymentRequests.markUnderReview);
  const toast = useToast();
  const navigate = useNavigate();
  const [rejectReason, setRejectReason] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [showRevise, setShowRevise] = useState(false);

  if (!data) return <Spinner label="Loading payment…" />;
  const final = ["approved", "rejected", "cancelled"].includes(data.status);
  const alreadyApproved = data.approvals.some(
    (a) => a.userId === data.currentUserId && a.decision === "approved",
  );
  const isSubmitter = data.submittedBy === data.currentUserId;
  const approver = can(data.role, APPROVERS);
  const approvedCount = new Set(
    data.approvals.filter((a) => a.decision === "approved").map((a) => a.userId),
  ).size;

  const run = async (fn, success) => {
    try { await fn(); toast(success); } catch (error) { toast(cleanError(error), "error"); }
  };

  return (
    <div className="page">
      <Link to="/app/payments" className="back-link"><ArrowLeft size={14} /> All payment requests</Link>
      <header className="page-head">
        <div>
          <h1>{money(data.amount, data.currency)} · {data.invoiceNumber}</h1>
          <p>Payment request to {data.supplierName} · submitted by {data.submittedByName} · {dateTime(data.createdAt)}</p>
        </div>
        <StatusBadge status={data.status} />
      </header>

      <div className="detail-grid">
        <section className="card">
          <div className="card-head"><h3>Request details</h3></div>
          <dl className="kv">
            <dt>Supplier</dt><dd>{data.supplierName} {data.supplierStatus && <StatusBadge status={data.supplierStatus} />}</dd>
            <dt>Invoice</dt><dd>{data.invoiceNumber}</dd>
            <dt>Amount</dt><dd className="strong-cell">{money(data.amount, data.currency)}</dd>
            <dt>Due date</dt><dd>{data.dueDate || "—"}</dd>
            <dt>Requested bank</dt><dd className="mono">{data.requestedBankMasked}</dd>
            <dt>Bank verified</dt>
            <dd>{data.bankVerified ? <span className="pill green">Verified</span> : <span className="pill red">Not verified</span>}</dd>
            <dt>Description</dt><dd>{data.description || "—"}</dd>
          </dl>
          {data.holdReasons.length > 0 && (
            <div className="hold-box">
              <strong><Lock size={14} /> On hold</strong>
              <ul>{data.holdReasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
              <p className="muted">Holds clear automatically when the bank account is verified and cases are resolved.</p>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h3>Approvals</h3>
            <span className="muted">{approvedCount} of {data.approvalsRequired} required</span>
          </div>
          <div className="approval-progress">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${Math.min(100, (approvedCount / data.approvalsRequired) * 100)}%` }} />
            </div>
          </div>
          {data.approvals.length === 0 ? (
            <p className="muted pad">No approvals recorded yet.</p>
          ) : (
            <ul className="approval-list">
              {data.approvals.map((a) => (
                <li key={a._id}>
                  {a.decision === "approved"
                    ? <CheckCircle2 size={16} className="green" />
                    : <XCircle size={16} className="red" />}
                  <div>
                    <strong>{a.userName}</strong>
                    <span>{a.decision === "approved" ? "Approved" : "Rejected"} · {dateTime(a.createdAt)}</span>
                    {a.comment && <span className="muted">“{a.comment}”</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {!final && (
            <div className="payment-actions">
              {approver && !isSubmitter && !alreadyApproved && (
                <button className="btn success" onClick={() => run(
                  () => approve({ organizationId: orgId, paymentId }),
                  "Approval recorded.",
                )}><CheckCircle2 size={15} /> Approve</button>
              )}
              {isSubmitter && approver && (
                <p className="muted">You submitted this request, so you cannot approve it.</p>
              )}
              {alreadyApproved && <p className="muted">You already approved this request.</p>}
              {["pending_approval", "on_hold"].includes(data.status) && approver && (
                <button className="btn" onClick={() => run(
                  () => markUnderReview({ organizationId: orgId, paymentId }),
                  "Marked under review.",
                )}><Clock size={15} /> Mark under review</button>
              )}
              <div className="reject-row">
                <input className="input" placeholder="Rejection reason" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
                <button className="btn danger" onClick={() => run(
                  () => reject({ organizationId: orgId, paymentId, reason: rejectReason }),
                  "Payment rejected.",
                )}><XCircle size={15} /> Reject</button>
              </div>
              {showRevise ? (
                <div className="reject-row">
                  <input className="input" placeholder="New amount" value={newAmount} onChange={(e) => setNewAmount(e.target.value)} />
                  <button className="btn" onClick={() => run(
                    () => revise({ organizationId: orgId, paymentId, amount: newAmount }),
                    "Payment revised. Previous approvals were invalidated.",
                  )}><Pencil size={15} /> Save revision</button>
                </div>
              ) : (
                <button className="btn ghost" onClick={() => setShowRevise(true)}>
                  <Pencil size={15} /> Revise amount (invalidates approvals)
                </button>
              )}
              <button className="btn ghost" onClick={() => run(
                () => cancel({ organizationId: orgId, paymentId }),
                "Payment cancelled.",
              )}><CircleSlash size={15} /> Cancel request</button>
            </div>
          )}
          {data.status === "approved" && (
            <div className="info-box success">
              <CheckCircle2 size={15} /> Approved internally. Execute the transfer through your bank using the verified account.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
