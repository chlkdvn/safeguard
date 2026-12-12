import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { AlertTriangle, ArrowRight, Bell } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import {
  EmptyState, Modal, SeverityBadge, Spinner, StatusBadge, useToast,
} from "../components/UI.jsx";
import { can, MANAGEMENT, REVIEWERS } from "../lib/roles.js";
import { cleanError, dateTime, timeAgo, titleCase } from "../lib/format.js";

const FILTERS = ["all", "new", "investigating", "resolved", "dismissed"];

export default function Alerts() {
  const { orgId } = useOrg();
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const alerts = useQuery(api.securityAlerts.list, {
    organizationId: orgId,
    ...(filter === "all" ? {} : { status: filter }),
  });

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Security Alerts</h1>
          <p>Detections from email monitoring, bank-change checks and approval workflow.</p>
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
        {!alerts ? <Spinner /> : alerts.length === 0 ? (
          <EmptyState title="No alerts in this view">
            Critical alerts stay here until someone resolves or dismisses them.
          </EmptyState>
        ) : (
          <ul className="alert-list">
            {alerts.map((alert) => (
              <li key={alert._id}>
                <button className="alert-row" onClick={() => setSelected(alert)}>
                  <span className={`alert-icon ${alert.severity}`}>
                    {alert.severity === "critical" ? <AlertTriangle size={17} /> : <Bell size={17} />}
                  </span>
                  <span className="alert-main">
                    <strong>{alert.title}</strong>
                    <span>
                      {alert.supplierName ?? "No supplier"} · {timeAgo(alert.createdAt)}
                      {alert.assignedToName ? ` · assigned to ${alert.assignedToName}` : ""}
                    </span>
                  </span>
                  <span className="alert-badges">
                    <SeverityBadge severity={alert.severity} />
                    <StatusBadge status={alert.status} />
                  </span>
                  <ArrowRight size={15} className="row-arrow" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selected && <AlertModal alert={selected} orgId={orgId} onClose={() => setSelected(null)} />}
    </div>
  );
}

function AlertModal({ alert, orgId, onClose }) {
  const { role } = useOrg();
  const assign = useMutation(api.securityAlerts.assign);
  const setStatus = useMutation(api.securityAlerts.setStatus);
  const toast = useToast();
  const [notes, setNotes] = useState("");

  const run = async (fn, success) => {
    try { await fn(); toast(success); onClose(); } catch (error) { toast(cleanError(error), "error"); }
  };

  return (
    <Modal title={alert.title} onClose={onClose} wide>
      <div className="alert-detail-head">
        <SeverityBadge severity={alert.severity} />
        <StatusBadge status={alert.status} />
        <span className="muted">{dateTime(alert.createdAt)}</span>
      </div>
      <dl className="kv">
        <dt>Category</dt><dd>{titleCase(alert.category)}</dd>
        <dt>Supplier</dt><dd>{alert.supplierName ?? "—"}</dd>
        <dt>Assigned to</dt><dd>{alert.assignedToName ?? "Unassigned"}</dd>
        <dt>Description</dt><dd>{alert.description}</dd>
        <dt>Recommended action</dt><dd>{alert.recommendedAction}</dd>
        {alert.resolutionNotes && <><dt>Resolution</dt><dd>{alert.resolutionNotes}</dd></>}
      </dl>

      {can(role, REVIEWERS) && alert.status !== "resolved" && alert.status !== "dismissed" && (
        <>
          <div className="action-row">
            <button className="btn" onClick={() => run(
              () => assign({ organizationId: orgId, alertId: alert._id }),
              "Alert assigned to you.",
            )}>Assign to me</button>
          </div>
          <label className="field"><span>Resolution / dismissal notes</span>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <div className="form-actions">
            <button className="btn success" onClick={() => run(
              () => setStatus({ organizationId: orgId, alertId: alert._id, status: "resolved", resolutionNotes: notes }),
              "Alert resolved.",
            )}>Resolve alert</button>
            {can(role, MANAGEMENT) && (
              <button className="btn danger" onClick={() => run(
                () => setStatus({ organizationId: orgId, alertId: alert._id, status: "dismissed", resolutionNotes: notes }),
                "Alert dismissed.",
              )}>Dismiss</button>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
