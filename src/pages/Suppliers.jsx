import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { ArrowRight, Plus, Search, Users } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { EmptyState, Modal, Spinner, StatusBadge, useToast } from "../components/UI.jsx";
import { can, MANAGEMENT } from "../lib/roles.js";
import { cleanError, dateTime } from "../lib/format.js";

export default function Suppliers() {
  const { orgId, role } = useOrg();
  const suppliers = useQuery(api.suppliers.list, { organizationId: orgId });
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState("");

  if (!suppliers) return <Spinner label="Loading suppliers…" />;
  const filtered = suppliers.filter((s) =>
    `${s.name} ${s.emailAddresses.join(" ")} ${s.country}`.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Suppliers</h1>
          <p>Supplier profiles, trusted bank details and verification status.</p>
        </div>
        {can(role, MANAGEMENT) && (
          <button className="btn primary" onClick={() => setShowAdd(true)}>
            <Plus size={16} /> Add supplier
          </button>
        )}
      </header>

      <div className="card">
        <div className="toolbar">
          <div className="search-box">
            <Search size={15} />
            <input placeholder="Search suppliers…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <span className="muted">{filtered.length} supplier{filtered.length === 1 ? "" : "s"}</span>
        </div>
        {filtered.length === 0 ? (
          <EmptyState title={suppliers.length ? "No suppliers match your search" : "No suppliers yet"}>
            {suppliers.length ? "Try a different name." : "Register a supplier to start tracking their verified bank details."}
          </EmptyState>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Supplier</th><th>Contact</th><th>Country</th><th>Currency</th><th>Status</th><th>Added</th><th /></tr>
            </thead>
            <tbody>
              {filtered.map((supplier) => (
                <tr key={supplier._id}>
                  <td className="strong-cell">{supplier.name}</td>
                  <td className="muted-cell">{supplier.emailAddresses.join(", ") || "—"}</td>
                  <td>{supplier.country}</td>
                  <td>{supplier.currency}</td>
                  <td><StatusBadge status={supplier.status} /></td>
                  <td className="muted-cell">{dateTime(supplier.createdAt).slice(0, 10)}</td>
                  <td>
                    <Link className="row-arrow" to={`/app/suppliers/${supplier._id}`} aria-label={`Open ${supplier.name}`}>
                      <ArrowRight size={14} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showAdd && <AddSupplierModal onClose={() => setShowAdd(false)} orgId={orgId} />}
    </div>
  );
}

function AddSupplierModal({ orgId, onClose }) {
  const createSupplier = useMutation(api.suppliers.create);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "", emails: "", country: "Nigeria", currency: "NGN", notes: "",
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await createSupplier({
        organizationId: orgId,
        name: form.name,
        emailAddresses: form.emails.split(",").map((e) => e.trim()).filter(Boolean),
        country: form.country,
        currency: form.currency,
        notes: form.notes || undefined,
      });
      toast("Supplier registered. Add their verified bank details next.");
      onClose();
    } catch (error) {
      toast(cleanError(error), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Register supplier" onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field"><span>Supplier name</span>
          <input required value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. ABC International Ltd" />
        </label>
        <label className="field"><span>Supplier email addresses</span>
          <input value={form.emails} onChange={(e) => set({ emails: e.target.value })} placeholder="accounts@abc.com, sales@abc.com" />
          <small>Comma separated. Used to match incoming supplier emails.</small>
        </label>
        <div className="grid-2">
          <label className="field"><span>Country</span>
            <input value={form.country} onChange={(e) => set({ country: e.target.value })} />
          </label>
          <label className="field"><span>Currency</span>
            <select value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
              {["NGN", "USD", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <label className="field"><span>Notes (optional)</span>
          <textarea rows={2} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </label>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? "Saving…" : "Register supplier"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
