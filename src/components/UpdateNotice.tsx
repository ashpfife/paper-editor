// "Inkling 0.6.0 is out": a card in the corner that stays until it's answered.
// It never takes the cursor, and it waits while a dialog or focus mode is open.
// Update now, or be reminded later; closing it means tomorrow.

import { useEffect, useState } from "react";
import type { UpdateState } from "../lib/desktop";
import { toast } from "../lib/toast";
import { getLater, isWaiting, setLater, shouldAsk, timeFor, useLater, useTickWhile, type When } from "../lib/updateLater";
import { Icon } from "./Icon";
import { MenuButton } from "./Menu";

const SAID: Record<When, string> = { hour: "in an hour", tomorrow: "tomorrow", week: "next week" };

export function UpdateNotice({
  update: s,
  hidden,
  place,
  onUpdate,
  onNotes,
}: {
  update: UpdateState | null;
  hidden: boolean;
  /** Where it's out of the way: under the bars, at the top of a paper with none, or at the bottom of Home. */
  place: "bars" | "top" | "home";
  /** Downloads it, saves the paper and restarts. */
  onUpdate: () => Promise<void>;
  onNotes: () => void;
}) {
  const later = useLater();
  useTickWhile(isWaiting(later));
  /** Update now was pressed here: stay to show how it goes. */
  const [started, setStarted] = useState(false);
  const version = s?.latest?.version;
  useEffect(() => setStarted(false), [version]);
  if (!s || !version || hidden) return null;
  if (!shouldAsk(s, later) && !(started && (s.status === "downloading" || s.status === "checking" || s.status === "error"))) return null;

  const working = started && (s.status === "downloading" || s.status === "checking");
  const failed = started && s.status === "error";
  const put = (next: ReturnType<typeof getLater>, said: string) => {
    const old = getLater();
    setStarted(false);
    setLater(next);
    toast(said, { action: { label: "Undo", run: () => setLater(old) } });
  };
  const remind = (w: When) => put({ ...getLater(), until: timeFor(w) }, `You'll be reminded ${SAID[w]}.`);
  const go = async () => {
    setStarted(s.canInstall);
    await onUpdate();
    // The download page is open: that's an answer for now.
    if (!s.canInstall) setLater({ ...getLater(), until: timeFor("tomorrow") });
  };

  return (
    <section className={`update-notice at-${place}`} aria-label={`Inkling ${version}`} data-testid="update-notice">
      <div className="update-notice-head">
        <Icon name="update" size={18} />
        <strong className="grow" role="status">
          {working ? `Downloading Inkling ${version}…` : failed ? "The update didn't finish" : s.status === "ready" ? `Inkling ${version} is ready` : `Inkling ${version} is out`}
        </strong>
        {!working && (
          <button type="button" className="icon-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => remind("tomorrow")} title="Remind me tomorrow" aria-label="Close, and remind me tomorrow" data-testid="update-close">
            <Icon name="x" size={15} />
          </button>
        )}
      </div>
      {working ? (
        <>
          <div className="update-bar" role="progressbar" aria-label="Download" aria-valuenow={s.percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${s.percent ?? 0}%` }} />
          </div>
          <p>You can keep writing. When it's done, your paper is saved and Inkling restarts.</p>
        </>
      ) : (
        <>
          <p>
            {failed
              ? s.error
              : s.canInstall
                ? `You have ${s.current}. Your paper is saved first, then Inkling restarts. It takes about a minute.`
                : `You have ${s.current}. This copy can't update itself, so you'd download the new one.`}{" "}
            {!failed && s.latest?.notes && (
              <button type="button" className="link-btn" onMouseDown={(e) => e.preventDefault()} onClick={onNotes} data-testid="update-whats-new">
                What's new
              </button>
            )}
          </p>
          <div className="update-notice-actions">
            <button type="button" className="btn btn-primary btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => void go()} data-testid="update-go">
              {failed ? "Try again" : s.status === "ready" ? "Restart and update" : s.canInstall ? "Update now" : "Open the download page"}
            </button>
            <MenuButton
              label="Remind me later"
              text="Later"
              testId="update-later"
              align={place === "home" ? "left" : "right"}
              items={[
                { kind: "label", label: "Remind me" },
                { label: "In an hour", onSelect: () => remind("hour"), testId: "update-hour" },
                { label: "Tomorrow", onSelect: () => remind("tomorrow"), testId: "update-tomorrow" },
                { label: "Next week", onSelect: () => remind("week"), testId: "update-week" },
                { kind: "separator" },
                { label: "Skip this version", onSelect: () => put({ skip: version }, `You won't be asked about ${version} again. It stays in Settings, under Updates.`), testId: "update-skip" },
              ]}
            />
          </div>
        </>
      )}
    </section>
  );
}
