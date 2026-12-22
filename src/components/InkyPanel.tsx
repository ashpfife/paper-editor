// Inky's own window: the assistant for everything outside the papers. It floats
// over the corner of Home and of a paper, never over a dialog. Enter sends,
// Shift+Enter starts a new line, Ctrl+L starts afresh, Esc closes it (a reply
// goes on meanwhile). Ctrl+J opens it from anywhere.

import { useEffect, useRef, useState, type Ref } from "react";
import type { ActionId } from "../lib/actions";
import { useAccount } from "../lib/account";
import { useMe } from "../lib/me";
import { toast } from "../lib/toast";
import { titleOfThread, type ChatsApi } from "../lib/useChats";
import { ChatMessages } from "./ChatMessages";
import { Icon } from "./Icon";
import { Inky, type Mood } from "./Inky";
import { MenuButton } from "./Menu";

/** The button that opens it: large in Home's corner, small in a paper's status bar. */
export function InkyButton({ mood, size, open, onClick, label }: { mood: Mood; size: number; open: boolean; onClick: () => void; label?: string }) {
  const me = useMe();
  if (!me.shown) return null;
  return (
    <button
      type="button"
      className={`inky-btn${label ? " with-label" : ""}`}
      title={`Ask ${me.name} (Ctrl+J)`}
      aria-label={`Ask ${me.name}`}
      aria-expanded={open}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      data-testid="inky-open"
    >
      <Inky mood={mood} size={size} />
      {label && <span>{label}</span>}
    </button>
  );
}

export function InkyPanel({
  chats,
  inputRef,
  mood,
  demo,
  offline,
  onAddKey,
  onClose,
  onUndo,
  canUndo,
  onSee,
}: {
  chats: ChatsApi;
  inputRef: Ref<HTMLTextAreaElement>;
  /** What it looks like when it isn't listening. */
  mood: Mood;
  demo: boolean;
  offline: boolean;
  onAddKey: () => void;
  onClose: () => void;
  onUndo: (changeId: string) => void;
  canUndo: (changeId: string) => boolean;
  onSee: (id: ActionId) => void;
}) {
  const me = useMe();
  const account = useAccount();
  const slot = chats.slots[0];
  const thread = chats.threads.find((t) => t.id === slot?.thread);
  const messages = thread?.messages ?? [];
  const doing = slot && chats.busy[slot.thread];
  const busy = doing !== undefined;
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  const toInput = () => boxRef.current?.querySelector("textarea")?.focus();
  const last = messages[messages.length - 1];
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [slot?.thread, messages.length, last?.content.length, last?.changes?.length]);
  if (!slot) return null;

  const fresh = () => {
    chats.fresh(slot.key);
    toInput();
  };
  const past = chats.threads.filter((t) => t.messages.length).sort((a, b) => b.at - a.at);
  const now: Mood = !busy && text.trim() ? "listen" : mood;

  return (
    <aside ref={boxRef} className="inky-panel" aria-label={me.name} data-testid="inky-panel">
      <header className="inky-head">
        <Inky mood={now} size={58} />
        <div className="grow">
          <strong>{me.name}</strong>
          <span className="muted">Sees your papers' titles and headings, not what's in them</span>
        </div>
        <MenuButton
          label={`${me.name}'s menu`}
          icon="more"
          chevron={false}
          testId="inky-menu"
          items={[
            { label: "New conversation", icon: "plus", hint: "Ctrl+L", onSelect: fresh, testId: "inky-new" },
            { label: "Request a feature", icon: "edit", onSelect: () => onSee("requests"), testId: "inky-requests" },
            { label: `Rename or restyle ${me.name}`, icon: "settings", onSelect: () => onSee("inky-look"), testId: "inky-look" },
            ...(past.length ? [{ kind: "separator" as const }] : []),
            ...past.slice(0, 8).map((t) => ({
              label: titleOfThread(t),
              checked: t.id === slot.thread,
              onSelect: () => {
                chats.show(slot.key, t.id);
                toInput();
              },
              testId: "inky-past",
            })),
            ...(messages.length
              ? [
                  { kind: "separator" as const },
                  {
                    label: "Delete this conversation",
                    icon: "trash" as const,
                    onSelect: () => {
                      const undo = chats.remove(slot.thread);
                      toast("Deleted the conversation.", { action: { label: "Undo", run: undo } });
                    },
                  },
                ]
              : []),
          ]}
        />
        <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close" data-testid="inky-close">
          <Icon name="x" size={16} />
        </button>
      </header>
      <div className="chat-list" ref={listRef} aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-empty muted">
            <p>
              Hi{account?.name ? ` ${account.name}` : ""}! I'm in charge of everything around your papers: settings, shortcuts, finding things, starting new ones. The writing's
              your job. Ask me anything, or try:
            </p>
            <ul>
              {["Use dark mode", "How do I cite a source?", "Start a new story", "Request a feature: "].map((x) => (
                <li key={x}>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setText(x);
                      toInput();
                    }}
                  >
                    {x.replace(/: $/, "")}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ChatMessages messages={messages} doing={doing} onUndo={onUndo} canUndo={canUndo} onSee={onSee} />
      </div>
      {(demo || offline) && (
        <p className="inky-demo muted">
          {offline ? "I can't reach the app's server, so I'm having a nap." : "Demo mode: I only know a few phrases."}{" "}
          {demo && (
            <button type="button" className="link-btn" onClick={onAddKey}>
              Add an API key
            </button>
          )}
        </p>
      )}
      <div className="inky-ask">
        <textarea
          ref={inputRef}
          rows={2}
          value={text}
          placeholder={busy ? "Replying…" : `Ask ${me.name}`}
          aria-label={`Message to ${me.name}`}
          data-testid="inky-input"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            const mod = e.ctrlKey || e.metaKey;
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!busy && text.trim() && chats.send(slot.thread, text)) setText("");
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            } else if (mod && e.key === "l") {
              e.preventDefault();
              fresh();
            } else if (mod && e.key === ".") {
              e.preventDefault();
              e.stopPropagation();
              chats.stop(slot.thread);
            }
          }}
        />
        {busy ? (
          <button type="button" className="btn" onClick={() => chats.stop(slot.thread)} title="Ctrl+." data-testid="inky-stop">
            Stop
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={() => chats.send(slot.thread, text) && setText("")} data-testid="inky-send">
            Ask
          </button>
        )}
      </div>
    </aside>
  );
}
