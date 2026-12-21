// The side panel's Outline and Revise tabs. Both read the draft as it is now;
// a click goes to the place in it, with the cursor there ready to edit.

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import type { Editor } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { wordCount } from "../../shared/rules";
import { CITE, revise, REVISE_KINDS, reviseStats, sentencesOf, type ReviseItem, type ReviseKind } from "../lib/revise";
import { reviseBlocks, spotlight } from "../editor/spotlight";
import { onReadAloud, readAloudState } from "../lib/readAloud";
import { Icon } from "./Icon";

const keepFocus = (e: MouseEvent) => e.preventDefault();

/** The draft, a moment after the last change. */
function useDraft(editor: Editor | null): PMNode | null {
  const [doc, setDoc] = useState<PMNode | null>(() => (editor && !editor.isDestroyed ? editor.state.doc : null));
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    setDoc(editor.state.doc);
    let t: ReturnType<typeof setTimeout>;
    const on = () => {
      clearTimeout(t);
      t = setTimeout(() => !editor.isDestroyed && setDoc(editor.state.doc), 350);
    };
    editor.on("update", on);
    return () => {
      clearTimeout(t);
      editor.off("update", on);
    };
  }, [editor]);
  return doc;
}

export function goTo(editor: Editor, from: number, to = from) {
  const { state, view } = editor;
  const max = state.doc.content.size;
  if (from > max) return;
  view.dispatch(state.tr.setSelection(TextSelection.between(state.doc.resolve(from), state.doc.resolve(Math.min(to, max)))));
  const at = view.domAtPos(from).node;
  (at instanceof Element ? at : at.parentElement)?.scrollIntoView({ block: "center", behavior: "smooth" });
  view.focus();
}

// ---------------------------------------------------------------- outline

export function OutlineTab({ editor, paragraph, lead }: { editor: Editor | null; paragraph: number | null; lead: string }) {
  const doc = useDraft(editor);
  const rows = useMemo(() => {
    if (!doc) return [];
    let n = 0;
    return reviseBlocks(doc).map((b) => {
      const level = b.heading ? (doc.resolve(b.from).parent.attrs.level as number) : 0;
      return { from: b.from, level, n: b.heading ? 0 : ++n, text: (b.heading ? b.text : (sentencesOf(b)[0]?.text ?? b.text)).replaceAll(CITE, "").trim(), words: wordCount(b.text) };
    });
  }, [doc]);
  if (!editor || !rows.length)
    return <p className="empty">Your headings and the first sentence of each paragraph show up here.</p>;
  return (
    <section>
      <h2>First sentences</h2>
      <p className="tab-lead">{lead}</p>
      <ol className="outline" data-testid="outline">
        {rows.map((r) => (
          <li key={r.from}>
            <button
              type="button"
              className={`outline-row${r.level ? ` h${r.level}` : ""}${r.n && r.n === paragraph ? " here" : ""}`}
              onMouseDown={keepFocus}
              onClick={() => goTo(editor, r.from)}
              data-testid="outline-row"
            >
              {r.n > 0 && <span className="outline-n">{r.n}</span>}
              <span className="outline-text">{r.text || "(citation only)"}</span>
              {r.n > 0 && <span className="outline-words">{r.words}</span>}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------- revise

/** Notes waved away this session, by paper. */
const dismissed = new Set<string>();

export function ReviseTab({ editor, docId, topic, skip, onReadAloud: read }: { editor: Editor | null; docId: string; topic: string; skip: readonly ReviseKind[]; onReadAloud: () => void }) {
  const doc = useDraft(editor);
  const [open, setOpen] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const blocks = useMemo(() => (doc ? reviseBlocks(doc) : []), [doc]);
  const items = useMemo(() => revise(blocks, topic), [blocks, topic]);
  const stats = useMemo(() => reviseStats(blocks), [blocks]);
  const [reading, setReading] = useState(readAloudState().on);
  useEffect(() => onReadAloud(() => setReading(readAloudState().on)), []);
  // The marks belong to the open group; reading aloud has the page to itself.
  useEffect(() => () => void (editor && !editor.isDestroyed && !readAloudState().on && spotlight(editor.view, [])), [editor]);

  if (!editor) return null;
  const key = (i: ReviseItem) => `${docId}:${i.kind}:${i.text}`;
  const shown = items.filter((i) => !skip.includes(i.kind) && !dismissed.has(key(i)));
  const mark = (list: ReviseItem[]) => !readAloudState().on && spotlight(editor.view, list.flatMap((i) => i.all ?? [i]));
  const tallest = Math.max(30, ...stats.sentences.map((s) => s.words));

  return (
    <div data-testid="revise">
      <section>
        <h2>Listen</h2>
        <button type="button" className="btn btn-sm" onMouseDown={keepFocus} onClick={read} data-testid="revise-read">
          <Icon name="speak" size={16} /> {reading ? "Reading…" : "Read aloud from the cursor"}
        </button>
      </section>
      {stats.sentences.length > 0 && (
        <section>
          <h2>Sentence lengths</h2>
          <div className="rhythm" role="img" aria-label={`${stats.sentences.length} sentences, ${Math.round(stats.average)} words on average`}>
            {stats.sentences.slice(0, 120).map((s, i) => (
              <span
                key={i}
                className={`rhythm-bar${s.words > 35 ? " long" : ""}`}
                title={`${s.words} word${s.words === 1 ? "" : "s"}: ${s.text.replaceAll(CITE, "").slice(0, 80)}${s.text.length > 80 ? "…" : ""}`}
                onMouseDown={keepFocus}
                onClick={() => goTo(editor, s.from, s.to)}
              >
                <span style={{ height: `${Math.max(6, (s.words / tallest) * 100)}%` }} />
              </span>
            ))}
          </div>
          <p className="tab-lead">
            {Math.round(stats.average)} words on average{stats.grade ? `. Reads at about grade ${stats.grade}` : ""}. Mix short with long.
          </p>
        </section>
      )}
      <section>
        <h2>Worth a second look</h2>
        {!blocks.length ? (
          <p className="empty">Write a paragraph and notes show up here.</p>
        ) : !shown.length ? (
          <p className="empty" data-testid="revise-clear">
            Nothing stands out. Read it aloud to be sure.
          </p>
        ) : (
          REVISE_KINDS.map((k) => {
            const list = shown.filter((i) => i.kind === k.id);
            if (!list.length) return null;
            const on = open === k.id;
            return (
              <div key={k.id} className="revise-group">
                <button
                  type="button"
                  className={`revise-head${on ? " on" : ""}`}
                  aria-expanded={on}
                  onMouseDown={keepFocus}
                  onClick={() => {
                    setOpen(on ? null : k.id);
                    mark(on ? [] : list);
                  }}
                  data-testid={`revise-${k.id}`}
                >
                  <span>{k.label}</span>
                  <span className="revise-count">{list.length}</span>
                  <Icon name="chevron" size={14} />
                </button>
                {on && (
                  <>
                    <p className="tab-lead">{k.why}</p>
                    <ul>
                      {list.map((i) => (
                        <li key={`${i.from}-${i.text}`} className="revise-item" data-testid="revise-item">
                          <button type="button" className="revise-text" onMouseDown={keepFocus} onClick={() => goTo(editor, i.from, i.to)}>
                            {i.text.replaceAll(CITE, "").slice(0, 110)}
                            {i.text.length > 110 ? "…" : ""}
                            {i.note && <span className="revise-note"> {i.note}</span>}
                          </button>
                          {i.fix && (
                            <button
                              type="button"
                              className="revise-fix"
                              title={`Change to “${i.fix}”`}
                              onMouseDown={keepFocus}
                              onClick={() => {
                                // Only if the words are still there.
                                if (editor.state.doc.textBetween(i.from, i.to) !== i.text) return;
                                editor.view.dispatch(editor.state.tr.insertText(i.fix!, i.from, i.to));
                                goTo(editor, i.from + i.fix!.length);
                              }}
                              data-testid="revise-fix"
                            >
                              {i.fix}
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn revise-x"
                            title="It's fine as it is"
                            aria-label="It's fine as it is"
                            onMouseDown={keepFocus}
                            onClick={() => {
                              dismissed.add(key(i));
                              mark(list.filter((x) => key(x) !== key(i)));
                              redraw((n) => n + 1);
                            }}
                          >
                            <Icon name="x" size={12} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
