// Settings → Account, in the app on your own computer: which papers also go
// online. None do until you choose, one by one or all together.

import { useEffect, useState } from "react";
import { setLevel, useSync, type Online } from "../lib/sync";
import type { Level } from "../lib/marks";
import * as store from "../lib/storage";

const LEVELS: { id: Level; label: string }[] = [
  { id: "off", label: "Only on this computer" },
  { id: "lite", label: "Online, without full sources" },
  { id: "all", label: "Online, with everything" },
];
type Paper = { id: string; title: string };

export function OnlinePapers() {
  const { online } = useSync();
  const [papers, setPapers] = useState<Paper[] | null>(null);
  /** Papers about to be taken off the website, once that's confirmed. */
  const [taking, setTaking] = useState<Paper[] | null>(null);
  useEffect(() => {
    let live = true;
    void store.listDocs().then((all) => live && setPapers(all.map((d) => ({ id: d.id, title: d.title || "Untitled" }))));
    return () => {
      live = false;
    };
  }, [online]);
  if (!papers) return null;

  const choose = (list: Paper[], level: Level) => {
    const up = list.filter((p) => online[p.id]);
    if (level === "off" && up.length) return setTaking(up);
    setTaking(null);
    void setLevel(list.map((p) => p.id), level);
  };
  const all = new Set(papers.map((p) => online[p.id] ?? "off"));
  const one = taking?.length === 1;
  return (
    <div className="online" data-testid="online">
      <h3 className="ai-models-title">Papers online</h3>
      <p className="muted">Papers stay on this computer unless you put them online. Then you can open them on the website, and changes go both ways. Deleting one there leaves it here.</p>
      <dl className="online-kinds muted">
        <dt>Without full sources</dt>
        <dd>The paper, its plan, chats and named versions, and what the AI took from each source: its summary, points and quotes. The sources themselves stay here.</dd>
        <dt>With everything</dt>
        <dd>The full text of its sources too, with any pictures and scans.</dd>
      </dl>
      {taking && (
        <div className="account-form" role="alert" data-testid="online-confirm">
          <p>
            Take {one ? `“${taking[0].title}”` : `${taking.length} papers`} off the website? {one ? "It's" : "They're"} also removed from your other devices.{" "}
            {one ? "It stays" : "They stay"} on this computer.
          </p>
          <div className="settings-actions">
            <button type="button" autoFocus onClick={() => setTaking(null)}>
              Leave {one ? "it" : "them"} online
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                void setLevel(taking.map((p) => p.id), "off");
                setTaking(null);
              }}
              data-testid="online-take-off"
            >
              Take {one ? "it" : "them"} off
            </button>
          </div>
        </div>
      )}
      {papers.length === 0 && <p className="muted">You have no papers yet.</p>}
      <ul className="online-list">
        {papers.length > 1 && (
          <li className="online-all">
            <span>All {papers.length} papers</span>
            <Pick label="All papers" value={all.size === 1 ? [...all][0] : ""} onPick={(l) => choose(papers, l)} />
          </li>
        )}
        {papers.map((p) => (
          <li key={p.id} data-testid="online-paper">
            <span className="online-title" title={p.title}>
              {p.title}
            </span>
            <Pick label={p.title} value={online[p.id] ?? "off"} onPick={(l) => choose([p], l)} />
          </li>
        ))}
      </ul>
      {all.has("kept") && <p className="muted">A paper that was online when you signed in stays online as it is. The full text of sources you add to it here isn't sent unless you choose “with everything”.</p>}
    </div>
  );
}

function Pick({ label, value, onPick }: { label: string; value: Online | "off" | ""; onPick: (l: Level) => void }) {
  return (
    <select aria-label={`${label}: where it's kept`} value={value} onChange={(e) => onPick(e.target.value as Level)} data-testid="online-pick">
      {value === "" && (
        <option value="" disabled>
          Different for each
        </option>
      )}
      {value === "kept" && (
        <option value="kept" disabled>
          Online already
        </option>
      )}
      {LEVELS.map((l) => (
        <option key={l.id} value={l.id}>
          {l.label}
        </option>
      ))}
    </select>
  );
}
