import { useState } from "react";
import { useQuery } from "convex/react";
import { ScrollText } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { EmptyState, Spinner, StatusBadge } from "../components/UI.jsx";
import { can, AUDIT_VIEWERS } from "../lib/roles.js";
import { dateTime, titleCase } from "../lib/format.js";

function metadataSummary(metadata) {
  if (!metadata || typeof metadata !== "object") return "—";
  const parts = Object.entries(metadata)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .slice(0, 4)
    .map(([key, value]) => `${titleCase(key)}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`);
  return parts.join(" · ") || "—";
}

export default function AuditLogs() {
  const { orgId, role } = useOrg();
  const [eventType, setEventType] = useState("all");
  const allowed = can(role, AUDIT_VIEWERS);
  const eventTypes = useQuery(api.auditLogs.eventTypes, allowed ? { organizationId: orgId } : "skip");
  const logs = useQuery(
    api.auditLogs.list,
    allowed
      ? { organizationId: orgId, ...(eventType === "all" ? {} : { eventType }), limit: 200 }
      : "skip",
  );

  if (!allowed) {
    return (
      <div className="page">
        <header className="page-head"><div><h1>Audit Logs</h1><p>Append-only record of every security-relevant action.</p></div></header>
        <EmptyState title="You do not have access to audit logs">
          Only owners, administrators and finance managers can view the company audit trail.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Audit Logs</h1>
          <p>Append-only record of every security-relevant action. Entries cannot be edited or deleted.</p>
        </div>
      </header>
      <div className="card">
        <div className="toolbar">
          <div className="filter-row">
            <ScrollText size={15} />
            <select value={eventType} onChange={(e) => setEventType(e.target.value)}>
              <option value="all">All event types</option>
              {(eventTypes ?? []).map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>
        </div>
        {!logs ? <Spinner /> : logs.length === 0 ? (
          <EmptyState title="No audit entries yet">Actions across the workspace will be recorded here.</EmptyState>
        ) : (
          <table className="table">
            <thead><tr><th>Time</th><th>Event</th><th>Actor</th><th>Target</th><th>Outcome</th><th>Details</th></tr></thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log._id}>
                  <td className="muted-cell nowrap">{dateTime(log.createdAt)}</td>
                  <td className="strong-cell">{log.eventType}</td>
                  <td>{log.actorName ?? "System"}</td>
                  <td className="muted-cell">{log.targetType ? `${log.targetType}${log.targetId ? ` · ${log.targetId.slice(0, 8)}…` : ""}` : "—"}</td>
                  <td><StatusBadge status={log.outcome} /></td>
                  <td className="muted-cell details-cell">{metadataSummary(log.metadata)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
