import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import {
  useSignInWithUsernamePassword, useSignUpWithUsernamePassword,
} from "@convex-dev/auth/methods/username-password/react";
import { api } from "../../convex/_generated/api.js";

function mapError(userError) {
  switch (userError?.error) {
    case "USERNAME_TAKEN": return "That username is already taken.";
    case "USERNAME_TOO_SHORT": return `Username must be at least ${userError.minimumLength} characters.`;
    case "USERNAME_TOO_LONG": return `Username must be at most ${userError.maximumLength} characters.`;
    case "USERNAME_HAS_INVALID_CHARACTERS": return "Username contains characters that aren't allowed.";
    case "USERNAME_HAS_SURROUNDING_WHITESPACE": return "Username can't start or end with whitespace.";
    case "USER_NOT_FOUND": return "No account exists with that username.";
    case "INVALID_CREDENTIALS": return "Incorrect username or password.";
    case "PASSWORD_TOO_SHORT": return `Password must be at least ${userError.minimumLength} characters.`;
    case "PASSWORD_TOO_LONG": return `Password must be at most ${userError.maximumLength} characters.`;
    case "PASSWORD_TOO_COMMON": return "This password is too common. Choose a different one.";
    case "PASSWORD_HAS_SURROUNDING_WHITESPACE": return "Password can't start or end with whitespace.";
    case "RATE_LIMITED": return `Too many attempts. Try again in ${Math.ceil(userError.retryAfterMs / 1000)}s.`;
    default: return "Something went wrong. Please try again.";
  }
}

export default function AuthPage() {
  const [params] = useSearchParams();
  const next = params.get("next") || "/app";
  const navigate = useNavigate();
  const [mode, setMode] = useState("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState(null);
  const signInApi = useSignInWithUsernamePassword(api.auth);
  const signUpApi = useSignUpWithUsernamePassword(api.auth);
  const pending = signInApi.pending || signUpApi.pending;

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    if (mode === "signup" && password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    const result = mode === "signin"
      ? await signInApi.signIn({ username, password })
      : await signUpApi.signUp({ username, password });
    if (result.status === "complete") {
      navigate(next, { replace: true });
      return;
    }
    setError(result.userError ? mapError(result.userError) : "Something went wrong. Please try again.");
  };

  return (
    <div className="auth-page">
      <aside className="auth-brand">
        <div className="auth-brand-top">
          <div className="brand-shield large"><ShieldCheck size={30} /></div>
          <strong>Safeguard</strong>
        </div>
        <div className="auth-brand-copy">
          <h1>Stop the fake bank-change wire.</h1>
          <p>
            Verify supplier banking details, catch Business Email Compromise,
            and require independent approval before money leaves your business.
          </p>
          <ul>
            <li>Bank-change detection on every supplier email</li>
            <li>Two-person approval for large payments</li>
            <li>Full audit trail of every decision</li>
          </ul>
        </div>
        <span className="auth-brand-foot">Safeguard v1.0.0 · Designed for businesses in Nigeria</span>
      </aside>

      <main className="auth-form-wrap">
        <div className="auth-card">
          <div className="auth-tabs">
            <button className={mode === "signin" ? "active" : ""} onClick={() => { setMode("signin"); setError(null); }}>
              Sign in
            </button>
            <button className={mode === "signup" ? "active" : ""} onClick={() => { setMode("signup"); setError(null); }}>
              Create account
            </button>
          </div>
          <h2>{mode === "signin" ? "Welcome back" : "Create your Safeguard account"}</h2>
          <p className="auth-sub">
            {mode === "signin"
              ? "Sign in to your company workspace."
              : "Use a username and a strong password. You'll set up your company next."}
          </p>
          <form onSubmit={submit}>
            <label className="field">
              <span>Username</span>
              <input
                id="username" name="username" type="text" autoComplete="username"
                value={username} onChange={(e) => setUsername(e.target.value)}
                required disabled={pending} placeholder="e.g. adaeze.finance"
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                id="password" name="password" type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password} onChange={(e) => setPassword(e.target.value)}
                required disabled={pending} minLength={8} placeholder="At least 8 characters"
              />
            </label>
            {mode === "signup" && (
              <label className="field">
                <span>Confirm password</span>
                <input
                  type="password" autoComplete="new-password" value={confirm}
                  onChange={(e) => setConfirm(e.target.value)} required disabled={pending}
                />
              </label>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <button type="submit" className="btn primary block" disabled={pending}>
              {pending ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
            </button>
          </form>
          <p className="auth-hint">
            Credentials are hashed with Argon2id by Convex Auth. Safeguard never sees your password.
          </p>
        </div>
      </main>
    </div>
  );
}
