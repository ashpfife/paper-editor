import type { ReactNode } from "react";
import type { ActionId } from "../lib/actions";
import { named, useMe } from "../lib/me";
import type { ThreadMessage } from "../types";
import { Icon } from "./Icon";
import { Inky } from "./Inky";

/** What a busy chat is doing, by tool; "" while it thinks. */
const DOING: Record<string, string> = {
  update_setup: "Changing the setup…",
  edit_plan: "Changing the plan…",
  edit_source: "Changing what's kept from a source…",
  write_in_page: "Writing in the page…",
  format_page: "Formatting the page…",
  page_look: "Changing how the page looks…",
  paper_format: "Changing the format…",
  ask_inky: "Asking Inky…",
  change_settings: "Changing settings…",
  change_shortcut: "Changing a shortcut…",
  open_paper: "Opening a paper…",
  new_paper: "Starting a paper…",
  ask_paper_chat: "Asking the paper's chat…",
  change_inky: "Changing…",
  request_feature: "Writing down your request…",
};

/** A conversation: what was said, and under each reply what it changed, with Undo. */
export function ChatMessages({
  messages,
  doing,
  onUndo,
  canUndo,
  onSee,
}: {
  messages: ThreadMessage[];
  /** What it's busy with: "" while it thinks or writes, else the tool. Undefined when it isn't. */
  doing: string | undefined;
  onUndo: (changeId: string) => void;
  canUndo: (changeId: string) => boolean;
  /** Opens where a change was made. */
  onSee: (id: ActionId) => void;
}) {
  const me = useMe();
  return messages.map((m, i) => (
    <div key={i} className={`chat-msg ${m.role}`} data-testid={`chat-${m.role}`}>
      {m.via && <span className="chat-via">{m.via === "inky" ? `Passed on by ${me.name}` : "Passed on by the paper's chat"}</span>}
      {m.content && renderText(m.content)}
      {!!m.changes?.length && (
        <ul className="chat-changes">
          {m.changes.map((c) => (
            <li key={c.id} className={c.undone ? "undone" : undefined} data-testid="chat-change">
              <Icon name={c.undone ? "undo" : "check"} size={14} />
              <span className="grow">{c.text}</span>
              {c.see && !c.undone && (
                <button type="button" className="link-btn" onClick={() => onSee(c.see!)}>
                  See
                </button>
              )}
              {c.undone ? (
                <span className="muted">Undone</span>
              ) : (
                canUndo(c.id) && (
                  <button type="button" className="link-btn" onClick={() => onUndo(c.id)} data-testid="chat-undo">
                    Undo
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {doing !== undefined && m.role === "assistant" && i === messages.length - 1 && (!m.content || doing) && (
        <p className="muted chat-doing">
          <Inky mood={doing ? "write" : "think"} size={30} />
          {named(DOING[doing] ?? "Thinking…")}
        </p>
      )}
    </div>
  ));
}

/** Paragraphs, "- " / "1. " lists, **bold** and `code`. No HTML is injected. */
const BULLET = /^\s*([-*•]|\d+[.)])\s+/;

function renderText(s: string): ReactNode[] {
  // Runs of list lines become lists; other runs of lines become paragraphs.
  const out: ReactNode[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flushPara = () => {
    if (para.length)
      out.push(<p key={out.length}>{para.flatMap((l, j) => (j ? [<br key={`b${j}`} />, ...inline(l)] : inline(l)))}</p>);
    para = [];
  };
  const flushList = () => {
    if (!list.length) return;
    const items = list.map((l, j) => <li key={j}>{inline(l.replace(BULLET, ""))}</li>);
    out.push(/^\s*\d/.test(list[0]) ? <ol key={out.length}>{items}</ol> : <ul key={out.length}>{items}</ul>);
    list = [];
  };
  for (const line of s.trim().split("\n")) {
    if (!line.trim()) {
      flushPara();
      flushList();
    } else if (BULLET.test(line)) {
      flushPara();
      list.push(line);
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return out;
}

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
      <code key={i}>{part.slice(1, -1)}</code>
    ) : (
      part
    ),
  );
}
