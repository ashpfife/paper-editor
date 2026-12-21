// Small cards that sit under text in the draft: the link card (open, edit,
// remove), the link editor (Ctrl+K) and the spelling and grammar card. They
// follow the text when the page scrolls.

import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { autoUpdate, computePosition, flip, offset, shift } from "@floating-ui/dom";
import { getMarkRange, type Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { Icon } from "./Icon";
import { chainNow, normalizeHref } from "../editor/formatting";
import type { Issue } from "../editor/check";
import type { Fix } from "../lib/checkTypes";
import { IS_MAC } from "../lib/actions";

/** Places its children just under the text from..to, and keeps them there. */
export function Anchored({
  editor,
  from,
  to,
  children,
  className,
  testId,
  label,
}: {
  editor: Editor;
  from: number;
  to: number;
  children: ReactNode;
  className?: string;
  testId?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || editor.isDestroyed) return;
    const rect = () => {
      const v = editor.view;
      const max = v.state.doc.content.size;
      try {
        const a = v.coordsAtPos(Math.min(from, max));
        const b = v.coordsAtPos(Math.min(Math.max(to, from), max), -1);
        const sameLine = Math.abs(a.top - b.top) < 4;
        const left = a.left;
        const right = sameLine ? Math.max(b.right, a.left + 1) : a.left + 1;
        return { x: left, y: a.top, left, top: a.top, right, bottom: a.bottom, width: right - left, height: a.bottom - a.top };
      } catch {
        return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
      }
    };
    const anchor = { getBoundingClientRect: rect, contextElement: editor.view.dom };
    const place = () =>
      void computePosition(anchor, el, {
        placement: "bottom-start",
        strategy: "fixed",
        middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.style.opacity = "1";
      });
    return autoUpdate(anchor, el, place, { animationFrame: false });
  }, [editor, from, to]);
  return (
    <div ref={ref} className={`anchored${className ? ` ${className}` : ""}`} data-testid={testId} role="dialog" aria-label={label}>
      {children}
    </div>
  );
}

const keep = (e: React.MouseEvent) => {
  if (!(e.target as HTMLElement).closest("input")) e.preventDefault();
};

// ---------------------------------------------------------------- links

export type LinkEdit = { from: number; to: number; href: string; text: string; needsText: boolean };

/** What Ctrl+K edits: the link the cursor is in, the selection, or a new link at the cursor. */
export function linkEditFor(editor: Editor): LinkEdit {
  const { state } = editor;
  const { from, to, empty } = state.selection;
  const type = state.schema.marks.link;
  if (empty && type) {
    const r = getMarkRange(state.doc.resolve(from), type);
    if (r) return { from: r.from, to: r.to, href: (editor.getAttributes("link").href as string) ?? "", text: state.doc.textBetween(r.from, r.to), needsText: false };
  }
  const href = editor.isActive("link") ? ((editor.getAttributes("link").href as string) ?? "") : "";
  return { from, to, href, text: state.doc.textBetween(from, to, " "), needsText: empty };
}

export function applyLink(editor: Editor, edit: LinkEdit, hrefRaw: string, textRaw: string): string | null {
  const href = normalizeHref(hrefRaw);
  if (!href) return "Type a web address, like example.com";
  const text = textRaw.trim();
  const chain = chainNow(editor);
  if (edit.needsText) {
    const t = text || hrefRaw.trim();
    chain
      .insertContentAt(edit.from, { type: "text", text: t, marks: [{ type: "link", attrs: { href } }] })
      .unsetMark("link")
      .run();
    return null;
  }
  chain.setTextSelection({ from: edit.from, to: edit.to }).setLink({ href }).setTextSelection(edit.to).run();
  return null;
}

export function LinkEditor({ editor, edit, onClose }: { editor: Editor; edit: LinkEdit; onClose: () => void }) {
  const [href, setHref] = useState(edit.href);
  const [text, setText] = useState(edit.text);
  const [error, setError] = useState("");
  const urlRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    (edit.needsText ? textRef : urlRef).current?.focus();
  }, [edit.needsText]);
  const close = () => {
    onClose();
    editor.view.focus();
  };
  const apply = () => {
    const err = applyLink(editor, edit, href, text);
    if (err) {
      setError(err);
      urlRef.current?.focus();
    } else onClose();
  };
  return (
    <Anchored editor={editor} from={edit.from} to={edit.to} className="link-editor" testId="link-editor" label="Link">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            close();
          }
        }}
      >
        {edit.needsText && (
          <label className="field">
            <span>Text</span>
            <input ref={textRef} value={text} onChange={(e) => setText(e.target.value)} placeholder="What the link says" data-testid="link-text" />
          </label>
        )}
        <label className="field">
          <span>Link</span>
          <input
            ref={urlRef}
            value={href}
            onChange={(e) => {
              setHref(e.target.value);
              setError("");
            }}
            placeholder="Paste or type a web address"
            inputMode="url"
            data-testid="link-url"
          />
        </label>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="link-editor-actions">
          {edit.href && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                chainNow(editor).setTextSelection({ from: edit.from, to: edit.to }).unsetLink().run();
                onClose();
              }}
            >
              Remove link
            </button>
          )}
          <span className="grow" />
          <button type="button" className="btn btn-ghost btn-sm" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm" data-testid="link-apply">
            Apply
          </button>
        </div>
      </form>
    </Anchored>
  );
}

/** Under a link the cursor is in: where it goes, and open, edit, remove. */
export function LinkBubble({ editor, onEdit }: { editor: Editor; onEdit: () => void }) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    editor.on("focus", bump);
    editor.on("blur", bump);
    return () => {
      editor.off("focus", bump);
      editor.off("blur", bump);
    };
  }, [editor]);
  const link = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { state } = e;
      if (!state.selection.empty || !e.isActive("link")) return null;
      const r = getMarkRange(state.selection.$from, state.schema.marks.link);
      if (!r) return null;
      return { from: r.from, to: r.to, href: (e.getAttributes("link").href as string) ?? "" };
    },
    equalityFn: (a, b) => a?.from === b?.from && a?.to === b?.to && a?.href === b?.href,
  });
  if (!link || !editor.isFocused) return null;
  return (
    <Anchored editor={editor} from={link.from} to={link.to} className="link-bubble" testId="link-bubble" label="Link">
      <div onMouseDown={keep} className="link-bubble-row">
        <Icon name="link" size={15} />
        <a href={link.href} target="_blank" rel="noopener noreferrer" className="link-bubble-href" title={`Open ${link.href}`} data-testid="link-open">
          {link.href.replace(/^https?:\/\//, "").replace(/\/$/, "")}
        </a>
        <button type="button" className="icon-btn" title={`Edit link  (${IS_MAC ? "⌘" : "Ctrl"}+K)`} aria-label="Edit link" onClick={onEdit} data-testid="link-edit">
          <Icon name="edit" size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          title="Remove link"
          aria-label="Remove link"
          onClick={() => chainNow(editor).extendMarkRange("link").unsetLink().run()}
          data-testid="link-remove"
        >
          <Icon name="unlink" size={15} />
        </button>
      </div>
    </Anchored>
  );
}

// ---------------------------------------------------------------- spelling and grammar

/** Harper writes words in `backticks`: show them in bold. */
function Message({ text }: { text: string }) {
  const parts = text.split("`");
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p))}</>;
}

export function fixLabel(fix: Fix, problem: string): string {
  if (fix.kind === "remove") return `Remove “${problem.trim()}”`;
  if (fix.kind === "insert") return `Add “${fix.text}”`;
  return fix.text.trim() ? fix.text : `Remove “${problem.trim()}”`;
}

export function CheckCard({
  editor,
  issue,
  focusFirst,
  onFix,
  onIgnore,
  onAddWord,
  onClose,
}: {
  editor: Editor;
  issue: Issue;
  /** Opened from the keyboard (F7): the first suggestion takes focus. */
  focusFirst: boolean;
  onFix: (fix: Fix) => void;
  onIgnore: () => void;
  onAddWord: () => void;
  onClose: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusFirst) first.current?.focus();
  }, [focusFirst, issue.from]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
      editor.view.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [editor, onClose]);
  const fixes = issue.fixes.slice(0, 6);
  return (
    <Anchored editor={editor} from={issue.from} to={issue.to} className={`check-card check-${issue.type}`} testId="check-card" label={issue.title}>
      <div onMouseDown={keep}>
        <div className="check-head">
          <span className="check-dot" aria-hidden="true" />
          <span className="check-title">{issue.title}</span>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <Icon name="x" size={14} />
          </button>
        </div>
        <p className="check-msg">
          <Message text={issue.message} />
        </p>
        {fixes.length > 0 && (
          <div className="check-fixes">
            {fixes.map((f, i) => (
              <button key={i} ref={i === 0 ? first : undefined} type="button" className="check-fix" onClick={() => onFix(f)} data-testid="check-fix">
                {issue.type === "fixed" ? `Put back “${f.text}”` : fixLabel(f, issue.problem)}
              </button>
            ))}
          </div>
        )}
        <div className="check-actions">
          <button type="button" ref={fixes.length ? undefined : first} className="link-btn" onClick={onIgnore} data-testid="check-ignore">
            {issue.type === "fixed" ? "Keep the fix" : "Ignore"}
          </button>
          {issue.type === "spelling" && (
            <button type="button" className="link-btn" onClick={onAddWord} data-testid="check-add">
              Add to dictionary
            </button>
          )}
          <span className="grow" />
          <span className="check-hint">F7: next</span>
        </div>
      </div>
    </Anchored>
  );
}
