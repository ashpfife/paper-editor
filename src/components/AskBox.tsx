import { useState } from "react";
import { Icon } from "./Icon";

/** "Say what to change", on the setup, plan and sources screens. It goes to the chat, which does it. */
export function AskBox({ placeholder, onAsk }: { placeholder: string; onAsk: (text: string) => void }) {
  const [text, setText] = useState("");
  const send = () => text.trim() && onAsk(text.trim());
  return (
    <div className="ask-box">
      <Icon name="spark" size={16} />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label="Ask Inkling to change this"
        data-testid="ask-box"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          // Ctrl+Enter still means "done" to the screen this is on.
          if (e.ctrlKey || e.metaKey) return;
          e.stopPropagation();
          send();
        }}
      />
      {text.trim() && (
        <button type="button" className="btn" onClick={send} data-testid="ask-send">
          Ask
        </button>
      )}
    </div>
  );
}
