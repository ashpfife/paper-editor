import { useEffect, useRef, useState, type Ref } from "react";
import type { ChatThread } from "../types";
import type { ActionId } from "../lib/actions";
import { MAX_OPEN, titleOfThread, type ChatsApi, type Slot } from "../lib/useChats";
import { MenuButton, type MenuItem } from "./Menu";
import { Icon } from "./Icon";
import { ChatMessages } from "./ChatMessages";
import { toast } from "../lib/toast";
import { useMe } from "../lib/me";

/**
 * One chat. Enter sends, Shift+Enter starts a new line, Esc goes back to the
 * draft (twice hides the chats), Ctrl+L starts a new chat. Its title is a menu
 * of the paper's chats. What a reply changed is listed under it, with Undo.
 */
export function ChatPanel({
  chats,
  slot,
  inputRef,
  contextLine,
  onBack,
  onFocusChat,
  popped,
  onPop,
  onClose,
  onBeside,
  onUndo,
  canUndo,
  onSee,
}: {
  chats: ChatsApi;
  slot: Slot;
  inputRef: Ref<HTMLTextAreaElement>;
  contextLine: string;
  onBack: () => void;
  onFocusChat: () => void;
  /** Shown in its own window. */
  popped: boolean;
  /** Pop out into a window, or dock back. */
  onPop: () => void;
  onClose: () => void;
  onBeside: () => void;
  onUndo: (changeId: string) => void;
  canUndo: (changeId: string) => boolean;
  /** Opens where a change was made. */
  onSee: (id: ActionId) => void;
}) {
  const me = useMe();
  const thread: ChatThread | undefined = chats.threads.find((t) => t.id === slot.thread);
  const messages = thread?.messages ?? [];
  const doing = chats.busy[slot.thread];
  const busy = doing !== undefined;
  // What's typed belongs to the chat it was typed in.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const text = drafts[slot.thread] ?? "";
  const setText = (v: string) => setDrafts((d) => ({ ...d, [slot.thread]: v }));
  const [renaming, setRenaming] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLElement>(null);

  // Follow the reply as it streams in.
  const last = messages[messages.length - 1];
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [slot.thread, messages.length, last?.content.length, last?.changes?.length]);

  const toInput = () => boxRef.current?.querySelector("textarea")?.focus();
  const fresh = () => {
    chats.fresh(slot.key);
    toInput();
  };
  const listed = chats.threads.filter((t) => t.messages.length || t.id === slot.thread).sort((a, b) => b.at - a.at);
  const elsewhere = new Set(chats.slots.filter((s) => s.key !== slot.key).map((s) => s.thread));
  const items: MenuItem[] = [
    { label: "New chat", icon: "plus", hint: "Ctrl+L", onSelect: fresh, testId: "chat-new" },
    ...(chats.slots.length < MAX_OPEN ? [{ label: "Open another beside it", icon: "chat" as const, onSelect: onBeside, testId: "chat-beside" }] : []),
    { kind: "separator" },
    ...listed.map((t) => ({
      label: titleOfThread(t),
      checked: t.id === slot.thread,
      hint: elsewhere.has(t.id) ? "open" : undefined,
      onSelect: () => {
        chats.show(slot.key, t.id);
        toInput();
      },
      testId: "chat-pick",
    })),
    ...(messages.length
      ? [
          { kind: "separator" as const },
          { label: "Rename this chat", icon: "edit" as const, onSelect: () => setRenaming(true), testId: "chat-rename" },
          {
            label: "Delete this chat",
            icon: "trash" as const,
            onSelect: () => {
              const undo = chats.remove(slot.thread);
              toast("Deleted the chat.", { action: { label: "Undo", run: undo } });
            },
            testId: "chat-delete",
          },
        ]
      : []),
  ];

  return (
    <aside ref={boxRef} className="chat" aria-label="Chat about your paper" data-testid="chat" onFocus={onFocusChat}>
      <header className="chat-head">
        <div className="chat-head-row">
          {renaming ? (
            <input
              className="chat-title-input"
              autoFocus
              defaultValue={thread?.title ?? titleOfThread(thread)}
              aria-label="Name of this chat"
              data-testid="chat-title-input"
              onFocus={(e) => e.target.select()}
              onBlur={(e) => {
                chats.rename(slot.thread, e.target.value);
                setRenaming(false);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== "Escape") return;
                e.preventDefault();
                e.stopPropagation();
                if (e.key === "Escape") e.currentTarget.value = thread?.title ?? "";
                toInput();
              }}
            />
          ) : (
            <MenuButton label="This paper's chats" text={titleOfThread(thread)} align="left" className="chat-title" items={items} testId="chat-menu" />
          )}
          <span className="grow" />
          <button type="button" className="icon-btn" onClick={fresh} title="New chat (Ctrl+L)" aria-label="New chat" data-testid="chat-new-btn">
            <Icon name="plus" size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onPop}
            title={popped ? "Put the chat back beside the page" : "Open the chat in its own window, to place anywhere"}
            aria-label={popped ? "Dock" : "Pop out"}
            data-testid="chat-pop"
          >
            <Icon name={popped ? "panel" : "external"} size={15} />
          </button>
          <button type="button" className="icon-btn" onClick={onClose} title={chats.slots.length > 1 ? "Close this chat; it stays in the list" : "Hide the chat"} aria-label="Close" data-testid="chat-close">
            <Icon name="x" size={15} />
          </button>
        </div>
        <span className="muted" data-testid="chat-context">
          {contextLine}
        </span>
      </header>
      <div className="chat-list" ref={listRef} aria-live="polite">
        {messages.length === 0 && (
          <div className="muted chat-empty">
            <p>Ask about your sources, test your thesis, or get feedback on the draft. This chat reads everything in this paper, and only this paper.</p>
            <p>
              It can also make changes to the paper. For anything else, such as settings or another paper, there's {me.name}. Try:
            </p>
            <ul>
              {["Sharpen my thesis", "Plan the next paragraph from my sources", "Make the paper double spaced", "How do I cite a source?"].map((x) => (
                <li key={x}>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setText(x);
                      toInput();
                    }}
                  >
                    {x}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ChatMessages messages={messages} doing={doing} onUndo={onUndo} canUndo={canUndo} onSee={onSee} />
      </div>
      <textarea
        ref={inputRef}
        className="chat-input"
        rows={chats.slots.length > 1 ? 2 : 3}
        value={text}
        placeholder={busy ? "Replying… (Esc to go back to writing)" : "Ask, or say what to change"}
        aria-label="Message"
        data-testid="chat-input"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (busy || !text.trim()) return;
            chats.send(slot.thread, text);
            setText("");
          } else if (e.key === "Escape") {
            e.preventDefault();
            onBack();
          } else if (e.key === "l" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            chats.fresh(slot.key);
          } else if (e.key === "." && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            chats.stop(slot.thread);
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
        {busy && (
          <button type="button" className="link-btn" onClick={() => chats.stop(slot.thread)} title="Ctrl+." data-testid="chat-stop">
            Stop
          </button>
        )}
      </div>
    </aside>
  );
}
