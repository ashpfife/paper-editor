import { forwardRef, useEffect, useRef, useState, type ReactNode } from "react";
import type { ChatApi } from "../lib/useChat";

/**
 * The chat on the left. Enter sends, Shift+Enter starts a new line, Esc goes
 * back to the draft (twice hides the chat), Ctrl+L starts a new chat.
 */
export const ChatPanel = forwardRef<
  HTMLTextAreaElement,
  {
    chat: ChatApi;
    contextLine: string;
    onBack: () => void;
    /** Shown in its own window. */
    popped?: boolean;
    /** Pop out into a window, or dock back. */
    onPop?: () => void;
  }
>(function ChatPanel({ chat, contextLine, onBack, popped, onPop }, inputRef) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  // Follow the reply as it streams in.
  const last = chat.messages[chat.messages.length - 1]?.content.length ?? 0;
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.messages.length, last]);

  return (
    <aside className="chat" aria-label="Chat about your paper" data-testid="chat">
      <header className="chat-head">
        {onPop && (
          <button
            type="button"
            className="pop-btn"
            onClick={onPop}
            title={popped ? "Put the chat back beside the page" : "Open the chat in its own window, to place anywhere"}
            data-testid="chat-pop"
          >
            {popped ? "Dock" : "Pop out ⧉"}
          </button>
        )}
        <h2>Chat</h2>
        <span className="muted" data-testid="chat-context">
          {contextLine}
        </span>
      </header>
      <div className="chat-list" ref={listRef} aria-live="polite">
        {chat.messages.length === 0 && (
          <p className="muted chat-empty">
            Ask about your sources, test your thesis, get feedback on the draft, or ask for example sentences. It reads
            everything you've added.
          </p>
        )}
        {chat.messages.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role}`} data-testid={`chat-${m.role}`}>
            {m.role === "assistant" && !m.content ? <span className="muted">Thinking…</span> : renderText(m.content)}
          </div>
        ))}
      </div>
      <textarea
        ref={inputRef}
        className="chat-input"
        rows={3}
        value={text}
        placeholder={chat.busy ? "Replying… (Esc to go back to writing)" : "Ask about your paper"}
        data-testid="chat-input"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (chat.busy || !text.trim()) return;
            chat.send(text);
            setText("");
          } else if (e.key === "Escape") {
            e.preventDefault();
            onBack();
          } else if (e.key === "l" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            chat.clear();
          } else if (e.key === "." && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            chat.stop();
          }
        }}
      />
      <div className="chat-foot">
        <span>
          <kbd>Enter</kbd> send
        </span>
        <span>
          <kbd>Esc</kbd> writing · twice hides
        </span>
        <span>{chat.busy ? <><kbd>Ctrl</kbd>+<kbd>.</kbd> stop</> : <><kbd>Ctrl</kbd>+<kbd>L</kbd> new chat</>}</span>
      </div>
    </aside>
  );
});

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
