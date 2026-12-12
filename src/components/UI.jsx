import {
  createContext, useCallback, useContext, useEffect, useState,
} from "react";
import { X } from "lucide-react";

/* ---------- toasts ---------- */
const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, tone = "info") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((current) => [...current, { id, message, tone }]);
    setTimeout(() => {
      setToasts((current) => current.filter((t) => t.id !== id));
    }, 5000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>{t.message}</div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ---------- small primitives ---------- */
export function Spinner({ label = "Loading…" }) {
  return (
    <div className="loading">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

const STATUS_TONES = {
  verified: "green", approved: "green", resolved: "green", connected: "green",
  active: "green", processed: "green", confirmed: "green", success: "green",
  new: "blue", info: "blue",
  pending: "amber", pending_approval: "amber", pending_verification: "amber",
  under_review: "amber", under_investigation: "amber", on_hold: "amber",
  investigating: "amber", manual_review: "amber", flagged: "amber",
  warning: "amber", open: "amber", bank_under_review: "amber",
  suspended: "red", rejected: "red", critical: "red", error: "red",
  expired: "red", cancelled: "gray", dismissed: "gray", ignored: "gray",
  disconnected: "gray", unverified: "gray",
};

export function StatusBadge({ status, label }) {
  const text = label ?? String(status ?? "").replaceAll("_", " ");
  return <span className={`pill ${STATUS_TONES[status] ?? "gray"}`}>{text}</span>;
}

export function SeverityBadge({ severity }) {
  const label = severity === "critical" ? "Critical" : severity === "warning" ? "Warning" : "Info";
  return <StatusBadge status={severity} label={label} />;
}

/* ---------- modal ---------- */
export function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/* ---------- stats + sparkline ---------- */
export function Sparkline({ values = [], tone = "blue" }) {
  const max = Math.max(1, ...values);
  const width = 160;
  const height = 36;
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const points = values
    .map((value, index) => `${index * step},${height - 3 - (value / max) * (height - 8)}`)
    .join(" ");
  return (
    <svg className={`sparkline ${tone}`} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points || `0,${height - 3} ${width},${height - 3}`} fill="none" strokeWidth="2" />
    </svg>
  );
}

export function StatCard({ label, value, icon, tone = "blue", spark }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <div className={`stat-icon ${tone}`}>{icon}</div>
        <div>
          <div className="stat-label">{label}</div>
          <div className="stat-value">{value}</div>
        </div>
      </div>
      <Sparkline values={spark ?? []} tone={tone} />
    </div>
  );
}
