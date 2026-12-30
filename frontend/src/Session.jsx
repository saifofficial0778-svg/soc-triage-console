import React, { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";

export function Session({ api, children }) {
  const [user, setUser] = useState(undefined);
  const [error, showError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const expired = () => setUser(null);
    window.addEventListener("session-ended", expired);
    api("session").then(setUser).catch(e => {
      setUser(null);
      if (e.status !== 401) showError(e.message);
    });
    return () => window.removeEventListener("session-ended", expired);
  }, [api]);

  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => setUser(null), Math.max(0, user.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [user]);

  async function login(event) {
    event.preventDefault();
    const credentials = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    showError("");
    try {
      setUser(await api("login", {
        method: "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify(credentials)
      }));
    } catch(e) { showError(e.message); }
    finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true);
    try {
      await api("logout", {method:"POST"});
      setUser(null);
      showError("");
    } catch { showError("Sign out failed. Reconnect and try again."); }
    finally { setBusy(false); }
  }

  if (user === undefined) return <main role="status">Checking session...</main>;
  if (user) return <>
    {error && <p role="alert">{error}</p>}
    {children(user, logout, busy)}
  </>;
  return <main className="sign-in">
    <form onSubmit={login}>
      <div className="brand"><ShieldCheck/> Sentra</div>
      <div><h1>Analyst sign in</h1><p>Local security operations console</p></div>
      <label>Username<input required maxLength={48} name="username" autoComplete="username"/></label>
      <label>Password<input required maxLength={256} name="password" type="password" autoComplete="current-password"/></label>
      {error && <div role="alert">{error}</div>}
      <button className="primary" disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
      <small>First use? Run scripts/add-analyst.ps1 on the console host.</small>
    </form>
  </main>;
}
