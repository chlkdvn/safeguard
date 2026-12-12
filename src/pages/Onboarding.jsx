import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { ShieldCheck } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { useToast } from "../components/UI.jsx";
import { cleanError } from "../lib/format.js";

const STEPS = [
  "Your profile", "Company", "Microsoft 365", "First supplier", "Approval policy", "Finish",
];

export default function Onboarding() {
  const me = useQuery(api.users.me);
  const navigate = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [orgId, setOrgId] = useState(null);
  const [busy, setBusy] = useState(false);

  const updateProfile = useMutation(api.users.updateProfile);
  const createOrg = useMutation(api.organizations.create);
  const createSupplier = useMutation(api.suppliers.create);
  const registerBank = useAction(api.supplierBankAccounts.registerTrustedBank);
  const updateSettings = useMutation(api.organizations.updateSettings);
  const beginOAuth = useAction(api.microsoftGraph.beginOAuth);
  const graphStatus = useQuery(
    api.microsoftGraph.status,
    orgId ? { organizationId: orgId } : "skip",
  );

  const [profile, setProfile] = useState({ name: "", email: "" });
  const [company, setCompany] = useState({
    name: "", businessEmail: "", country: "Nigeria",
    businessType: "Importer / Exporter", companySize: "1-10",
  });
  const [supplier, setSupplier] = useState({
    name: "", email: "", country: "Nigeria", currency: "NGN",
    bank: "", account: "", holder: "", method: "Call to number on file", notes: "",
  });
  const [policy, setPolicy] = useState({ approvals: 2, secondReviewer: true });

  useEffect(() => {
    if (me) {
      setProfile((p) => ({ name: p.name || me.name || "", email: p.email || me.email || "" }));
    }
  }, [me]);

  if (me === null) return <Navigate to="/login" replace />;
  if (me && me.organizations.length > 0 && !orgId) return <Navigate to="/app" replace />;

  const run = async (fn) => {
    setBusy(true);
    try {
      await fn();
    } catch (error) {
      toast(cleanError(error), "error");
    } finally {
      setBusy(false);
    }
  };

  const stepActions = {
    0: () => run(async () => {
      if (!profile.name.trim()) throw new Error("Your name is required");
      await updateProfile({ name: profile.name, email: profile.email || undefined });
      setStep(1);
    }),
    1: () => run(async () => {
      if (!company.name.trim()) throw new Error("Company name is required");
      const id = await createOrg({
        name: company.name, businessEmail: company.businessEmail,
        country: company.country, businessType: company.businessType,
        companySize: company.companySize,
      });
      setOrgId(id);
      setStep(2);
    }),
    2: () => {
      if (!graphStatus?.microsoftConfigured) {
        toast("Microsoft 365 is not configured on this deployment. You can connect it later from Email Integration.", "info");
        setStep(3);
        return;
      }
      run(async () => {
        const url = await beginOAuth({ organizationId: orgId });
        window.location.href = url;
      });
    },
    3: () => run(async () => {
      if (!supplier.name.trim()) { setStep(4); return; }
      const supplierId = await createSupplier({
        organizationId: orgId, name: supplier.name,
        emailAddresses: supplier.email ? [supplier.email] : [],
        country: supplier.country, currency: supplier.currency,
      });
      if (supplier.bank.trim() || supplier.account.trim()) {
        if (!supplier.account.trim() || !supplier.holder.trim()) {
          throw new Error("Account number and account holder are required to register bank details");
        }
        if (!supplier.notes.trim()) {
          throw new Error("Describe how you independently verified the bank details");
        }
        await registerBank({
          organizationId: orgId, supplierId,
          bankName: supplier.bank, accountNumber: supplier.account,
          accountHolder: supplier.holder,
          verificationMethod: supplier.method, verificationNotes: supplier.notes,
        });
      }
      setStep(4);
    }),
    4: () => run(async () => {
      await updateSettings({
        organizationId: orgId,
        approvalsRequiredDefault: policy.approvals,
        requireSecondReviewerForBankChange: policy.secondReviewer,
        ownerOnlyBankVerification: true,
        emailNotificationsEnabled: false,
      });
      setStep(5);
    }),
  };

  return (
    <div className="onboarding-page">
      <header className="onboarding-head">
        <div className="brand-row">
          <div className="brand-shield"><ShieldCheck size={20} /></div>
          <strong>Safeguard</strong>
        </div>
        <span>Set up your company workspace</span>
      </header>

      <ol className="stepper">
        {STEPS.map((label, index) => (
          <li key={label} className={index === step ? "current" : index < step ? "done" : ""}>
            <span className="step-dot">{index < step ? "✓" : index + 1}</span>
            <span className="step-label">{label}</span>
          </li>
        ))}
      </ol>

      <main className="onboarding-card">
        {step === 0 && (
          <>
            <h2>Your profile</h2>
            <p className="muted">This is how your name appears in approvals and audit logs.</p>
            <label className="field"><span>Full name</span>
              <input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} placeholder="e.g. Adaeze Okafor" />
            </label>
            <label className="field"><span>Work email (optional)</span>
              <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} placeholder="you@company.com" />
              <small>Used to match invitations from other companies.</small>
            </label>
            <button className="btn primary" disabled={busy} onClick={stepActions[0]}>
              Continue
            </button>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Company profile</h2>
            <p className="muted">Every record in Safeguard is isolated to this workspace.</p>
            <label className="field"><span>Company name</span>
              <input value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} placeholder="e.g. ABC Trading Ltd" />
            </label>
            <label className="field"><span>Business email</span>
              <input type="email" value={company.businessEmail} onChange={(e) => setCompany({ ...company, businessEmail: e.target.value })} placeholder="finance@company.com" />
            </label>
            <div className="grid-2">
              <label className="field"><span>Country</span>
                <input value={company.country} onChange={(e) => setCompany({ ...company, country: e.target.value })} />
              </label>
              <label className="field"><span>Business type</span>
                <select value={company.businessType} onChange={(e) => setCompany({ ...company, businessType: e.target.value })}>
                  {["Importer / Exporter", "Real estate", "Car dealership", "Construction", "Procurement", "Manufacturing", "Services", "Other"].map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
            </div>
            <label className="field"><span>Company size</span>
              <select value={company.companySize} onChange={(e) => setCompany({ ...company, companySize: e.target.value })}>
                {["1-10", "11-50", "51-200", "201-500", "500+"].map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
            <button className="btn primary" disabled={busy} onClick={stepActions[1]}>
              Create workspace
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <h2>Connect Microsoft 365</h2>
            <p className="muted">
              Optional. Safeguard reads supplier emails from an authorized mailbox using
              Microsoft Graph with delegated, read-only mail access
              (<code>Mail.Read</code>). It never asks for your Microsoft password and never
              stores session cookies.
            </p>
            <div className="info-box">
              {graphStatus?.microsoftConfigured
                ? "Microsoft integration is configured on this deployment."
                : "Microsoft integration is not configured on this deployment yet. You can skip and connect later from Email Integration."}
            </div>
            <button className="btn primary" disabled={busy} onClick={stepActions[2]}>
              {graphStatus?.microsoftConfigured ? "Connect Microsoft 365" : "Continue"}
            </button>
            <button className="btn ghost" onClick={() => setStep(3)}>Skip for now</button>
          </>
        )}

        {step === 3 && (
          <>
            <h2>Register your first supplier</h2>
            <p className="muted">
              Optional. Bank details must be independently verified (call the supplier on a
              number you already have) before they are trusted.
            </p>
            <div className="grid-2">
              <label className="field"><span>Supplier name</span>
                <input value={supplier.name} onChange={(e) => setSupplier({ ...supplier, name: e.target.value })} placeholder="e.g. ABC International Ltd" />
              </label>
              <label className="field"><span>Supplier email</span>
                <input type="email" value={supplier.email} onChange={(e) => setSupplier({ ...supplier, email: e.target.value })} placeholder="accounts@supplier.com" />
              </label>
              <label className="field"><span>Country</span>
                <input value={supplier.country} onChange={(e) => setSupplier({ ...supplier, country: e.target.value })} />
              </label>
              <label className="field"><span>Currency</span>
                <select value={supplier.currency} onChange={(e) => setSupplier({ ...supplier, currency: e.target.value })}>
                  {["NGN", "USD", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <h3 className="section-sub">Verified bank details</h3>
            <div className="grid-2">
              <label className="field"><span>Bank name</span>
                <input value={supplier.bank} onChange={(e) => setSupplier({ ...supplier, bank: e.target.value })} placeholder="e.g. GTBank" />
              </label>
              <label className="field"><span>Account number / IBAN</span>
                <input value={supplier.account} onChange={(e) => setSupplier({ ...supplier, account: e.target.value })} placeholder="0123456789" />
              </label>
              <label className="field"><span>Account holder</span>
                <input value={supplier.holder} onChange={(e) => setSupplier({ ...supplier, holder: e.target.value })} placeholder="ABC International Ltd" />
              </label>
              <label className="field"><span>How did you verify?</span>
                <select value={supplier.method} onChange={(e) => setSupplier({ ...supplier, method: e.target.value })}>
                  {["Call to number on file", "Video call with known contact", "Visit to supplier office", "Signed bank letter"].map((m) => <option key={m}>{m}</option>)}
                </select>
              </label>
            </div>
            <label className="field"><span>Verification notes</span>
              <textarea rows={2} value={supplier.notes} onChange={(e) => setSupplier({ ...supplier, notes: e.target.value })} placeholder="Who you spoke to, what they confirmed…" />
            </label>
            <button className="btn primary" disabled={busy} onClick={stepActions[3]}>Save supplier</button>
            <button className="btn ghost" onClick={() => setStep(4)}>Skip for now</button>
          </>
        )}

        {step === 4 && (
          <>
            <h2>Approval policy</h2>
            <p className="muted">You can change these later in Settings (owner only).</p>
            <label className="field"><span>Approvals required per payment</span>
              <select value={policy.approvals} onChange={(e) => setPolicy({ ...policy, approvals: Number(e.target.value) })}>
                {[1, 2, 3].map((n) => <option key={n} value={n}>{n} {n === 1 ? "approval" : "distinct approvals"}</option>)}
              </select>
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={policy.secondReviewer} onChange={(e) => setPolicy({ ...policy, secondReviewer: e.target.checked })} />
              <span>Require a second reviewer before confirming supplier bank changes.</span>
            </label>
            <button className="btn primary" disabled={busy} onClick={stepActions[4]}>Save and continue</button>
          </>
        )}

        {step === 5 && (
          <>
            <h2>You're set up</h2>
            <p className="muted">
              Your workspace is ready. Email monitoring stays inactive until a Microsoft 365
              mailbox is connected.
            </p>
            <button className="btn primary" onClick={() => navigate("/app")}>Enter dashboard</button>
          </>
        )}
      </main>

      {step < 5 && (
        <footer className="onboarding-foot">
          {step > 0 ? (
            <button className="btn ghost" onClick={() => setStep(step - 1)}>Back</button>
          ) : <span />}
          <span className="muted">Step {step + 1} of {STEPS.length}</span>
        </footer>
      )}
    </div>
  );
}
