import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { Building2, KeyRound, PlayCircle, ShieldCheck, User } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useOrg } from "../components/Layout.jsx";
import { useToast } from "../components/UI.jsx";
import { can, MANAGEMENT } from "../lib/roles.js";
import { cleanError } from "../lib/format.js";

export default function Settings() {
  const { org, orgId, role, me, setOrgId } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();

  const orgData = useQuery(api.organizations.get, { organizationId: orgId });
  const updateProfile = useMutation(api.users.updateProfile);
  const updateOrg = useMutation(api.organizations.updateProfile);
  const updateSettings = useMutation(api.organizations.updateSettings);
  const changePassword = useMutation(api.auth.changePassword);
  const loadDemo = useAction(api.demo.loadDemoWorkspace);

  const [profile, setProfile] = useState({ name: "", email: "" });
  const [company, setCompany] = useState({
    name: "", businessEmail: "", country: "", businessType: "", companySize: "",
  });
  const [settings, setSettings] = useState({
    approvalsRequiredDefault: 2, requireSecondReviewerForBankChange: true,
    ownerOnlyBankVerification: true, emailNotificationsEnabled: false,
  });
  const [password, setPassword] = useState({ current: "", next: "", confirm: "", signOutOthers: false });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me) setProfile({ name: me.name ?? "", email: me.email ?? "" });
  }, [me?.name, me?.email]);

  useEffect(() => {
    if (orgData) {
      setCompany({
        name: orgData.name ?? "", businessEmail: orgData.businessEmail ?? "",
        country: orgData.country ?? "", businessType: orgData.businessType ?? "",
        companySize: orgData.companySize ?? "",
      });
      if (orgData.settings) {
        setSettings({
          approvalsRequiredDefault: orgData.settings.approvalsRequiredDefault,
          requireSecondReviewerForBankChange: orgData.settings.requireSecondReviewerForBankChange,
          ownerOnlyBankVerification: orgData.settings.ownerOnlyBankVerification,
          emailNotificationsEnabled: orgData.settings.emailNotificationsEnabled,
        });
      }
    }
  }, [orgData?._id, orgData?.settings?._id, orgData?.settings?.approvalsRequiredDefault]);

  const run = async (fn, success) => {
    setBusy(true);
    try { await fn(); toast(success); } catch (error) { toast(cleanError(error), "error"); } finally { setBusy(false); }
  };

  return (
    <div className="page settings-page">
      <header className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Company profile, approval policy, account security and demo workspace.</p>
        </div>
      </header>

      <section className="card">
        <div className="card-head"><h3><User size={16} /> Your profile</h3></div>
        <div className="grid-2">
          <label className="field"><span>Full name</span>
            <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
          </label>
          <label className="field"><span>Email</span>
            <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
          </label>
        </div>
        <button className="btn primary" disabled={busy} onClick={() => run(
          () => updateProfile({ name: profile.name, email: profile.email || undefined }),
          "Profile updated.",
        )}>Save profile</button>
      </section>

      <section className="card">
        <div className="card-head"><h3><Building2 size={16} /> Company profile</h3></div>
        <div className="grid-2">
          <label className="field"><span>Company name</span>
            <input value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} />
          </label>
          <label className="field"><span>Business email</span>
            <input type="email" value={company.businessEmail} onChange={(e) => setCompany({ ...company, businessEmail: e.target.value })} />
          </label>
          <label className="field"><span>Country</span>
            <input value={company.country} onChange={(e) => setCompany({ ...company, country: e.target.value })} />
          </label>
          <label className="field"><span>Business type</span>
            <input value={company.businessType} onChange={(e) => setCompany({ ...company, businessType: e.target.value })} />
          </label>
        </div>
        {can(role, MANAGEMENT) ? (
          <button className="btn primary" disabled={busy} onClick={() => run(
            () => updateOrg({ organizationId: orgId, ...company }),
            "Company profile updated.",
          )}>Save company</button>
        ) : <p className="muted">Only the owner or an administrator can edit the company profile.</p>}
      </section>

      <section className="card">
        <div className="card-head"><h3><ShieldCheck size={16} /> Approval &amp; security policy</h3></div>
        <div className="grid-2">
          <label className="field"><span>Approvals required per payment</span>
            <select value={settings.approvalsRequiredDefault}
              onChange={(e) => setSettings({ ...settings, approvalsRequiredDefault: Number(e.target.value) })}
              disabled={role !== "owner"}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={settings.requireSecondReviewerForBankChange}
              onChange={(e) => setSettings({ ...settings, requireSecondReviewerForBankChange: e.target.checked })}
              disabled={role !== "owner"} />
            <span>Second reviewer required for bank changes</span>
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={settings.ownerOnlyBankVerification}
              onChange={(e) => setSettings({ ...settings, ownerOnlyBankVerification: e.target.checked })}
              disabled={role !== "owner"} />
            <span>Only the owner may confirm bank changes</span>
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={settings.emailNotificationsEnabled}
              onChange={(e) => setSettings({ ...settings, emailNotificationsEnabled: e.target.checked })}
              disabled={role !== "owner"} />
            <span>Email notifications (provider required)</span>
          </label>
        </div>
        {role === "owner" ? (
          <button className="btn primary" disabled={busy} onClick={() => run(
            () => updateSettings({ organizationId: orgId, ...settings }),
            "Security settings saved.",
          )}>Save policy</button>
        ) : <p className="muted">Only the owner can change security settings.</p>}
      </section>

      <section className="card">
        <div className="card-head"><h3><KeyRound size={16} /> Change password</h3></div>
        <div className="grid-2">
          <label className="field"><span>Current password</span>
            <input type="password" value={password.current} autoComplete="current-password"
              onChange={(e) => setPassword({ ...password, current: e.target.value })} />
          </label>
          <label className="field"><span>New password</span>
            <input type="password" value={password.next} autoComplete="new-password"
              onChange={(e) => setPassword({ ...password, next: e.target.value })} />
          </label>
          <label className="field"><span>Confirm new password</span>
            <input type="password" value={password.confirm} autoComplete="new-password"
              onChange={(e) => setPassword({ ...password, confirm: e.target.value })} />
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={password.signOutOthers}
              onChange={(e) => setPassword({ ...password, signOutOthers: e.target.checked })} />
            <span>Sign out other sessions</span>
          </label>
        </div>
        <button className="btn primary" disabled={busy} onClick={async () => {
          if (password.next !== password.confirm) { toast("New passwords do not match.", "error"); return; }
          setBusy(true);
          try {
            const result = await changePassword({
              currentPassword: password.current,
              newPassword: password.next,
              signOutOtherSessions: password.signOutOthers,
            });
            if (result?.success) {
              toast("Password changed.");
              setPassword({ current: "", next: "", confirm: "", signOutOthers: false });
            } else {
              toast(result?.userError?.error?.replaceAll("_", " ").toLowerCase() ?? "Could not change password.", "error");
            }
          } catch (error) { toast(cleanError(error), "error"); } finally { setBusy(false); }
        }}>Change password</button>
      </section>

      <section className="card">
        <div className="card-head"><h3><PlayCircle size={16} /> Demo workspace</h3></div>
        <p className="muted">
          Load a separate, clearly-labelled synthetic company with sample suppliers, a bank-change
          case, alerts and payment approvals. Demo data never mixes with your records.
        </p>
        <button className="btn" disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            const result = await loadDemo();
            setOrgId(result.organizationId);
            toast("Demo workspace ready.");
            navigate("/app");
          } catch (error) { toast(cleanError(error), "error"); } finally { setBusy(false); }
        }}>Load demo workspace</button>
      </section>

      <section className="card muted-card">
        <p>
          Safeguard v1.0.0 · Current workspace: <strong>{org?.name}</strong> · Your role: <strong>{role}</strong>.
          Banking data is encrypted with AES-256-GCM and compared using keyed HMAC fingerprints.
        </p>
      </section>
    </div>
  );
}
