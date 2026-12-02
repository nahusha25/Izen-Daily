import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, LogOut, Mail, KeyRound } from "lucide-react";
import { request, TOKEN } from "./api";
import { Brand, Notice, WorkspaceState } from "./ui";
import { useLocalToday } from "./useLocalToday";
import Employee from "./Employee";
import Dashboard from "./Dashboard";
import "@fontsource-variable/dm-sans";
import "./styles.css";

function Login({ signedIn }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signIn(event) {
    event.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const { token, member } = await request("login", { email, password });
      localStorage.setItem(TOKEN, token);
      signedIn(member);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-layout">
      <div className="login-side">
        <Brand />
        <section className="login-form">
          <h1>
            Welcome back<span>.</span>
          </h1>
          <p className="subtitle">Sign in to Izensphere Daily.</p>
          <form onSubmit={signIn}>
            <label>
              Email address
              <div className="input-icon">
                <Mail />
                <input
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="you@izensphere.com"
                  required
                />
              </div>
            </label>
            <label>
              Password
              <div className="input-icon">
                <KeyRound />
                <input
                  name="password"
                  type={visible ? "text" : "password"}
                  autoComplete="current-password"
                  required
                />
                <button
                  className="icon-button"
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </label>
            <Notice>{error}</Notice>
            <button className="primary w-full" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
              <ArrowRight size={17} />
            </button>
          </form>
        </section>
      </div>
      <div className="login-art" aria-hidden="true">
        <div className="art-grid" />
        <div className="notebook">
          <div className="spiral" />
          <div className="paper-line title-line" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="paper-row">
              <i>{i < 2 ? "✓" : ""}</i>
              <b />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

function App() {
  const currentDay = useLocalToday();
  const [member, setMember] = useState(null);
  const [loading, setLoading] = useState(!!localStorage.getItem(TOKEN));
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  useEffect(() => {
    if (!localStorage.getItem(TOKEN)) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    request("get_me", {}, controller.signal)
      .then(setMember)
      .catch((e) => {
        if (!controller.signal.aborted && localStorage.getItem(TOKEN)) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    const changed = (event) => {
      if (event.key === TOKEN || event.key === null) window.location.reload();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  async function logout() {
    setLeaving(true);
    setLogoutError("");
    try {
      await request("logout");
      localStorage.removeItem(TOKEN);
      setMember(null);
    } catch (e) {
      setLogoutError(e.message);
    } finally {
      setLeaving(false);
    }
  }
  if (loading || error)
    return (
      <main className="workspace">
        <WorkspaceState error={error} retry={() => setAttempt(attempt + 1)} />
      </main>
    );
  const employer = member?.tracker_role === "Employer";
  const home = !member ? "/login" : employer ? "/dashboard" : "/my-work";
  const redirect = <Navigate replace to={home} />;
  return (
    <>
      {member && (
        <header className="topbar">
          <div className="bar-inner">
            <Brand />
            <div className="profile">
              <span className="avatar">
                {(member.full_name || member.user).slice(0, 1).toUpperCase()}
              </span>
              <div>
                <strong>{member.full_name || member.user}</strong>
                <small>
                  {[member.department, member.designation].filter(Boolean).join(" · ") ||
                    member.tracker_role}
                </small>
              </div>
              <button className="logout" onClick={logout} disabled={leaving}>
                <LogOut size={16} />
                Logout
              </button>
            </div>
          </div>
        </header>
      )}
      <Notice>{logoutError}</Notice>
      <Routes>
        <Route path="/login" element={member ? redirect : <Login signedIn={setMember} />} />
        <Route
          path="/my-work"
          element={
            member && !employer ? <Employee key={currentDay} currentDay={currentDay} /> : redirect
          }
        />
        <Route
          path="/dashboard"
          element={
            employer ? (
              <Dashboard
                key={currentDay}
                currentDay={currentDay}
                member={member}
                onMemberChange={setMember}
              />
            ) : (
              redirect
            )
          }
        />
        <Route path="*" element={redirect} />
      </Routes>
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter basename="/daily-tracker">
    <App />
  </BrowserRouter>,
);
