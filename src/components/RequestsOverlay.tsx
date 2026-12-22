import { useRef, useState } from "react";
import { addRequest, ISSUES_URL, issueUrl, patchRequest, removeRequest, requestText, useRequests, type FeatureRequest } from "../lib/requests";
import { useMe } from "../lib/me";
import { toast } from "../lib/toast";
import { Icon } from "./Icon";
import { Inky } from "./Inky";
import { useFocusTrap } from "./useFocusTrap";

const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/**
 * Features you wish for and problems you found: write one down, or look over
 * what Inky wrote down. Posting opens a filled-in form on GitHub; you submit it.
 */
export function RequestsOverlay({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const list = useRequests();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  /** The one being changed; the form is for a new one otherwise. */
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const ref = useFocusTrap<HTMLDivElement>(onClose, () => titleRef.current);
  const clear = () => {
    setTitle("");
    setDetails("");
    setEditing(null);
    titleRef.current?.focus();
  };
  const save = (): FeatureRequest | null => {
    if (!title.trim()) {
      titleRef.current?.focus();
      return null;
    }
    const r = editing ? { id: editing, title: title.trim(), details: details.trim(), at: Date.now() } : addRequest(title, details);
    if (editing) patchRequest(editing, { title: r.title, details: r.details });
    clear();
    setSaved(true);
    return r;
  };
  const post = (r: FeatureRequest) => {
    window.open(issueUrl(r), "_blank", "noopener");
    patchRequest(r.id, { openedAt: Date.now() });
  };
  return (
    <div className="overlay-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="overlay requests" role="dialog" aria-modal="true" aria-labelledby="requests-title" data-testid="requests">
        <div className="requests-head">
          <div className="grow">
            <h1 id="requests-title">Request a feature</h1>
            <p className="muted">Something you wish Inkling did, or something that doesn't work. You can also tell {me.name}, who writes it down here.</p>
          </div>
          <Inky mood={title.trim() ? "listen" : saved ? "idea" : "calm"} size={76} />
        </div>
        <label htmlFor="request-title">{editing ? "Change it" : "What would you like?"}</label>
        <input id="request-title" ref={titleRef} value={title} maxLength={100} placeholder="In a few words" onChange={(e) => setTitle(e.target.value)} data-testid="request-title" />
        <label htmlFor="request-details">
          More about it <span className="muted">· what it should do, and when you'd use it</span>
        </label>
        <textarea id="request-details" rows={4} value={details} maxLength={3000} onChange={(e) => setDetails(e.target.value)} data-testid="request-details" />
        <div className="settings-actions">
          <button type="button" className="btn btn-primary" disabled={!title.trim()} onClick={save} data-testid="request-save">
            Save it
          </button>
          <button
            type="button"
            className="btn"
            disabled={!title.trim()}
            onClick={() => {
              const r = save();
              if (r) post(r);
            }}
            data-testid="request-post-new"
          >
            Save and post on GitHub
          </button>
          {editing && (
            <button type="button" className="btn btn-ghost" onClick={clear}>
              Cancel
            </button>
          )}
        </div>
        <p className="muted requests-note">
          Saving keeps it on this computer. Posting opens a filled-in form on GitHub: it's public and under your account there, so leave out names and anything from a paper. Nothing is sent until you
          submit it there. <a href={ISSUES_URL} target="_blank" rel="noreferrer">See what's been asked already</a>.
        </p>
        {list.length > 0 && (
          <section>
            <h2>Your requests</h2>
            <ul className="requests-list">
              {list.map((r) => (
                <li key={r.id} data-testid="request">
                  <div className="grow">
                    <strong>{r.title}</strong>
                    {r.details && <p>{r.details}</p>}
                    <span className="muted">{r.openedAt ? `Opened on GitHub ${dateFmt.format(r.openedAt)}` : `Saved ${dateFmt.format(r.at)}, not posted`}</span>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => post(r)} data-testid="request-post">
                    Post on GitHub
                  </button>
                  <button type="button" className="icon-btn" title="Copy" aria-label={`Copy ${r.title}`} onClick={() => void navigator.clipboard.writeText(`${r.title}\n\n${requestText(r)}`).then(() => toast("Copied.", { kind: "success" }))}>
                    <Icon name="copy" size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Change"
                    aria-label={`Change ${r.title}`}
                    onClick={() => {
                      setEditing(r.id);
                      setTitle(r.title);
                      setDetails(r.details);
                      titleRef.current?.focus();
                    }}
                  >
                    <Icon name="edit" size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Delete"
                    aria-label={`Delete ${r.title}`}
                    onClick={() => {
                      if (editing === r.id) clear();
                      toast("Deleted the request.", { action: { label: "Undo", run: removeRequest(r.id) } });
                    }}
                    data-testid="request-delete"
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="overlay-foot">
          <span>
            <kbd>Tab</kbd> move
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}
