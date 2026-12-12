import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "convex/react";
import { ArrowRight, Landmark } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { EmptyState, Spinner, StatusBadge } from "../components/UI.jsx";
import { timeAgo, titleCase } from "../lib/format.js";

const FILTERS = ["open", "under_investigation", "confirmed", "rejected", "all"];

export default function BankVerification() {
  const { orgId } = useOrg();
  const [filter, setFilter] = useState("open");
  const cases = useQuery(api.bankChangeCases.list, {
    organizationId: orgId,
    ...(filter === "all" ? {} : { status: filter }),
  });

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Bank Verification</h1>
          <p>Independently verify supplier bank changes before any payment can be approved.</p>
        </div>
      </header>

      <div className="card">
        <div className="toolbar">
          <div className="tabs">
            {FILTERS.map((f) => (
              <button key={f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)}>
                {titleCase(f)}
              </button>
            ))}
          </div>
        </div>

        {!cases ? (
          <Spinner />
        ) : cases.length === 0 ? (
          <EmptyState title={`No ${filter === "all" ? "" : titleCase(filter) + " "}bank-change cases`}>
            <Landmark size={0} />
            When a supplier email proposes different bank details, a case appears here.
          </EmptyState>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Supplier</th><th>Proposed bank</th><th>Reason</th><th>Confidence</th><th>Detected</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {cases.map((c) => (
                <tr key={c._id}>
                  <td className="strong-cell">{c.supplierName}</td>
                  <td>{c.proposed.bankName || "Unknown bank"} · {c.proposed.accountMasked}</td>
                  <td className="muted-cell truncate">{c.detectionReason}</td>
                  <td>{c.confidence}/100</td>
                  <td className="muted-cell">{timeAgo(c.createdAt)}</td>
                  <td><StatusBadge status={c.status} /></td>
                  <td>
                    <Link className="row-arrow" to={`/app/bank-verification/${c._id}`} aria-label="Open case">
                      <ArrowRight size={14} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
