import { Link } from "react-router-dom";
import { useQuery } from "convex/react";
import {
  AlertTriangle, ArrowRight, BadgeCheck, Bot, CheckCircle2, FileCheck2,
  Landmark, Lock, Mail, ScrollText, ShieldCheck, UserCheck, Users,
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
          <a href="#product">Product</a>
          <a href="#how">How it works</a>
          <a href="#security">Security</a>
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
      </section>

      <section className="home-section" id="how">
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

      <section className="home-section" id="product">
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

      <section className="home-final-cta">
        <div>
          <h2>Stop the next bank-change wire.</h2>
          <p>Set up a workspace in minutes. Email monitoring is optional until you connect Microsoft 365.</p>
        </div>
        <Link to={enter} className="btn primary large">
          {me ? "Open dashboard" : "Get started free"} <ArrowRight size={16} />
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
