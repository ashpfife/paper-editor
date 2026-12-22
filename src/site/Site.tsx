// The website's front door: sign in or make an account, fetch the papers the
// first time, then the same app as on the desktop.

import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import type { AccountInfo } from "../../shared/account";
import { Mark } from "../components/Icon";
import { Inky } from "../components/Inky";
import { SignInForm } from "../components/SignIn";
import { whoAmI } from "../lib/account";
import * as marks from "../lib/marks";
import { connect, syncNow, useSync } from "../lib/sync";
import { RELEASES_URL } from "../lib/desktop";

const loadApp = () => import("../App");
const App = lazy(loadApp);

type Stage = "asking" | "out" | "fetching" | "in";

export function Site() {
  const [stage, setStage] = useState<Stage>("asking");
  const enter = useCallback(async (a: AccountInfo) => {
    // Each account has its own papers in the browser, before anything opens them.
    marks.useDatabase(`inkling-${a.id}`);
    await connect(a.id);
    void navigator.storage?.persist?.().catch(() => false);
    void loadApp();
    // Nothing fetched yet: get the papers before opening, rather than start as if there were none.
    if (!(await marks.getLink())?.after) {
      setStage("fetching");
      await syncNow();
    }
    setStage("in");
  }, []);
  useEffect(() => {
    let live = true;
    void whoAmI().then((a) => {
      if (!live) return;
      if (a) void enter(a);
      else {
        setStage("out");
        void loadApp();
      }
    });
    return () => {
      live = false;
    };
  }, [enter]);

  if (stage === "in") {
    return (
      <Suspense fallback={<Waiting />}>
        <App />
      </Suspense>
    );
  }
  if (stage === "asking") return <div className="loading" />;
  if (stage === "fetching") return <Waiting text="Getting your papers…" />;
  return (
    <main className="door" data-testid="door">
      <section className="door-about">
        <div className="home-brand">
          <Mark size={44} />
          <strong className="door-name">Inkling</strong>
        </div>
        <h1>A hint when you're stuck. The writing stays yours.</h1>
        <p>
          A writing app for class papers. Plan your paragraphs, keep your sources beside the page, and get a word, an opening or a next step when you ask
          for one.
        </p>
        <div className="door-inky">
          <Inky mood="wave" size={120} />
        </div>
        <p className="muted">
          There's also a{" "}
          <a href={RELEASES_URL} target="_blank" rel="noreferrer">
            desktop app
          </a>
          , which works without an account.
        </p>
      </section>
      <section className="door-card">
        <SignInForm
          title
          onIn={async (a) => {
            await whoAmI();
            await enter(a);
          }}
        />
        <p className="muted door-fine">
          Your papers are kept in your account so you can open them anywhere. They aren't end-to-end encrypted.
        </p>
      </section>
    </main>
  );
}

function Waiting({ text }: { text?: string }) {
  const sync = useSync();
  return (
    <div className="door-wait" role="status">
      {text && (
        <>
          <Inky mood="read" size={84} />
          <p>{sync.state === "offline" ? "No connection. Your papers will come when it's back." : text}</p>
        </>
      )}
    </div>
  );
}
