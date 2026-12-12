import { useState } from "react";
import { Link } from "react-router-dom";
import { useAction, useQuery } from "convex/react";
import { ArrowRight, FileCheck2, Plus } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { EmptyState, Modal, Spinner, StatusBadge, useToast } from "../components/UI.jsx";
import { can, CREATORS } from "../lib/roles.js";
import { cleanError, money, timeAgo } from "../lib/format.js";

const TABS = ["all", "pending_approval", "under_review", "on_hold", "approved", "rejected", "cancelled"];
const TAB_LABELS = {
  all: "All", pending_approval: "Pending approval", under_review: "Under review",
  on_hold: "On hold", approved: "Approved", rejected: "Rejected", cancelled: "Cancelled",
};

export default function Payments() {
  const { orgId, role } = useOrg();
  const [tab, setTab] = useState("all");
  const [showNew, setShowNew] = useState(false);
  const payments = useQuery(api.paymentRequests.list, {
    organizationId: orgId,
    ...(tab === "all" ? {} : { status: tab }),
  });

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Payment Approvals</h1>
          <p>Internal approval workflow. Safeguard clears a payment for your bank process — it never moves money.</p>
        </div>
        {can(role, CREATORS) && (
          <button className="btn primary" onClick={() => setShowNew(true)}>
            <Plus size={16} /> New payment request
          </button>
        )}
      </header>

      <div className="card">
        <div className="toolbar">
          <div className="tabs">
            {TABS.map((t) => (
              <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
                {TAB_LABELS[t]}
              </button>
            ))}
          </div>
        </div>
        {!payments ? (
          <Spinner />
        ) : payments.length === 0 ? (
          <EmptyState title="No payment requests here">
            Submit a payment request and Safeguard will check the supplier bank details before anyone approves.
          </EmptyState>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Supplier</th><th>Invoice</th><th>Amount</th><th>Requested bank</th><th>Approvals</th><th>Status</th><th>Submitted by</th><th /></tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p._id}>
                  <td className="strong-cell">{p.supplierName}</td>
                  <td>{p.invoiceNumber}</td>
                  <td className="strong-cell">{money(p.amount, p.currency)}</td>
                  <td className="mono muted-cell">{p.requestedBankMasked}</td>
                  <td>{p.approvedCount}/{p.approvalsRequired}</td>
                  <td>
                    <StatusBadge status={p.status} />
                    {p.holdReasons.length > 0 && <span className="pill amber hold-chip">Hold</span>}
                  </td>
                  <td className="muted-cell">{p.submittedByName}</td>
                  <td>
                    <Link className="row-arrow" to={`/app/payments/${p._id}`} aria-label="Open payment">
                      <ArrowRight size={14} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showNew && <NewPaymentModal orgId={orgId} onClose={() => setShowNew(false)} />}
    </div>
  );
}

function NewPaymentModal({ orgId, onClose }) {
  const suppliers = useQuery(api.suppliers.list, { organizationId: orgId });
  const submit = useAction(api.paymentRequests.submit);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    supplierId: "", invoiceNumber: "", amount: "", currency: "NGN",
    description: "", requestedBankAccount: "", dueDate: "",
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const accounts = useQuery(
    api.supplierBankAccounts.listForSupplier,
    form.supplierId ? { organizationId: orgId, supplierId: form.supplierId } : "skip",
  );
  const verified = (accounts ?? []).filter((a) => a.status === "verified");

  const onSubmit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const paymentId = await submit({
        organizationId: orgId,
        supplierId: form.supplierId,
        invoiceNumber: form.invoiceNumber,
        amount: form.amount,
        currency: form.currency,
        description: form.description || undefined,
        requestedBankAccount: form.requestedBankAccount,
        dueDate: form.dueDate || undefined,
      });
      toast("Payment request submitted.");
      onClose();
    } catch (error) {
      toast(cleanError(error), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="New payment request" onClose={onClose}>
      <form onSubmit={onSubmit}>
        <label className="field"><span>Supplier</span>
          <select required value={form.supplierId} onChange={(e) => set({ supplierId: e.target.value })}>
            <option value="">Select supplier…</option>
            {(suppliers ?? []).map((s) => (
              <option key={s._id} value={s._id}>{s.name} {s.status === "suspended" ? "(suspended)" : ""}</option>
            ))}
          </select>
        </label>
        {form.supplierId && (
          <div className="info-box small">
            {verified.length === 0
              ? "No verified bank account on file for this supplier. The payment will be placed on hold."
              : <>Verified account{verified.length > 1 ? "s" : ""} on file: {verified.map((a) => `${a.bankName} ${a.accountNumberMasked}`).join(" · ")}. Enter the full account number the payment is for.</>}
          </div>
        )}
        <div className="grid-2">
          <label className="field"><span>Invoice number</span>
            <input required value={form.invoiceNumber} onChange={(e) => set({ invoiceNumber: e.target.value })} />
          </label>
          <label className="field"><span>Due date (optional)</span>
            <input type="date" value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
          </label>
          <label className="field"><span>Amount</span>
            <input required inputMode="decimal" value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
          </label>
          <label className="field"><span>Currency</span>
            <select value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
              {["NGN", "USD", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <label className="field"><span>Requested bank account number</span>
          <input required value={form.requestedBankAccount} onChange={(e) => set({ requestedBankAccount: e.target.value })} placeholder="Full account number / IBAN" />
          <small>Only a masked value and a keyed fingerprint are stored.</small>
        </label>
        <label className="field"><span>Payment description</span>
          <textarea rows={2} value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </label>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Submitting…" : "Submit payment request"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
