// Settings → Updates. In the desktop app: the version, "Check for updates",
// and one "Update now" button that downloads the new version, saves your
// paper, and restarts into it. In the browser: the version, and a link when a
// newer one is out.

import { useEffect, useState } from "react";
import { APP_VERSION, RELEASES_URL, desktop, latestRelease, type UpdateState } from "../lib/desktop";
import { getLater, isSkipped, isWaiting, setLater, useLater } from "../lib/updateLater";
import { Icon } from "./Icon";

/** "Update now": download, then save the paper and restart. Shared with the toolbar and the update banner. */
export async function updateNow(state: UpdateState | null, saveFirst: () => Promise<void>) {
  if (!desktop) return;
  let s = state;
  if (!s || s.status !== "ready") s = await desktop.downloadUpdate();
  if (s.status === "ready") {
    await saveFirst();
    await desktop.installUpdate();
  }
}

export function UpdatesSection({ update, saveFirst }: { update: UpdateState | null; saveFirst: () => Promise<void> }) {
  if (desktop && update) return <DesktopUpdates s={update} saveFirst={saveFirst} />;
  return <BrowserUpdates />;
}

function DesktopUpdates({ s, saveFirst }: { s: UpdateState; saveFirst: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const later = useLater();
  const offered = s.status === "available" || s.status === "ready";
  const skipped = isSkipped(s.latest?.version, later);
  const checked = s.checkedAt ? new Date(s.checkedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : null;
  const go = async () => {
    setBusy(true);
    try {
      await updateNow(s, saveFirst);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="update-card" data-testid="updates" data-status={s.status}>
      <div className="update-row">
        <div>
          <div className="update-version">
            Inkling <strong>{s.current}</strong>
          </div>
          <div className="muted update-status" role="status">
            {s.status === "checking" && "Checking for updates…"}
            {s.status === "none" && <>You have the latest version.{checked && <> Checked {checked}.</>}</>}
            {s.status === "idle" && "Not checked yet."}
            {s.status === "available" && <span className="update-new">Inkling {s.latest?.version} is available.</span>}
            {s.status === "downloading" && <>Downloading Inkling {s.latest?.version}… {s.percent ?? 0}%</>}
            {s.status === "ready" && <span className="update-new">Inkling {s.latest?.version} is downloaded. Restart to finish.</span>}
            {s.status === "error" && <span className="warn">{s.error}</span>}
          </div>
        </div>
        <div className="update-actions">
          {(s.status === "available" || s.status === "ready") && (
            <button type="button" className="btn btn-primary" onClick={go} disabled={busy} data-testid="update-now">
              <Icon name="download" size={16} />
              {s.status === "ready" ? "Restart and update" : s.canInstall ? "Update now" : "Download update"}
            </button>
          )}
          {s.status !== "available" && s.status !== "ready" && s.status !== "downloading" && (
            <button
              type="button"
              className="btn"
              onClick={() => void desktop!.checkForUpdates()}
              disabled={s.status === "checking"}
              data-testid="update-check"
            >
              <Icon name="update" size={16} /> Check for updates
            </button>
          )}
        </div>
      </div>
      {s.status === "downloading" && (
        <div className="update-bar" role="progressbar" aria-valuenow={s.percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${s.percent ?? 0}%` }} />
        </div>
      )}
      {(s.status === "available" || s.status === "ready") && s.latest?.notes && (
        <details className="update-notes">
          <summary>What's new in {s.latest.version}</summary>
          <pre>{s.latest.notes}</pre>
        </details>
      )}
      {(s.status === "available" || s.status === "ready") && (
        <p className="muted update-small">
          {s.canInstall
            ? "Your paper is saved first. Inkling closes, installs the new version, and opens again, in about a minute."
            : "This copy can't update itself, so the button opens the download page."}
        </p>
      )}
      {offered && (skipped || isWaiting(later)) && (
        <p className="muted update-small" data-testid="update-later-note">
          {skipped
            ? "You chose to skip this version."
            : `You'll be reminded ${new Date(later.until!).toLocaleString(undefined, { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`}{" "}
          <button type="button" className="link-btn" onClick={() => setLater(skipped ? { until: getLater().until } : { skip: getLater().skip })} data-testid="update-ask-again">
            {skipped ? "Don't skip it" : "Remind me now"}
          </button>
        </p>
      )}
      <label className="settings-check">
        <input
          type="checkbox"
          checked={s.autoCheck}
          onChange={(e) => void desktop!.setAutoCheck(e.target.checked)}
          data-testid="update-auto"
        />
        Check for updates automatically (asks GitHub when Inkling starts and every few hours; nothing about you or your papers is sent)
      </label>
      <p className="muted update-small">
        <a href={RELEASES_URL} target="_blank" rel="noreferrer">
          All versions and release notes <Icon name="external" size={12} />
        </a>
      </p>
    </div>
  );
}

function BrowserUpdates() {
  const [state, setState] = useState<"checking" | "none" | { version: string; url: string }>("checking");
  useEffect(() => {
    let live = true;
    void latestRelease().then((r) => live && setState(r ?? "none"));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="update-card" data-testid="updates">
      <div className="update-version">
        Inkling <strong>{APP_VERSION}</strong> <span className="muted">· browser version</span>
      </div>
      <p className="muted update-status" role="status">
        {state === "checking" && "Checking for updates…"}
        {state === "none" && "You have the latest version (or GitHub couldn't be reached)."}
        {typeof state === "object" && (
          <span className="update-new">
            Inkling {state.version} is out.{" "}
            <a href={state.url} target="_blank" rel="noreferrer">
              Download it
            </a>
            , unzip it over this folder, and start it the same way. Your papers and key are kept.
          </span>
        )}
      </p>
      <p className="muted update-small">
        The desktop app updates itself with one click.{" "}
        <a href={`${RELEASES_URL}/latest`} target="_blank" rel="noreferrer">
          Get the desktop app <Icon name="external" size={12} />
        </a>
      </p>
    </div>
  );
}
