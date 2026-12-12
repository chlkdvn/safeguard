import { Link } from "react-router-dom";
import { useQuery } from "convex/react";
import {
  AlertTriangle, ArrowRight, BadgeCheck, Bot, CheckCircle2, FileText, HelpCircle,
  Landmark, Lock, Mail, ScrollText, ShieldCheck, UserCheck, Users, XCircle,
} from "lucide-react";
import { api } from "../../convex/_generated/api.js";

const FEATURES = [
  {
    icon: Landmark,
    title: "Bank-change detection",
    body: "Every supplier email is parsed for account numbers, IBANs, SWIFT codes and bank names, then compared against the bank details you already trust. A difference creates a case, not a payment.",
  },
  {
    icon: BadgeCheck,
    title: "Verified supplier registry",
    body: "The first bank account is never trusted automatically. Your team records how it was independently verified, and full account numbers stay encrypted and masked.",
  },
  {
    icon: UserCheck,
    title: "Two-person approval",
    body: "The person who submits a payment can never approve it. Large or high-risk payments need two distinct approvers, and unresolved bank changes keep the payment on hold.",
  },
  {
    icon: Mail,
    title: "Microsoft 365 monitoring",
    body: "Connect a mailbox with delegated, read-only Mail.Read access. Graph notifications plus a daily reconciliation make sure a missed webhook cannot hide an email.",
  },
  {
    icon: Bot,
    title: "AI email monitoring",
    body: "Groq-powered analysis reads supplier emails for pressure, secrecy and bank-change language. AI is advisory only: it can escalate to a human, never clear a payment.",
  },
  {
    icon: ScrollText,
    title: "Audit trail & role-based access",
    body: "Owner, administrator, finance manager, accountant and viewer roles enforced on the backend. Every decision is written to an append-only audit log.",
  },
];

const PIPELINE = [
  {
    icon: Mail,
    title: "Email arrives",
    body: "Microsoft Graph delivers supplier mail, or a clearly-labelled test fixture is submitted.",
  },
  {
    icon: FileText,
    title: "Details extracted",
    body: "Account number, IBAN, SWIFT, bank name and holder are pulled out with a confidence score.",
  },
  {
    icon: Landmark,
    title: "Compared to the registry",
    body: "Keyed HMAC fingerprints are matched against the supplier's independently verified account.",
  },
  {
    icon: AlertTriangle,
    title: "Case, alert and hold",
    body: "Any mismatch creates a verification case, a security alert, and freezes that supplier's payments.",
  },
  {
    icon: UserCheck,
    title: "Humans verify",
    body: "The owner confirms out-of-band. Two reviewers (by default) clear the new details before payment.",
  },
];

const ATTACK = [
  "A supplier email arrives: “we have changed our bank details”.",
  "The accountant pays the new account because the sender looks legitimate.",
  "The attacker’s account receives the wire.",
  "The real supplier asks to be paid. The money is already gone.",
];

const DEFENCE = [
  "Safeguard extracts the new bank details from the email.",
  "They do not match the trusted account on file, so the payment is held.",
  "Your owner verifies the supplier on a number already on file.",
  "Two distinct approvers clear it only after the bank details are verified.",
];

const FAQ = [
  {
    q: "Does Safeguard read all of my company email?",
    a: "No. With Microsoft 365 connected, Safeguard reads messages from the mailbox you authorize, using delegated read-only Mail.Read permission. It stores the message content that its detection needs for the audit record, and never sends or deletes email on your behalf.",
  },
  {
    q: "Does Safeguard need my Microsoft password?",
    a: "Never. You sign in directly with Microsoft. Safeguard receives an OAuth token through the standard authorization-code flow with PKCE, and stores refresh tokens encrypted on the backend. It never collects session cookies.",
  },
  {
    q: "Can the AI approve or clear a payment?",
    a: "No. AI analysis is advisory: it can flag an email for a human to review, but it can never mark an email safe or promote bank details. The deterministic comparison and a human reviewer make every security decision.",
  },
  {
    q: "Can Safeguard stop the bank transfer itself?",
    a: "Safeguard controls whether a payment request can be approved inside the workspace. Actual bank-transfer execution stays with your bank, which is exactly why the approval gate matters: the payment should never be cleared while bank details are unverified.",
  },
  {
    q: "What happens if a supplier really changed their bank?",
    a: "The case stays open until your owner verifies the new details with the supplier through a channel you already had, not the contact details in the suspect email. Once verified, a second reviewer confirms it, trusted details are updated, and held payments can proceed.",
  },
  {
    q: "How is our banking data protected?",
    a: "Full account numbers and IBANs are encrypted with AES-256-GCM. Comparisons use keyed HMAC fingerprints, so the system can detect changes without decrypting. The interface only ever shows masked values, and encryption keys live only in backend environment variables.",
  },
  {
    q: "Do I have to connect Microsoft to use it?",
    a: "No. You can run the supplier registry and payment approval workflow without it. Email monitoring is clearly marked inactive until a mailbox is connected, and labelled test fixtures let you exercise detection safely.",
  },
];

export default function HomePage() {
  const me = useQuery(api.users.me);
  const enter = me ? "/app" : "/login";

  return (
    <div className="home">
      <header className="home-nav">
        <Link to="/" className="home-logo">
          <span className="brand-shield"><ShieldCheck size={19} /></span>
          <span><strong>Safeguard</strong><small>Secure Your Business</small></span>
        </Link>
        <nav className="home-links" aria-label="Home">
          <a href="#how">How it works</a>
          <a href="#product">Product</a>
          <a href="#security">Security</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="home-nav-actions">
          <Link to={enter} className="home-signin">{me ? "Open dashboard" : "Sign in"}</Link>
          {!me && <Link to="/login" className="btn primary">Get started <ArrowRight size={15} /></Link>}
        </div>
      </header>

      <section className="home-hero">
        <div className="home-hero-copy">
          <span className="home-eyebrow"><ShieldCheck size={14} /> Business email security · Nigeria</span>
          <h1>Verify the bank.<br />Then pay.</h1>
          <p>
            Safeguard catches changed supplier bank details, fake payment instructions and
            Business Email Compromise before the money leaves your account.
          </p>
          <div className="home-cta">
            <Link to={enter} className="btn primary large">
              {me ? "Open dashboard" : "Create your workspace"} <ArrowRight size={16} />
            </Link>
            <a href="#how" className="btn ghost large">See how it works</a>
          </div>
          <p className="home-micro">
            For companies moving thousands to millions per transfer: importers, dealers,
            property firms, procurement teams.
          </p>
        </div>

        <div className="home-art" aria-label="Example payment held for verification">
          <div className="payment-artifact">
            <div className="artifact-head">
              <span>PAYMENT INSTRUCTION</span>
              <span className="mono">INV-2026-1187</span>
            </div>
            <dl className="artifact-rows">
              <div><dt>Supplier</dt><dd>ABC International Ltd</dd></div>
              <div><dt>Amount</dt><dd className="artifact-amount">USD 420,000</dd></div>
              <div className="trusted"><dt>Verified on file</dt><dd>GTBank · •••• 6789</dd></div>
              <div className="changed"><dt>Requested by email</dt><dd>First Bank · •••• 7766</dd></div>
            </dl>
            <div className="artifact-stamp">HELD · VERIFICATION REQUIRED</div>
            <div className="artifact-foot">
              <AlertTriangle size={13} /> Source: supplier email · confidence 72/100
            </div>
          </div>
          <div className="artifact-shadow" aria-hidden="true" />
        </div>
      </section>

      <section className="home-proof" aria-label="Capabilities">
        <span><Lock size={15} /> AES-256-GCM banking data</span>
        <span><UserCheck size={15} /> Two-person approval</span>
        <span><Landmark size={15} /> Bank-change detection</span>
        <span><ScrollText size={15} /> Append-only audit trail</span>
        <span><ShieldCheck size={15} /> Multi-tenant isolation</span>
      </section>

      {/* ---------- anatomy of the attack email ---------- */}
      <section className="home-section" id="how">
        <div className="home-section-head">
          <h2>Anatomy of a bank-change email.</h2>
          <p>
            This is the exact shape of the email that empties accounts. Everything looks normal
            except the part that matters: where the money is going. Example below is synthetic.
          </p>
        </div>

        <div className="anatomy-grid">
          <article className="mail-mock" aria-label="Example supplier email (synthetic)">
            <header className="mail-mock-head">
              <div className="mail-avatar">AB</div>
              <div className="mail-from">
                <strong>ABC International Ltd</strong>
                <span>accounts@abc-international.example</span>
              </div>
              <span className="mail-time">09:41</span>
            </header>
            <div className="mail-body">
              <p>Dear Accounts Team,</p>
              <p>
                Please note that we have{" "}
                <mark>changed our banking details</mark>. Kindly send all future payments to
                the new account below.
              </p>
              <div className="mail-bank-box">
                <span>Bank: <b>First Bank</b></span>
                <span>Account Name: <b>ABC International Ltd</b></span>
                <span>Account Number: <b className="mono">3099887766</b></span>
              </div>
              <p>
                This is <mark className="warn">urgent, please pay today</mark> and{" "}
                <mark className="warn">do not call our old line</mark>.
              </p>
              <p>Best regards,<br />ABC International Ltd</p>
            </div>
            <footer className="mail-mock-foot">
              Illustrative example · synthetic data · not a real supplier
            </footer>
          </article>

          <div className="anatomy-side">
            <ol className="anatomy-notes">
              <li>
                <span className="step-index">01</span>
                <div>
                  <strong>The display name is free text.</strong>
                  <p>Anyone can write “ABC International Ltd”. Only the address and your matching rules give identity.</p>
                </div>
              </li>
              <li>
                <span className="step-index">02</span>
                <div>
                  <strong>“Changed our banking details”</strong>
                  <p>The single phrase that should stop a payment until someone verifies it.</p>
                </div>
              </li>
              <li>
                <span className="step-index">03</span>
                <div>
                  <strong>A new account number appears.</strong>
                  <p>Safeguard extracts it and compares it with the account already trusted for that supplier.</p>
                </div>
              </li>
              <li>
                <span className="step-index">04</span>
                <div>
                  <strong>Pressure and secrecy.</strong>
                  <p>“Urgent” and “don’t call the old line” exist to stop the one check that would expose the fraud.</p>
                </div>
              </li>
            </ol>

            <div className="analysis-card">
              <div className="analysis-head">
                <span><Bot size={15} /> Safeguard analysis</span>
                <span className="pill amber">Held</span>
              </div>
              <ul className="analysis-rows">
                <li><span>Account found</span><b className="mono">3099887766</b></li>
                <li><span>Trusted account</span><b className="mono">•••• •••• 6789</b></li>
                <li><span>Comparison</span><b className="red">Mismatch</b></li>
                <li><span>AI risk (advisory)</span><b className="amber">High</b></li>
                <li><span>Payment status</span><b className="red">On hold</b></li>
              </ul>
              <div className="analysis-decision">HELD · VERIFICATION REQUIRED</div>
              <p className="analysis-note">
                The deterministic comparison decides. AI only explains and escalates.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- pipeline ---------- */}
      <section className="home-section pipeline-section">
        <div className="home-section-head">
          <h2>From inbox to held payment.</h2>
          <p>Five steps, all recorded. Nothing moves forward on an email’s word alone.</p>
        </div>
        <ol className="pipeline">
          {PIPELINE.map(({ icon: Icon, title, body }, index) => (
            <li key={title}>
              <span className="pipeline-icon"><Icon size={18} /></span>
              <span className="pipeline-step">Step {index + 1}</span>
              <strong>{title}</strong>
              <p>{body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ---------- attack vs defence ---------- */}
      <section className="home-section">
        <div className="home-section-head">
          <h2>One email is all it takes.</h2>
          <p>
            Business Email Compromise is not a hacked password anymore. Attackers sit inside a
            real mailbox, watch a supplier conversation, and swap the bank account at the exact
            moment a payment is due.
          </p>
        </div>
        <div className="attack-grid">
          <div className="attack-card bad">
            <h3><AlertTriangle size={17} /> Without Safeguard</h3>
            <ol>
              {ATTACK.map((step, index) => (
                <li key={step}><span className="step-index">{String(index + 1).padStart(2, "0")}</span>{step}</li>
              ))}
            </ol>
            <p className="attack-outcome">The wire is gone. Recovery is rare.</p>
          </div>
          <div className="attack-card good">
            <h3><ShieldCheck size={17} /> With Safeguard</h3>
            <ol>
              {DEFENCE.map((step, index) => (
                <li key={step}><span className="step-index">{String(index + 1).padStart(2, "0")}</span>{step}</li>
              ))}
            </ol>
            <p className="attack-outcome">The payment waits for verified details and real people.</p>
          </div>
        </div>
      </section>

      {/* ---------- product preview ---------- */}
      <section className="home-section" id="product">
        <div className="home-section-head">
          <h2>Inside the workspace.</h2>
          <p>Every screen is backed by real data: no hardcoded dashboard numbers, no decorative approvals.</p>
        </div>
        <div className="preview-grid">
          <article className="preview-card">
            <header><AlertTriangle size={16} /> Security alert</header>
            <div className="preview-alert">
              <div className="preview-alert-top">
                <strong>Supplier bank account changed</strong>
                <span className="pill red">Critical</span>
              </div>
              <p>ABC International Ltd · proposed First Bank •••• 7766 differs from GTBank •••• 6789.</p>
              <div className="preview-pills">
                <span className="pill amber">Investigating</span>
                <span className="pill gray">Assigned to owner</span>
              </div>
            </div>
          </article>

          <article className="preview-card">
            <header><Landmark size={16} /> Bank verification</header>
            <div className="preview-compare">
              <div><span>On file</span><b>GTBank</b><em className="mono">•••• 6789</em></div>
              <ArrowRight size={15} />
              <div className="bad"><span>Proposed</span><b>First Bank</b><em className="mono">•••• 7766</em></div>
            </div>
            <div className="preview-reviewers">
              <UserCheck size={14} /> 1 of 2 reviewers recorded
            </div>
            <div className="preview-progress"><span style={{ width: "50%" }} /></div>
          </article>

          <article className="preview-card">
            <header><FileText size={16} /> Payment approval</header>
            <div className="preview-payment">
              <div>
                <strong>USD 420,000</strong>
                <span>INV-2026-1187 · ABC International Ltd</span>
              </div>
              <span className="pill amber">On hold</span>
            </div>
            <ul className="preview-holds">
              <li><Lock size={12} /> Requested account not verified</li>
              <li><Lock size={12} /> Unresolved bank-change case</li>
            </ul>
            <p className="preview-note">Approvals cannot override a hold.</p>
          </article>
        </div>
      </section>

      {/* ---------- features ---------- */}
      <section className="home-section">
        <div className="home-section-head">
          <h2>The supplier verification engine.</h2>
          <p>One job done properly: a fraudulent bank-account change must never become an approved payment.</p>
        </div>
        <div className="feature-grid">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <article className="feature-card" key={title}>
              <span className="feature-icon"><Icon size={19} /></span>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="home-audience">
        <div>
          <h2>Built for the businesses that move real money.</h2>
          <p>Importers and exporters, real estate companies, car dealerships, construction and procurement teams.</p>
        </div>
        <div className="audience-tags">
          {["Importer / Exporter", "Real estate", "Car dealership", "Construction", "Procurement", "Finance teams"].map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      </section>

      {/* ---------- security ---------- */}
      <section className="home-section" id="security">
        <div className="home-section-head">
          <h2>Security is the product, not a checkbox.</h2>
        </div>
        <div className="security-grid">
          <div className="security-card">
            <h3><Lock size={17} /> Banking data protection</h3>
            <ul>
              <li>AES-256-GCM encryption for full account numbers and IBANs.</li>
              <li>Keyed HMAC fingerprints for comparison without decryption.</li>
              <li>Account numbers masked everywhere in the interface.</li>
              <li>Encryption keys live only in backend environment variables.</li>
            </ul>
          </div>
          <div className="security-card">
            <h3><Mail size={17} /> Honest email access</h3>
            <ul>
              <li>Delegated Microsoft Graph access: Mail.Read, User.Read, offline_access.</li>
              <li>No Microsoft password is ever requested or stored.</li>
              <li>No session cookies are collected.</li>
              <li>Webhook validation and duplicate-event prevention.</li>
            </ul>
          </div>
          <div className="security-card">
            <h3><Users size={17} /> Team accountability</h3>
            <ul>
              <li>Roles enforced on the backend, not hidden buttons.</li>
              <li>Every company workspace is fully isolated.</li>
              <li>Submitters can never approve their own payments.</li>
              <li>Every decision lands in the audit log.</li>
            </ul>
          </div>
          <div className="security-card">
            <h3><Bot size={17} /> AI with limits</h3>
            <ul>
              <li>AI flags suspicious language and can escalate to a human.</li>
              <li>AI can never mark an email safe or a bank account trusted.</li>
              <li>Deterministic extraction and comparison make the decision.</li>
              <li>Every AI verdict is stored next to the evidence.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* ---------- FAQ ---------- */}
      <section className="home-section" id="faq">
        <div className="home-section-head">
          <h2>Questions finance teams ask.</h2>
        </div>
        <div className="faq-list">
          {FAQ.map((item) => (
            <details className="faq-item" key={item.q}>
              <summary><HelpCircle size={16} /> {item.q}<span className="faq-chevron">+</span></summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="home-final-cta">
        <div>
          <h2>Stop the next bank-change wire.</h2>
          <p>Set up a workspace in minutes. Email monitoring is optional until you connect Microsoft 365.</p>
        </div>
        <Link to={enter} className="btn primary large">
          {me ? "Open dashboard" : "Get started"} <ArrowRight size={16} />
        </Link>
      </section>

      <footer className="home-footer">
        <div className="home-logo">
          <span className="brand-shield"><ShieldCheck size={19} /></span>
          <span><strong>Safeguard</strong><small>Secure Your Business</small></span>
        </div>
        <p>Built for businesses in Lagos, Benin City and across Nigeria.</p>
        <div className="home-footer-links">
          <Link to="/login">Sign in</Link>
          <span>© {new Date().getFullYear()} Safeguard</span>
        </div>
      </footer>
    </div>
  );
}
