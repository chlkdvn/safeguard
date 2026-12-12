import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { Mail } from "lucide-react";
import { api } from "../../convex/_generated/api.js";
import { Spinner, useToast } from "../components/UI.jsx";
import { cleanError } from "../lib/format.js";
import { roleLabel } from "../lib/roles.js";

export default function InvitePage() {
  const { token } = useParams();
  const me = useQuery(api.users.me);
  const preview = useQuery(api.invitations.preview, { token });
  const accept = useMutation(api.invitations.accept);
  const navigate = useNavigate();
  const toast = useToast();

  if (preview === undefined || me === undefined) {
    return <div className="splash"><Spinner label="Checking invitation…" /></div>;
  }

  const acceptNow = async () => {
    try {
      await accept({ token });
      toast("Invitation accepted. Welcome to the workspace.");
      navigate("/app");
    } catch (error) {
      toast(cleanError(error), "error");
    }
  };

  return (
    <div className="centered-page">
      <div className="invite-card">
        <div className="brand-row">
          <div className="brand-shield"><Mail size={20} /></div>
          <strong>Safeguard invitation</strong>
        </div>
        {!preview ? (
          <>
            <h1>Invitation not found</h1>
            <p className="muted">This link is invalid. Ask your administrator for a new one.</p>
            <Link className="btn primary" to="/login">Go to sign in</Link>
          </>
        ) : (
          <>
            <h1>Join {preview.organizationName}</h1>
            <p className="muted">
              You were invited as <strong>{roleLabel(preview.role)}</strong>
              {preview.email ? <> for <strong>{preview.email}</strong></> : null}.
            </p>
            {preview.status !== "pending" || preview.expired ? (
              <div className="info-box warning">
                This invitation is {preview.expired ? "expired" : preview.status}. Ask for a new one.
              </div>
            ) : me === null ? (
              <>
                <p className="muted">Sign in or create an account first, then open this link again.</p>
                <Link className="btn primary" to={`/login?next=/invite/${token}`}>Sign in / create account</Link>
              </>
            ) : (
              <>
                {me.email && me.email !== preview.email && (
                  <div className="info-box warning">
                    Note: your profile email ({me.email}) differs from the invitation email
                    ({preview.email}). You can still accept if the link was shared with you.
                  </div>
                )}
                <button className="btn primary" onClick={acceptNow}>Accept invitation</button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
