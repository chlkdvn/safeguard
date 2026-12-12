import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { ArrowLeft, Landmark, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { EmptyState, Spinner, StatusBadge, useToast } from "../components/UI.jsx";
import { can, MANAGEMENT } from "../lib/roles.js";
import { cleanError, dateTime, money, timeAgo } from "../lib/format.js";

export default function SupplierDetail() {
  const { supplierId } = useParams();
  const { orgId, role } = useOrg();
  const data = useQuery(api.suppliers.get, { organizationId: orgId, supplierId });
  const setStatus = useMutation(api.suppliers.setStatus);
  const toast = useToast();
  const [showBankForm, setShowBankForm] = useState(false);

  if (!data) return <Spinner label="Loading supplier…" />;
  const primary = data.bankAccounts.find((a) => a.isPrimary && a.status === "verified");
  const management = can(role, MANAGEMENT);

  const changeStatus = async (status) => {
    try {
      let reason;
      if (status === "suspended") reason = window.prompt("Reason for suspending this supplier:") ?? undefined;
      await setStatus({ organizationId: orgId, supplierId, status, reason });
      toast(status === "suspended" ? "Supplier suspended." : "Supplier reactivated.");
    } catch (error) {
      toast(cleanError(error), "error");
    }
  };

  return (
    <div className="page">
      <Link to="/app/suppliers" className="back-link"><ArrowLeft size={14} /> All suppliers</Link>
      <header className="page-head">
        <div>
          <h1>{data.name}</h1>
          <p>
            {data.country} · {data.currency} · {data.emailAddresses.join(", ") || "no contact email"}
          </p>
        </div>
        <div className="head-actions">
          <StatusBadge status={data.status} />
          {management && (data.status === "suspended" ? (
            <button className="btn" onClick={() => changeStatus(primary ? "verified" : "unverified")}>Reactivate</button>
          ) : (
            <button className="btn danger" onClick={() => changeStatus("suspended")}>Suspend</button>
          ))}
        </div>
      </header>

      <div className="detail-grid">
        <section className="card">
          <div className="card-head">
            <h3><Landmark size={16} /> Banking information</h3>
            {management && (
              <button className="btn small" onClick={() => setShowBankForm((v) => !v)}>
                <Plus size={14} /> Verified bank details
              </button>
            )}
          </div>
          {data.bankAccounts.length === 0 ? (
            <EmptyState title="No bank details on file">
              Register independently verified bank details before paying this supplier.
            </EmptyState>
          ) : (
            <ul className="bank-list">
              {data.bankAccounts.map((account) => (
                <li key={account._id} className={account.isPrimary ? "primary" : ""}>
                  <div>
                    <strong>{account.bankName} · {account.accountNumberMasked}</strong>
                    <span>{account.accountHolder}{account.ibanMasked ? ` · ${account.ibanMasked}` : ""}{account.swift ? ` · ${account.swift}` : ""}</span>
                    {account.verificationMethod && (
                      <span className="muted">Verified via {account.verificationMethod} · {dateTime(account.verifiedAt)}</span>
                    )}
                  </div>
                  <div className="bank-badges">
                    {account.isPrimary && <span className="pill blue">Primary</span>}
                    <StatusBadge status={account.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {showBankForm && management && (
            <BankRegistrationForm
              orgId={orgId}
              supplierId={supplierId}
              onDone={() => setShowBankForm(false)}
            />
          )}
        </section>

        <section className="card">
          <div className="card-head"><h3><ShieldAlert size={16} /> Bank change cases</h3></div>
          {data.cases.length === 0 ? (
            <p className="muted pad">No bank-change cases for this supplier.</p>
          ) : (
            <ul className="simple-list">
              {data.cases.map((c) => (
                <li key={c._id}>
                  <Link to={`/app/bank-verification/${c._id}`} className="simple-link">
                    <div>
                      <strong>{c.proposed.bankName || "Unknown bank"} · {c.proposed.accountMasked}</strong>
                      <span>{c.detectionReason}</span>
                    </div>
                    <StatusBadge status={c.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h3>Payment requests</h3></div>
          {data.payments.length === 0 ? (
            <p className="muted pad">No payment requests yet.</p>
          ) : (
            <ul className="simple-list">
              {data.payments.map((p) => (
                <li key={p._id}>
                  <Link to={`/app/payments/${p._id}`} className="simple-link">
                    <div>
                      <strong>{money(p.amount, p.currency)} · {p.invoiceNumber}</strong>
                      <span>{timeAgo(p.createdAt)}</span>
                    </div>
                    <StatusBadge status={p.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h3><ShieldCheck size={16} /> Security alerts</h3></div>
          {data.alerts.length === 0 ? (
            <p className="muted pad">No alerts for this supplier.</p>
          ) : (
            <ul className="simple-list">
              {data.alerts.map((a) => (
                <li key={a._id}>
                  <div className="simple-link static">
                    <div>
                      <strong>{a.title}</strong>
                      <span>{timeAgo(a.createdAt)}</span>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function BankRegistrationForm({ orgId, supplierId, onDone }) {
  const registerBank = useAction(api.supplierBankAccounts.registerTrustedBank);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    bankName: "", accountNumber: "", iban: "", swift: "", accountHolder: "",
    verificationMethod: "Call to number on file", verificationNotes: "",
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await registerBank({
        organizationId: orgId,
        supplierId,
        bankName: form.bankName,
        accountNumber: form.accountNumber,
        iban: form.iban || undefined,
        swift: form.swift || undefined,
        accountHolder: form.accountHolder,
        verificationMethod: form.verificationMethod,
        verificationNotes: form.verificationNotes,
      });
      toast("Verified bank details registered.");
      onDone();
    } catch (error) {
      toast(cleanError(error), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="inline-form" onSubmit={submit}>
      <p className="muted">
        The account number is encrypted (AES-256-GCM) before storage and only ever shown masked.
      </p>
      <div className="grid-2">
        <label className="field"><span>Bank name</span>
          <input required value={form.bankName} onChange={(e) => set({ bankName: e.target.value })} />
        </label>
        <label className="field"><span>Account number</span>
          <input required value={form.accountNumber} onChange={(e) => set({ accountNumber: e.target.value })} />
        </label>
        <label className="field"><span>IBAN (optional)</span>
          <input value={form.iban} onChange={(e) => set({ iban: e.target.value })} />
        </label>
        <label className="field"><span>SWIFT/BIC (optional)</span>
          <input value={form.swift} onChange={(e) => set({ swift: e.target.value })} />
        </label>
      </div>
      <label className="field"><span>Account holder</span>
        <input required value={form.accountHolder} onChange={(e) => set({ accountHolder: e.target.value })} />
      </label>
      <div className="grid-2">
        <label className="field"><span>Verification method</span>
          <select value={form.verificationMethod} onChange={(e) => set({ verificationMethod: e.target.value })}>
            {["Call to number on file", "Video call with known contact", "Visit to supplier office", "Signed bank letter"].map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label className="field"><span>Verification notes</span>
          <input required value={form.verificationNotes} onChange={(e) => set({ verificationNotes: e.target.value })} placeholder="Who confirmed it and how" />
        </label>
      </div>
      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving…" : "Register bank details"}</button>
      </div>
    </form>
  );
}
