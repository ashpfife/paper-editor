// Settings → Account: who's signed in, whether everything has reached the
// account, and signing out. On the website also the password, the recovery code
// and deleting the account.

import { useState, type FormEvent, type ReactNode } from "react";
import { IS_SITE, PASSWORD_MIN, SITE_URL, changePassword, deleteAccount, newRecovery, signOut, useAccount, useSignIn, type Answer } from "../lib/account";
import { syncNow, useSync, type SyncState } from "../lib/sync";
import { Icon } from "./Icon";
import { OnlinePapers } from "./OnlinePapers";
import { PersonName, RecoveryCode, SignInForm } from "./SignIn";

const changes = (n: number) => (n === 1 ? "1 change" : `${n} changes`);

/** How the account and this device compare, in a sentence. */
export function syncWords(s: SyncState): string {
  if (s.state === "signedOut") return "Your sign-in has run out. Sign in again to go on saving to your account. What you write until then stays here.";
  if (!IS_SITE && !Object.keys(s.online).length && !s.waiting) return "Nothing from this computer is online.";
  if (s.state === "full") return "Your account is out of room, so some things are only on this device. Delete papers or large sources you don't need.";
  if (s.state === "offline") return s.waiting ? `No connection. ${changes(s.waiting)} will be sent when it's back.` : "No connection right now. Everything had been saved to your account.";
  if (s.waiting) return `Sending ${changes(s.waiting)}…`;
  return IS_SITE ? "Everything is saved to your account." : "Your online papers are up to date.";
}

export function AccountSection() {
  const account = useAccount();
  const sync = useSync();
  if (account === undefined) return <p className="muted">Loading…</p>;
  if (!account || sync.state === "signedOut") {
    return (
      <>
        {sync.state === "signedOut" ? (
          <p>{syncWords(sync)}</p>
        ) : (
          <p>
            Sign in to open papers both here and at{" "}
            <a href={SITE_URL} target="_blank" rel="noreferrer">
              {SITE_URL.replace("https://", "")}
            </a>
            . Papers from your account come here. The ones on this computer stay here unless you choose to put them online.
          </p>
        )}
        <SignInForm email={account?.email} onIn={useSignIn} />
      </>
    );
  }
  return <SignedIn name={account.name} email={account.email} room={account.room} bytes={sync.bytes ?? account.bytes} sync={sync} />;
}

const megabytes = (n: number) => (n < 100_000 ? "under 0.1" : (n / 1_000_000).toFixed(n < 10_000_000 ? 1 : 0));

type Doing = "password" | "recovery" | "delete" | "leave" | null;
function SignedIn({ name, email, room, bytes, sync }: { name: string; email: string; room: number; bytes: number; sync: SyncState }) {
  const [doing, setDoing] = useState<Doing>(null);
  const [busy, setBusy] = useState(false);
  const [unsent, setUnsent] = useState(0);
  const [said, setSaid] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<string | null>(null);
  const out = async (anyway = false) => {
    setBusy(true);
    const left = await signOut(anyway);
    setBusy(false);
    setUnsent(left);
    if (left) setDoing("leave");
  };
  const open = (d: Doing) => {
    setSaid(null);
    setDoing(doing === d ? null : d);
  };
  if (recovery) {
    return (
      <RecoveryCode
        email={email}
        code={recovery}
        onDone={() => {
          setRecovery(null);
          setDoing(null);
        }}
      />
    );
  }
  return (
    <div data-testid="account">
      <div className="update-card">
        <div className="update-row">
          <div>
            <div className="update-version">
              <strong data-testid="account-email">{email}</strong>
            </div>
            <div className="muted" role="status" data-testid="sync-status" data-state={sync.state} data-waiting={sync.waiting}>
              {syncWords(sync)}
            </div>
          </div>
          <button type="button" disabled={busy} onClick={() => void out()} data-testid="signout">
            {busy ? "One moment…" : "Sign out"}
          </button>
        </div>
        <div className="account-room">
          <div className="update-bar" role="meter" aria-label="Room used" aria-valuenow={Math.round((bytes / room) * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${Math.min(100, Math.max(1, (bytes / room) * 100))}%` }} />
          </div>
          <span className="muted">
            {megabytes(bytes)} of {megabytes(room)} MB used
          </span>
          {sync.state !== "busy" && (
            <button type="button" className="link-btn" onClick={() => void syncNow()} data-testid="sync-now">
              Check now
            </button>
          )}
        </div>
      </div>
      <PersonName name={name} />
      {doing === "leave" && (
        <div className="account-form" role="alert" data-testid="leave">
          <p>
            {changes(unsent)} here {unsent === 1 ? "hasn't" : "haven't"} reached your account. Signing out takes your papers out of this browser, so {unsent === 1 ? "it" : "they"} would be lost.
          </p>
          <div className="settings-actions">
            <button type="button" onClick={() => setDoing(null)}>
              Stay signed in
            </button>
            <button type="button" className="btn btn-danger" onClick={() => void out(true)} data-testid="leave-anyway">
              Sign out and lose {unsent === 1 ? "it" : "them"}
            </button>
          </div>
        </div>
      )}
      <p className="muted">
        {IS_SITE
          ? "Your papers, sources and chats are kept in your account and in this browser. Signing out takes them out of the browser, which is worth doing on a computer that isn't yours."
          : "After signing out, every paper stays on this computer, and the online ones also stay in your account."}{" "}
        {IS_SITE ? "They're" : "Online papers are"} stored so that you can open them anywhere, not end-to-end encrypted: whoever runs the site could read them if they went looking.
      </p>
      {!IS_SITE && <OnlinePapers />}
      {IS_SITE ? (
        <>
          <div className="settings-actions">
            <button type="button" aria-expanded={doing === "password"} onClick={() => open("password")} data-testid="account-password">
              Change password
            </button>
            <button type="button" aria-expanded={doing === "recovery"} onClick={() => open("recovery")} data-testid="account-recovery">
              New recovery code
            </button>
            <button type="button" aria-expanded={doing === "delete"} onClick={() => open("delete")} data-testid="account-delete">
              Delete account…
            </button>
          </div>
          {doing === "password" && (
            <Confirm
              go="Change password"
              withNew
              onGo={async (old, next) => {
                const r = await changePassword(email, old, next);
                if (r.ok) {
                  setDoing(null);
                  setSaid("Password changed. Other devices will ask for it.");
                }
                return r;
              }}
            />
          )}
          {doing === "recovery" && (
            <Confirm
              go="Get a new code"
              onGo={async (password) => {
                const r = await newRecovery(email, password);
                if (r.ok) setRecovery(r.recovery);
                return r;
              }}
            >
              The code you have now stops working.
            </Confirm>
          )}
          {doing === "delete" && (
            <Confirm go="Delete my account and papers" danger onGo={(password) => deleteAccount(email, password)}>
              This deletes your account and every paper, source and chat in it, for good. To keep a copy, save a backup first, under Papers &amp; export.
            </Confirm>
          )}
          {said && (
            <p className="notice" role="status">
              {said}
            </p>
          )}
        </>
      ) : (
        <p className="muted">
          Change your password or delete your account on{" "}
          <a href={SITE_URL} target="_blank" rel="noreferrer">
            the website <Icon name="external" size={13} />
          </a>
          .
        </p>
      )}
    </div>
  );
}

function Confirm({ go, onGo, withNew, danger, children }: { go: string; onGo: (password: string, next: string) => Promise<Answer>; withNew?: boolean; danger?: boolean; children?: ReactNode }) {
  const [password, setPassword] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (withNew && next.length < PASSWORD_MIN) return setError(`Use at least ${PASSWORD_MIN} characters.`);
    setBusy(true);
    const r = await onGo(password, next);
    setBusy(false);
    setError(r.ok ? null : r.error);
  };
  return (
    <form className="account-form" onSubmit={(e) => void submit(e)} data-testid="account-form">
      {children && <p>{children}</p>}
      <label htmlFor="account-old">Your password{withNew ? " now" : ""}</label>
      <input id="account-old" type="password" autoComplete="current-password" required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      {withNew && (
        <>
          <label htmlFor="account-new">New password</label>
          <input id="account-new" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="settings-actions">
        <button type="submit" className={danger ? "btn btn-danger" : undefined} disabled={busy}>
          {busy ? "One moment…" : go}
        </button>
      </div>
    </form>
  );
}
