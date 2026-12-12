import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { Copy, Mail, Trash2, UserPlus } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { Modal, Spinner, useToast } from "../components/UI.jsx";
import { ALL_ROLES, can, INVITABLE_ROLES, MANAGEMENT, roleLabel } from "../lib/roles.js";
import { cleanError, dateTime } from "../lib/format.js";

export default function Employees() {
  const { orgId, role, me } = useOrg();
  const members = useQuery(api.memberships.listMembers, { organizationId: orgId });
  const management = can(role, MANAGEMENT);
  const invites = useQuery(
    api.invitations.listPending,
    management ? { organizationId: orgId } : "skip",
  );
  const updateRole = useMutation(api.memberships.updateRole);
  const removeMember = useMutation(api.memberships.removeMember);
  const revoke = useMutation(api.invitations.revoke);
  const toast = useToast();
  const [showInvite, setShowInvite] = useState(false);
  const [inviteResult, setInviteResult] = useState(null);

  if (!members) return <Spinner label="Loading employees…" />;

  const changeRole = async (membershipId, newRole) => {
    try {
      await updateRole({ organizationId: orgId, membershipId, role: newRole });
      toast("Role updated.");
    } catch (error) { toast(cleanError(error), "error"); }
  };

  const remove = async (membershipId) => {
    if (!window.confirm("Remove this member from the company?")) return;
    try {
      await removeMember({ organizationId: orgId, membershipId });
      toast("Member removed.");
    } catch (error) { toast(cleanError(error), "error"); }
  };

  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast("Invite link copied."); }
    catch { toast("Could not copy. Select the link manually.", "error"); }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Employees</h1>
          <p>Roles are enforced on the backend, not just hidden in the interface.</p>
        </div>
        {management && (
          <button className="btn primary" onClick={() => { setInviteResult(null); setShowInvite(true); }}>
            <UserPlus size={16} /> Invite employee
          </button>
        )}
      </header>

      <section className="card">
        <div className="card-head"><h3>Members ({members.length})</h3></div>
        <table className="table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th /></tr></thead>
          <tbody>
            {members.map((m) => (
              <tr key={m._id}>
                <td className="strong-cell">{m.name}{m.userId === me._id ? " (you)" : ""}</td>
                <td className="muted-cell">{m.email ?? "—"}</td>
                <td>
                  {management && m.userId !== me._id ? (
                    <select
                      value={m.role}
                      onChange={(e) => changeRole(m._id, e.target.value)}
                      className="inline-select"
                    >
                      {ALL_ROLES.filter((r) => r !== "owner" || role === "owner").map((r) => (
                        <option key={r} value={r}>{roleLabel(r)}</option>
                      ))}
                    </select>
                  ) : roleLabel(m.role)}
                </td>
                <td className="muted-cell">{dateTime(m.joinedAt).slice(0, 10)}</td>
                <td>
                  {management && m.userId !== me._id && (
                    <button className="icon-btn danger" onClick={() => remove(m._id)} aria-label="Remove member">
                      <Trash2 size={15} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {management && (
        <section className="card">
          <div className="card-head"><h3>Pending invitations</h3></div>
          {!invites ? <Spinner /> : invites.length === 0 ? (
            <p className="muted pad">No pending invitations.</p>
          ) : (
            <table className="table">
              <thead><tr><th>Email</th><th>Role</th><th>Expires</th><th /></tr></thead>
              <tbody>
                {invites.map((invite) => (
                  <tr key={invite._id}>
                    <td className="strong-cell">{invite.email}</td>
                    <td>{roleLabel(invite.role)}</td>
                    <td className="muted-cell">{dateTime(invite.expiresAt)}</td>
                    <td>
                      <button className="btn small danger" onClick={async () => {
                        try {
                          await revoke({ organizationId: orgId, invitationId: invite._id });
                          toast("Invitation revoked.");
                        } catch (error) { toast(cleanError(error), "error"); }
                      }}>Revoke</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {showInvite && (
        <InviteModal
          orgId={orgId}
          callerRole={role}
          result={inviteResult}
          onResult={setInviteResult}
          onClose={() => setShowInvite(false)}
          onCopy={copy}
        />
      )}
    </div>
  );
}

function InviteModal({ orgId, callerRole, result, onResult, onClose, onCopy }) {
  const createInvite = useAction(api.invitations.create);
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("accountant");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const created = await createInvite({ organizationId: orgId, email, role: inviteRole });
      onResult({ ...created, link: `${window.location.origin}/invite/${created.token}` });
      toast("Invitation created.");
    } catch (error) {
      toast(cleanError(error), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Invite employee" onClose={onClose}>
      {result ? (
        <div>
          <p className="muted">
            Share this single-use link (expires in 7 days). No email provider is configured, so
            Safeguard does not send it automatically.
          </p>
          <div className="invite-link-row">
            <code className="invite-link">{result.link}</code>
            <button className="btn" onClick={() => onCopy(result.link)}><Copy size={15} /> Copy</button>
          </div>
          <div className="form-actions">
            <button className="btn primary" onClick={onClose}>Done</button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit}>
          <label className="field"><span>Email address</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@company.com" />
          </label>
          <label className="field"><span>Role</span>
            <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
              {INVITABLE_ROLES.filter((r) => r !== "admin" || callerRole === "owner").map((r) => (
                <option key={r} value={r}>{roleLabel(r)}</option>
              ))}
            </select>
          </label>
          <div className="form-actions">
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={busy}>
              <Mail size={15} /> {busy ? "Creating…" : "Create invitation"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
