import React, { useEffect, useState } from "react";
export function BrandMark(){return (<svg aria-hidden="true" viewBox="0 0 36 40" fill="none">
              <path d="M18 2 34 8V19Q33 30 18 38Q3 30 2 19V8Z" fill="#0baf9d" />
              <path
                d="m9 14 9-4 9 4-18 9 9 5 9-5"
                stroke="white"
                strokeWidth="3.3"
                strokeLinejoin="round"
              />
            </svg>)}

export function Session({ api, children }) {
  const [user, setUser] = useState(undefined);
  const [error, showError] = useState("");
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const expired = () => setUser(null);
    window.addEventListener("session-ended", expired);
    api("session").then(setUser).catch(async e => {
      if (e.status === 401) {
        try { setSetup((await api("setup")).required); }
        catch { showError("Could not check account setup. Refresh to retry."); }
      }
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
      if (setup) {
        await api("setup", {method:"POST", headers:{"Content-Type":"application/json"},
          body: JSON.stringify(credentials)});
        setSetup(false);
      }
      setUser(await api("login", {
        method: "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify(credentials)
      }));
    } catch(e) { if(e.status===409) setSetup(false); showError(e.message); }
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

  if (user === undefined) return <main className="sign-in" role="status"><div className="check-session"><div className="brand"><BrandMark/> Sentra</div><div className="shimmer" aria-label="Checking session"/></div></main>;
  if (user) return <>
    {error && <p role="alert">{error}</p>}
    {children(user, logout, busy)}
  </>;
  return <main className="sign-in">
    <form onSubmit={login}>
      <div className="brand"><BrandMark/> Sentra</div>
      <div><h1>{setup ? "Create first analyst" : "Analyst sign in"}</h1><p>Local security operations console</p></div>
      <label>Username<input required maxLength={48} name="username" autoComplete="username"/></label>
      <label>Password<input required maxLength={256} name="password" type="password" minLength={setup ? 15 : undefined} autoComplete={setup ? "new-password" : "current-password"}/></label>
      {error && <div role="alert">{error}</div>}
      <button className="primary" disabled={busy}>{busy ? "Please wait..." : setup ? "Create account and sign in" : "Sign in"}</button>
      {setup && <small>Use a passphrase of 15 to 256 characters. Setup closes after this first account.</small>}
    </form>
  </main>;
}
