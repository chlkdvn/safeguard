import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, Navigate, Outlet, useNavigate } from "react-router-dom";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  Bell, Building2, Check, ChevronDown, FileCheck2, Landmark, LayoutDashboard,
  LogOut, Mail, Menu, ScrollText, Settings, ShieldCheck, UserCog, Users, X,
} from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { initials, timeAgo } from "../lib/format.js";
import { roleLabel } from "../lib/roles.js";
import { Spinner } from "./UI.jsx";

const OrgContext = createContext(null);
export const useOrg = () => useContext(OrgContext);

const NAV = [
  { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/app/suppliers", label: "Suppliers", icon: Users },
  { to: "/app/bank-verification", label: "Bank Verification", icon: Landmark },
  { to: "/app/payments", label: "Payment Approvals", icon: FileCheck2, badge: "payments" },
  { to: "/app/alerts", label: "Security Alerts", icon: Bell, badge: "alerts" },
  { to: "/app/email-integration", label: "Email Integration", icon: Mail },
  { to: "/app/employees", label: "Employees", icon: UserCog },
  { to: "/app/audit", label: "Audit Logs", icon: ScrollText },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

function useConnectionLabel() {
  const state = useConvexConnectionState();
  if (state.isWebSocketConnected) return { label: "All systems operational", ok: true };
  return { label: state.connectionRetries > 0 ? "Reconnecting…" : "Connecting…", ok: false };
}

export default function Layout({ me }) {
  const { signOut } = useAuthActions();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const connection = useConnectionLabel();

  const organizations = me?.organizations ?? [];
  const storageKey = "safeguard_selected_org";
  const [orgId, setOrgIdState] = useState(() => localStorage.getItem(storageKey) || null);
  const org = organizations.find((o) => o._id === orgId) ?? organizations[0] ?? null;

  useEffect(() => {
    if (org && org._id !== orgId) setOrgIdState(org._id);
  }, [org, orgId]);

  const setOrgId = (id) => {
    localStorage.setItem(storageKey, id);
    setOrgIdState(id);
  };

  const notifications = useQuery(
    api.notifications.listMine,
    org ? { organizationId: org._id } : "skip",
  );
  const graphStatus = useQuery(
    api.microsoftGraph.status,
    org ? { organizationId: org._id } : "skip",
  );
  const markRead = useMutation(api.notifications.markRead);
  const markAllRead = useMutation(api.notifications.markAllRead);

  if (me === undefined) return <div className="splash"><Spinner label="Loading Safeguard…" /></div>;
  if (me === null) return <Navigate to="/login" replace />;
  if (organizations.length === 0) return <Navigate to="/onboarding" replace />;

  const unread = (notifications ?? []).filter((n) => !n.read).length;
  const mailbox = graphStatus?.mailboxes?.find((m) => m.status === "connected") ?? null;

  return (
    <OrgContext.Provider value={{ org, role: org?.role, orgId: org?._id, me, setOrgId }}>
      <div className="shell">
        {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}
        <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
          <div className="sidebar-brand">
            <div className="brand-shield"><ShieldCheck size={22} /></div>
            <div>
              <strong>Safeguard</strong>
              <span>Secure Your Business</span>
            </div>
            <button className="icon-btn ghost sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
              <X size={18} />
            </button>
          </div>

          <nav className="sidebar-nav">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
                onClick={() => setSidebarOpen(false)}
              >
                <item.icon size={18} />
                <span>{item.label}</span>
                {item.badge === "alerts" && unread > 0 && <em className="nav-badge">{unread}</em>}
              </NavLink>
            ))}
          </nav>

          <div className="sidebar-foot">
            <div className="sidebar-status">
              <div className={`status-dot ${mailbox ? "on" : "off"}`} />
              <div>
                <strong>Microsoft 365</strong>
                <span>
                  {mailbox
                    ? `Monitoring: ${mailbox.subscriptionExpiresAt ? "Active" : "Connected"}`
                    : graphStatus?.microsoftConfigured
                      ? "Not connected"
                      : "Integration not configured"}
                </span>
              </div>
            </div>
            <div className="sidebar-tagline">
              <ShieldCheck size={16} />
              <span>Real-time protection against fraudulent payment instructions.</span>
            </div>
            <span className="sidebar-version">Safeguard v1.0.0</span>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div className="topbar-left">
              <button className="icon-btn burger" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
                <Menu size={20} />
              </button>
              <details className="dropdown org-switcher">
                <summary>
                  <Building2 size={16} />
                  <span className="org-name">{org?.name}</span>
                  {org?.isDemo && <em className="demo-chip">Demo</em>}
                  <ChevronDown size={14} />
                </summary>
                <div className="dropdown-menu">
                  <p className="dropdown-label">Your companies</p>
                  {organizations.map((o) => (
                    <button
                      key={o._id}
                      className={`dropdown-item ${o._id === org?._id ? "selected" : ""}`}
                      onClick={() => setOrgId(o._id)}
                    >
                      <Building2 size={14} />
                      <span>{o.name}</span>
                      {o.isDemo && <em className="demo-chip">Demo</em>}
                      {o._id === org?._id && <Check size={14} className="check" />}
                    </button>
                  ))}
                  <p className="dropdown-note">Join another company via an invitation link.</p>
                </div>
              </details>
            </div>

            <div className="topbar-right">
              <span className={`system-status ${connection.ok ? "ok" : ""}`}>
                <span className="dot" /> {connection.label}
              </span>

              <details className="dropdown bell">
                <summary className="icon-btn" aria-label="Notifications">
                  <Bell size={19} />
                  {unread > 0 && <em className="bell-badge">{unread}</em>}
                </summary>
                <div className="dropdown-menu notifications">
                  <div className="dropdown-head">
                    <p className="dropdown-label">Notifications</p>
                    {unread > 0 && org && (
                      <button className="link" onClick={() => markAllRead({ organizationId: org._id })}>
                        Mark all read
                      </button>
                    )}
                  </div>
                  {(notifications ?? []).length === 0 && (
                    <p className="dropdown-note">Nothing yet. Alerts and approvals appear here.</p>
                  )}
                  {(notifications ?? []).slice(0, 8).map((n) => (
                    <button
                      key={n._id}
                      className={`dropdown-item notification ${n.read ? "read" : ""}`}
                      onClick={() => {
                        if (!n.read) markRead({ organizationId: org._id, notificationId: n._id });
                        if (n.link) navigate(n.link);
                      }}
                    >
                      <span className="notification-title">{n.title}</span>
                      {n.body && <span className="notification-body">{n.body}</span>}
                      <span className="notification-time">{timeAgo(n.createdAt)}</span>
                    </button>
                  ))}
                </div>
              </details>

              <details className="dropdown user-menu">
                <summary>
                  <span className="avatar">{initials(me.name)}</span>
                  <span className="user-meta">
                    <strong>{me.name ?? "Your account"}</strong>
                    <small>{roleLabel(org?.role)}</small>
                  </span>
                  <ChevronDown size={14} />
                </summary>
                <div className="dropdown-menu">
                  <button className="dropdown-item" onClick={() => navigate("/app/settings")}>
                    <Settings size={14} /> Account settings
                  </button>
                  <button className="dropdown-item" onClick={async () => { await signOut(); navigate("/login"); }}>
                    <LogOut size={14} /> Sign out
                  </button>
                </div>
              </details>
            </div>
          </header>

          <main className="content">
            <Outlet />
          </main>
        </div>
      </div>
    </OrgContext.Provider>
  );
}
