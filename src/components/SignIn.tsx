// Signing in, making an account, and getting back in with the recovery code. The
// website opens on this; in the app on your own computer it's in Settings, for
// signing in only (accounts are made on the website).

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { AccountInfo } from "../../shared/account";
import { IS_SITE, PASSWORD_MIN, SITE_URL, createAccount, recoverAccount, setPersonName, signIn } from "../lib/account";
import { useMe } from "../lib/me";
import { Icon } from "./Icon";

type Mode = "signin" | "create" | "recover";
const GO: Record<Mode, string> = { signin: "Sign in", create: "Make an account", recover: "Set the new password" };

export function SignInForm({ onIn, email: known, title }: { onIn: (a: AccountInfo) => void | Promise<void>; email?: string; title?: boolean }) {
  const id = useId();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState(known ?? "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [human, setHuman] = useState<string | null>(null);
  /** Counts up to ask the bot check for a fresh answer: each works once. */
  const [round, setRound] = useState(0);
  const check = useBotCheck(IS_SITE && mode === "create");
  /** A new account or password: its recovery code, shown once. */
  const [fresh, setFresh] = useState<{ account: AccountInfo; recovery: string } | null>(null);
  const choosing = mode !== "signin";

  const go = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (choosing && password.length < PASSWORD_MIN) return setError(`Use at least ${PASSWORD_MIN} characters. A few words together work well.`);
    if (choosing && password.trim().toLowerCase() === email.trim().toLowerCase()) return setError("Pick something other than your email.");
    if (mode === "create" && check.needed && !human) return setError("Finish the check that you're a person, then try again.");
    setError(null);
    setBusy(true);
    const r = mode === "signin" ? await signIn(email, password) : mode === "create" ? await createAccount(email, password, human, name) : await recoverAccount(email, code, password);
    if (!r.ok) {
      setBusy(false);
      setHuman(null);
      setRound((n) => n + 1);
      return setError(r.error);
    }
    if ("recovery" in r) return setFresh({ account: r.account, recovery: r.recovery as string });
    await onIn(r.account);
    setBusy(false);
  };
  const turn = (m: Mode) => {
    setMode(m);
    setError(null);
    setPassword("");
  };

  if (fresh) return <RecoveryCode email={fresh.account.email} code={fresh.recovery} onDone={() => void onIn(fresh.account)} />;

  return (
    <form className="signin" onSubmit={(e) => void go(e)} data-testid="signin" data-mode={mode}>
      {title && <h1>{mode === "signin" ? "Sign in" : mode === "create" ? "Make an account" : "Use your recovery code"}</h1>}
      {mode === "recover" && <p className="muted">It's the 25 characters you saved when you made the account. You'll get a new one after this.</p>}
      {mode === "create" && (
        <>
          <label htmlFor={`${id}-name`}>
            First name <span className="muted">(optional)</span>
          </label>
          <input id={`${id}-name`} name="given-name" autoComplete="given-name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} data-testid="signin-name" />
          <p className="muted signin-hint">So Inky, your assistant, knows what to call you.</p>
        </>
      )}
      <label htmlFor={`${id}-email`}>Email</label>
      <input id={`${id}-email`} type="email" name="email" autoComplete="username" required value={email} autoFocus={!known && title} onChange={(e) => setEmail(e.target.value)} data-testid="signin-email" />
      {mode === "create" && <p className="muted signin-hint">It's only for signing in. Nothing is sent to it.</p>}
      {mode === "recover" && (
        <>
          <label htmlFor={`${id}-code`}>Recovery code</label>
          <input id={`${id}-code`} className="signin-code" autoComplete="off" spellCheck={false} required value={code} placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" onChange={(e) => setCode(e.target.value)} data-testid="signin-code" />
        </>
      )}
      <label htmlFor={`${id}-password`}>{mode === "recover" ? "New password" : "Password"}</label>
      <div className="signin-password">
        <input
          id={`${id}-password`}
          type={show ? "text" : "password"}
          name="password"
          autoComplete={choosing ? "new-password" : "current-password"}
          required
          value={password}
          autoFocus={!!known}
          onChange={(e) => setPassword(e.target.value)}
          aria-describedby={choosing ? `${id}-rule` : undefined}
          data-testid="signin-password"
        />
        <button type="button" className="link-btn" onClick={() => setShow(!show)} aria-pressed={show}>
          {show ? "Hide" : "Show"}
        </button>
      </div>
      {choosing && (
        <p className="muted signin-hint" id={`${id}-rule`}>
          At least {PASSWORD_MIN} characters. A few words together work well.
        </p>
      )}
      {mode === "create" && check.needed && <BotCheck siteKey={check.needed} round={round} onAnswer={setHuman} />}
      {error && (
        <p className="error" role="alert" data-testid="signin-error">
          {error}
        </p>
      )}
      {!IS_SITE && (
        <p className="muted signin-hint" data-testid="signin-shares">
          Once you're signed in, Inkling shares how many AI tokens each feature uses, to help improve it. Never your writing. You can turn that off in Settings, under
          Token usage.
        </p>
      )}
      <div className="signin-actions">
        <button type="submit" className="btn btn-primary" disabled={busy} data-testid="signin-go">
          {busy ? "One moment…" : GO[mode]}
        </button>
        {IS_SITE ? (
          <>
            {mode === "signin" ? (
              <button type="button" className="link-btn" onClick={() => turn("create")} data-testid="signin-create">
                Make an account
              </button>
            ) : (
              <button type="button" className="link-btn" onClick={() => turn("signin")} data-testid="signin-back">
                Sign in instead
              </button>
            )}
            {mode === "signin" && (
              <button type="button" className="link-btn" onClick={() => turn("recover")} data-testid="signin-forgot">
                Forgot your password?
              </button>
            )}
          </>
        ) : (
          <a href={SITE_URL} target="_blank" rel="noreferrer">
            Make an account, or reset a password, on the website
          </a>
        )}
      </div>
    </form>
  );
}

/** What Inky calls them. Saved when you leave the box or press Enter. */
export function PersonName({ name }: { name: string }) {
  const me = useMe();
  const [v, setV] = useState(name);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    if (v.trim() === name) return;
    const r = await setPersonName(v);
    setSaid(r.ok ? { ok: true, text: v.trim() ? "Saved." : `Saved. ${me.name} won't use a name.` } : { ok: false, text: r.error });
  };
  return (
    <div className="person-name">
      <label htmlFor="person-name">What should {me.name} call you?</label>
      <input
        id="person-name"
        value={v}
        maxLength={40}
        autoComplete="given-name"
        spellCheck={false}
        placeholder="Your first name"
        onChange={(e) => {
          setV(e.target.value);
          setSaid(null);
        }}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          void save();
        }}
        data-testid="person-name"
      />
      {said && (
        <p className={said.ok ? "muted" : "error"} role={said.ok ? "status" : "alert"}>
          {said.text}
        </p>
      )}
    </div>
  );
}

/** The only time a recovery code is seen, so it asks before moving on. */
export function RecoveryCode({ email, code, onDone }: { email: string; code: string; onDone: () => void }) {
  const [kept, setKept] = useState(false);
  const [copied, setCopied] = useState(false);
  const save = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`Inkling recovery code\n\nAccount: ${email}\nCode: ${code}\n\nIf you forget your password, this is the only way back in.\n${SITE_URL}\n`], { type: "text/plain" }));
    a.download = "Inkling recovery code.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setKept(true);
  };
  return (
    <div className="signin" data-testid="recovery">
      <h1>Save your recovery code</h1>
      <p>
        If you forget your password, this code is the only way back to your papers. Inkling can't email you a new password, and nobody can look this up for
        you.
      </p>
      <output className="recovery-code" data-testid="recovery-code">
        {code}
      </output>
      <div className="signin-actions">
        <button type="button" className="btn" onClick={save} data-testid="recovery-save">
          <Icon name="download" size={16} /> Save as a file
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            void navigator.clipboard.writeText(code).then(() => {
              setCopied(true);
              setKept(true);
            })
          }
        >
          <Icon name="copy" size={16} /> {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <label className="recovery-kept">
        <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} data-testid="recovery-kept" /> I've saved it somewhere safe
      </label>
      <button type="button" className="btn btn-primary" disabled={!kept} onClick={onDone} data-testid="recovery-done">
        Go on
      </button>
    </div>
  );
}

// ---- the bot check (Cloudflare Turnstile), only when making an account ----

type Turnstile = { render(el: HTMLElement, o: Record<string, unknown>): string; reset(id: string): void; remove(id: string): void };
const turnstile = () => (window as unknown as { turnstile?: Turnstile }).turnstile;

/** The check's public key, if the site has it turned on. */
function useBotCheck(on: boolean): { needed: string | null } {
  const [needed, setNeeded] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    void fetch("/api/site")
      .then((r) => r.json() as Promise<{ turnstile: string | null }>)
      .then((s) => setNeeded(s.turnstile))
      .catch(() => {});
  }, [on]);
  return { needed };
}

function BotCheck({ siteKey, round, onAnswer }: { siteKey: string; round: number; onAnswer: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const answer = useRef(onAnswer);
  answer.current = onAnswer;
  useEffect(() => {
    let id: string | undefined;
    let gone = false;
    const draw = () => {
      if (gone || !box.current) return;
      id = turnstile()?.render(box.current, {
        sitekey: siteKey,
        size: "flexible",
        callback: (t: string) => answer.current(t),
        "expired-callback": () => answer.current(null),
        "error-callback": () => setFailed(true),
      });
    };
    if (turnstile()) draw();
    else {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.onload = draw;
      s.onerror = () => setFailed(true);
      document.head.append(s);
    }
    return () => {
      gone = true;
      if (id) turnstile()?.remove(id);
    };
  }, [siteKey, round]);
  return (
    <div className="bot-check">
      <div ref={box} />
      {failed && <p className="muted">The check that you're a person couldn't load. A content blocker may be stopping it (it comes from challenges.cloudflare.com).</p>}
    </div>
  );
}
