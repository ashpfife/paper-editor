// Earlier versions of the paper: pick one to see what has changed since, word
// by word, and go back to it. Going back keeps the draft you had as a version.
// Keyboard: ↑ ↓ move, Enter goes back to it, Esc closes.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Version } from "../types";
import * as store from "../lib/storage";
import { toPlainText } from "../lib/exporters";
import { changedWords, diffWords, type DiffPart } from "../lib/diff";
import { useFocusTrap } from "./useFocusTrap";
import { whenLabel } from "./HomeScreen";
import { Icon } from "./Icon";

type Json = Parameters<typeof toPlainText>[0];
const textOf = (content: unknown) => (content ? toPlainText(content as Json).trimEnd() : "");

/** Long unchanged stretches are folded, so the changes are what you see. */
type Shown = DiffPart | { kind: "gap"; words: number };
function fold(parts: DiffPart[]): Shown[] {
  return parts.flatMap((p, i): Shown[] => {
    if (p.kind !== "same" || p.text.length < 500) return [p];
    const first = i === 0;
    const last = i === parts.length - 1;
    const head = first ? "" : (/^[\s\S]{0,160}\S*/.exec(p.text)?.[0] ?? "");
    const tail = last ? "" : (/\S*[\s\S]{0,160}$/.exec(p.text)?.[0] ?? "");
    const mid = p.text.slice(head.length, p.text.length - tail.length);
    return [
      ...(head ? [{ kind: "same" as const, text: head }] : []),
      { kind: "gap" as const, words: mid.split(/\s+/).filter(Boolean).length },
      ...(tail ? [{ kind: "same" as const, text: tail }] : []),
    ];
  });
}

export function VersionsOverlay({
  docId,
  current,
  onSaveNow,
  onRestore,
  onClose,
}: {
  docId: string;
  /** The draft now, as editor JSON. */
  current: unknown;
  /** Keeps the draft as it is now, under a name. */
  onSaveNow: (name: string) => Promise<void>;
  onRestore: (v: Version) => void;
  onClose: () => void;
}) {
  const [list, setList] = useState<Version[] | null>(null);
  const [index, setIndex] = useState(0);
  const [naming, setNaming] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const ref = useFocusTrap<HTMLDivElement>(onClose, () => listRef.current);
  const load = async () => setList(await store.listVersions(docId));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId]);
  useEffect(() => {
    listRef.current?.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const v = list?.[Math.min(index, list.length - 1)];
  const now = useMemo(() => textOf(current), [current]);
  const parts = useMemo(() => (v ? diffWords(textOf(v.content), now) : []), [v, now]);
  const n = changedWords(parts);
  const same = parts.every((p) => p.kind === "same");

  const save = async (name: string) => {
    if (naming === "new") await onSaveNow(name);
    else if (v) await store.putVersion({ ...v, name: name || undefined, reason: name ? "named" : "auto" });
    setNaming(null);
    if (naming === "new") setIndex(0);
    await load();
    listRef.current?.focus();
  };
  const nameForm = (
    <form
      className="version-name"
      onSubmit={(e) => {
        e.preventDefault();
        void save((e.currentTarget.elements.namedItem("name") as HTMLInputElement).value.trim());
      }}
    >
      <input
        name="name"
        autoFocus
        defaultValue={naming === "new" ? "" : (v?.name ?? "")}
        placeholder="First full draft"
        aria-label="Name for this version"
        data-testid="version-name"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
          setNaming(null);
          listRef.current?.focus();
        }}
      />
      <button type="submit" className="btn btn-sm btn-primary">
        Save
      </button>
    </form>
  );

  return (
    <div className="overlay-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="overlay versions" role="dialog" aria-modal="true" aria-label="Earlier versions" data-testid="versions">
        <div className="versions-side">
          <h1>Earlier versions</h1>
          <p className="muted">Kept as you write, on this device. The ones you name go to your account too, if you have one.</p>
          {naming === "new" ? (
            nameForm
          ) : (
            <button type="button" className="btn btn-sm" onClick={() => setNaming("new")} data-testid="version-save">
              <Icon name="plus" size={14} /> Save this version
            </button>
          )}
          <ul
            ref={listRef}
            role="listbox"
            aria-label="Versions"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget || !list?.length) return;
              if (e.key === "ArrowDown") setIndex((i) => Math.min(list.length - 1, i + 1));
              else if (e.key === "ArrowUp") setIndex((i) => Math.max(0, i - 1));
              else if (e.key === "Enter" && v && !same) onRestore(v);
              else return;
              e.preventDefault();
            }}
          >
            {list?.map((x, i) => (
              <li
                key={x.id}
                role="option"
                aria-selected={x === v}
                className={`version-row${x === v ? " active" : ""}`}
                onClick={() => setIndex(i)}
                data-testid="version-row"
              >
                <span className="version-when">{x.name ?? whenLabel(x.at)}</span>
                <span className="version-meta">
                  {x.name ? `${whenLabel(x.at)} · ` : ""}
                  {x.words.toLocaleString()} words
                  {x.reason === "before" ? " · before a big change" : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="versions-main">
          {list && !list.length ? (
            <p className="muted versions-empty">
              Nothing yet. A version is kept every ten minutes or so while you write, and before any big cut. You can also save one
              yourself, say before you start revising.
            </p>
          ) : v ? (
            <>
              <div className="versions-head">
                <p>
                  {same ? (
                    "The words are the same as your draft now."
                  ) : (
                    <>
                      Since then: <span className="diff-added">{n.added.toLocaleString()} added</span>,{" "}
                      <span className="diff-removed">{n.removed.toLocaleString()} removed</span>
                    </>
                  )}
                </p>
                <div className="seg">
                  <button type="button" className={`seg-item${whole ? "" : " on"}`} onClick={() => setWhole(false)}>
                    Changes
                  </button>
                  <button type="button" className={`seg-item${whole ? " on" : ""}`} onClick={() => setWhole(true)} data-testid="version-whole">
                    That version
                  </button>
                </div>
              </div>
              <div className="versions-text" data-testid="version-text">
                {whole
                  ? textOf(v.content)
                  : fold(parts).map((p, i) =>
                      p.kind === "gap" ? (
                        <span key={i} className="diff-gap">
                          {p.words.toLocaleString()} words unchanged
                        </span>
                      ) : p.kind === "added" ? (
                        <ins key={i}>{p.text}</ins>
                      ) : p.kind === "removed" ? (
                        <del key={i}>{p.text}</del>
                      ) : (
                        <span key={i}>{p.text}</span>
                      ),
                    )}
              </div>
              <div className="versions-foot">
                {naming === "rename" ? (
                  nameForm
                ) : (
                  <button type="button" className="btn btn-ghost" onClick={() => setNaming("rename")}>
                    {v.name ? "Rename" : "Name it"}
                  </button>
                )}
                <button type="button" className="btn btn-primary" disabled={same && !v.content} onClick={() => onRestore(v)} data-testid="version-restore">
                  Go back to this version
                </button>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
