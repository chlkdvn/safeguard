import { Link } from "react-router-dom";
import { useQuery } from "convex/react";
import {
  AlertTriangle, ArrowRight, BadgeCheck, Bell, CheckCircle2, Clock, FileCheck2,
  Landmark, Mail, ShieldCheck, UserPlus, Users,
} from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { SeverityBadge, Spinner, StatCard, StatusBadge } from "../components/UI.jsx";
import { timeAgo, titleCase } from "../lib/format.js";

const ACTIVITY_ICONS = {
  SUPPLIER_REGISTERED: UserPlus,
  SUPPLIER_BANK_REGISTERED: Landmark,
  BANK_CHANGE_DETECTED: AlertTriangle,
  PAYMENT_REQUEST_CREATED: FileCheck2,
  PAYMENT_APPROVED: CheckCircle2,
  PAYMENT_APPROVAL_RECORDED: CheckCircle2,
  EMAIL_PROCESSED: Mail,
};

function activityText(eventType) {
  const map = {
    ORGANIZATION_CREATED: "Company workspace created",
    SUPPLIER_REGISTERED: "Supplier registered",
    SUPPLIER_BANK_REGISTERED: "Verified bank details registered",
    BANK_CHANGE_DETECTED: "Bank change detected",
    EMAIL_PROCESSED: "Supplier email processed",
    PAYMENT_REQUEST_CREATED: "Payment request submitted",
    PAYMENT_APPROVED: "Payment approved",
    PAYMENT_APPROVAL_RECORDED: "Payment approval recorded",
    MEMBER_ROLE_CHANGED: "Employee role changed",
    EMPLOYEE_INVITED: "Employee invited",
    BANK_CHANGE_CONFIRMED: "Bank change confirmed",
    MICROSOFT_ACCOUNT_CONNECTED: "Microsoft 365 connected",
  };
  return map[eventType] ?? titleCase(eventType);
}

export default function Overview() {
  const { orgId, org } = useOrg();
  const data = useQuery(api.dashboard.overview, { organizationId: orgId });

  if (!data) return <Spinner label="Loading dashboard…" />;
  const { stats, sparklines, security, recentAlerts, recentActivity } = data;
  const criticalLast24h = recentAlerts.filter(
    (a) => a.severity === "critical" && (a.status === "new" || a.status === "investigating"),
  ).length;

  return (
    <div className="page">
      {org?.isDemo && (
        <div className="demo-banner">
          <BadgeCheck size={16} />
          <span>
            You are in the <strong>Demo Company</strong> workspace. All data here is synthetic
            and kept separate from real company records.
          </span>
        </div>
      )}

      <header className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p>Monitor your business, detect threats, and keep your payments safe.</p>
        </div>
        <span className="window-pill">Last 7 days</span>
      </header>

      <section className="stat-grid">
        <StatCard label="Total Suppliers" value={stats.totalSuppliers}
          icon={<Users size={20} />} tone="blue" spark={sparklines.suppliers} />
        <StatCard label="Verified Suppliers" value={stats.verifiedSuppliers}
          icon={<BadgeCheck size={20} />} tone="green" spark={sparklines.verifiedSuppliers} />
        <StatCard label="Pending Verification" value={stats.pendingVerifications}
          icon={<Clock size={20} />} tone="amber" spark={sparklines.pendingVerifications} />
        <StatCard label="Active Alerts" value={stats.activeAlerts}
          icon={<AlertTriangle size={20} />} tone="red" spark={sparklines.activeAlerts} />
      </section>

      <section className="overview-row">
        <div className="hero-card">
          <div className="hero-icon"><ShieldCheck size={34} /></div>
          <div className="hero-copy">
            <h2>Your Business is Protected</h2>
            <p>
              {criticalLast24h > 0
                ? `${criticalLast24h} critical alert${criticalLast24h === 1 ? "" : "s"} need your attention.`
                : "No critical threats open right now."}
            </p>
            <Link to="/app/alerts" className="hero-btn">View Security Details <ArrowRight size={15} /></Link>
          </div>
          <div className="hero-shield" aria-hidden="true"><ShieldCheck size={140} /></div>
        </div>

        <div className="card security-overview">
          <div className="card-head">
            <h3>Security Overview</h3>
            <Link to="/app/email-integration" className="link">View Details <ArrowRight size={13} /></Link>
          </div>
          <ul className="security-rows">
            <li>
              <span className="row-label"><Mail size={16} /> Microsoft 365 Connection</span>
              <StatusBadge status={security.microsoftConnected ? "connected" : "disconnected"} label={security.microsoftConnected ? "Connected" : "Not connected"} />
            </li>
            <li>
              <span className="row-label"><Mail size={16} /> Email Monitoring</span>
              <StatusBadge status={security.emailMonitoringActive ? "active" : "pending"} label={security.emailMonitoringActive ? "Active" : "Inactive"} />
            </li>
            <li>
              <span className="row-label"><Landmark size={16} /> Pending Verification Cases</span>
              <strong className="row-number amber">{security.pendingVerificationCases}</strong>
            </li>
            <li>
              <span className="row-label"><AlertTriangle size={16} /> High-Risk Alerts</span>
              <strong className="row-number red">{security.highRiskAlerts}</strong>
            </li>
          </ul>
        </div>

        <div className="card recent-activity">
          <div className="card-head">
            <h3>Recent Activity</h3>
            <Link to="/app/audit" className="link">View All <ArrowRight size={13} /></Link>
          </div>
          <ul className="activity-list">
            {recentActivity.length === 0 && <li className="muted">No activity yet.</li>}
            {recentActivity.slice(0, 5).map((event) => {
              const Icon = ACTIVITY_ICONS[event.eventType] ?? Bell;
              return (
                <li key={event._id}>
                  <span className="activity-icon"><Icon size={15} /></span>
                  <div>
                    <strong>{activityText(event.eventType)}</strong>
                    <span>{event.metadata?.detail || event.metadata?.name || event.actorName} · {timeAgo(event.createdAt)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="overview-row lower">
        <div className="card alerts-table-card">
          <div className="card-head">
            <h3>Recent Security Alerts</h3>
            <Link to="/app/alerts" className="link">View All <ArrowRight size={13} /></Link>
          </div>
          {recentAlerts.length === 0 ? (
            <p className="muted pad">No alerts yet. Suspicious supplier emails will show up here.</p>
          ) : (
            <table className="table">
              <thead>
                <tr><th>Severity</th><th>Alert</th><th>Supplier</th><th>Detected</th><th>Status</th><th /></tr>
              </thead>
              <tbody>
                {recentAlerts.map((alert) => (
                  <tr key={alert._id}>
                    <td><SeverityBadge severity={alert.severity} /></td>
                    <td className="strong-cell">{alert.title}</td>
                    <td>{alert.supplierName ?? "—"}</td>
                    <td>{timeAgo(alert.createdAt)}</td>
                    <td><StatusBadge status={alert.status} /></td>
                    <td><Link to="/app/alerts" className="row-arrow"><ArrowRight size={14} /></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="card approvals-card">
          <div className="card-head">
            <h3>Payment Approvals</h3>
            <Link to="/app/payments" className="link">View All <ArrowRight size={13} /></Link>
          </div>
          <div className="approvals-body">
            <div className="approval-count">
              <span className="big-number">{stats.awaitingApprovals}</span>
              <div>
                <strong>Pending Approvals</strong>
                <p>Require your review</p>
              </div>
            </div>
            <div className="approval-art" aria-hidden="true">
              <FileCheck2 size={54} />
              <ShieldCheck size={26} className="art-badge" />
            </div>
            <Link to="/app/payments" className="btn primary block">Review Payments <ArrowRight size={15} /></Link>
            <p className="approval-foot">
              {stats.approvedPayments} payment{stats.approvedPayments === 1 ? "" : "s"} cleared to pay
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
